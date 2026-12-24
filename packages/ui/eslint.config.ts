import config, { css, vue3, vitest } from 'eslint-config-it4c'
import playwrightPlugin from 'eslint-plugin-playwright'
import storybookPlugin from 'eslint-plugin-storybook'
import { tailwind4 } from 'tailwind-csstree'

/** Props that hold a text the user reads or hears */
const TEXT_PROP =
  '/^(label|text|title|message|placeholder|legend)$|(Label|Text|Title|Message|Placeholder)$/'
/** A string with a word in it — not a class, an id or a number */
const WORDS = '/[A-Za-z]{2,}/'
/** A key that names a text prop, plain or quoted (`label:` and `'label':`) */
const TEXT_KEY = `:matches([key.name=${TEXT_PROP}], [key.value=${TEXT_PROP}])`
/** An attribute the user reads or hears, as a key of h()'s data (also camelCase `ariaLabel`) */
const TEXT_ATTR = `:matches(${TEXT_KEY}, [key.value=/^(aria-(label|description|placeholder|roledescription|valuetext)|alt)$/], [key.name=/^(ariaLabel|alt)$/])`
/** Literal text: a string with a word in it, or a template literal whose fixed part has one */
const TEXT = `:matches(Literal[value=${WORDS}], TemplateLiteral:has(TemplateElement[value.raw=${WORDS}]))`
/** A call of the render function */
const H = "CallExpression[callee.name='h']"
const NO_DEFAULT = 'A text prop has no default: the app passes the text, the library has none.'
const NO_RENDER_TEXT = 'No literal text in a render function: take it from a prop.'
const TEST_AND_DOCS = ['src/**/*.spec.ts', 'src/**/*.stories.ts', 'src/test/**']
const VUE_DEMI_ONLY = {
  name: 'vue',
  message: 'Import from vue-demi: the library also runs on Vue 2.7.',
}
const NO_APP = {
  regex: '^(vue-router|vuex|pinia|vue-i18n|@nuxt/|#app|#imports)',
  message: 'The library is presentational: texts, links and state come in as props.',
}
const NO_OCELOT = {
  regex: '^#src/ocelot|/ocelot(/|$)',
  message: 'Generic components must not depend on the ocelot entry point.',
}

