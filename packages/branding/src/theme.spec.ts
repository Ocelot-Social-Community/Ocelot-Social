import assert from 'node:assert/strict'
import { test } from 'node:test'

import { FRAMEWORK_TOKENS } from '../dist/frameworkTokens.js'
import {
  DEFAULT_COLOR_PRIMARY,
  colorSchemeOf,
  emailColorSchemeOf,
  resolveBackgroundColors,
  resolveColorPair,
  resolveThemeColor,
  resolveThemeColors,
} from '../dist/theme.js'

test("resolveThemeColor is the brand's color-primary token, else the framework default", () => {
  assert.equal(resolveThemeColor({ tokens: { 'color-primary': 'rgb(1, 2, 3)' } }), 'rgb(1, 2, 3)')
  assert.equal(resolveThemeColor({ tokens: {} }), DEFAULT_COLOR_PRIMARY)
  assert.equal(resolveThemeColor({}), DEFAULT_COLOR_PRIMARY)
  assert.equal(resolveThemeColor(undefined), DEFAULT_COLOR_PRIMARY)
  // A brand that overrides OTHER tokens but not this one still gets the framework colour — the map
  // holds the brand's own declarations, so an absent key means "not chosen", not "no theme".
  assert.equal(resolveThemeColor({ tokens: { 'color-danger': 'red' } }), DEFAULT_COLOR_PRIMARY)
  // Pins the deliberate `||` over `??` (see theme.ts): an empty string is not a usable colour, so it
  // has to fall back like an absent one. Switching the operator would ship `theme_color: ""` into the
  // PWA manifest instead — a change that no other assertion here would notice.
  assert.equal(resolveThemeColor({ tokens: { 'color-primary': '' } }), DEFAULT_COLOR_PRIMARY)
})

// An archive built before `tokens` existed still carries the old scalar. A deployment mounts archives
// from a volume that a new app image does not rewrite, so this is a live shape, not history.
test('falls back to the pre-0.1.2 themeColor field of an older archive', () => {
  assert.equal(resolveThemeColor({ themeColor: 'rgb(1, 2, 3)' }), 'rgb(1, 2, 3)')
  // A NEW archive wins over the legacy field when a composition mixes the two.
  assert.equal(
    resolveThemeColor({ tokens: { 'color-primary': 'rgb(4, 5, 6)' }, themeColor: 'rgb(1, 2, 3)' }),
    'rgb(4, 5, 6)',
  )
  // The old build wrote '' when a brand declared no --color-primary — not a usable colour either.
  assert.equal(resolveThemeColor({ themeColor: '' }), DEFAULT_COLOR_PRIMARY)
})

// The constant is no longer written by hand; it has to keep meaning what its name says.
test("DEFAULT_COLOR_PRIMARY is the framework palette's own color-primary", () => {
  assert.equal(DEFAULT_COLOR_PRIMARY, FRAMEWORK_TOKENS['color-primary'])
})

test('colorSchemeOf: vanilla has both schemes, a brand has light unless it says otherwise', () => {
  assert.equal(colorSchemeOf(undefined), 'light dark')
  assert.equal(colorSchemeOf({}), 'light')
  assert.equal(colorSchemeOf({ theme: { tokens: {} } }), 'light')
  assert.equal(colorSchemeOf({ theme: { colorScheme: 'dark' } }), 'dark')
  assert.equal(colorSchemeOf({ theme: { colorScheme: 'light dark' } }), 'light dark')
})

