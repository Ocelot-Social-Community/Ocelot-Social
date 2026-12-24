/* eslint-disable no-template-curly-in-string -- the fixtures are source code */
import { RuleTester } from 'eslint'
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
    ],
  })
})
