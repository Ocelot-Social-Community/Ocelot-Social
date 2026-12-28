// The emojis of the chat's picker, served from our own origin. vue-advanced-chat would otherwise load
// them from cdn.jsdelivr.net: every chat user's browser asking a third party, and an uncaught error in
// the page whenever the CDN refuses. The files are read out of `emoji-picker-element-data` in
// node_modules:
//
//   /emoji-data/<version>/<language>.json → node_modules/emoji-picker-element-data/<language>/…
//
// Chat.vue hands the URL to the library (`emoji-data-source`), see utils/emojiData.js.
const fs = require('fs').promises
const { EMOJI_LANGUAGES, version } = require('../utils/emojiData.js')

// `emojibase` is what the library loads by itself; `cldr` is there for every language.
const read = (language) => {
  const set = language === 'en' ? 'emojibase' : 'cldr'
  return fs.readFile(require.resolve(`emoji-picker-element-data/${language}/${set}/data.json`))
}

// The English words find an emoji in every language: `:smile` is what many type, whatever language
// they use the app in. They go into the tags, which are searched but never shown.
//
// A browser keeps a file for a year: whoever changes what is built here has to change the URL, too.
const build = async (language) => {
  if (language === 'en') return read('en')
  const [emojis, english] = (await Promise.all([read(language), read('en')])).map(JSON.parse)
  const englishByEmoji = new Map(english.map((entry) => [entry.emoji, entry]))
  return Buffer.from(
    JSON.stringify(
      emojis.map((entry) => {
        const { annotation, tags, shortcodes } = englishByEmoji.get(entry.emoji)
        return {
          ...entry,
          tags: [...new Set([...entry.tags, annotation, ...tags, ...shortcodes])],
        }
      }),
    ),
  )
}

const files = new Map()

const fileOf = (language) => {
  if (!files.has(language)) {
    const file = build(language)
    // A failure is not kept: the next request tries again.
    file.catch(() => files.delete(language))
    files.set(language, file)
  }
  return files.get(language)
}

module.exports = async function emojiData(req, res, next) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next()
  // Registered at path '/emoji-data', so req.url is prefix-stripped: '/<version>/<language>.json'.
  const path = (req.url || '').split('?')[0]
  const language = EMOJI_LANGUAGES.find((code) => path === `/${version}/${code}.json`)
  if (!language) return next()

  let data
  try {
    data = await fileOf(language)
  } catch (error) {
    return next(error)
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Content-Length', data.length)
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
  // The picker compares it with a HEAD request and only loads the file again when it differs.
  res.setHeader('ETag', `"${version}"`)
  if (req.method === 'HEAD') return res.end()
  res.end(data)
}
