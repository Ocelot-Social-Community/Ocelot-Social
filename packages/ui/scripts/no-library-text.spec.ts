/* eslint-disable no-template-curly-in-string -- the fixtures are source code */
import { RuleTester } from 'eslint'
import { parser as typescriptParser } from 'typescript-eslint'
import { describe, it } from 'vitest'

import rule from './no-library-text'

RuleTester.describe = describe
RuleTester.it = it
RuleTester.itOnly = it.only

const ruleTester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
})

const prop = (options: string, name = 'closeLabel') =>
  `export default { props: { ${name}: ${options} } }`
const typescript = { parser: typescriptParser }
const textDefault = { messageId: 'textDefault' }
const renderText = { messageId: 'renderText' }

describe('no-library-text', () => {
  // eslint-disable-next-line vitest/require-hook -- RuleTester.run defines the describe/it blocks
  ruleTester.run('no-library-text', rule, {
    valid: [
      // Text props without a text of the library's own
      prop('{ type: String, default: undefined }'),
      prop('{ type: String, required: true }'),
      prop("{ type: String, default: '' }"),
      prop('{ type: String, default: null }'),
      prop('{ type: Boolean, default: false }', 'showLabel'),
      // Other props may have any default
      prop("{ type: String, default: 'md' }", 'size'),
      prop("{ type: Array, default: () => ['one'] }", 'items'),
      prop("{ type: String, default: 'md' }", "'size'"),
      // Text props in defineProps(), and objects that only look like prop options
      'defineProps({ closeLabel: { type: String, default: undefined } })',
      "const config = { title: { default: 'Close' } }",
      "const cfg = { settings: { title: { default: 'Close' } } }",
      // A `default` key outside a prop's options
      "const options = { default: 'Close' }",
      "const config = { title: [{ default: 'Close' }] }",
      // Render calls with texts from props, and structural values
      "h('span', props.label)",
      "h('span', [props.label, h('b', props.text)])",
      "h('span', props.size === 'md' ? props.label : props.closeLabel)",
      "h('div', { class: busy ? 'os-busy wide' : 'os-idle', role: 'status', id: 'os-main' })",
      "h('span', { 'data-testid': 'os-span', class: 'text-center' })",
      "h(busy ? 'button' : 'span', props.label)",
      "h('span', [`${props.size}`])",
      "h('span', { attrs: { role: 'status' } }, [props.label])",
      "h(OsButton, null, { default: () => [props.label], icon() { const run = () => 'Close'; return [icon] } })",
      'h(OsButton, null, { default: props.slot })',
      "const size = 'md'; h('span', { class: size }, props.label)",
      "let text = 'Close'; text = props.label; h('span', text)",
      "function render(label) { return h('span', label) }",
      // A global the config declares has no definition to follow
      { code: "h('span', LABEL)", languageOptions: { globals: { LABEL: 'readonly' } } },
      // A loop's const has no initializer to follow
      "for (const item of items) { h('span', item) }",
      // A slot that returns nothing
      'h(OsButton, null, { default() { if (busy) { return } return [props.label] } })',
      // Numbers and symbols are no text
      "h('span', ['42', '×', '→', '·'])",
      // Interpolations of props, and render data or slots that come from the caller
      "h('span', `${props.count} ${props.label}`)",
      "h('span', `${busy ? props.label : props.closeLabel}`)",
      "h('button', elementData({ class: 'os-x', role: 'status', 'aria-label': props.label }))",
      "h('button', { ...elementData({ role: 'status' }), ...attrs })",
      'h(OsModal, { scopedSlots: { footer: props.footer, header: () => [props.title] } })',
      'const content = () => [props.label]; h(OsButton, null, { default: content })',
      'h(OsButton, null, { default: slots.default })',
      'h(OsButton, null, { ...slots, icon: () => [props.icon] })',
      'const modalProps = { title: props.title }; h(OsModal, { props: modalProps })',
      // TypeScript
      { code: "h('span', props.label as string)", languageOptions: typescript },
      { code: "h('span', props.label!)", languageOptions: typescript },
      // Escapes render no letter
      "h('span', `\\n`)",
      "h('span', `\\u2192`)",
      // A destructured const is one part of its initializer, not all of it
      "const { attrs } = { attrs: { 'aria-label': props.label }, title: 'metadata' }; h('b', { attrs })",
      // Spread slots that come from the caller, and spreads that name each other
      'h(C, {}, { ...slots })',
      'h(C, {}, { ...slots, ...more })',
      'const a = { ...b }; const b = { ...a }; h(C, {}, { ...a })',
      'const a = { ...b }; const b = { ...a }; h(C, { ...a })',
      // Wrapped prop declarations without a text default
      {
        code: 'export default { props: { closeLabel: { type: String, default: undefined } } as const }',
        languageOptions: typescript,
      },
      // Spreads of the caller's arrays, arithmetic and comparisons
      "h('span', [...props.items, ...rest])",
      "h('span', props.count + 1)",
      "h('span', { class: 'os-a ' + props.size })",
      // A slot that a later property replaces never renders from the spread
      "const slots = { default: () => 'Close' }; h(C, {}, { ...slots, default: () => props.label })",
      "const slots = { footer: () => 'Close' }; h(C, { scopedSlots: { ...slots, footer: props.footer } })",
      // Allowed defaults behind TypeScript's wrappers
      {
        code: 'export default { props: { closeLabel: { type: String, default: undefined as undefined } } }',
        languageOptions: typescript,
      },
      {
        code: "export default { props: { closeLabel: { type: String, default: '' as string } } }",
        languageOptions: typescript,
      },
      // withDefaults() with allowed defaults, other props, spreads and a non-object
      {
        code: "withDefaults(defineProps<Props>(), { closeLabel: undefined, size: 'md', ...base, [key]: 'x' })",
        languageOptions: typescript,
      },
      'withDefaults(defineProps(), defaults)',
      'withDefaults(defineProps())',
      // Objects spread into each other many times stay cheap
      [
        'const s0 = { default: () => props.label }',
        ...Array.from(
          { length: 30 },
          (_, n) => `const s${String(n + 1)} = { ...s${String(n)}, ...s${String(n)} }`,
        ),
        'h(C, {}, s30)',
      ].join('; '),
      // A later spread replaces a slot of an earlier one
      "h(C, {}, { ...{ default: () => 'Close' }, ...{ default: slots.default } })",
      // Distinct overrides between repeated spreads stay cheap
      [
        'const s0 = { default: () => props.label }',
        ...Array.from(
          { length: 30 },
          (_, n) =>
            `const s${String(n + 1)} = { ...s${String(n)}, key${String(n)}: () => props.label, ...s${String(n)} }`,
        ),
        'h(C, {}, s30)',
      ].join('; '),
      // Constants that name each other end the search instead of looping
      "const A = B; const B = A; h('span', A)",
      "h('span', ...children)",
      "h('span', { ...data }, [, props.label])",
      "h('div', {}, busy ? [h('b', props.label), ...rest] : [])",
      "h('span', { [key]: 'Close' })",
      // Other calls are no render calls
      "t('Close')",
      "el.h('span', 'Close')",
    ],
    invalid: [
      // Text defaults in every form
      { code: prop("{ type: String, default: 'Close' }"), errors: [textDefault] },
      { code: prop('{ type: String, default: `Close` }'), errors: [textDefault] },
      { code: prop("{ type: String, default: 'Close' }", "'titleText'"), errors: [textDefault] },
      { code: prop('{ type: String, default: CLOSE }'), errors: [textDefault] },
      { code: prop('{ type: String, default: TEXTS.close }'), errors: [textDefault] },
      { code: prop('{ type: String, default: getLabel() }'), errors: [textDefault] },
      { code: prop("{ type: String, default: () => 'Close' }"), errors: [textDefault] },
      { code: prop('{ type: String, default: () => CLOSE }'), errors: [textDefault] },
      { code: prop("{ type: String, default() { return 'Cancel' } }"), errors: [textDefault] },
      // Children: direct, in the array, in nested branches, through a constant
      { code: "h('span', 'Loading')", errors: [renderText] },
      { code: "h('span', {}, [busy ? 'Loading' : props.label])", errors: [renderText] },
      { code: "h('span', {}, `Hello ${props.label}`)", errors: [renderText] },
      { code: "h('span', {}, props.label || 'Close')", errors: [renderText] },
      { code: "h('span', {}, props.label ?? 'Close')", errors: [renderText] },
      {
        code: "h('div', {}, [busy ? (failed ? 'Error' : props.label) : props.label])",
        errors: [renderText],
      },
      { code: "const CLOSE = 'Close'; h('span', CLOSE)", errors: [renderText] },
      { code: "const A = 'Close'; const B = A; h('span', [B])", errors: [renderText] },
      { code: "h('span', [['Nested']])", errors: [renderText] },
      // Arrays reached through a branch or a constant
      {
        code: "h('div', {}, [busy ? [failed ? 'Error' : props.label] : []])",
        errors: [renderText],
      },
      { code: "h('div', {}, busy ? ['Wait', props.label] : props.list)", errors: [renderText] },
      { code: "const ITEMS = ['Close']; h('div', {}, ITEMS)", errors: [renderText] },
      { code: "createElement('span', 'Loading')", errors: [renderText] },
      // Text attributes and props of the data, also Vue 2's nested form
      { code: "h('button', { 'aria-label': 'Close' })", errors: [renderText] },
      {
        code: "h('button', { 'aria-label': busy ? 'Loading' : props.label })",
        errors: [renderText],
      },
      { code: "h('button', { attrs: { title: 'Close' } })", errors: [renderText] },
      {
        code: "h('button', { attrs: { 'aria-label': busy ? 'Loading' : props.label } })",
        errors: [renderText],
      },
      { code: "h('input', { placeholder: `Find a place` })", errors: [renderText] },
      { code: "h('img', { alt: 'Logo' })", errors: [renderText] },
      { code: "h(OsButton, { props: { label: 'Close' } })", errors: [renderText] },
      { code: "h(OsSpinner, { ariaLabel: 'Loading' })", errors: [renderText] },
      // Vue 3 slots
      { code: "h(OsButton, null, { default: () => 'Close' })", errors: [renderText] },
      {
        code: "h(OsButton, null, { default() { if (busy) { return ['Wait'] } return [props.label] } })",
        errors: [renderText],
      },
      // Any letter, in any script
      { code: "h('span', '日本語')", errors: [renderText] },
      { code: "h('span', 'É')", errors: [renderText] },
      { code: "h('span', 'X')", errors: [renderText] },
      // Text in a template's interpolation
      { code: "h('span', `${busy ? 'Loading' : props.label}`)", errors: [renderText] },
      // TypeScript wrappers
      { code: "h('span', 'Loading' as string)", languageOptions: typescript, errors: [renderText] },
      {
        code: "h('span', 'Loading' satisfies string)",
        languageOptions: typescript,
        errors: [renderText],
      },
      { code: "h('span', 'Loading'!)", languageOptions: typescript, errors: [renderText] },
      {
        code: "const CLOSE = 'Close' as const; h('span', CLOSE)",
        languageOptions: typescript,
        errors: [renderText],
      },
      // elementData(), directly and spread
      { code: "h('button', elementData({ 'aria-label': 'Close' }))", errors: [renderText] },
      { code: "h('button', { ...elementData({ 'aria-label': 'Close' }) })", errors: [renderText] },
      {
        code: "const data = { title: 'Close' }; h('button', { attrs: data })",
        errors: [renderText],
      },
      // Vue 2 scoped slots, and slots bound to a constant
      { code: "h(OsModal, { scopedSlots: { footer: () => 'Close' } })", errors: [renderText] },
      {
        code: "const content = () => ['Close']; h(OsButton, null, { default: content })",
        errors: [renderText],
      },
      // defineProps()
      {
        code: "defineProps({ closeLabel: { type: String, default: 'Close' } })",
        errors: [textDefault],
      },
      // A plain const still counts
      { code: "const label = 'Close'; h('span', label)", errors: [renderText] },
      // Spread slots and spread scoped slots
      {
        code: "const slots = { default: () => 'Close' }; h(C, {}, { ...slots })",
        errors: [renderText],
      },
      {
        code: "const slots = { footer: () => 'Close' }; h(C, { scopedSlots: { ...slots } })",
        errors: [renderText],
      },
      // Prop declarations behind TypeScript's wrappers
      {
        code: "export default { props: { closeLabel: { type: String, default: 'Close' } } as const }",
        languageOptions: typescript,
        errors: [textDefault],
      },
      {
        code: "export default { props: { closeLabel: { type: String, default: 'Close' } as const } }",
        languageOptions: typescript,
        errors: [textDefault],
      },
      {
        code: "defineProps({ closeLabel: { type: String, default: 'Close' } } satisfies Props)",
        languageOptions: typescript,
        errors: [textDefault],
      },
      // Spread into a child array, and concatenation
      { code: "const labels = ['Close']; h('span', [...labels])", errors: [renderText] },
      { code: "h('span', 'Loading ' + count)", errors: [renderText] },
      { code: "h('span', count + ' items')", errors: [renderText] },
      { code: "h('button', { 'aria-label': 'Close ' + props.name })", errors: [renderText] },
      // A spread slot without a later replacement still counts
      {
        code: "const slots = { default: () => 'Close' }; h(C, {}, { ...slots, icon: () => [props.icon] })",
        errors: [renderText],
      },
      // A wrapped text default stays rejected
      {
        code: "export default { props: { closeLabel: { type: String, default: 'Close' as string } } }",
        languageOptions: typescript,
        errors: [textDefault],
      },
      // The same slots spread again after an override render their text again
      {
        code: "const slots = { default: () => 'Close' }; h(C, {}, { ...slots, default: () => props.label, ...slots })",
        errors: [renderText],
      },
      // withDefaults()
      {
        code: "withDefaults(defineProps<Props>(), { closeLabel: 'Close', title: () => 'Hi' })",
        languageOptions: typescript,
        errors: [textDefault, textDefault],
      },
      {
        code: "withDefaults(defineProps<Props>(), { closeLabel: 'Close' } as const)",
        languageOptions: typescript,
        errors: [textDefault],
      },
      // The literal spread last still renders
      {
        code: "h(C, {}, { ...{ default: slots.default }, ...{ default: () => 'Close' } })",
        errors: [renderText],
      },
      // A slot name that only looks like several replaced names hides nothing
      {
        code: "const slots = { default: () => 'Close' }; h(C, {}, { ...slots, default: () => props.label, x: () => props.label }); h(C, {}, { ...slots, 'default\\nx': () => props.label })",
        errors: [renderText],
      },
      // A computed key's slot is checked too
      { code: "h(C, {}, { [name]: () => 'Close' })", errors: [renderText] },
      // Slots shared by two render calls are reported once
      {
        code: "const slots = { default: () => 'Close' }; h(A, {}, slots); h(B, {}, slots)",
        errors: [renderText],
      },
    ],
  })
})
