import Vue from 'vue'
import Vuex from 'vuex'
import { action } from '@storybook/addon-actions'
import { setBranding } from '@ocelot-social/branding'
import locales from '~/locales/index.js'
import '../assets/css/resets.css'

Vue.use(Vuex)
Vue.component('nuxt-link', {
  props: ['to'],
  methods: {
    log() {
      action('link clicked')(this.to)
    },
  },
  template: '<a href="#" @click.prevent="log()"><slot>NuxtLink</slot></a>',
})
Vue.component('client-only', {
  render() {
    return this.$slots.default
  },
})
Vue.component('v-popover', {
  template: '<div><slot>Popover Content</slot></div>',
})

// Globally register base components
const componentFiles = require.context('../components/_new/generic', true, /Base[a-zA-Z]+\.vue/)

componentFiles.keys().forEach((fileName) => {
  const component = componentFiles(fileName)
  const componentConfig = component.default || component
  const componentName = component.name || fileName.replace(/^.+\//, '').replace('.vue', '')

  Vue.component(componentName, componentConfig)
})

// Setup design token addon — the tokens live in plain CSS custom properties now.
//
// Deliberately just the token file, not everything under assets/css/. The addon groups what it reads
// by `@tokens` annotations, and root-tokens.css is the only file carrying them; main.css, resets.css,
// tooltip.css and friends are component rules and would arrive as ungrouped noise in the token tab.
// The dot is escaped, unlike the `/.\.css$/` this replaces, where it matched any character.
const cssReq = require.context('!!raw-loader!~/assets/css', false, /^\.\/root-tokens\.css$/)
const cssTokenFiles = cssReq
  .keys()
  .map((filename) => ({ filename, content: cssReq(filename).default }))

// Light or dark, chosen in the toolbar for every story, and in the address for a test
// (`&globals=theme:dark`). As in the app (assets/css/theme-dark.css): <html data-theme> decides,
// and "system" leaves it away, so the browser's colour scheme does.
export const globalTypes = {
  theme: {
    description: 'Colour theme',
    defaultValue: 'system',
    toolbar: {
      title: 'Theme',
      icon: 'mirror',
      dynamicTitle: true,
      items: [
        { value: 'system', title: 'System theme' },
        { value: 'light', title: 'Light theme' },
        { value: 'dark', title: 'Dark theme' },
      ],
    },
  },
  // The language of the texts, for every story, and in the address for a test
  // (`&globals=locale:de`): a longer translation can wrap where the English one does not.
  locale: {
    description: 'Language',
    defaultValue: 'en',
    toolbar: {
      title: 'Language',
      icon: 'globe',
      dynamicTitle: true,
      items: locales.map(({ code, name }) => ({ value: code, title: name })),
    },
  },
}

export const decorators = [
  (story, context) => {
    // The brand is global. A story that sets one (the Logo stories) must not leave it to the next
    // story, so every story starts from the framework defaults.
    setBranding(undefined)
    const { theme, locale } = context.globals
    if (theme === 'light' || theme === 'dark') {
      document.documentElement.setAttribute('data-theme', theme)
    } else {
      document.documentElement.removeAttribute('data-theme')
    }
    // Set by helpers.init(), which a story without translations does not call.
    if (Vue.i18n) Vue.i18n.set(locale)
    return story()
  },
]

export const parameters = {
  designToken: {
    files: {
      css: cssTokenFiles,
    },
  },
  options: {
    storySort: (a, b) =>
      a[1].kind === b[1].kind ? 0 : a[1].id.localeCompare(b[1].id, { numeric: true }),
  },
}
