import config, { css, vue3, vitest } from 'eslint-config-it4c'
import jsdocPlugin from 'eslint-plugin-jsdoc'
import playwrightPlugin from 'eslint-plugin-playwright'
import storybookPlugin from 'eslint-plugin-storybook'
import vuejsAccessibilityPlugin from 'eslint-plugin-vuejs-accessibility'
import { tailwind4 } from 'tailwind-csstree'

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
    // Vue components - accessibility and JSDoc
    files: ['src/components/**/*.vue'],
    plugins: {
      jsdoc: jsdocPlugin,
      'vuejs-accessibility': vuejsAccessibilityPlugin,
    },
    rules: {
      // Require JSDoc comments on Props interface properties
      'jsdoc/require-jsdoc': [
        'error',
        {
          contexts: ['TSPropertySignature'],
          require: {
            ClassDeclaration: false,
            ClassExpression: false,
            ArrowFunctionExpression: false,
            FunctionDeclaration: false,
            FunctionExpression: false,
            MethodDefinition: false,
          },
        },
      ],
      // Accessibility rules
      ...vuejsAccessibilityPlugin.configs.recommended.rules,
    },
  },
  {
    files: ['**/*.{ts,tsx,mts,cts,vue}'],
    rules: {
      // TODO: eslint-config-it4c 0.16 enables this (via stylistic-type-checked) next to
      // no-non-null-assertion. It rewrites `x as T` into `x!`, which the other rule forbids, so
      // the two cannot both hold. Remove once the shared config turns it off.
      '@typescript-eslint/non-nullable-type-assertion-style': 'off',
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
