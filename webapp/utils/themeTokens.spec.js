/**
 * Runs in the plain `node` environment on purpose: these helpers guard their DOM access with
 * `typeof document === 'undefined'` (the SSR branch), and without a global `document` that branch is
 * simply the default here. The suite never needs a real DOM — every test passes its own document /
 * element stand-in — and jsdom 26 no longer allows deleting the global to reach the branch from the
 * jsdom environment. Verified by removing the guards from the source: the "no document" tests fail.
 *
 * @jest-environment node
 */
import {
  discoverThemeTokens,
  effectiveThemeValue,
  groupThemeTokens,
  resolveCustomProperties,
  summarizeStylesheet,
} from './themeTokens.js'

// Minimal CSSOM stand-ins: a rule exposes `selectorText`, and `style` is both iterable over its
// property names and answers getPropertyValue — the two things the collector touches.
const styleOf = (decls) => {
  const props = Object.keys(decls)
  return {
    ...props,
    length: props.length,
    [Symbol.iterator]: function* () {
      yield* props
    },
    getPropertyValue: (p) => decls[p] || '',
  }
}
const rule = (selectorText, decls) => ({ selectorText, style: styleOf(decls) })
const group = (cssRules) => ({ cssRules })
const doc = (sheets) => ({ styleSheets: sheets })

describe('discoverThemeTokens', () => {
  it('collects custom properties from :root rules, without the -- prefix', () => {
    const d = doc([
      { cssRules: [rule(':root', { '--color-primary': 'rgb(1, 2, 3)', '--space-base': '24px' })] },
    ])
    expect(discoverThemeTokens(d)).toEqual({
      'color-primary': 'rgb(1, 2, 3)',
      'space-base': '24px',
    })
  })

  it('ignores non-custom properties and empty values', () => {
    const d = doc([{ cssRules: [rule(':root', { color: 'red', '--empty': '  ', '--ok': '1px' })] }])
    expect(discoverThemeTokens(d)).toEqual({ ok: '1px' })
  })

  it('skips component-scoped properties — only the document root is brandable', () => {
    const d = doc([
      { cssRules: [rule('.card', { '--private': '2px' }), rule(':root', { '--public': '3px' })] },
    ])
    expect(discoverThemeTokens(d)).toEqual({ public: '3px' })
  })

  // The distinction the admin depends on: the framework declares :root, a brand :root:root.
  it('ignores a brand override on :root:root so the framework default survives', () => {
    const d = doc([
      { cssRules: [rule(':root', { '--color-primary': 'framework' })] },
      { cssRules: [rule(':root:root', { '--color-primary': 'brand' })] },
    ])
    expect(discoverThemeTokens(d)).toEqual({ 'color-primary': 'framework' })
  })

  it('takes the last :root declaration, matching the cascade', () => {
    const d = doc([
      { cssRules: [rule(':root', { '--a': 'first' })] },
      { cssRules: [rule(':root', { '--a': 'second' })] },
    ])
    expect(discoverThemeTokens(d)).toEqual({ a: 'second' })
  })

  it('recurses into @media / @supports groups', () => {
    const d = doc([{ cssRules: [group([rule(':root', { '--nested': '1px' })])] }])
    expect(discoverThemeTokens(d)).toEqual({ nested: '1px' })
  })

  // postcss/light-dark-fallback.js adds, after a `:root { --x: light-dark(a, b) }`, a `@supports not
  // (color: light-dark(red, blue))` block with the light half. A current browser never applies it, and
  // it must not replace the pair here: the admin showed the light colour in the dark theme.
  it('keeps the pair, not the light half a fallback block for older browsers holds', () => {
    const fallback = {
      ...group([rule(':root', { '--c': 'a' })]),
      conditionText: 'not (color: light-dark(red, blue))',
    }
    const d = doc([{ cssRules: [rule(':root', { '--c': 'light-dark(a, b)' }), fallback] }])
    expect(discoverThemeTokens(d)).toEqual({ c: 'light-dark(a, b)' })
  })

  it('still reads a @supports group that is not a fallback', () => {
    const supported = {
      ...group([rule(':root', { '--c': '1px' })]),
      conditionText: '(color: light-dark(red, blue))',
    }
    expect(discoverThemeTokens(doc([{ cssRules: [supported] }]))).toEqual({ c: '1px' })
  })

  it('skips stylesheets that refuse access instead of throwing', () => {
    const hostile = {
      get cssRules() {
        throw new Error('SecurityError')
      },
    }
    const d = doc([hostile, { cssRules: [rule(':root', { '--survived': 'yes' })] }])
    expect(discoverThemeTokens(d)).toEqual({ survived: 'yes' })
  })

  it('returns an empty map when there is no document (SSR)', () => {
    expect(discoverThemeTokens(null)).toEqual({})
  })

  it('tolerates a document without styleSheets', () => {
    expect(discoverThemeTokens(doc(null))).toEqual({})
  })
})

