/**
 * ESLint rule: the library has no text of its own (ARCHITECTURE.md decision #39, #11313).
 *
 * - A text prop (`label`, `title`, `*Label`, …) has no default but `undefined`, an empty string or
 *   a non-text literal (`false`, `0`): no text, no constant, no call, no factory.
 * - A render call (`h()`, `createElement()`) gets no literal text: not as a child, not from a slot
 *   function, not as a text attribute of its data (`aria-label`, `title`, `placeholder`, `alt`, a
 *   text prop), also under Vue 2's `attrs`/`props`/`domProps`.
 *
 * Expressions are followed where they can produce the text: both branches of `?:`, both sides of
 * `||`/`&&`/`??`, and a `const` they name. A comparison (`size === 'md'`) or a structural value
 * (`class`, `id`, `role`) is never text.
 */
import type { Rule, Scope } from 'eslint'
import type { Identifier, Node, ObjectExpression, Property } from 'estree'

/** Props that hold a text the user reads or hears */
const TEXT_PROP =
  /^(label|text|title|message|placeholder|legend)$|(Label|Text|Title|Message|Placeholder)$/
/** Attributes of h()'s data the user reads or hears, besides the text props */
const TEXT_ATTR = /^(aria-(label|description|placeholder|roledescription|valuetext)|ariaLabel|alt)$/
/** A string with a word in it — not a class, an id or a number */
const WORDS = /[A-Za-z]{2,}/
const RENDER_CALLS = new Set(['h', 'createElement'])
const VUE2_DATA = new Set(['attrs', 'props', 'domProps'])

function keyName(property: Property): string | undefined {
  const { key } = property
  if (key.type === 'Identifier' && !property.computed) {
    return key.name
  }
  return key.type === 'Literal' && typeof key.value === 'string' ? key.value : undefined
}

function isText(node: Node): boolean {
  if (node.type === 'Literal') {
    return typeof node.value === 'string' && WORDS.test(node.value)
  }
  return node.type === 'TemplateLiteral' && node.quasis.some((q) => WORDS.test(q.value.raw))
}

/** The values a function body returns, without descending into nested functions */
function returnedValues(body: Node): Node[] {
  if (body.type !== 'BlockStatement') {
    return [body]
  }
  const values: Node[] = []
  const visit = (node: Node) => {
    if (node.type === 'ReturnStatement') {
      if (node.argument) {
        values.push(node.argument)
      }
      return
    }
    if (node.type.includes('Function')) {
      return
    }
    for (const [field, child] of Object.entries(node)) {
      if (field === 'parent') {
        continue
      }
      for (const item of Array.isArray(child) ? child : [child]) {
        if (item && typeof item === 'object' && 'type' in item) {
          visit(item as Node)
        }
      }
    }
  }
  visit(body)
  return values
}

const rule: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: { description: 'The library has no text of its own: the app passes every text' },
    schema: [],
    messages: {
      textDefault: 'A text prop has no default: the app passes the text, the library has none.',
      renderText: 'No literal text in a render function: take it from a prop.',
    },
  },
  create(context) {
    const { sourceCode } = context

    function constInit(identifier: Identifier): Node | undefined {
      let scope: Scope.Scope | null = sourceCode.getScope(identifier)
      while (scope) {
        const variable = scope.set.get(identifier.name)
        if (variable) {
          // A configured global has no definition
          if (variable.defs.length === 0) {
            return undefined
          }
          const [definition] = variable.defs
          const declaration = definition.parent
          return definition.type === 'Variable' &&
            declaration?.type === 'VariableDeclaration' &&
            declaration.kind === 'const'
            ? (definition.node.init ?? undefined)
            : undefined
        }
        scope = scope.upper
      }
      return undefined
    }

    /** The nodes in `node` that end up as literal text */
    function textsIn(node: Node, seen = new Set<Node>()): Node[] {
      if (seen.has(node)) {
        return []
      }
      seen.add(node)
      if (node.type === 'Literal' || node.type === 'TemplateLiteral') {
        return isText(node) ? [node] : []
      }
      if (node.type === 'ConditionalExpression') {
        return [...textsIn(node.consequent, seen), ...textsIn(node.alternate, seen)]
      }
      if (node.type === 'LogicalExpression') {
        return [...textsIn(node.left, seen), ...textsIn(node.right, seen)]
      }
      if (node.type === 'Identifier') {
        const init = constInit(node)
        // Reported where the render uses it: the constant may be shared with non-text code
        return init && textsIn(init, seen).length > 0 ? [node] : []
      }
      return []
    }

    function report(nodes: Node[], messageId: 'textDefault' | 'renderText') {
      for (const node of nodes) {
        context.report({ node, messageId })
      }
    }

    function checkChild(node: Node) {
      if (node.type === 'ArrayExpression') {
        for (const element of node.elements) {
          if (element && element.type !== 'SpreadElement') {
            checkChild(element)
          }
        }
        return
      }
      report(textsIn(node), 'renderText')
    }

    function checkData(data: ObjectExpression) {
      for (const property of data.properties) {
        if (property.type !== 'Property') {
          continue
        }
        const name = keyName(property)
        if (name && VUE2_DATA.has(name) && property.value.type === 'ObjectExpression') {
          checkData(property.value)
        } else if (name && (TEXT_PROP.test(name) || TEXT_ATTR.test(name))) {
          report(textsIn(property.value), 'renderText')
        }
      }
    }

    /** Vue 3 slots: `{ default: () => [...] }` */
    function checkSlots(slots: ObjectExpression) {
      for (const property of slots.properties) {
        if (
          property.type === 'Property' &&
          (property.value.type === 'ArrowFunctionExpression' ||
            property.value.type === 'FunctionExpression')
        ) {
          returnedValues(property.value.body).forEach(checkChild)
        }
      }
    }

    function isAllowedDefault(value: Node): boolean {
      if (value.type === 'Identifier') {
        return value.name === 'undefined'
      }
      return (
        value.type === 'Literal' && (typeof value.value !== 'string' || value.value.trim() === '')
      )
    }

    return {
      CallExpression(node) {
        if (node.callee.type !== 'Identifier' || !RENDER_CALLS.has(node.callee.name)) {
          return
        }
        node.arguments.slice(1).forEach((argument, index) => {
          if (argument.type === 'ObjectExpression') {
            // Second argument: the data; third: Vue 3 slots
            if (index === 0) {
              checkData(argument)
            } else {
              checkSlots(argument)
            }
          } else if (argument.type !== 'SpreadElement') {
            checkChild(argument)
          }
        })
      },
      // `label: { type: String, default: … }`
      'Property > ObjectExpression > Property'(node: Property & Rule.NodeParentExtension) {
        const options = node.parent as ObjectExpression & Rule.NodeParentExtension
        const prop = options.parent
        if (keyName(node) !== 'default' || prop.type !== 'Property') {
          return
        }
        const name = keyName(prop)
        if (name && TEXT_PROP.test(name) && !isAllowedDefault(node.value)) {
          context.report({ node: node.value, messageId: 'textDefault' })
        }
      },
    }
  },
}

export default rule
