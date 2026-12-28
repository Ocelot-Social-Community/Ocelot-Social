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

/** Reads the vocabulary from `src/types.d.ts`: `type Size = 'xs' | 'sm'` allows both for `size`. */
export function parseVocabulary(source: string): Vocabulary {
  const vocabulary: Vocabulary = new Map()
  for (const declaration of source.split(/^\s*export type /m).slice(1)) {
    const [name, type] = declaration.split('/*')[0].split('=')
    const members = type.split('|').map((member) => member.trim())
    // A union written over several lines starts with a `|`
    const values = members.filter(Boolean)
    if (values.every((value) => /^'[^']+'$/.test(value))) {
      vocabulary.set(name.trim().toLowerCase(), new Set(values.map((value) => value.slice(1, -1))))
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

/**
 * The slots a component renders. vue-component-meta only sees those of a `<template>`; our render
 * functions read them from `slots`.
 */
function usedSlots(source: string): Set<string> {
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/(?<![:\w])\/\/.*$/gm, '')
  const fromRender = [
    ...code.matchAll(/\bslots(?:\?\.|\.)([A-Za-z_]\w*)|\bslots(?:\?\.)?\[['"]([^'"]+)['"]\]/g),
  ].map((match) => match[1] || match[2])
  const fromTemplate = [...code.matchAll(/<slot\b([^>]*)>/g)].map(
    (match) => /(?<![:\w-])name="([^"]+)"/.exec(match[1])?.[1] ?? 'default',
  )
  return new Set([...fromRender, ...fromTemplate])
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
    ...checkDocs('slot', usedSlots(source), documented(source, 'slot'), 'render'),
    ...checkDocs('event', new Set(events), documented(source, 'event'), 'emit'),
  ]
}
