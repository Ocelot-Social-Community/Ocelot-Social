/**
 * ESLint rule: the library has no text of its own (ARCHITECTURE.md decision #39, #11313).
 *
 * - A text prop (`label`, `title`, `*Label`, …) declared in `props: {…}` or `defineProps({…})`,
 *   or defaulted in `withDefaults()`, has no default but `undefined`, an empty string or a non-text literal (`false`, `0`): no
 *   text, no constant, no call, no factory.
 * - A render call (`h()`, `createElement()`) gets no literal text: not as a child, not from a slot
 *   function (Vue 3 slots, Vue 2 `scopedSlots`), not as a text attribute of its data
 *   (`aria-label`, `title`, `placeholder`, `alt`, a text prop), also under Vue 2's
 *   `attrs`/`props`/`domProps` and through the `elementData()` helper.
 *
 * Expressions are followed where they can produce the text: both branches of `?:`, both sides of
 * `||`/`&&`/`??`, the elements of an array, the interpolations of a template, TypeScript's `as`,
 * `satisfies` and `!`, and a `const` they name. A comparison (`size === 'md'`) or a structural
 * value (`class`, `id`, `role`) is never text. Text is any letter, in any script.
 */
import type { Rule, Scope } from 'eslint'
import type { Identifier, Node, ObjectExpression, Property } from 'estree'

/** Props that hold a text the user reads or hears */
const TEXT_PROP =
  /^(label|text|title|message|placeholder|legend)$|(Label|Text|Title|Message|Placeholder)$/
/** Attributes of h()'s data the user reads or hears, besides the text props */
const TEXT_ATTR = /^(aria-(label|description|placeholder|roledescription|valuetext)|ariaLabel|alt)$/
/** A string with a letter in it, in any script — not a number or a symbol */
const LETTER = /\p{L}/u
const RENDER_CALLS = new Set(['h', 'createElement'])
const VUE2_DATA = new Set(['attrs', 'props', 'domProps'])
/** TypeScript wrappers around an expression: `x as T`, `x satisfies T`, `x!`, `<T>x` */
const TS_WRAPPERS = new Set([
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'TSTypeAssertion',
])

function keyName(property: Property): string | undefined {
  const { key } = property
  if (key.type === 'Identifier' && !property.computed) {
    return key.name
  }
  return key.type === 'Literal' && typeof key.value === 'string' ? key.value : undefined
}

/** The expression inside TypeScript's wrappers, which estree's types do not know */
function unwrap(node: Node): Node {
  let current = node as { type: string; expression?: Node }
  while (TS_WRAPPERS.has(current.type) && current.expression) {
    current = current.expression as { type: string; expression?: Node }
  }
  return current as Node
}

