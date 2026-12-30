// Where the chat's emoji picker gets its emojis: from our own origin, by
// server-middleware/emoji-data.js. The version is part of the URL, so the content behind one never
// changes. The client loads this file too: no `fs` or `path` in here.
const { version } = require('emoji-picker-element-data/package.json')

const EMOJI_DATA_PATH = '/emoji-data'

// The app's languages `emoji-picker-element-data` has names and search words for. Any other one gets
// the English emojis (Albanian, so far).
const EMOJI_LANGUAGES = ['en', 'de', 'nl', 'fr', 'it', 'es', 'pt', 'pl', 'ru', 'uk']

const emojiDataUrl = (language) =>
  `${EMOJI_DATA_PATH}/${version}/${EMOJI_LANGUAGES.includes(language) ? language : 'en'}.json`

module.exports = { EMOJI_DATA_PATH, EMOJI_LANGUAGES, emojiDataUrl, version }
