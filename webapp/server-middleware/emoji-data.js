// The emojis of the chat's picker, served from our own origin. vue-advanced-chat would otherwise load
// them from cdn.jsdelivr.net: every chat user's browser asking a third party, and an uncaught error in
// the page whenever the CDN refuses. The file is read straight out of `emoji-picker-element-data` in
// node_modules:
//
//   /emoji-data/<version>/en.json → node_modules/emoji-picker-element-data/en/emojibase/data.json
//
// Chat.vue hands the URL to the library (`emoji-data-source`), see utils/emojiData.js.
const fs = require('fs')
const { version } = require('../utils/emojiData.js')

const file = require.resolve('emoji-picker-element-data/en/emojibase/data.json')

module.exports = function emojiData(req, res, next) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next()
  // Registered at path '/emoji-data', so req.url is prefix-stripped: '/<version>/en.json'.
  if ((req.url || '').split('?')[0] !== `/${version}/en.json`) return next()

  fs.readFile(file, (error, data) => {
    if (error) return next(error)
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Content-Length', data.length)
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
    // The picker compares it with a HEAD request and only loads the file again when it differs.
    res.setHeader('ETag', `"${version}"`)
    if (req.method === 'HEAD') return res.end()
    res.end(data)
  })
}
