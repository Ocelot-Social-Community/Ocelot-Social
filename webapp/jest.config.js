const path = require('path')

module.exports = {
  verbose: true,
  collectCoverageFrom: [
    '**/*.{js,vue}',
    '!**/?(*.)+(spec|test|story).js?(x)',
    '!**/node_modules/**',
    '!**/.nuxt/**',
    '!**/storybook/**',
    '!**/storybook-static/**',
    '!**/coverage/**',
    '!**/config/**',
    '!**/maintenance/**',
    '!**/plugins/**',
    '!**/.eslintrc.js',
    '!**/.prettierrc.js',
    '!**/nuxt.config.js',
    // Tooling / build-time patch scripts — not shipped app code.
    '!**/jest.config.js',
    '!**/playwright.config.js',
    '!scripts/**',
    // Webpack alias targets (e.g. branding-server-stub.js) — build-time stubs, never run as app code.
    '!**/webpack/**',
  ],
  coverageThreshold: {
    global: {
      lines: 95,
    },
  },
  coverageProvider: 'v8',
  // IMPORTANT: vueDemiSetup must be FIRST to ensure vue-demi is loaded from webapp's node_modules
  setupFiles: [
    '<rootDir>/test/vueDemiSetup.js',
    '<rootDir>/test/registerContext.js',
    '<rootDir>/test/testSetup.js',
  ],
  transform: {
    // @faker-js/faker is ESM-only since v10 (its `exports` map lost the `require` condition), so
    // Jest — which runs CommonJS here — has to transpile it. Listing it in transformIgnorePatterns
    // is not enough: `.babelrc` is a file-relative config and Babel does not apply it to files in
    // node_modules, so the package would be run through Babel WITHOUT any preset and keep its
    // `import` statements. Hence an explicit, self-contained Babel config for it. This entry must
    // stay ABOVE the generic '^.+\\.js$' pattern — Jest uses the first matching one.
    'node_modules[\\\\/]@faker-js[\\\\/]faker[\\\\/].+\\.js$': [
      'babel-jest',
      {
        configFile: false,
        babelrc: false,
        presets: [['@babel/preset-env', { targets: { node: 'current' } }]],
      },
    ],
    '.*\\.(vue)$': '@vue/vue2-jest',
    '^.+\\.js$': 'babel-jest',
    '^.+\\.mjs$': 'babel-jest',
  },
  // Transform ESM packages that Jest can't handle natively
  // Note: @ocelot-social/ui is NOT in the exception list because we load from dist/index.cjs
  // which is already CommonJS and doesn't need transformation
  transformIgnorePatterns: [
    'node_modules/(?!(vue-demi|@faker-js/faker)/)',
    '<rootDir>/../packages/ui/',
  ],
  testMatch: ['**/?(*.)+(spec|test).js?(x)'],
  testPathIgnorePatterns: ['/node_modules/', '\\.visual\\.spec\\.js$'],
  modulePathIgnorePatterns: ['<rootDir>/dist/'],
  moduleNameMapper: {
    // IMPORTANT: vue-demi must be mapped BEFORE @ocelot-social/ui
    // This ensures that when the UI library's dist/index.cjs calls require("vue-demi"),
    // it gets webapp's Vue 2.7-configured vue-demi instead of UI library's Vue 3 one
    '^vue-demi$': path.resolve(__dirname, 'node_modules/vue-demi/lib/index.cjs'),
    // UI library - use mock that loads dist with correct vue-demi
    '^@ocelot-social/ui$': '<rootDir>/test/__mocks__/@ocelot-social/ui.js',
    '^@ocelot-social/ui/ocelot$': '<rootDir>/test/__mocks__/@ocelot-social/ui/ocelot.js',
    '^@ocelot-social/ui/style.css$': 'identity-obj-proxy',
    // Floating UI, which the UI library places its popovers with: nothing to place in jsdom
    '^@floating-ui/dom$': '<rootDir>/test/__mocks__/@floating-ui/dom.js',
    // Icon registry - mock to avoid require.context in Jest
    '^~/utils/iconRegistry$': '<rootDir>/test/__mocks__/iconRegistry.js',
    // Other mappings
    '\\.(svg)$': '<rootDir>/test/fileMock.js',
    '\\.(scss|css|less)$': 'identity-obj-proxy',
    '@mapbox/mapbox-gl-geocoder': 'identity-obj-proxy',
    '^mapbox-gl$': '<rootDir>/test/__mocks__/mapbox-gl.js',
    'vue2-datepicker/locale/undefined': 'vue2-datepicker/locale/en',
    '^@/(.*)$': '<rootDir>/src/$1',
    '^~/(.*)$': '<rootDir>/$1',
  },
  moduleFileExtensions: ['js', 'mjs', 'json', 'vue'],
  testEnvironment: 'jest-environment-jsdom',
  snapshotSerializers: ['jest-serializer-vue'],
}
