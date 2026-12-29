const fs = require('fs')
const { EMOJI_DATA_PATH, EMOJI_DATA_URL, version } = require('../utils/emojiData.js')
const emojiData = require('./emoji-data.js')

const file = require.resolve('emoji-picker-element-data/en/emojibase/data.json')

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

describe('emoji-data serverMiddleware', () => {
  afterEach(() => jest.restoreAllMocks())

  it('serves the emojis under the URL the chat asks for', async () => {
    // Nuxt strips the path the middleware is registered at.
    const { res, next } = await run(EMOJI_DATA_URL.slice(EMOJI_DATA_PATH.length))

    expect(next).not.toHaveBeenCalled()
    expect(res.body).toEqual(fs.readFileSync(file))
    expect(res.headers).toEqual({
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': res.body.length,
      // The version is in the URL, so the content behind it never changes.
      'Cache-Control': 'public, max-age=31536000, immutable',
      ETag: `"${version}"`,
    })
  })

  it('has the fields the picker refuses to work without', async () => {
    const { res } = await run(`/${version}/en.json`)

    expect(JSON.parse(res.body)[0]).toEqual(
      expect.objectContaining({
        annotation: expect.any(String),
        emoji: expect.any(String),
        group: expect.any(Number),
        order: expect.any(Number),
        version: expect.any(Number),
      }),
    )
  })

  it('answers HEAD, which the picker compares the ETag with, with the headers only', async () => {
    const { res, next } = await run(`/${version}/en.json`, 'HEAD')

    expect(next).not.toHaveBeenCalled()
    expect(res.headers.ETag).toBe(`"${version}"`)
    expect(res.body).toBeUndefined()
  })

  it('ignores the query string', async () => {
    const { next } = await run(`/${version}/en.json?v=1`)

    expect(next).not.toHaveBeenCalled()
  })

  it.each([
    ['another method', `/${version}/en.json`, 'POST'],
    ['another version', '/0.0.1/en.json', 'GET'],
    ['another file', `/${version}/package.json`, 'GET'],
    ['no url at all', undefined, 'GET'],
  ])('passes on %s', async (_, url, method) => {
    const { res, next } = await run(url, method)

    expect(next).toHaveBeenCalledWith()
    expect(res.body).toBeUndefined()
  })

  it('hands on the error when the file cannot be read', async () => {
    const error = new Error('EACCES')
    jest.spyOn(fs, 'readFile').mockImplementation((_, callback) => callback(error))
    const { res, next } = await run(`/${version}/en.json`)

    expect(next).toHaveBeenCalledWith(error)
    expect(res.body).toBeUndefined()
  })
})