export default [
  {
    ignores: [
      'dist/',
      'coverage/',
      'storybook-static/',
      '**/node_modules/',
      'examples/',
      'test-results/',
      'playwright-report/',
    ],
  },
  ...config,
  ...vue3,
  ...vitest,
  {
    // Playwright visual tests
    files: ['**/*.visual.spec.ts'],
    ...playwrightPlugin.configs['flat/recommended'],
  },
  // Storybook files
  // eslint-disable-next-line import-x/no-named-as-default-member -- flat config access pattern
  ...storybookPlugin.configs['flat/recommended'],
  {
    // Library components, both entry points. They are render functions (`h()`), so template-based
    // rules (vuejs-accessibility, vue/no-bare-strings-in-template) have nothing to inspect; the
    // accessibility checks live in the axe run of the visual tests. eslint-plugin-vue only sees a
    // component when `defineComponent` comes from `vue`; ours comes from `vue-demi`, so every
    // component carries a `// @vue/component` marker (enforced by `npm run verify`).
    files: ['src/**/*.vue'],
    rules: {
      'vue/require-prop-comment': ['error', { type: 'JSDoc' }],
      'vue/require-name-property': 'error',
      'vue/no-unused-emit-declarations': 'error',
      'vue/no-unused-properties': ['error', { groups: ['props'] }],
      'vue/require-default-prop': 'error',
      'vue/require-explicit-emits': 'error',
    },
  },
  {
    // i18n only through props (ARCHITECTURE.md decision #39, #11313): no English the app cannot
    // replace. A text a configuration needs warns through Vue's warn() instead of falling back.
    // Components and the render helpers beside them (`src/utils/closeButton.ts`); specs and
    // stories render fixture text.
    files: ['src/**/*.{ts,vue}'],
    ignores: TEST_AND_DOCS,
    rules: {
      'no-restricted-syntax': [
        'error',
        // A default of a text prop: a value, a constant (`default: CLOSE`), or a function
        // (`default: () => 'Close'`) returning one; `default: undefined` stays allowed
        {
          selector: `Property${TEXT_KEY} > ObjectExpression > Property[key.name='default'] > :matches(Literal[value=/\\S/], TemplateLiteral, Identifier:not([name='undefined']), MemberExpression).value`,
          message: NO_DEFAULT,
        },
        {
          selector: `Property${TEXT_KEY} > ObjectExpression > Property[key.name='default'] > :matches(ArrowFunctionExpression, FunctionExpression) :matches(Literal[value=/\\S/], TemplateLiteral)`,
          message: NO_DEFAULT,
        },
        // A child of h(): direct, in the children array, or one branch of `?:`, `||`, `&&`.
        // Never the tag (first argument); data objects are checked by their keys below.
        { selector: `${H} > ${TEXT}:not(:first-child)`, message: NO_RENDER_TEXT },
        { selector: `${H} > ArrayExpression > ${TEXT}`, message: NO_RENDER_TEXT },
        {
          selector: `${H} > :matches(ConditionalExpression, LogicalExpression):not(:first-child) > ${TEXT}`,
          message: NO_RENDER_TEXT,
        },
        {
          selector: `${H} > ArrayExpression > :matches(ConditionalExpression, LogicalExpression) > ${TEXT}`,
          message: NO_RENDER_TEXT,
        },
        // A text attribute or prop in h()'s data, also Vue 2's nested `attrs`/`props`/`domProps`;
        // structural values (`class`, `id`, `role`) stay allowed
        {
          selector: `${H} > ObjectExpression > Property${TEXT_ATTR} > ${TEXT}.value`,
          message: NO_RENDER_TEXT,
        },
        {
          selector: `${H} > ObjectExpression > Property[key.name=/^(attrs|props|domProps)$/] > ObjectExpression > Property${TEXT_ATTR} > ${TEXT}.value`,
          message: NO_RENDER_TEXT,
        },
      ],
    },
  },
  {
    // What ships: no app binding (ARCHITECTURE.md §6.1) and Vue only through vue-demi (§7).
    // Stories, specs and test helpers run on Vue 3 alone and may import `vue`.
    files: ['src/**/*.{ts,vue}'],
    ignores: TEST_AND_DOCS,
    rules: { 'no-restricted-imports': ['error', { paths: [VUE_DEMI_ONLY], patterns: [NO_APP] }] },
  },
  {
    // Dependency direction: the ocelot entry point builds on the generic components, never the
    // other way round, not even in a story. `src/index.ts` is the one place that re-exports both.
    files: ['src/components/**/*.{ts,vue}', 'src/utils/**/*.ts', 'src/plugin.ts'],
    ignores: TEST_AND_DOCS,
    rules: {
      'no-restricted-imports': ['error', { paths: [VUE_DEMI_ONLY], patterns: [NO_APP, NO_OCELOT] }],
    },
  },
  {
    files: ['src/components/**/*.stories.ts', 'src/components/**/*.spec.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [NO_OCELOT] }] },
  },
  {
    // Allow .svg?icon imports (custom Vite plugin)
    files: ['src/**/icons/index.ts'],
    rules: {
      'n/file-extension-in-import': 'off',
    },
  },
  {
    // Specs assert on globals that were replaced by mocks (`window.requestAnimationFrame`
    // and friends). Referencing them is the point of the assertion, not an accidental
    // unbinding, so the rule is noise here — it fires on every `expect(obj.method)`.
    files: ['**/*.spec.ts'],
    rules: {
      '@typescript-eslint/unbound-method': 'off',
    },
  },
  ...css,
  {
    // Extend CSS config with Tailwind v4 syntax support
    files: ['**/*.css'],
    languageOptions: {
      customSyntax: tailwind4,
    },
  },
  {
    // NAMING LOCK: test files are `*.spec.*` across the whole repo. Both suffixes used to be picked
    // up (and jest's testMatch still accepts either — DELIBERATELY, so a mis-named file fails loudly
    // here instead of being silently skipped), which is how the webapp's auth store once carried TWO
    // half-overlapping suites — an auth.test.js beside auth.spec.js, since merged into the latter.
    // Wrong suffix = lint error now.
    files: ['**/*.test.{js,jsx,mjs,cjs,ts,tsx,mts,cts,vue}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Program',
          message: 'Rename this file to *.spec.* — test files use the .spec suffix in this repo.',
        },
      ],
    },
  },
]
