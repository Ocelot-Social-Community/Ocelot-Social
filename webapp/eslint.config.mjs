// Flat config (ESLint 10). Replaces .eslintrc.js + .eslintignore, which the eslintrc format's removal
// in ESLint 10 made unusable. The rule set is deliberately the same one the eslintrc had:
//
//   standard + plugin:vue/essential + plugin:prettier/recommended
//
// minus `eslint-config-standard`, whose entire chain (eslint-config-standard, eslint-plugin-standard,
// eslint-plugin-node, eslint-plugin-import, babel-eslint) never gained flat-config/ESLint 9+ support.
// What standard actually contributed beyond Prettier's formatting is covered by `js.configs.recommended`
// here; the `import/*` and `global-require` rules it is often assumed to bring were NOT enabled by it
// (verified with --report-unused-disable-directives: every `eslint-disable` for them was already dead),
// so no rule coverage is lost by dropping those plugins.
//
// The rest of the repo (backend, maintenance, packages/*) lints with `eslint-config-it4c`. The webapp
// cannot adopt it yet: its `vue2` module runs the typescript-eslint `strict` set over `.vue` files,
// which this 208-component plain-JS Vue 2 app would answer with a flood of findings. Converging is a
// separate piece of work — best done with the Vue 3 migration.
import js from '@eslint/js'
import pluginJest from 'eslint-plugin-jest'
import prettierRecommended from 'eslint-plugin-prettier/recommended'
import pluginVue from 'eslint-plugin-vue'
// The subpath, not the package root: the root loads every module, and its GraphQL plugin needs a
// newer `graphql` than the webapp's 14.
import vueI18n from 'eslint-config-it4c/modules/vue-i18n'
import globals from 'globals'
import { builtinRules } from 'eslint/use-at-your-own-risk'
import unsavedChangesGuards from './eslint/unsavedChangesGuards.js'

// ESLint's own rules under names of their own, for the logout restrictions below: a rule's options
// do not add up across config objects, the last one for a file replaces the others, and the plain
// names are taken by other restrictions here. One copy per restriction, so each keeps its own
// exceptions.
const logoutRules = {
  rules: {
    'no-logging-out-here': builtinRules.get('no-restricted-syntax'),
    'no-skipping-questions': builtinRules.get('no-restricted-syntax'),
    'no-skipping-questions-import': builtinRules.get('no-restricted-imports'),
  },
}

// Selectors for leaving the page (see the block that uses them below). A property in either
// spelling, `.name` and `['name']`; `path` leads from the selected node to the member expression.
const property = (path, name) => [
  `[${path}computed=false][${path}property.name=${name}]`,
  `[${path}computed=true][${path}property.value=${name}]`,
]
// The page's own `location`: the bare global, or on window, document, globalThis or self — or on
// `top` and `parent`, bare or on one of those, which are the page itself when it is not framed.
const pageLocation = (path) => [
  `[${path}type='Identifier'][${path}name='location']`,
  ...property(path, "'location'").flatMap((alternative) => [
    `${alternative}[${path}object.name=/^(window|document|globalThis|self|top|parent)$/]`,
    `${alternative}[${path}object.type='MemberExpression'][${path}object.object.name=/^(window|globalThis|self)$/][${path}object.property.name=/^(top|parent)$/]`,
  ]),
]
const both = (first, second) => first.flatMap((a) => second.map((b) => a + b))
const anyOf = (alternatives) => `:matches(${alternatives.join(', ')})`

const RELOAD_MESSAGE =
  'Reload with `requestReload` (utils/reloadGuard.js): it waits for a running video call and unsaved changes.'
