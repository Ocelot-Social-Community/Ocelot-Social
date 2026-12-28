// Where the chat's emoji picker gets its emojis: from our own origin, by
// server-middleware/emoji-data.js. The version is part of the URL, so the content behind one never
// changes. The client loads this file too: no `fs` or `path` in here.
const { version } = require('emoji-picker-element-data/package.json')

const EMOJI_DATA_PATH = '/emoji-data'

module.exports = {
  EMOJI_DATA_PATH,
  EMOJI_DATA_URL: `${EMOJI_DATA_PATH}/${version}/en.json`,
  version,
}
