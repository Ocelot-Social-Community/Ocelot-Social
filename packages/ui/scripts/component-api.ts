/**
 * Checks that a component's API speaks the library's shared vocabulary (`src/types.d.ts`).
 *
 * The same thing has the same name and the same values in every component: `variant="danger"`,
 * never `danger` as a boolean here and `variant="error"` there. And what a component offers is
 * documented where Storybook and the reader look for it.
 *
 * Works on plain data; check-completeness.ts gets it from vue-component-meta and lists the
 * exceptions with their reason.
 */

import {
  ScriptTarget,
  createSourceFile,
  forEachChild,
  isBindingElement,
  isCallExpression,
  isComputedPropertyName,
  isElementAccessExpression,
  isIdentifier,
  isLiteralTypeNode,
  isObjectBindingPattern,
  isParenthesizedTypeNode,
  isPropertyAccessExpression,
  isStringLiteral,
  isStringLiteralLike,
  isTypeAliasDeclaration,
  isUnionTypeNode,
  isVariableDeclaration,
} from 'typescript'
import { compileTemplate, parse } from 'vue/compiler-sfc'

import type { BindingElement, Node, TypeNode } from 'typescript'

export interface ApiProp {
  name: string
  /** The parts of the prop's type, as TypeScript writes them: `"sm"`, `true`, `string` … */
  types: string[]
}

export interface ComponentApi {
  props: ApiProp[]
  events: string[]
  /** The source of the component file */
  source: string
}

export interface ApiProblem {
  /** What an exception names: `danger`, `variant="error"`, `@event close` */
  key: string
  message: string
}

/** Prop name → its allowed values, e.g. `size` → `xs`, `sm`, … */
export type Vocabulary = Map<string, Set<string>>

/** Looks and colours that are no vocabulary value, but would be the same mistake as a boolean */
const LOOKS = ['soft', 'muted', 'error']

/**
 * Prop names `verify` rejects, and the one to use instead. Only a prop with a name of the vocabulary
 * has its values checked: `color="red"` in place of `variant="danger"` would go unnoticed.
 */
const SYNONYMS = new Map([
  ['color', 'variant'],
  ['radius', 'rounded'],
  ['shape', 'rounded'],
])

/** The members of a union, also of one in parentheses: `('sm' | 'md')` */
function unionMembers(type: TypeNode): TypeNode[] {
  if (isParenthesizedTypeNode(type)) {
    return unionMembers(type.type)
  }
  return isUnionTypeNode(type) ? type.types.flatMap(unionMembers) : [type]
}

/** Reads the vocabulary from `src/types.d.ts`: `type Size = 'xs' | 'sm'` allows both for `size`. */
export function parseVocabulary(source: string): Vocabulary {
  const vocabulary: Vocabulary = new Map()
  const { statements } = createSourceFile('types.d.ts', source, ScriptTarget.Latest)
  for (const { name, type } of statements.filter(isTypeAliasDeclaration)) {
    const members = unionMembers(type)
    const values = members.flatMap((member) =>
      isLiteralTypeNode(member) && isStringLiteral(member.literal) ? [member.literal.text] : [],
    )
    if (values.length === members.length) {
      vocabulary.set(name.text.toLowerCase(), new Set(values))
    }
  }
  return vocabulary
}

const isBoolean = ({ types }: ApiProp) => types.includes('true') && types.includes('false')

function checkProp(prop: ApiProp, vocabulary: Vocabulary): ApiProblem[] {
  const { name, types } = prop

  const allowed = vocabulary.get(name)
  if (allowed) {
    const known = [...allowed].map((value) => `"${value}"`)
    return types
      .filter((type) => !['undefined', 'null', ...known].includes(type))
      .map((type) => ({
        key: `${name}=${type}`,
        message: `Prop "${name}" takes ${type}, which is not in the vocabulary (src/types.d.ts)`,
      }))
  }

  const synonymOf = SYNONYMS.get(name)
  if (synonymOf) {
    return [{ key: name, message: `Prop "${name}" is "${synonymOf}" in the vocabulary` }]
  }

  if (isBoolean(prop)) {
    const scale = [...vocabulary].find(([, values]) => values.has(name))?.[0]
    if (scale || LOOKS.includes(name)) {
      return [
        {
          key: name,
          message: `Boolean prop "${name}" is a look: make it a value of "${scale ?? 'variant" or "appearance'}"`,
        },
      ]
    }
  }

  if (types.includes('string') && /^(?:text|caption)$|(?:Text|Caption)$/.test(name)) {
    return [
      {
        key: name,
        message: `Text prop "${name}": a visible text is "label", an accessible one "*Label"`,
      },
    ]
  }

  return []
}

/** The names a component's JSDoc describes with a tag: `@slot icon - Optional icon` */
function documented(source: string, tag: 'slot' | 'event'): Set<string> {
  // eslint-disable-next-line security/detect-non-literal-regexp -- one of two literals
  const pattern = new RegExp(`^\\s*(?:\\/\\*)?\\*\\s+@${tag}[ \\t]+(\\S+)[ \\t]+-[ \\t]+\\S`, 'gm')
  return new Set([...source.matchAll(pattern)].map((match) => match[1]))
}

