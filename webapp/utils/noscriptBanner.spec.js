import locales from '../locales/index.js'
import { langOfHtmlAttrs, noscriptBannerHtml } from './noscriptBanner.js'

describe('noscriptBannerHtml', () => {
  it('wraps the notice in a <noscript> alert banner', () => {
    const html = noscriptBannerHtml('en')
    expect(html).toMatch(/^<noscript><div role="alert" style="[^"]+">JavaScript is turned off/)
    expect(html).toMatch(/<\/div><\/noscript>$/)
  })

  it('speaks the language of the visitor', () => {
    expect(noscriptBannerHtml('de')).toContain('JavaScript ist ausgeschaltet')
    expect(noscriptBannerHtml('fr')).toContain('JavaScript est désactivé')
  })

  it('has a text for every language of the app', () => {
    const others = locales.filter(({ code }) => code !== 'en')
    expect(others.length).toBeGreaterThan(0)
    others.forEach(({ code }) => {
      const html = noscriptBannerHtml(code)
      expect(html).toContain('JavaScript')
      expect(html).not.toContain('JavaScript is turned off')
    })
  })

  it.each([undefined, null, '', 'xx', '../en', 'constructor'])(
    'falls back to English for the locale %p',
    (locale) => {
      expect(noscriptBannerHtml(locale)).toBe(noscriptBannerHtml('en'))
    },
  )

  it('escapes the text for HTML', () => {
    expect(noscriptBannerHtml('en')).not.toMatch(/<(?!\/?(noscript|div))/)
  })
})

describe('langOfHtmlAttrs', () => {
  it('reads the language the page declares', () => {
    expect(langOfHtmlAttrs(' data-n-head-ssr lang="de" data-n-head="x"')).toBe('de')
    expect(langOfHtmlAttrs('lang="fr"')).toBe('fr')
  })

  it('does not take an attribute that only ends in lang', () => {
    expect(langOfHtmlAttrs(' xml:lang="de"')).toBeUndefined()
  })

  it.each([undefined, null, '', ' data-theme="dark"'])('has none in %p', (attrs) => {
    expect(langOfHtmlAttrs(attrs)).toBeUndefined()
  })
})