// Reloading or leaving the page, or opening another.
const leavingThePage = [
  {
    selector: `MemberExpression${anyOf(
      both(property('', '/^(reload|assign|replace)$/'), pageLocation('object.')),
    )}`,
    message:
      'Would end a running video call. Reload with `requestReload` (utils/reloadGuard.js), leave with `leaveFor` (utils/externalLinks.js).',
  },
  {
    selector: `AssignmentExpression${anyOf([
      ...pageLocation('left.'),
      ...both(property('left.', "'href'"), pageLocation('left.object.')),
    ])}`,
    message:
      'Would end a running video call. Leave with `leaveFor` or open with `openInNewTab` (utils/externalLinks.js).',
  },
  {
    selector: `CallExpression[callee.object.name=/^(window|globalThis|self)$/]${anyOf(
      property('callee.', "'open'"),
    )}`,
    message: 'Open a page with `openInNewTab` (utils/externalLinks.js).',
  },
]
// utils/reloadPage.js loaded as a dynamic import or with require(), which no-restricted-imports
// (static imports only) does not see.
const RELOAD_PAGE_PATH = '/(^|\\/)reloadPage(\\.js)?$/'
const loadingReloadPage = [
  { selector: `ImportExpression[source.value=${RELOAD_PAGE_PATH}]`, message: RELOAD_MESSAGE },
  {
    selector: `CallExpression[callee.name='require'][arguments.0.value=${RELOAD_PAGE_PATH}]`,
    message: RELOAD_MESSAGE,
  },
]

