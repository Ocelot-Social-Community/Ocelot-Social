<template>
  <component :is="tag" class="ds-logo" :class="[inverse && 'ds-logo-inverse']">
    <!-- Desktop, tablet (falls back to desktop) and mobile (falls back to desktop) logo. A slot with a
         logo of its own for the dark theme has two images, one of them hidden by the theme (see
         the style below); without one, a single image serves both themes. -->
    <template v-for="slot in slots">
      <img
        :key="slot.name + '-light'"
        class="ds-logo-svg"
        :class="[`ds-logo-${slot.name}`, slot.dark && 'ds-logo-for-light']"
        :alt="alt"
        :src="slot.light"
        :style="slot.style"
      />
      <img
        v-if="slot.dark"
        :key="slot.name + '-dark'"
        class="ds-logo-svg ds-logo-for-dark"
        :class="`ds-logo-${slot.name}`"
        :alt="alt"
        :src="slot.dark"
        :style="slot.style"
      />
    </template>
  </component>
</template>

<script>
import { branding, resolveLogos } from '@ocelot-social/branding'
import metadata from '~/constants/metadata.js'

/**
 * This component displays the brand's logo.
 * @version 1.2.0
 */
export default {
  name: 'Logo',
  props: {
    /**
     * Logo type
     */
    logoType: {
      type: String,
      required: true,
    },
    /**
     * Logo width
     */
    logoWidth: {
      type: String,
      default: null,
    },
    /**
     * Tablet logo width
     */
    tabletLogoWidth: {
      type: String,
      default: null,
    },
    /**
     * Mobile logo width
     */
    mobileLogoWidth: {
      type: String,
      default: null,
    },
    /**
     * Inverse the logo
     */
    inverse: {
      type: Boolean,
      default: false,
    },
    /**
     * The html element name used for the logo.
     */
    tag: {
      type: String,
      default: 'div',
    },
  },
  data() {
    const light = resolveLogos(branding.logos, 'light')
    const dark = resolveLogos(branding.logos, 'dark')
    // The logo of every place, in a theme: the three header logos, or the one of an auth page.
    const places = (logos) => ({
      header: {
        desktop: logos.headerPath,
        tablet: logos.headerTabletPath,
        mobile: logos.headerMobilePath,
      },
      welcome: { desktop: logos.welcomePath },
      signup: { desktop: logos.signupPath },
      logout: { desktop: logos.logoutPath },
      passwordReset: { desktop: logos.passwordResetPath },
    })
    const logosObject = {
      header: {
        alt: 'Header',
        widthDefault: branding.logos.headerWidth,
        tabletWidthDefault: branding.logos.headerTabletWidth || branding.logos.headerWidth,
        mobileWidthDefault: branding.logos.headerMobileWidth || branding.logos.headerWidth,
      },
      welcome: { alt: 'Welcome', widthDefault: '200px' },
      signup: { alt: 'Sign Up', widthDefault: '200px' },
      logout: { alt: 'Logging Out', widthDefault: '200px' },
      passwordReset: { alt: 'Reset Your Password', widthDefault: '200px' },
    }
    return {
      logo: logosObject[this.logoType],
      paths: { light: places(light)[this.logoType], dark: places(dark)[this.logoType] },
      metadata,
    }
  },
  computed: {
    alt() {
      return this.metadata.APPLICATION_NAME + ' ' + this.logo.alt
    },
    // The three sizes of the logo. The tablet and the mobile one fall back to the desktop logo of their
    // theme; a dark logo is only listed where it differs from the light one.
    slots() {
      const src = (theme, name) => this.paths[theme][name] || this.paths[theme].desktop
      const styles = {
        desktop: this.logoWidthStyle,
        tablet: this.tabletLogoWidthStyle,
        mobile: this.mobileLogoWidthStyle,
      }
      return ['desktop', 'tablet', 'mobile'].map((name) => {
        const light = src('light', name)
        const dark = src('dark', name)
        return {
          name,
          light,
          dark: dark === light ? null : dark,
          style: styles[name],
        }
      })
    },
    logoWidthStyle() {
      const width = this.logoWidth === null ? this.logo.widthDefault : this.logoWidth
      return `width: ${width};`
    },
    tabletLogoWidthStyle() {
      // tabletWidthDefault is only defined for the `header` type; other types fall back to widthDefault
      // so non-header logos never emit an invalid `width: undefined;`.
      const width =
        this.tabletLogoWidth === null
          ? this.logo.tabletWidthDefault || this.logo.widthDefault
          : this.tabletLogoWidth
      return `width: ${width};`
    },
    mobileLogoWidthStyle() {
      const width =
        this.mobileLogoWidth === null
          ? this.logo.mobileWidthDefault || this.logo.widthDefault
          : this.mobileLogoWidth
      return `width: ${width};`
    },
  },
}
</script>

<style scoped>
.ds-logo {
  box-sizing: border-box;
  padding: 0;
  margin: 0;
  display: inline-flex;
  justify-content: center;
  align-items: center;
  color: var(--text-color-primary);
}

.ds-logo-inverse {
  color: var(--text-color-primary-inverse);
}

.ds-logo-svg {
  height: auto;
  fill: var(--color-logo);
  max-width: 100%;
}

/* The theme decides between the two images of a slot, the way theme-dark.css does: the choice on
   <html data-theme>, else the system's. The slot rules below decide which size shows at all, so these
   only ever hide the image of the other theme. */
:root[data-theme='light'] .ds-logo-for-dark,
:root[data-theme='dark'] .ds-logo-for-light {
  display: none;
}

@media (prefers-color-scheme: light) {
  :root:not([data-theme='light']):not([data-theme='dark']) .ds-logo-for-dark {
    display: none;
  }
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']):not([data-theme='dark']) .ds-logo-for-light {
    display: none;
  }
}

/* Show desktop logo by default and hide mobile logo */
.ds-logo-desktop {
  display: block;
}
.ds-logo-tablet {
  display: none;
}
.ds-logo-mobile {
  display: none;
}

@media (--vp-mobile) {
  .ds-logo-desktop {
    display: none;
  }
  .ds-logo-tablet {
    display: block;
  }
  .ds-logo-mobile {
    display: none;
  }
}

@media (max-width: 450px) {
  .ds-logo-desktop {
    display: none;
  }
  .ds-logo-tablet {
    display: none;
  }
  .ds-logo-mobile {
    display: block;
  }
}
</style>

<docs src="./demo.md"></docs>
