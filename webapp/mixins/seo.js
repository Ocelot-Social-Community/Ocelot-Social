import { branding, colorSchemeOf } from '@ocelot-social/branding'

import metadata from '~/constants/metadata'
import { THEME_COOKIE, normalizeTheme, onThemeChange, pinnedTheme } from '~/utils/theme'

// The Open Graph spec asks for an absolute og:image URL. Discord resolves a relative one against the
// page, but a link preview cannot count on every crawler doing so — one that does not shows no image
// at all. The origin is the CONFIGURED one rather than the request's Host
// header: a client controls that header, and a cache in front of the webapp would replay the image URL
// it injected to everybody else. Without a configured origin the path stays as it is.
export const absoluteUrl = (path, origin) => {
  if (!path || !origin) return path
  try {
    return new URL(path, origin).href
  } catch {
    return path
  }
}

// The browser-chrome colour (`<meta name="theme-color">`): the page header's background, in the scheme
// the page is in. A visitor on 'system' gets both colours and the browser picks by its own setting;
// one who chose light or dark in the switch, and a brand with one colour scheme, get that one colour
// — a `media` query would follow the system and contradict the choice.
export const themeColorTags = ({ light, dark, scheme, theme }) => {
  const tag = (hid, content, media) => ({
    hid,
    name: 'theme-color',
    content,
    ...(media ? { media } : {}),
  })
  const chosen = pinnedTheme(scheme, theme)
  if (chosen === 'light' || (chosen === 'system' && light === dark)) {
    return [tag('theme-color', light)]
  }
  if (chosen === 'dark') return [tag('theme-color', dark)]
  return [
    tag('theme-color', light, '(prefers-color-scheme: light)'),
    tag('theme-color-dark', dark, '(prefers-color-scheme: dark)'),
  ]
}

// vue-meta writes the tags a moment after the switch has repainted the page; iOS Safari (17.0) has been
// seen to keep the bar's colour from when the page was loaded in dark when the tag changes that late.
// So the tags already in the document get their value right away, in the same breath as <html
// data-theme> (vue-meta then writes the same values again). Only what is there is touched: adding and
// removing tags stays vue-meta's job.
export const applyThemeColorTags = (tags, doc = document) => {
  tags.forEach(({ hid, content, media }) => {
    const element = doc.head.querySelector(`meta[name="theme-color"][data-hid="${hid}"]`)
    if (!element) return
    element.setAttribute('content', content)
    if (media) element.setAttribute('media', media)
    else element.removeAttribute('media')
  })
}

// Applied to the layouts, so it runs on every page (SSR + client). Besides the html lang / body
// class it emits the RUNTIME-branded document title + SEO / Open-Graph meta: these were baked at
// build time in nuxt.config.js (from constants/manifest.js + metadata); reading the metadata adapter
// here (a Proxy over the injected branding.metadata) makes them follow a live brand switch instead,
// while staying server-rendered so crawlers / link previews still see them. The `hid`s override the
// (now fallback) build-time tags from nuxt.config; a page's own head() title still merges on top.
export default {
  data() {
    // The visitor's choice in the theme switch. In the browser the page itself is the truth: another
    // tab may have changed the cookie since this one was loaded, while <html data-theme> still holds
    // what this page shows. The server has only the cookie, which it also wrote to data-theme.
    const page =
      typeof document === 'undefined' ? null : document.documentElement.getAttribute('data-theme')
    return {
      themeChoice: normalizeTheme(page || (this.$cookies && this.$cookies.get(THEME_COOKIE))),
    }
  },
  mounted() {
    // The switch and the system's setting change <html data-theme> / the media query without a
    // navigation; head() runs again when the choice it reads changes.
    this.stopWatchingTheme = onThemeChange(() => {
      this.themeChoice = normalizeTheme(document.documentElement.getAttribute('data-theme'))
      applyThemeColorTags(this.themeColors())
    })
  },
  beforeDestroy() {
    if (this.stopWatchingTheme) this.stopWatchingTheme()
  },
  methods: {
    themeColors() {
      return themeColorTags({
        light: metadata.THEME_COLOR,
        dark: metadata.THEME_COLOR_DARK,
        scheme: colorSchemeOf(branding),
        theme: this.themeChoice,
      })
    },
  },
  head() {
    const name = metadata.APPLICATION_NAME
    const description = metadata.APPLICATION_DESCRIPTION
    return {
      htmlAttrs: {
        lang: this.$i18n.locale(),
      },
      bodyAttrs: {
        class: `page-name-${this.$route.name}`,
      },
      title: name,
      titleTemplate: `%s - ${name}`,
      meta: [
        { hid: 'description', name: 'description', content: description },
        // Browser-chrome colour (the PWA manifest's theme_color is its light one) — runtime so it
        // follows a brand switch, and the visitor's choice of light or dark.
        ...this.themeColors(),
        { hid: 'og:title', property: 'og:title', content: name },
        { hid: 'og:description', property: 'og:description', content: description },
        { hid: 'og:site_name', property: 'og:site_name', content: name },
        {
          hid: 'og:image',
          property: 'og:image',
          content: absoluteUrl(metadata.OG_IMAGE, this.$env.CLIENT_URI),
        },
        { hid: 'og:image:alt', property: 'og:image:alt', content: metadata.OG_IMAGE_ALT },
        { hid: 'og:image:width', property: 'og:image:width', content: metadata.OG_IMAGE_WIDTH },
        { hid: 'og:image:height', property: 'og:image:height', content: metadata.OG_IMAGE_HEIGHT },
        { hid: 'og:image:type', property: 'og:image:type', content: metadata.OG_IMAGE_TYPE },
        // An empty value is SKIPPED, not filtered out: nuxt.config.js carries a build-time tag under the
        // same hid, holding the vanilla value — dropping ours would let that one through, and a brand
        // that clears a field (branding's resolveOgImage drops the vanilla image size) would announce
        // the vanilla one again. vue-meta merges by hid first, then renders no tag marked `skip`.
      ].map((tag) => (tag.content ? tag : { ...tag, skip: true })),
    }
  },
}