/** The code of a component: its scripts, and the render function Vue makes of its template */
function componentCode(source: string): string[] {
  const { script, scriptSetup, template } = parse(source, { sourceMap: false }).descriptor
  const scripts = [script, scriptSetup].flatMap((block) => (block ? [block.content] : []))
  if (!template) {
    return scripts
  }
  const { code } = compileTemplate({
    source: template.content,
    filename: 'component.vue',
    id: 'component',
  })
  return [...scripts, code]
}

/** `slots`, `context.slots`, `$slots`, `useSlots()` */
const isSlots = (node: Node): boolean => {
  if (isCallExpression(node)) {
    return isIdentifier(node.expression) && node.expression.text === 'useSlots'
  }
  const name = isPropertyAccessExpression(node) ? node.name : node
  return isIdentifier(name) && ['slots', '$slots'].includes(name.text)
}

/** What is taken out of the slots: `const { icon } = slots`, `setup(props, { slots: { icon } })` */
function destructuredSlots(node: Node): readonly BindingElement[] {
  if (
    !(isVariableDeclaration(node) || isBindingElement(node)) ||
    !isObjectBindingPattern(node.name)
  ) {
    return []
  }
  const from = isBindingElement(node) ? node.propertyName : node.initializer
  return from && isSlots(from) ? node.name.elements : []
}

/**
 * The slots a component renders. vue-component-meta only sees those of a `<template>`; our render
 * functions read them from `slots`. `computed` says that there is one whose name the source does
 * not tell: `slots[name]`, `const { ...rest } = slots`, `<slot :name="name">`.
 */
function usedSlots(source: string): { names: Set<string>; computed: boolean } {
  const names = new Set<string>()
  let computed = false

  const addName = (name: Node) => {
    if (isStringLiteralLike(name)) {
      names.add(name.text)
    } else {
      computed = true
    }
  }

  const addDestructured = ({ dotDotDotToken, propertyName, name }: BindingElement) => {
    const key = propertyName ?? name
    if (!dotDotDotToken && isIdentifier(key)) {
      names.add(key.text)
    } else {
      addName(isComputedPropertyName(key) ? key.expression : key)
    }
  }

  const visit = (node: Node) => {
    destructuredSlots(node).forEach(addDestructured)
    if (isPropertyAccessExpression(node) && isSlots(node.expression)) {
      names.add(node.name.text)
    } else if (isElementAccessExpression(node) && isSlots(node.expression)) {
      addName(node.argumentExpression)
    } else if (
      // What a `<slot>` compiles to: _renderSlot(_ctx.$slots, "icon")
      isCallExpression(node) &&
      isIdentifier(node.expression) &&
      node.expression.text === '_renderSlot' &&
      node.arguments.length > 1
    ) {
      addName(node.arguments[1])
    }
    forEachChild(node, visit)
  }

  for (const code of componentCode(source)) {
    visit(createSourceFile('component.ts', code, ScriptTarget.Latest))
  }
  return { names, computed }
}

function checkDocs(
  tag: 'slot' | 'event',
  used: Set<string>,
  described: Set<string>,
  verb: string,
): ApiProblem[] {
  return [
    ...[...used]
      .filter((name) => !described.has(name))
      .map((name) => ({
        key: `@${tag} ${name}`,
        message: `The ${tag} "${name}" is not documented: add "@${tag} ${name} - …" to the component's comment`,
      })),
    ...[...described]
      .filter((name) => !used.has(name))
      .map((name) => ({
        key: `@${tag} ${name}`,
        message: `"@${tag} ${name}" documents ${tag === 'event' ? 'an' : 'a'} ${tag} the component does not ${verb}`,
      })),
  ]
}

/**
 * A slot under a computed name is reported as such, and not as a documented slot the component does
 * not render: which one it is cannot be told.
 */
function checkSlots(source: string): ApiProblem[] {
  const { names, computed } = usedSlots(source)
  const described = documented(source, 'slot')
  if (!computed) {
    return checkDocs('slot', names, described, 'render')
  }
  return [
    {
      key: '@slot computed',
      message:
        'A slot has a computed name, so its documentation cannot be checked: write the name out, as in `slots.icon` or `<slot name="icon">`',
    },
    ...checkDocs(
      'slot',
      names,
      new Set([...described].filter((name) => names.has(name))),
      'render',
    ),
  ]
}

export function findApiProblems(api: ComponentApi, vocabulary: Vocabulary): ApiProblem[] {
  const { props, events, source } = api
  const propNames = new Set(props.map(({ name }) => name))

  return [
    ...props.flatMap((prop) => checkProp(prop, vocabulary)),
    ...events
      .filter((event) => event.startsWith('update:') && !propNames.has(event.slice(7)))
      .map((event) => ({
        key: event,
        message: `Event "${event}" has no prop "${event.slice(7)}" to update`,
      })),
    ...checkSlots(source),
    ...checkDocs('event', new Set(events), documented(source, 'event'), 'emit'),
  ]
}
