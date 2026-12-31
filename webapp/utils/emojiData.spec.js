import locales from '~/locales'
import { EMOJI_LANGUAGES, emojiDataUrl, version } from './emojiData'

describe('emojiDataUrl', () => {
  it('is the file of the language', () => {
    expect(emojiDataUrl('de')).toBe(`/emoji-data/${version}/de.json`)
  })

  it.each([['sq'], ['xx'], [undefined]])('is the English one for %s', (language) => {
    expect(emojiDataUrl(language)).toBe(`/emoji-data/${version}/en.json`)
  })

  // A new language of the app belongs into EMOJI_LANGUAGES, if the package has it.
  it('leaves out only Albanian of the languages of the app', () => {
    const missing = locales.map(({ code }) => code).filter((c) => !EMOJI_LANGUAGES.includes(c))

    expect(missing).toEqual(['sq'])
  })
})
