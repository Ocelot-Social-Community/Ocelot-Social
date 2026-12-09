// The notice for visitors whose browser has JavaScript turned off (or blocked by a plugin).
//
// WHY IT IS BUILT AS A STRING AND NOT AS A VUE COMPONENT: without JavaScript no component ever runs,
// the modal included. The only thing such a browser shows is what the server put into the HTML, so
// nuxt.config.js hooks['vue-renderer:ssr:templateParams'] puts this <noscript> banner in front of the
// app's root element. Browsers with JavaScript never render a <noscript> element's content.
//
// The text is the visitor's language: the page's own, which plugins/i18n.js settled during SSR and
// mixins/seo.js put on <html lang>; the text comes from the same locale files the rest of the app uses.
import fs from 'fs'
import path from 'path'
import locales from '../locales/index.js'

const FALLBACK_LOCALE = 'en'

const cache = {}

const htmlText = (value) =>
  String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// Only codes from the locales list are ever turned into a file name.
const messageOf = (code) => {
  if (!locales.some((locale) => locale.code === code)) return null
  if (!(code in cache)) {
    try {
      const file = path.join(__dirname, '..', 'locales', `${code}.json`)
      cache[code] = JSON.parse(fs.readFileSync(file, 'utf-8')).noscript.message
    } catch (_e) {
      cache[code] = null
    }
  }
  return cache[code]
}

// Plain inline styles: the banner has to look right when no stylesheet is applied by script, and the
// custom properties come from the app's CSS, which loads without JavaScript too (with fallbacks).
const STYLE = [
  'box-sizing:border-box',
  'width:100%',
  'padding:12px 16px',
  'text-align:center',
  'font-family:sans-serif',
  'font-size:16px',
  'line-height:1.4',
  'color:#fff',
  'background:var(--color-danger-fill,#db3924)',
].join(';')

/** The language of the page, from the `lang` attribute of its <html> tag (undefined where there is none). */
export function langOfHtmlAttrs(attrs) {
  const match = String(attrs || '').match(/(?:^|\s)lang="([^"]*)"/)
  return match ? match[1] : undefined
}

/**
 * The <noscript> banner for a locale; the fallback language where the locale has no text.
 * `role="alert"` so a screen reader announces it on load.
 */
export function noscriptBannerHtml(locale) {
  const message = messageOf(locale) || messageOf(FALLBACK_LOCALE)
  if (!message) return ''
  return `<noscript><div role="alert" style="${STYLE}">${htmlText(message)}</div></noscript>`
}
