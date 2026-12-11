import Vue from 'vue'
import accounting from 'accounting'
import trunc from 'trunc-html'
import { getLocaleIso } from '~/locales'
import { format } from '~/utils/dateFormat'

// Intl.Segmenter splits into user-perceived characters (emoji sequences, flags, combining marks);
// Array.from at least keeps surrogate pairs together where Segmenter is missing.
const splitGraphemes = (value) =>
  typeof Intl !== 'undefined' && Intl.Segmenter
    ? Array.from(
        new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(value),
        (s) => s.segment,
      )
    : Array.from(value)

export default ({ app = {} }) => {
  app.$filters = Object.assign(app.$filters || {}, {
    // `preset`: a name from utils/dateFormat's PRESETS
    date: (value, preset = 'date') => {
      if (!value) return ''
      return format(value, preset, getLocaleIso(app))
    },
    dateTime: (value, preset = 'dateTime') => {
      if (!value) return ''
      return format(value, preset, getLocaleIso(app))
    },
    number: (value, precision = 2, thousands = '.', decimals = ',', fallback = null) => {
      if (isNaN(value) && fallback) {
        return fallback
      }
      return accounting.formatNumber(value || 0, precision, thousands, decimals)
    },
    // doesn't truncate in the middle of words
    truncate: (value = '', length = -1) => {
      if (!value || typeof value !== 'string' || value.length <= 0) {
        return ''
      }
      if (length <= 0) {
        return value
      }
      return trunc(value, length).html
    },
    // truncates in the middle of words, but never inside a character: `length` counts what a
    // reader sees as one character (grapheme), so an emoji is kept whole or dropped whole
    truncateStr: (value = '', length = -1) => {
      if (!value || typeof value !== 'string' || value.length <= 0) {
        return ''
      }
      if (length <= 0) {
        return value
      }
      const graphemes = splitGraphemes(value)
      if (length < graphemes.length) {
        return graphemes.slice(0, length).join('') + '…'
      }
      return value
    },
    list: (value, glue = ', ', truncate = 0) => {
      if (!Array.isArray(value) || !value.length) {
        return ''
      }
      if (truncate > 0) {
        value = value.map((item) => {
          return app.$filters.truncate(item, truncate)
        })
      }
      return value.join(glue)
    },
    listByKey: (values, key, glue, truncate) => {
      return app.$filters.list(
        values.map((item) => item[key]),
        glue,
        truncate,
      )
    },
    camelCase: (value = '') => {
      return value
        .replace(/(?:^\w|[A-Za-z]|\b\w)/g, (letter, index) => {
          return index === 0 ? letter.toUpperCase() : letter.toLowerCase()
        })
        .replace(/\s+/g, '')
    },
    removeLinks: (content) => {
      if (!content) return ''
      // Remove all links, so an excerpt can sit inside a surrounding link without
      // nesting one <a> in another. Two details in the expression, both load-bearing:
      //
      // Lazy quantifiers: a greedy `<a.*>(.+)</a>` matches from the FIRST `<a` to the
      // LAST `</a>` and swallows every character between two links along with them.
      //
      // The attribute alternation instead of a plain `[^>]*`: an attribute value may
      // itself contain `>`, and `[^>]*` ends the tag inside the quotes, leaving the
      // rest of the attribute in the output as text (`<a title="A > B">x</a>` becomes
      // ` B">x`). Skipping over quoted runs as a whole keeps it inside the tag. The
      // three branches cannot match the same first character, so this cannot backtrack
      // catastrophically. Defence in depth rather than a live bug: sanitize-html
      // escapes `>` to `&gt;` in every attribute it keeps, so stored content does not
      // reach here in that shape — but this filter does not get to assume that.
      let excerpt = content.replace(/<a(?:[^>"']|"[^"]*"|'[^']*')*>(.*?)<\/a>/gis, '$1')
      // do not display content that is only linebreaks
      if (excerpt.replace(/<br>/gim, '').trim() === '') {
        excerpt = ''
      }

      return excerpt
    },
    removeHtml: (content, replaceLinebreaks = true) => {
      if (!content) return ''
      let contentExcerpt = content
      if (replaceLinebreaks) {
        // replace linebreaks and block-level closing tags with spaces
        contentExcerpt = contentExcerpt
          .replace(/<\/(p|h[1-6]|li|div|blockquote)>/gim, ' ')
          .replace(/<br\s*\/?>/gim, ' ')
          .trim()
      }
      // remove the rest of the HTML
      contentExcerpt = contentExcerpt.replace(/<(?:.|\n)*?>/gm, '').trim()
      // normalize multiple spaces into one
      contentExcerpt = contentExcerpt.replace(/ {2,}/g, ' ')
      // decode common HTML entities
      const entities = {
        '&amp;': '&',
        '&lt;': '<',
        '&gt;': '>',
        '&quot;': '"',
        '&#39;': "'",
        '&nbsp;': ' ',
      }
      contentExcerpt = contentExcerpt.replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (m) => entities[m])

      return contentExcerpt
    },
  })

  // add all methods as filters on each vue component
  Object.keys(app.$filters).forEach((key) => {
    Vue.filter(key, app.$filters[key])
  })

  Vue.prototype.$filters = app.$filters

  return app
}
