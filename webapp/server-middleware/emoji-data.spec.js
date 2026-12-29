const fs = require('fs')
const { EMOJI_DATA_PATH, EMOJI_LANGUAGES, emojiDataUrl, version } = require('../utils/emojiData.js')

const englishFile = require.resolve('emoji-picker-element-data/en/emojibase/data.json')
let emojiData

// Resolves once the middleware has answered or passed on — reading the file is asynchronous.
function run(url, method = 'GET') {
  return new Promise((resolve) => {
    const res = {
      headers: {},
      setHeader(key, value) {
        this.headers[key] = value
      },
      end(body) {
        this.body = body
        resolve({ res, next })
      },
    }
    const next = jest.fn(() => resolve({ res, next }))
    emojiData({ url, method }, res, next)
  })
}

// Nuxt strips the path the middleware is registered at.
const urlOf = (language) => emojiDataUrl(language).slice(EMOJI_DATA_PATH.length)

describe('emoji-data serverMiddleware', () => {
  // The middleware keeps the files it has built: every test gets a fresh one.
  beforeEach(() => {
    jest.resetModules()
    emojiData = require('./emoji-data.js')
  })

  afterEach(() => jest.restoreAllMocks())

  it('serves the English emojis as the package has them', async () => {
    const { res, next } = await run(urlOf('en'))

    expect(next).not.toHaveBeenCalled()
    expect(res.body).toEqual(fs.readFileSync(englishFile))
    expect(res.headers).toEqual({
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': res.body.length,
      // The version is in the URL, so the content behind it never changes.
      'Cache-Control': 'public, max-age=31536000, immutable',
      ETag: `"${version}"`,
    })
  })

  // The length in bytes, not in characters: a wrong one cuts the file off.
  it('gives the length of a file with non-ASCII characters in bytes', async () => {
    const { res } = await run(urlOf('uk'))

    expect(res.headers['Content-Length']).toBe(Buffer.byteLength(res.body.toString()))
  })

  it.each(EMOJI_LANGUAGES)('has every emoji with what the picker needs in %s', async (language) => {
    const { res } = await run(urlOf(language))
    const emojis = JSON.parse(res.body)

    expect(emojis.map(({ emoji }) => emoji).sort()).toEqual(
      JSON.parse(fs.readFileSync(englishFile))
        .map(({ emoji }) => emoji)
        .sort(),
    )
    const incomplete = emojis.filter(
      ({ annotation, group, order, tags, version: since }) =>
        !annotation || !tags.length || [group, order, since].some((n) => typeof n !== 'number'),
    )
    expect(incomplete).toEqual([])
  })

  it('names an emoji in the language and finds it by the English words, too', async () => {
    const { res } = await run(urlOf('de'))
    const dog = JSON.parse(res.body).find(({ emoji }) => emoji === '🐶')

    expect(dog.annotation).toBe('Hundegesicht')
    expect(dog.tags).toEqual(expect.arrayContaining(['Hund', 'dog face', 'puppy', 'dog_face']))
    expect(new Set(dog.tags).size).toBe(dog.tags.length)
  })

  it('answers HEAD, which the picker compares the ETag with, with the headers only', async () => {
    const { res, next } = await run(urlOf('de'), 'HEAD')

    expect(next).not.toHaveBeenCalled()
    expect(res.headers.ETag).toBe(`"${version}"`)
    expect(res.body).toBeUndefined()
  })

  it('ignores the query string', async () => {
    const { next } = await run(`${urlOf('en')}?v=1`)

    expect(next).not.toHaveBeenCalled()
  })

  it.each([
    ['another method', `/${version}/en.json`, 'POST'],
    ['another version', '/0.0.1/en.json', 'GET'],
    ['a language the app does not have', `/${version}/ja.json`, 'GET'],
    ['another file', `/${version}/package.json`, 'GET'],
    ['no url at all', undefined, 'GET'],
  ])('passes on %s', async (_, url, method) => {
    const { res, next } = await run(url, method)

    expect(next).toHaveBeenCalledWith()
    expect(res.body).toBeUndefined()
  })

  it('builds a file once', async () => {
    const readFile = jest.spyOn(fs.promises, 'readFile')
    await run(urlOf('de'))
    await run(urlOf('de'))

    expect(readFile).toHaveBeenCalledTimes(2) // the German file and the English one
  })

  it('hands on the error when a file cannot be read, and tries again on the next request', async () => {
    const error = new Error('EMFILE')
    jest.spyOn(fs.promises, 'readFile').mockRejectedValueOnce(error)
    const failed = await run(urlOf('en'))

    expect(failed.next).toHaveBeenCalledWith(error)
    expect(failed.res.body).toBeUndefined()

    const { res } = await run(urlOf('en'))
    expect(res.body).toEqual(fs.readFileSync(englishFile))
  })
})