// What a meta tag reads has to be a literal: no var() and no light-dark() may be left in it.
const LITERAL = /^(rgb|hsl|#)/

test('resolveThemeColors: the framework default is the header background, a literal in each scheme', () => {
  const colors = resolveThemeColors({ tokens: {} })
  assert.deepEqual(colors, { light: 'rgb(255, 255, 255)', dark: 'rgb(30, 29, 34)' })
  assert.match(colors.light, LITERAL)
  assert.match(colors.dark, LITERAL)
  // Without any theme, as in vanilla.
  assert.deepEqual(resolveThemeColors(undefined), colors)
  assert.deepEqual(resolveThemeColors({}), colors)
})

test('resolveThemeColors: a brand that sets light-dark() gets both of its halves', () => {
  assert.deepEqual(
    resolveThemeColors({
      tokens: { 'color-header-background': 'light-dark(rgb(1, 2, 3), rgb(4, 5, 6))' },
    }),
    { light: 'rgb(1, 2, 3)', dark: 'rgb(4, 5, 6)' },
  )
})

test('resolveThemeColors: one literal holds in both schemes', () => {
  assert.deepEqual(resolveThemeColors({ tokens: { 'color-header-background': 'rgb(1, 2, 3)' } }), {
    light: 'rgb(1, 2, 3)',
    dark: 'rgb(1, 2, 3)',
  })
})

test('resolveThemeColors: the accent colour no longer decides it', () => {
  assert.deepEqual(
    resolveThemeColors({ tokens: { 'color-primary': 'rgb(1, 2, 3)' } }),
    resolveThemeColors({ tokens: {} }),
  )
})

test('resolveColorPair: an empty string is no colour, it falls back like an absent one', () => {
  assert.deepEqual(
    resolveColorPair({ tokens: { 'color-header-background': '' } }, 'color-header-background'),
    resolveThemeColors({ tokens: {} }),
  )
})

test('resolveColorPair: a var() onto a framework token is flattened', () => {
  assert.deepEqual(
    resolveColorPair(
      {
        tokens: {
          'color-header-background': 'light-dark(var(--color-neutral-0), var(--color-neutral-100))',
        },
      },
      'color-header-background',
    ),
    { light: 'rgb(25, 23, 28)', dark: 'rgb(255, 255, 255)' },
  )
  // What no framework token answers stays as it stands, rather than being dropped.
  assert.equal(
    resolveColorPair({ tokens: { x: 'var(--nothing-like-this)' } }, 'x').light,
    'var(--nothing-like-this)',
  )
})

test('resolveBackgroundColors: the page background in each scheme', () => {
  assert.deepEqual(resolveBackgroundColors(undefined), {
    light: 'rgb(255, 255, 255)',
    dark: 'rgb(25, 23, 28)',
  })
})

test('resolveColorPair: the built archive keeps the light half in tokens and the dark one in darkTokens', () => {
  const theme = {
    tokens: { 'color-header-background': 'rgb(1, 2, 3)' },
    darkTokens: { 'color-header-background': 'rgb(4, 5, 6)' },
  }
  assert.deepEqual(resolveThemeColors(theme), { light: 'rgb(1, 2, 3)', dark: 'rgb(4, 5, 6)' })
  // A dark half of a token the brand did not set is nobody's: the framework's own pair stands.
  assert.deepEqual(
    resolveThemeColors({ tokens: {}, darkTokens: { 'color-header-background': 'red' } }),
    resolveThemeColors({ tokens: {} }),
  )
})

// The header inherits its colours from the neutral scale; a brand that repaints only the scale has
// moved the header too, though it never declared the header token.
test("resolveThemeColors: the header follows the brand's repainted neutral scale", () => {
  assert.deepEqual(
    resolveThemeColors({
      tokens: { 'color-neutral-100': 'rgb(1, 2, 3)', 'color-neutral-5': 'rgb(4, 5, 6)' },
    }),
    { light: 'rgb(1, 2, 3)', dark: 'rgb(4, 5, 6)' },
  )
  // The dark half of a scale token sits in darkTokens, where it differs from the light one.
  assert.deepEqual(
    resolveThemeColors({
      tokens: { 'color-neutral-100': 'rgb(1, 2, 3)', 'color-neutral-5': 'rgb(4, 5, 6)' },
      darkTokens: { 'color-neutral-5': 'rgb(7, 8, 9)' },
    }),
    { light: 'rgb(1, 2, 3)', dark: 'rgb(7, 8, 9)' },
  )
  // One scale token repainted, the other the framework's: each half reads its own.
  assert.deepEqual(resolveThemeColors({ tokens: { 'color-neutral-100': 'rgb(1, 2, 3)' } }), {
    light: 'rgb(1, 2, 3)',
    dark: 'rgb(30, 29, 34)',
  })
  // The header token the brand declares itself still wins over what it would inherit.
  assert.deepEqual(
    resolveThemeColors({
      tokens: { 'color-header-background': 'rgb(9, 9, 9)', 'color-neutral-100': 'rgb(1, 2, 3)' },
    }),
    { light: 'rgb(9, 9, 9)', dark: 'rgb(9, 9, 9)' },
  )
})

test("resolveBackgroundColors: the page background follows the brand's repainted neutral scale", () => {
  assert.deepEqual(
    resolveBackgroundColors({ tokens: { 'color-neutral-100': 'rgb(1, 2, 3)' } }).light,
    'rgb(1, 2, 3)',
  )
})

test('emailColorSchemeOf: the one chosen, else light where the brand has a light theme, else dark', () => {
  assert.equal(emailColorSchemeOf({}), 'light')
  assert.equal(emailColorSchemeOf({ theme: { colorScheme: 'light' } }), 'light')
  assert.equal(emailColorSchemeOf({ theme: { colorScheme: 'light dark' } }), 'light')
  assert.equal(emailColorSchemeOf({ theme: { colorScheme: 'dark' } }), 'dark')
  assert.equal(
    emailColorSchemeOf({ theme: { colorScheme: 'dark', emailColorScheme: null } }),
    'dark',
  )
  assert.equal(
    emailColorSchemeOf({ theme: { colorScheme: 'light dark', emailColorScheme: 'dark' } }),
    'dark',
  )
  assert.equal(
    emailColorSchemeOf({ theme: { colorScheme: 'light dark', emailColorScheme: 'light' } }),
    'light',
  )
})