function isFunction(node: Node) {
  return node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression'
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
          // Only `const name = …`: a destructured binding is one part of its initializer
          return definition.type === 'Variable' &&
            declaration?.type === 'VariableDeclaration' &&
            declaration.kind === 'const' &&
            definition.node.id.type === 'Identifier'
            ? (definition.node.init ?? undefined)
            : undefined
        }
        scope = scope.upper
      }
      return undefined
    }

    /** Follows a `const` to what it names; `node` itself when it is no such constant */
    function resolve(node: Node, seen: Set<Node>): Node | undefined {
      const unwrapped = unwrap(node)
      if (seen.has(unwrapped)) {
        return undefined
      }
      seen.add(unwrapped)
      if (unwrapped.type !== 'Identifier') {
        return unwrapped
      }
      const init = constInit(unwrapped)
      return init ? resolve(init, seen) : undefined
    }

    /** The nodes in `node` that end up as literal text */
    function textsIn(node: Node, seen = new Set<Node>()): Node[] {
      const value = resolve(node, seen)
      if (!value) {
        return []
      }
      // Reported where the render uses a constant: it may be shared with non-text code
      const at = (texts: Node[]) => (texts.length > 0 && value !== unwrap(node) ? [node] : texts)
      if (value.type === 'Literal') {
        return typeof value.value === 'string' && LETTER.test(value.value) ? at([value]) : []
      }
      if (value.type === 'TemplateLiteral') {
        // The text as rendered: `\n` or `\u2192` hold no letter. Only a tagged template has no
        // cooked text (an invalid escape), and a tagged template is no TemplateLiteral here.
        return value.quasis.some((quasi) => LETTER.test(quasi.value.cooked as string))
          ? at([value])
          : at(value.expressions.flatMap((expression) => textsIn(expression, seen)))
      }
      if (value.type === 'ArrayExpression') {
        return at(
          value.elements.flatMap((element) =>
            element
              ? textsIn(element.type === 'SpreadElement' ? element.argument : element, seen)
              : [],
          ),
        )
      }
      if (value.type === 'ConditionalExpression') {
        return at([...textsIn(value.consequent, seen), ...textsIn(value.alternate, seen)])
      }
      if (value.type === 'LogicalExpression') {
        return at([...textsIn(value.left, seen), ...textsIn(value.right, seen)])
      }
      // Concatenation (`'Loading ' + count`); a comparison or arithmetic yields no text
      if (value.type === 'BinaryExpression' && value.operator === '+') {
        return at([...textsIn(value.left, seen), ...textsIn(value.right, seen)])
      }
      return []
    }

    function report(nodes: Node[], messageId: 'textDefault' | 'renderText') {
      for (const node of nodes) {
        context.report({ node, messageId })
      }
    }

    function checkChild(node: Node) {
      report(textsIn(node), 'renderText')
    }

    /** The data object of a render call: literal, through `elementData()`, or a `const` */
    function dataObject(node: Node, seen = new Set<Node>()): ObjectExpression | undefined {
      const value = resolve(node, seen)
      if (value?.type === 'ObjectExpression') {
        return value
      }
      if (
        value?.type === 'CallExpression' &&
        value.callee.type === 'Identifier' &&
        value.callee.name === 'elementData' &&
        value.arguments[0]
      ) {
        return dataObject(value.arguments[0], seen)
      }
      return undefined
    }

    /**
     * The slots an object renders, by name, as JavaScript builds it: spreads and properties in
     * source order, a later one replacing an earlier one of the same name. A key that cannot be
     * named (computed) gets a name of its own, so its value is still checked. Built once per
     * object; an object that spreads itself contributes nothing the second time.
     */
    const slotTables = new Map<Node, Map<PropertyKey, Node>>()
    function slotTable(slots: ObjectExpression, path = new Set<Node>()): Map<PropertyKey, Node> {
      const cached = slotTables.get(slots)
      if (cached) {
        return cached
      }
      const table = new Map<PropertyKey, Node>()
      if (path.has(slots)) {
        return table
      }
      path.add(slots)
      for (const property of slots.properties) {
        if (property.type === 'SpreadElement') {
          const spread = dataObject(property.argument)
          for (const [name, value] of spread ? slotTable(spread, path) : []) {
            table.delete(name)
            table.set(name, value)
          }
        } else {
          table.set(keyName(property) ?? Symbol('computed key'), property.value)
        }
      }
      path.delete(slots)
      slotTables.set(slots, table)
      return table
    }

    /** Slots: Vue 3's third argument `{ default: () => [...] }`, Vue 2's `scopedSlots` */
    const checkedSlots = new Set<Node>()
    function checkSlots(slots: ObjectExpression) {
      for (const value of slotTable(slots).values()) {
        if (checkedSlots.has(value)) {
          continue
        }
        checkedSlots.add(value)
        const slot = resolve(value, new Set())
        if (slot && isFunction(slot)) {
          returnedValues((slot as { body: Node }).body).forEach(checkChild)
        }
      }
    }

    function checkData(data: ObjectExpression, visited = new Set<Node>()) {
      if (visited.has(data)) {
        return
      }
      visited.add(data)
      for (const property of data.properties) {
        if (property.type === 'SpreadElement') {
          const spread = dataObject(property.argument)
          if (spread) {
            checkData(spread, visited)
          }
          continue
        }
        const name = keyName(property)
        const nested = name && dataObject(property.value)
        if (name === 'scopedSlots' && nested) {
          checkSlots(nested)
        } else if (name && VUE2_DATA.has(name) && nested) {
          checkData(nested, visited)
        } else if (name && (TEXT_PROP.test(name) || TEXT_ATTR.test(name))) {
          report(textsIn(property.value), 'renderText')
        }
      }
    }

    /** The parent of `node`, past TypeScript's wrappers (`{…} as const`, `{…} satisfies T`) */
    function outside(node: Node): Node & Rule.NodeParentExtension {
      // Only nodes below the program are asked, and a wrapper always sits inside an expression
      let parent = (node as Node & Rule.NodeParentExtension).parent as Node &
        Rule.NodeParentExtension
      while (TS_WRAPPERS.has(parent.type)) {
        parent = parent.parent as Node & Rule.NodeParentExtension
      }
      return parent
    }

    /** `props: { label: {…} }` or `defineProps({ label: {…} })` */
    function isPropDeclaration(prop: Node & Rule.NodeParentExtension) {
      const declarations = prop.parent
      const owner = outside(declarations)
      if (owner.type === 'Property') {
        return keyName(owner) === 'props'
      }
      return (
        owner.type === 'CallExpression' &&
        owner.callee.type === 'Identifier' &&
        owner.callee.name === 'defineProps'
      )
    }

    function isAllowedDefault(value: Node): boolean {
      if (value.type === 'Identifier') {
        return value.name === 'undefined'
      }
      return (
        value.type === 'Literal' && (typeof value.value !== 'string' || value.value.trim() === '')
      )
    }

    /** `withDefaults(defineProps<…>(), { closeLabel: 'Close' })`: defaults under the prop names */
    function checkWithDefaults(defaults: Node) {
      const object = unwrap(defaults)
      if (object.type !== 'ObjectExpression') {
        return
      }
      for (const property of object.properties) {
        const name = property.type === 'Property' ? keyName(property) : undefined
        if (
          property.type === 'Property' &&
          name &&
          TEXT_PROP.test(name) &&
          !isAllowedDefault(unwrap(property.value))
        ) {
          context.report({ node: property.value, messageId: 'textDefault' })
        }
      }
    }

    return {
      CallExpression(node) {
        if (node.callee.type !== 'Identifier') {
          return
        }
        if (node.callee.name === 'withDefaults' && node.arguments[1]) {
          checkWithDefaults(node.arguments[1])
          return
        }
        if (!RENDER_CALLS.has(node.callee.name)) {
          return
        }
        node.arguments.slice(1).forEach((argument, index) => {
          if (argument.type === 'SpreadElement') {
            return
          }
          // Second argument: the data (or the children); third: Vue 3 slots (or the children)
          const object = dataObject(argument)
          if (object && index === 0) {
            checkData(object)
          } else if (object) {
            checkSlots(object)
          } else {
            checkChild(argument)
          }
        })
      },
      // `label: { type: String, default: … }`
      'ObjectExpression > Property'(node: Property & Rule.NodeParentExtension) {
        if (keyName(node) !== 'default') {
          return
        }
        const prop = outside(node.parent)
        if (prop.type !== 'Property' || !isPropDeclaration(prop)) {
          return
        }
        const name = keyName(prop)
        if (name && TEXT_PROP.test(name) && !isAllowedDefault(unwrap(node.value))) {
          context.report({ node: node.value, messageId: 'textDefault' })
        }
      },
    }
  },
}

export default rule
