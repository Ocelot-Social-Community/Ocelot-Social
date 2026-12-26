import seo, { absoluteUrl, applyThemeColorTags, themeColorTags } from './seo.js'

// Mock the metadata adapter with fixed, DISTINCT values per field so the assertions are independent of
// the real branding proxy AND a cross-wiring bug (e.g. og:title reading the description) is caught.
// jest.mock is hoisted above the import of seo.js, so seo.js sees these values.
jest.mock('~/constants/metadata', () => ({
  __esModule: true,
  default: {
    APPLICATION_NAME: 'Test Network',
    APPLICATION_DESCRIPTION: 'Test network description',
    THEME_COLOR: '#abcdef',
    THEME_COLOR_DARK: '#123456',
    OG_IMAGE: '/test/og.png',
    OG_IMAGE_ALT: 'Test OG alt',
    OG_IMAGE_WIDTH: '1200',
    OG_IMAGE_HEIGHT: '630',
    OG_IMAGE_TYPE: 'image/png',
  },
}))

// head() reads the colours through the mixin's method, which a bare `this` lacks.
const withMethods = (ctx) => ({ ...ctx, ...seo.methods, themeChoice: ctx.themeChoice })

const mockMetadata = jest.requireMock('~/constants/metadata').default

describe('seo mixin', () => {
  it('returns locale, route body class, and runtime-branded title + OG meta via head()', () => {
    const ctx = {
      $i18n: { locale: () => 'de' },
      $route: { name: 'profile' },
      $env: { CLIENT_URI: 'https://network.example' },
    }
    const head = seo.head.call(withMethods(ctx))
    expect(head.htmlAttrs).toEqual({ lang: 'de' })
    expect(head.bodyAttrs).toEqual({ class: 'page-name-profile' })
    // Title + Open-Graph come from the metadata adapter (branding.metadata); asserted against the fixed
    // mock values so a wrong mapping (not just a wrong source value) fails the test.
    expect(head.title).toBe('Test Network')
    expect(head.titleTemplate).toBe('%s - Test Network')
    expect(head.meta).toEqual(
      expect.arrayContaining([
        { hid: 'description', name: 'description', content: 'Test network description' },
        {
          hid: 'theme-color',
          name: 'theme-color',
          content: '#abcdef',
          media: '(prefers-color-scheme: light)',
        },
        {
          hid: 'theme-color-dark',
          name: 'theme-color',
          content: '#123456',
          media: '(prefers-color-scheme: dark)',
        },
        { hid: 'og:title', property: 'og:title', content: 'Test Network' },
        { hid: 'og:description', property: 'og:description', content: 'Test network description' },
        { hid: 'og:site_name', property: 'og:site_name', content: 'Test Network' },
        { hid: 'og:image', property: 'og:image', content: 'https://network.example/test/og.png' },
      ]),
    )
  })

  it('does not crash and falls back to a "undefined" body class when the route has no name', () => {
    // Error / redirect routes can carry no name; head() must still resolve cleanly.
    const ctx = {
      $i18n: { locale: () => 'en' },
      $route: { name: undefined },
      $env: {},
    }
    const head = seo.head.call(withMethods(ctx))
    expect(head.htmlAttrs).toEqual({ lang: 'en' })
    expect(head.bodyAttrs).toEqual({ class: 'page-name-undefined' })
  })

  // nuxt.config.js holds a build-time tag under the same hid with the VANILLA value. Filtering an empty
  // field out would let that one through — the brand build clears the vanilla image size on purpose.
  it('skips an empty field instead of dropping it, so the build-time fallback cannot resurface', () => {
    const width = mockMetadata.OG_IMAGE_WIDTH
    mockMetadata.OG_IMAGE_WIDTH = ''
    try {
      const ctx = { $i18n: { locale: () => 'en' }, $route: { name: 'index' }, $env: {} }
      const tag = seo.head.call(withMethods(ctx)).meta.find((t) => t.hid === 'og:image:width')
      expect(tag).toEqual({
        hid: 'og:image:width',
        property: 'og:image:width',
        content: '',
        skip: true,
      })
    } finally {
      mockMetadata.OG_IMAGE_WIDTH = width
    }
  })

  it('leaves og:image relative when no public origin is configured', () => {
    const ctx = { $i18n: { locale: () => 'en' }, $route: { name: 'index' }, $env: {} }
    const ogImage = seo.head.call(withMethods(ctx)).meta.find((tag) => tag.hid === 'og:image')
    expect(ogImage.content).toBe('/test/og.png')
  })
})

describe('absoluteUrl', () => {
  it('resolves a path against the origin', () => {
    expect(absoluteUrl('/branding/stage/assets/og.png', 'https://stage.ocelot.social')).toBe(
      'https://stage.ocelot.social/branding/stage/assets/og.png',
    )
  })

  // An origin given with a trailing slash or a path must not double or keep anything of it.
  it('takes only the origin from a base with a path', () => {
    expect(absoluteUrl('/og.png', 'https://network.example/sub/')).toBe(
      'https://network.example/og.png',
    )
  })

  it('keeps an already absolute URL', () => {
    expect(absoluteUrl('https://cdn.example/og.png', 'https://network.example')).toBe(
      'https://cdn.example/og.png',
    )
  })

  it('returns the path unchanged without a path, an origin, or with an invalid origin', () => {
    expect(absoluteUrl(undefined, 'https://network.example')).toBeUndefined()
    expect(absoluteUrl('/og.png', undefined)).toBe('/og.png')
    expect(absoluteUrl('/og.png', 'not a url')).toBe('/og.png')
  })
})

