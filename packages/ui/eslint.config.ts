import config, { css, vue3, vitest } from 'eslint-config-it4c'
import betterTailwind from 'eslint-plugin-better-tailwindcss'
import { MatcherType, SelectorKind } from 'eslint-plugin-better-tailwindcss/types'
import playwrightPlugin from 'eslint-plugin-playwright'
import storybookPlugin from 'eslint-plugin-storybook'
import { tailwind4 } from 'tailwind-csstree'

import noLibraryText from './scripts/no-library-text'

const TEST_AND_DOCS = ['src/**/*.spec.ts', 'src/**/*.stories.ts', 'src/test/**']
const VUE_DEMI_ONLY = {
  name: 'vue',
  message: 'Import from vue-demi: the library also runs on Vue 2.7.',
}
// Tailwind's colour palette; the library takes its colours from tokens only
const PALETTE =
  'red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone|taupe|mauve|mist|olive'

// the content of a bracket group, nested brackets up to two levels deep (`[&[data-x="[a]"]]`,
// `grid-cols-[[first]_20px_[last]]`); a regex cannot balance brackets of any depth
const BRACKET_CONTENT = String.raw`(?:[^\[\]]|\[(?:[^\[\]]|\[[^\[\]]*\])*\])*`
// variant prefixes as whole segments, each ending in a top-level `:`, bracket groups taken whole
// (`[&[data-x]]:`), so a check on the utility is not fooled by a `-[` or `:` inside a variant
const VARIANTS = String.raw`(?:(?:[^:\[\]]|\[${BRACKET_CONTENT}\])*:)*`
// arbitrary values the library allows: a token, alone or in an expression (`bg-[var(--x)]`,
// `z-[calc(var(--z-index-modal)-1)]`), and `em` sizes that grow with the text (`h-[1.2em]`)
const ARBITRARY_VALUES = [
  String.raw`${BRACKET_CONTENT}var\(${BRACKET_CONTENT}`,
  String.raw`-?[\d.]+em`,
]
// arbitrary values without a scale equivalent, each with its reason
const ARBITRARY_CLASSES = [
  // the overlays size to the viewport: OsModal's width and content height, OsDrawer's cap
  String.raw`w-\[90vw\]`,
  String.raw`max-h-\[50vh\]`,
  String.raw`max-w-\[85vw\]`,
  // the tooltip keeps clear of the screen's edges (EDGE_PADDING) and stays visible on a phone
  String.raw`max-w-\[calc\(100vw-10px\)\]`,
  String.raw`max-h-\[73\.5vh\]`,
  // tooltip and popover fade in and out, visibility with them, at CSS's default `ease`
  String.raw`transition-\[opacity,visibility\]`,
  String.raw`ease-\[ease\]`,
  // a button takes the text's font (buttons do not inherit it), but not by the `font` shorthand,
  // which would reset a weight set beside it: family and line height one by one
  String.raw`font-\[inherit\]`,
  String.raw`leading-\[inherit\]`,
]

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
    // What ships in dist: no `??=`, `||=`, `&&=`. The webapp's Babel leaves them as they are, and
    // Nuxt 2's webpack cannot read them, so its build fails (#11768).
    files: ['src/**/*.ts', 'src/**/*.vue'],
    ignores: ['**/*.spec.ts', '**/*.stories.ts'],
    rules: { 'logical-assignment-operators': ['error', 'never'] },
  },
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
      // `model` makes Vue 2's v-model use the prop and event of Vue 3's, and nothing else
      'vue/no-deprecated-model-definition': ['error', { allowVue3Compat: true }],
    },
  },
  {
    // i18n only through props (ARCHITECTURE.md decision #39, #11313): no English the app cannot
    // replace. A text a configuration needs warns through Vue's warn() instead of falling back.
    // Components and the render helpers beside them (`src/utils/closeButton.ts`); specs and
    // stories render fixture text.
    files: ['src/**/*.{ts,vue}'],
    ignores: TEST_AND_DOCS,
    plugins: { ui: { rules: { 'no-library-text': noLibraryText } } },
    rules: { 'ui/no-library-text': 'error' },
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
    // Tailwind classes in shipped code (cva, cn, class strings): the fixed scale of ARCHITECTURE.md §5.
    files: ['src/**/*.{ts,vue}'],
    ignores: TEST_AND_DOCS,
    plugins: { 'better-tailwindcss': betterTailwind },
    settings: {
      'better-tailwindcss': {
        entryPoint: 'src/styles/index.css',
        rootFontSize: 16,
        selectors: {
          extends: [
            // render functions: h('div', { class: '…' }), h('div', elementData({ class: '…' }))
            // the key matcher covers Vue's object form, alone or in an array: { class: { 'w-9': on } }
            {
              kind: SelectorKind.Callee,
              name: '^(h|elementData)$',
              match: [
                { type: MatcherType.ObjectValue, path: '(^|\\.)class$' },
                {
                  type: MatcherType.ObjectKey,
                  path: '(^|\\.)class(\\[\\d+\\])?(\\[".*"\\]|\\.\\w+)$',
                },
              ],
            },
            // class constants: SLOT_BASE, CIRCLE_WIDTHS, groupClass, …
            {
              kind: SelectorKind.Variable,
              name: '^([A-Z][A-Z\\d]*_)*(BASE|CLASS|WIDTHS|PLAIN|FRAMED|LEGEND|HIGHLIGHT)$|.*[cC]lass(es)?',
              match: [{ type: MatcherType.String }, { type: MatcherType.ObjectValue }],
            },
            // props objects built before h(): overlayProps = { class: '…' }
            {
              kind: SelectorKind.Variable,
              name: '.*Props',
              match: [
                { type: MatcherType.ObjectValue, path: '(^|\\.)class$' },
                {
                  type: MatcherType.ObjectKey,
                  path: '(^|\\.)class(\\[\\d+\\])?(\\[".*"\\]|\\.\\w+)$',
                },
              ],
            },
          ],
        },
      },
    },
    rules: {
      // `h-[36px]` → `h-9`: an arbitrary value that the scale has is written as the scale
      // `bg-[var(--x)]` stays as written: docs and the literal-colour check read `var(`
      'better-tailwindcss/enforce-canonical-classes': ['error', { ignore: ['\\[var\\('] }],
      'better-tailwindcss/no-conflicting-classes': 'error',
      'better-tailwindcss/no-duplicate-classes': 'error',
      'better-tailwindcss/no-deprecated-classes': 'error',
      'better-tailwindcss/no-restricted-classes': [
        'error',
        {
          restrict: [
            {
              pattern: '^(.*:)?dark:.*$',
              message: 'No `dark:` variants: the theme lives in the tokens, use `var(--…)`',
            },
            {
              pattern: `^(.*:)?-?[a-z-]+-(${PALETTE})-\\d+(\\/.*)?$`,
              message: 'No Tailwind palette colours: use a token, `bg-[var(--color-…)]`',
            },
            {
              // `focus:` as a variant only, so a `focus:` inside `[&[data-state='x:focus:y']]` is left alone
              pattern: `^(${VARIANTS})focus:(.*)$`,
              fix: '$1focus-visible:$2',
              message:
                'Use `focus-visible:`: the focus ring is for keyboard users, a mouse click shows none',
            },
            {
              pattern: `^${VARIANTS}!?(?!(?:${ARBITRARY_CLASSES.join('|')})!?$)-?[a-z][a-z\\d-]*-\\[(?!(?:${ARBITRARY_VALUES.join('|')})\\])${BRACKET_CONTENT}\\](?:/\\S*)?!?$`,
              message:
                'Arbitrary values only for `var()` and `em` sizes: use the scale, or list the class with its reason in ARBITRARY_CLASSES',
            },
          ],
        },
      ],
    },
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
