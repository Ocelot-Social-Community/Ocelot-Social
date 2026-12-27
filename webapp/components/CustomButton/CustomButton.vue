<template>
  <div>
    <os-button
      :as="linkTag"
      v-bind="linkProps"
      class="custom-button"
      variant="primary"
      appearance="ghost"
      circle
      :aria-label="$t(settings.toolTipIdent)"
      v-os-tooltip="{
        content: $t(settings.toolTipIdent),
        placement: 'bottom-start',
      }"
    >
      <img
        v-if="icons.light"
        class="logo-svg"
        :class="{ 'custom-button-for-light': icons.dark !== null }"
        :src="icons.light"
        :alt="settings.iconAltText"
        :style="logoWidthStyle"
      />
      <img
        v-if="icons.dark"
        class="logo-svg custom-button-for-dark"
        :src="icons.dark"
        :alt="settings.iconAltText"
        :style="logoWidthStyle"
      />
    </os-button>
  </div>
</template>

<script>
import { resolveCustomButtonIcon } from '@ocelot-social/branding'
import { OsButton } from '@ocelot-social/ui'
import isEmpty from 'lodash/isEmpty'

export default {
  components: { OsButton },
  name: 'CustomButton',
  props: {
    settings: { type: Object, required: true },
  },
  computed: {
    // The icon of each theme. The dark one is `null` where it is the light one, so a button with one icon
    // for both themes keeps a single image; `undefined` where a theme has none (a brand that names an
    // icon for one theme only), and that theme then shows nothing.
    icons() {
      const light = resolveCustomButtonIcon(this.settings, 'light')
      const dark = resolveCustomButtonIcon(this.settings, 'dark')
      return { light, dark: dark === light ? null : dark }
    },
    linkTag() {
      return this.settings.url ? 'a' : 'nuxt-link'
    },
    linkProps() {
      return this.settings.url
        ? { href: this.settings.url, target: this.settings.target }
        : { to: this.settings.path }
    },
    logoWidthStyle() {
      const width = isEmpty(this.settings.iconWidth) ? '26px' : this.settings.iconWidth
      return `width: ${width};`
    },
  },
}
</script>

<style>
.custom-button {
  margin-left: 4px;
  margin-right: 4px;
}

.logo-svg {
  height: auto;
  fill: var(--color-logo);
}

/* The theme decides between the two icons, the way Logo.vue does: the choice on <html data-theme>, else
   the system's. */
:root[data-theme='light'] .custom-button-for-dark,
:root[data-theme='dark'] .custom-button-for-light {
  display: none;
}

@media (prefers-color-scheme: light) {
  :root:not([data-theme='light']):not([data-theme='dark']) .custom-button-for-dark {
    display: none;
  }
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']):not([data-theme='dark']) .custom-button-for-light {
    display: none;
  }
}
</style>