export default [
  {
    // Former .eslintignore. `coverage/` is new here: it holds generated report scripts that only
    // exist after a local `npm test`, so linting them fails on the developer's machine and nowhere else.
    ignores: [
      'node_modules/',
      'dist/',
      '.nuxt/',
      'coverage/',
      'storybook-static/',
      'test-results/',
      'playwright-report/',
      '**/*.min.js',
      'static/sw.js',
    ],
  },
  js.configs.recommended,
  ...pluginVue.configs['flat/vue2-essential'],
  // Must stay after the vue configs: it switches off the formatting rules they re-enable.
  prettierRecommended,
  {
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      // The options `eslint-config-standard` used to set. Without them the ESLint 9 defaults apply,
      // which report every unused `catch (err)` binding and every unused function parameter — 124
      // findings in this codebase, none of them a change in the code's quality.
      'no-unused-vars': [
        'error',
        { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true, vars: 'all' },
      ],
      'no-console': ['error'],
      'no-debugger': process.env.NODE_ENV === 'production' ? 'error' : 'off',
      'vue/component-name-in-template-casing': ['error', 'kebab-case'],
      // deactivate Vue3 rules for now, project will be migrated to Vue3
      'vue/multi-word-component-names': 0,
      'vue/no-mutating-props': 0,
      'vue/no-v-text-v-html-on-component': 0,
      'prettier/prettier': [
        'error',
        {
          htmlWhitespaceSensitivity: 'ignore',
        },
      ],
    },
  },
  // A running video call lives in this tab and ends with the page (#10354, #10478, #11263). So the
  // page is reloaded or left only through the helpers that take care of the call:
  // - utils/reloadGuard.js `requestReload` waits for the call (and unsaved changes) to end;
  //   utils/reloadPage.js is its seam and nobody else's.
  // - utils/externalLinks.js `openInNewTab` / `leaveFor` open a page or leave for it.
  // The page's own `location` only — on window, document, globalThis or self, or the bare global:
  // a data field named `location` (`this.location = …`) is no navigation.
  // Two lists, so that each helper is spared only its own: a file's later block replaces the
  // options of an earlier one for no-restricted-syntax, it does not add to them.
  {
    files: ['**/*.js', '**/*.vue'],
    ignores: ['**/*spec.js', 'test/**', '**/__mocks__/**'],
    rules: { 'no-restricted-syntax': ['error', ...leavingThePage, ...loadingReloadPage] },
  },
  {
    // The helpers that leave or reload: they may, but load the reload primitive no other way.
    files: ['utils/reloadPage.js', 'utils/externalLinks.js'],
    rules: { 'no-restricted-syntax': ['error', ...loadingReloadPage] },
  },
  {
    // The one allowed to load the reload primitive: it may not leave the page by itself.
    files: ['utils/reloadGuard.js'],
    rules: { 'no-restricted-syntax': ['error', ...leavingThePage] },
  },
  {
    files: ['**/*.js', '**/*.vue'],
    ignores: ['**/*spec.js', 'test/**', '**/__mocks__/**', 'utils/reloadGuard.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              // Every spelling of the path: aliased, relative, with or without the extension.
              group: ['**/reloadPage', '**/reloadPage.js'],
              message: RELOAD_MESSAGE,
            },
          ],
        },
      ],
    },
  },
  {
    // Logging out asks first whether a running video call may end and unsaved changes may be lost
    // (components/LogoutGuard/LogoutGuard.vue). It does so on the way to the logout page, so:
    // - logging out happens on that page only — anywhere else, navigate to it;
    files: ['**/*.js', '**/*.vue'],
    ignores: ['**/*spec.js', 'test/**', '**/__mocks__/**', 'pages/logout.vue'],
    plugins: { logout: logoutRules },
    rules: {
      'logout/no-logging-out-here': [
        'error',
        {
          selector:
            "CallExpression[callee.property.name='dispatch'][arguments.0.value='auth/logout']",
          message:
            "Log out by navigating to `{ name: 'logout' }`: it asks before a call ends or changes are lost.",
        },
      ],
    },
  },
  {
    // - `leaveConfirmed`, which lets a navigation through without any question, is set only where
    //   the questions were answered or nothing is left to keep.
    files: ['**/*.js', '**/*.vue'],
    ignores: [
      '**/*spec.js',
      'test/**',
      '**/__mocks__/**',
      'components/LogoutGuard/LogoutGuard.vue',
      'components/DeleteData/DeleteData.vue',
    ],
    plugins: { logout: logoutRules },
    rules: {
      'logout/no-skipping-questions': [
        'error',
        {
          selector: "Property[key.name='leaveConfirmed'], Property[key.value='leaveConfirmed']",
          message:
            'Skips every question before leaving (unsaved changes, a running call). Only where they were answered or nothing is left to keep.',
        },
      ],
      'logout/no-skipping-questions-import': [
        'error',
        {
          patterns: [
            {
              // Every spelling of the path: aliased, relative, with or without the extension.
              group: ['**/confirmLeaveIfUnsavedChanges', '**/confirmLeaveIfUnsavedChanges.js'],
              importNames: ['LEAVE_CONFIRMED'],
              message:
                'Skips every question before leaving (unsaved changes, a running call). Only where they were answered or nothing is left to keep.',
            },
          ],
        },
      ],
    },
  },
  {
    // Rules of this project's own (eslint/).
    files: ['**/*.vue'],
    plugins: { ocelot: { rules: { 'unsaved-changes-guards': unsavedChangesGuards } } },
    rules: { 'ocelot/unsaved-changes-guards': 'error' },
  },
  {
    // Jest globals. The eslintrc set `env: { jest: true }` for every file; scoped here to the files
    // that actually run under Jest — a stray `jest.fn()` in app code is then an undefined variable.
    // `*spec.js` rather than `*.spec.js`: components/DateTime/spec.js is named without a prefix, and
    // jest's testMatch picks it up all the same.
    files: ['**/*spec.js', 'test/**/*.js', '**/__mocks__/**/*.js'],
    plugins: { jest: pluginJest },
    languageOptions: { globals: pluginJest.environments.globals.globals },
  },
  {
    // The eslintrc registered eslint-plugin-jest but enabled none of its rules. Its recommended set
    // costs seven fixes and catches things no other rule does — an `expect()` with no matcher asserts
    // nothing at all, and it sat in three tests here. `no-commented-out-tests` stays at its default
    // `warn`: the 21 hits are disabled tests that each need a decision (revive or delete), which is
    // not this migration's job.
    files: ['**/*spec.js'],
    ...pluginJest.configs['flat/recommended'],
  },
  {
    // NAMING LOCK: test files are `*.spec.*` across the whole repo. Both suffixes used to be picked
    // up (and jest.config.js testMatch still accepts either — DELIBERATELY, so a mis-named file
    // fails loudly here instead of being silently skipped), which is how the auth store once
    // carried TWO half-overlapping suites — an auth.test.js beside auth.spec.js, since merged.
    files: ['**/*.test.js', '**/*.test.jsx', '**/*.test.vue'],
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
  // Translation keys (#10386): the code asks only for keys en.json defines, every locale has the
  // same keys, no key outlives its last use, and the keys are sorted (`--fix` sorts). Only this
  // module of eslint-config-it4c: see the top of the file for why the rest does not fit yet.
  ...vueI18n,
  {
    files: ['locales/*.json'],
    rules: {
      '@intlify/vue-i18n/no-unused-keys': [
        'error',
        {
          extensions: ['.js', '.vue'],
          // Keys the code builds at runtime, which no lint can see used. Each pattern is the shape
          // the code builds, not a whole namespace, so the rest of a namespace stays checked.
          ignores: [
            // the backend's codes and catalogs; backend/src/graphql/webappTranslations.spec.ts
            // checks these against their source
            '/^backendErrors\\./',
            '/^admin\\.roles\\.perm\\./',
            '/^group\\.rights\\.perm\\./',
            '/^admin\\.config\\.category\\./',
            // read on the server, from the locale file itself (utils/noscriptBanner.js)
            '/^noscript\\.message$/',
            // data the brand or the database decides (categories, policies, dashboard counters)
            '/^contribution\\.category\\.(name|description)\\./',
            '/^admin\\.policy\\.(keys|descriptions)\\./',
            '/^admin\\.config\\.state\\./',
            '/^admin\\.dashboard\\./',
            '/^admin\\.branding\\.composition\\.bucket\\./',
            // the dock registry (components/Dock/modules.js) names each module's flag label
            '/^dock\\.[^.]+\\.flag$/',
            // enums: one key per value
            // the fixed network roles (utils/networkRoles.js), looked up by role name
            '/^networkRoles\\.(owner|user)$/',
            '/^notifications\\.reason\\./',
            '/^report\\.reason\\.category\\.options\\./',
            '/^settings\\.notifications\\./',
            '/^settings\\.security\\.change-password\\.passwordStrength\\d$/',
            '/^group\\.(actionRadii|templateDescriptions|typeDescriptions|types|typesOptions)\\./',
            '/^group\\.admission\\.[^.]+\\.(title|description)$/',
            '/^group\\.rights\\.simple(Groups)?\\./',
            '/^group\\.roles\\./',
            '/^permissions\\.sections\\./',
            '/^profile\\.(groups|network)\\./',
            '/^map\\.legend\\.(event|group|theUser|user)$/',
            '/^videoCall\\.(errors|deviceIssue|prejoin\\.permission|deviceSettings\\.quality|participants\\.muteSkip)\\./',
            // one key per resource type (ContentMenu, ReportModal, ReportList)
            '/^(report|disable|release)\\.[^.]+\\.(title|message)$/',
            '/^(disable|release)\\.(submit|success|cancel)$/',
            '/^moderation\\.reports\\.decideModal\\.(Post|Comment|User)\\./',
            // Keys handed over as data and translated elsewhere: the ConfirmModal's titleIdent,
            // messageIdent and textIdent, the registration slider's steps, the error page's `key`,
            // the internal pages' idents, form validators. The lint sees only `$t('…')` calls.
            '/^actions\\.unsavedChanges\\./',
            '/^(admin|settings)\\.api-keys\\.revoke/',
            '/^settings\\.api-keys\\.secret\\.leave\\./',
            '/^admin\\.groupRoles\\.saved$/',
            '/^admin\\.roles\\.selfLockout\\./',
            '/^admin\\.roles\\.grantRoleManage\\./',
            '/^admin\\.users\\.delete\\.(message|submit)$/',
            '/^components\\.registration\\.[^.]+\\.(title|buttonTitle)/',
            '/^delete\\.((comment|contribution)\\.(title|message)|cancel|submit)$/',
            '/^error-pages\\./',
            '/^group\\.(invite-links|members)$/',
            '/^group\\.leaveModal\\./',
            '/^group\\.rights\\.(confirmApplyTemplate|confirmApplyTemplateDiscards|mootChat|mootJoin|mootLeave)$/',
            '/^group\\.rights\\.roleManageWarning\\./',
            '/^invite-codes\\.delete-modal\\./',
            '/^moderation\\.reports\\.decideModal\\.(cancel|submit)$/',
            '/^report\\.reason\\.category\\.invalid$/',
            '/^settings\\.security\\.change-password\\.message-new-password-/',
            '/^settings\\.social-media\\.delete-modal\\./',
            '/^settings\\.validation\\.slug\\./',
            '/^site\\.(code-of-conduct|donate|faq|imprint|made|support)$/',
            '/^videoCall\\.logout\\./',
          ],
        },
      ],
    },
  },
]