describe('themeColorTags', () => {
  const colors = { light: '#ffffff', dark: '#111111' }

  it('offers both colours to a visitor on the system setting, the browser picks', () => {
    expect(themeColorTags({ ...colors, scheme: 'light dark', theme: 'system' })).toEqual([
      {
        hid: 'theme-color',
        name: 'theme-color',
        content: '#ffffff',
        media: '(prefers-color-scheme: light)',
      },
      {
        hid: 'theme-color-dark',
        name: 'theme-color',
        content: '#111111',
        media: '(prefers-color-scheme: dark)',
      },
    ])
  })

  it('gives one colour, without a media query, to a visitor who chose light or dark', () => {
    expect(themeColorTags({ ...colors, scheme: 'light dark', theme: 'light' })).toEqual([
      { hid: 'theme-color', name: 'theme-color', content: '#ffffff' },
    ])
    expect(themeColorTags({ ...colors, scheme: 'light dark', theme: 'dark' })).toEqual([
      { hid: 'theme-color', name: 'theme-color', content: '#111111' },
    ])
  })

  it('pins a brand with one colour scheme to it, whatever the visitor chose', () => {
    expect(themeColorTags({ ...colors, scheme: 'light', theme: 'dark' })).toEqual([
      { hid: 'theme-color', name: 'theme-color', content: '#ffffff' },
    ])
    expect(themeColorTags({ ...colors, scheme: 'dark', theme: 'system' })).toEqual([
      { hid: 'theme-color', name: 'theme-color', content: '#111111' },
    ])
  })

  it('gives one tag when both colours are the same', () => {
    expect(
      themeColorTags({ light: '#ff0000', dark: '#ff0000', scheme: 'light dark', theme: 'system' }),
    ).toEqual([{ hid: 'theme-color', name: 'theme-color', content: '#ff0000' }])
  })

  it('follows the choice the page keeps, and the cookie it starts from', () => {
    const ctx = (themeChoice) => ({
      $i18n: { locale: () => 'en' },
      $route: { name: 'index' },
      $env: {},
      themeChoice,
    })
    const tags = (themeChoice) =>
      seo.head.call(withMethods(ctx(themeChoice))).meta.filter((tag) => tag.name === 'theme-color')
    expect(tags('dark')).toEqual([{ hid: 'theme-color', name: 'theme-color', content: '#123456' }])
    expect(tags('light')).toEqual([{ hid: 'theme-color', name: 'theme-color', content: '#abcdef' }])
    expect(tags('system')).toHaveLength(2)
  })
})

describe('applyThemeColorTags', () => {
  const tags = [{ hid: 'theme-color', name: 'theme-color', content: '#ffffff' }]

  beforeEach(() => {
    document.head.innerHTML = ''
  })

  it('sets the colour of the tag already in the document and drops a stale media query', () => {
    document.head.innerHTML =
      '<meta name="theme-color" data-hid="theme-color" content="#000000" media="(prefers-color-scheme: light)">'
    applyThemeColorTags(tags)
    const element = document.head.querySelector('meta[name="theme-color"]')
    expect(element.getAttribute('content')).toBe('#ffffff')
    expect(element.hasAttribute('media')).toBe(false)
  })

  it('sets the media query where the tag carries one', () => {
    document.head.innerHTML = '<meta name="theme-color" data-hid="theme-color" content="#000000">'
    applyThemeColorTags([{ ...tags[0], media: '(prefers-color-scheme: light)' }])
    expect(document.head.querySelector('meta').getAttribute('media')).toBe(
      '(prefers-color-scheme: light)',
    )
  })

  it('adds no tag where there is none', () => {
    applyThemeColorTags(tags)
    expect(document.head.querySelector('meta')).toBeNull()
  })
})

describe('seo mixin: the theme choice', () => {
  const cookies = (value) => ({ get: () => value })

  afterEach(() => {
    document.documentElement.removeAttribute('data-theme')
  })

  it('starts from the page, not the cookie, in the browser', () => {
    // Another tab has since changed the cookie; this page still shows dark.
    document.documentElement.setAttribute('data-theme', 'dark')
    expect(seo.data.call({ $cookies: cookies('light') })).toEqual({ themeChoice: 'dark' })
  })

  it('falls back to the cookie where the page names no theme', () => {
    expect(seo.data.call({ $cookies: cookies('light') })).toEqual({ themeChoice: 'light' })
  })

  it('is the system setting when neither names a theme', () => {
    expect(seo.data.call({})).toEqual({ themeChoice: 'system' })
  })
})
