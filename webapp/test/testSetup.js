// Global mock for matchMedia (used by touchDevice mixin, drag detection, etc.)
import Vue from 'vue'
import { config, createLocalVue } from '@vue/test-utils'
import Vuex from 'vuex'
import VTooltip from 'v-tooltip'
import { options as tooltipOptions } from '~/plugins/v-tooltip'
import { vOsTooltip } from '@ocelot-social/ui'
import Filters from '~/plugins/vue-filters'
import InfiniteLoading from '~/plugins/vue-infinite-loading'
import Directives from '~/plugins/vue-directives'
import BackendError from '~/plugins/backend-error'
import VueObserveVisibility from '~/plugins/vue-observe-visibility'
import PermissionGate from '~/components/_new/generic/PermissionGate/PermissionGate.vue'
// Before createLocalVue below, which copies the global mixins it finds.
import './knownTranslationKeys'

// jsdom-only harness bits. A spec may opt into the plain `node` environment via the
// `@jest-environment node` docblock — utils/themeTokens.spec.js does, because the SSR branch it
// asserts only exists while there is no global `document` (jsdom 26 no longer lets a test delete
// it). Reaching for `window` unconditionally would crash the setup for those files.
if (typeof window !== 'undefined') {
  window.matchMedia =
    window.matchMedia ||
    jest.fn().mockImplementation((query) => ({
      matches: query === '(pointer: fine)' || query === '(min-width: 640px)',
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    }))
  require('intersection-observer')
}

// Fail tests on Vue warnings
Vue.config.warnHandler = (msg, vm, trace) => {
  throw new Error(`[Vue warn]: ${msg}${trace}`)
}

// Fail tests on console.error (catches Vuex errors like "unknown action type")
// eslint-disable-next-line no-console
const originalConsoleError = console.error
// eslint-disable-next-line no-console
console.error = (...args) => {
  originalConsoleError.apply(console, args)
  throw new Error(`console.error was called: ${args.join(' ')}`)
}

// Default $policy injection for components that read the network policy via the
// $policy plugin (e.g. categoriesActive in getCategoriesMixin). Returns false for
// every key; tests that need a specific value override it per-mount with
// `mocks: { $policy: { get: () => true } }`.
config.mocks.$policy = { get: () => false }

// Default $env injection (Nuxt's runtime env, e.g. MAPBOX_TOKEN) so components
// that read it (LocationPickerMap, map.vue) don't crash when mounted incidentally
// by unrelated specs. Empty token keeps the map-disabled/"alert" branch active;
// tests that exercise the map itself override with `mocks: { $env: { MAPBOX_TOKEN: '...' } }`.
// Also mirrored on the prototype (see $can below) since config.mocks is not merged
// when a spec passes its own `mocks` option.
const defaultEnv = { MAPBOX_TOKEN: '' }
config.mocks.$env = defaultEnv
Vue.prototype.$env = defaultEnv

// Mirror the $can inject (plugins/permissions.js) on the prototype so every component
// has it (config.mocks is not merged when a spec passes its own `mocks`). Granted by
// default so existing tests behave as before; denied/gray-out tests override per-mount
// with `mocks: { $can: () => false }` or `(p) => allowed.includes(p)`.
Vue.prototype.$can = () => true

// Mirror the $backendError / $toastBackendError injects (plugins/backend-error.js) on the prototype, for the same reason.
// The real one: with no $i18n.keyExists in a spec's mocks it shows the error's own message, which
// is what those specs assert.
BackendError()

global.localVue = createLocalVue()

global.localVue.use(Vuex)
global.localVue.use(VTooltip, tooltipOptions)
global.localVue.directive('os-tooltip', vOsTooltip)
global.localVue.use(Filters)
global.localVue.use(Directives)
global.localVue.use(InfiniteLoading)
global.localVue.use(VueObserveVisibility)

// Register the permission primitive globally (registered via plugins/permissions.js
// in the app; here for components that use it in templates).
Vue.component('PermissionGate', PermissionGate)

// Register router-link stub globally (OsMenu/OsMenuItem render it via h())
Vue.component('router-link', {
  name: 'RouterLink',
  props: { to: { type: [String, Object], default: '' }, exact: { type: Boolean, default: false } },
  render(h) {
    // Resolve href: string path or { name, params } object
    let href = ''
    const to = this.to
    if (typeof to === 'string') {
      href = to
    } else if (to) {
      href = to.path || `/${to.name || ''}`
    }
    return h('a', { attrs: { href, to: href }, class: this.$attrs.class }, this.$slots.default)
  },
})