describe('effectiveThemeValue', () => {
  // Restored rather than left behind: a leaked stub answers '' for every unknown property, which is
  // exactly the value the SSR test below asserts — it would then pass with or without the guard.
  const realGetComputedStyle = global.getComputedStyle
  afterEach(() => {
    global.getComputedStyle = realGetComputedStyle
  })

  it('reads the resolved value from the element', () => {
    const el = {}
    global.getComputedStyle = jest.fn(() => ({
      getPropertyValue: (p) => (p === '--color-primary' ? ' red ' : ''),
    }))
    expect(effectiveThemeValue('color-primary', el)).toBe('red')
    expect(global.getComputedStyle).toHaveBeenCalledWith(el)
  })

  it('is safe without a document', () => {
    expect(effectiveThemeValue('x', null)).toBe('')
  })

  it('is safe where getComputedStyle does not exist', () => {
    global.getComputedStyle = undefined
    expect(effectiveThemeValue('x', {})).toBe('')
  })
})

describe('groupThemeTokens', () => {
  it('groups by leading segment and sorts within a group', () => {
    expect(groupThemeTokens(['color-b', 'color-a', 'space-base', 'chat-x'])).toEqual({
      color: ['color-a', 'color-b'],
      space: ['space-base'],
      chat: ['chat-x'],
    })
  })

  it('keeps the two-word z-index family together', () => {
    expect(groupThemeTokens(['z-index-modal', 'z-index-overlay'])).toEqual({
      'z-index': ['z-index-modal', 'z-index-overlay'],
    })
  })
})

describe('summarizeStylesheet', () => {
  it('collects the :root theme properties a brand declares', () => {
    const css = `
      :root { --color-primary: red; --space-base: 8px }
      .footer a { color: white }
    `
    expect(summarizeStylesheet(css)).toEqual({
      customProperties: { 'color-primary': 'red', 'space-base': '8px' },
    })
  })

  it('treats a brand override on :root:root as theme too', () => {
    expect(summarizeStylesheet(':root:root { --a: 1 }')).toEqual({ customProperties: { a: '1' } })
  })

  it('ignores component-scoped properties and comments', () => {
    const css = '/* :root { --commented: 1 } */ .card { --private: 2px }'
    expect(summarizeStylesheet(css)).toEqual({ customProperties: {} })
  })

  it('is safe on empty or missing input', () => {
    expect(summarizeStylesheet('')).toEqual({ customProperties: {} })
    expect(summarizeStylesheet(null)).toEqual({ customProperties: {} })
  })
})

describe('resolveCustomProperties', () => {
  it('leaves a value without a reference as it is', () => {
    expect(resolveCustomProperties('rgb(1, 2, 3)', { a: 'x' })).toBe('rgb(1, 2, 3)')
  })

  it('replaces a reference with the token of the first scope that declares it', () => {
    expect(resolveCustomProperties('var(--a)', { a: 'own' }, { a: 'framework' })).toBe('own')
    expect(resolveCustomProperties('var(--a)', {}, { a: 'framework' })).toBe('framework')
  })

  it('replaces the references inside light-dark()', () => {
    expect(
      resolveCustomProperties('light-dark(var(--l), var(--d))', { l: 'white' }, { d: 'black' }),
    ).toBe('light-dark(white, black)')
  })

  it('follows a chain of references, across the scopes', () => {
    expect(
      resolveCustomProperties('var(--a)', { a: 'var(--b)' }, { b: 'light-dark(red, blue)' }),
    ).toBe('light-dark(red, blue)')
  })

  it('takes the fallback of a reference no scope declares', () => {
    expect(resolveCustomProperties('var(--missing, tomato)', {})).toBe('tomato')
  })

  it('keeps a reference that nothing declares and that has no fallback', () => {
    expect(resolveCustomProperties('var(--missing)', {})).toBe('var(--missing)')
  })

  it('ends for a token that refers to itself', () => {
    expect(resolveCustomProperties('var(--a)', { a: 'var(--a)' })).toBe('var(--a)')
  })

  it('tolerates scopes that are not there', () => {
    expect(resolveCustomProperties('var(--a)', undefined, null, { a: 'x' })).toBe('x')
  })
})
