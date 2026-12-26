import { getBranding, setBranding } from '@ocelot-social/branding'
import { addTranslation, localeCookieExpires } from './i18n.js'

// i18n.js pulls in ~/locales/html/ (raw .html imports jest can't transform) — stub it; addTranslation
// only reads htmlTranslations for translation.html, which these tests don't assert on.
jest.mock('~/locales/html/', () => ({ __esModule: true, default: {} }))

// addTranslation is the single merge path used by BOTH the initial load and the dynamic
// language-switch load, so testing it covers the branding-override behaviour for both.
describe('i18n addTranslation', () => {
  it('merges branding.locales over the base translation (brand strings win)', () => {
    const original = getBranding()
    setBranding({
      ...original,
      locales: { ...original.locales, en: { greeting: 'brand-hi' } },
    })
    try {
      const i18n = { add: jest.fn() }
      addTranslation({ i18n, locale: 'en', translation: { greeting: 'base-hi', other: 'x' } })
      const [locale, merged] = i18n.add.mock.calls[0]
      expect(locale).toBe('en')
      expect(merged.greeting).toBe('brand-hi') // branding override wins
      expect(merged.other).toBe('x') // base string preserved
    } finally {
      setBranding(original)
    }
  })

  it('passes the base translation through when the locale has no branding override', () => {
    const original = getBranding()
    // ensure no override for this locale
    setBranding({ ...original, locales: { ...original.locales, zz: undefined } })
    try {
      const i18n = { add: jest.fn() }
      addTranslation({ i18n, locale: 'zz', translation: { greeting: 'base-only' } })
      expect(i18n.add.mock.calls[0][1].greeting).toBe('base-only')
    } finally {
      setBranding(original)
    }
  })
})

describe('i18n localeCookieExpires', () => {
  const now = new Date(2026, 11, 11, 12, 0, 0)
  const daysFromNow = (date) => Math.round((date - now) / (24 * 60 * 60 * 1000))

  it('expires COOKIE_EXPIRE_TIME days from now', () => {
    expect(daysFromNow(localeCookieExpires({ COOKIE_EXPIRE_TIME: 30 }, now))).toBe(30)
  })

  it('counts from today, not from the start of the month', () => {
    // `getDate() + env && env.COOKIE_EXPIRE_TIME` used to evaluate to setDate(COOKIE_EXPIRE_TIME)
    expect(localeCookieExpires({ COOKIE_EXPIRE_TIME: 30 }, now)).toEqual(new Date(2027, 0, 10, 12))
  })

  it.each([undefined, {}, { COOKIE_EXPIRE_TIME: 0 }, { COOKIE_EXPIRE_TIME: 'abc' }])(
    'falls back to the default lifetime for %p',
    (env) => {
      expect(daysFromNow(localeCookieExpires(env, now))).toBe(730)
    },
  )

  it('does not change the date it counts from', () => {
    const start = new Date(now)
    localeCookieExpires({ COOKIE_EXPIRE_TIME: 30 }, start)
    expect(start).toEqual(now)
  })
})
