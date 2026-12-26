// The brandable theme surface is the set of CSS custom properties the webapp declares on `:root`. It is
// deliberately NOT enumerated here any more: a hand-maintained copy had fallen ~160 properties behind,
// and a generated copy was still a second definition of values that already exist in the stylesheets.
//
// Who answers "which properties exist?" now:
//   • the admin UI — utils/themeTokens.js reads them from the loaded stylesheets (always current, and
//     it also knows what the ACTIVE brand resolved them to);
//   • the brand build — scripts/theme-catalog.ts reads webapp/assets/css/*.css when that directory is
//     reachable, which is how the typo warning works in this repo. A brand packaged in its own repo has
//     no webapp next to it, so there the check simply does not run.
//
// A brand overrides them by declaring `:root { --x: y }` in one of the stylesheets it lists under
// `assets.css`. The build raises that sheet's `:root` to `:root:root` when packing, so the brand wins
// where they win on specificity rather than on load order. It also RESOLVES those declarations and
// stores them in `theme.tokens`, which is how a value gets out of CSS and into a manifest or a mail.
import { FRAMEWORK_TOKENS } from './frameworkTokens.js'
import { darkOf, lightOf } from './lightDark.js'

import type { BrandingConfig, ColorScheme, EmailColorScheme, MapStyleId } from './schema.js'

/** The colour schemes a brand may declare (`theme.colorScheme`). */
export const COLOR_SCHEMES: readonly ColorScheme[] = ['light', 'dark', 'light dark']

/** The themes a brand may lay its e-mails out in (`theme.emailColorScheme`). */
export const EMAIL_COLOR_SCHEMES: readonly EmailColorScheme[] = ['light', 'dark']

/**
 * The theme a brand's e-mails are laid out in: the one it chose (`theme.emailColorScheme`), else light
 * wherever the brand has a light theme, and dark for a brand with only a dark theme. A config of an
 * older package has no such field and gets the same answer.
 */
export function emailColorSchemeOf(config: {
  theme?: Partial<BrandingConfig['theme']>
}): EmailColorScheme {
  const chosen = config.theme?.emailColorScheme
  if (chosen) {
    return chosen
  }
  return config.theme?.colorScheme === 'dark' ? 'dark' : 'light'
}

/** The map styles a brand may choose as a default (`map.defaultStyle`): the ones the maps offer. */
export const MAP_STYLE_IDS: readonly MapStyleId[] = [
  'outdoors',
  'navigation-night',
  'streets',
  'satellite',
  'dark',
]

/** Vanilla — no brand at all — has both schemes; every brand defaults to light (defaults.ts). */
export const VANILLA_COLOR_SCHEME: ColorScheme = 'light dark'

/**
 * The schemes of a serialised config, `undefined` meaning vanilla. An archive built before the field
 * existed carries none and is a brand: light, as it always was.
 */
export function colorSchemeOf(config?: { theme?: Partial<BrandingConfig['theme']> }): ColorScheme {
  if (!config) {
    return VANILLA_COLOR_SCHEME
  }
  return config.theme?.colorScheme ?? 'light'
}

/**
 * The framework's own primary colour — the value a brand that sets no `color-primary` falls back to.
 *
 * DERIVED from the token snapshot rather than written out here. It used to be a hand-kept literal with
 * a drift guard (scripts/theme-catalog.spec.ts) holding it against the stylesheets; now that the whole
 * framework palette ships with the package there is nothing left to keep in step, and the guard covers
 * the snapshot instead. Still exported: it is the answer to "what is the colour when nobody chose one",
 * which reads better than an index into a map at every call site.
 */
export const DEFAULT_COLOR_PRIMARY = FRAMEWORK_TOKENS['color-primary']

/**
 * The browser-chrome / PWA `theme_color` — the brand's primary colour, as a literal a manifest can use.
 *
 * SUPERSEDED by `resolveThemeColors`: the browser chrome now follows the page header's background in
 * both colour schemes, not the accent colour. Kept for brand repositories that still call it; nothing
 * in the webapp does.
 *
 * Not a field of its own: it is simply the `color-primary` entry of the brand's resolved theme tokens.
 * It was a scalar (`theme.themeColor`) while `color-primary` was the only value anything needed to
 * read out of CSS; once the build could resolve the whole palette, a dedicated field for one token was
 * a special case with nothing special about it. (Before that it was `metadata.themeColor`, which broke
 * for partial packages providing identity but no theme — hence the move into `theme` in the first
 * place.)
 *
 * `themeColor` is still READ, from archives built before `tokens` existed. Both fields are generated,
 * so no brand ever authored either one and nothing needs rewriting — but the ARCHIVE is an artifact
 * that outlives the build that made it: a running deployment mounts brand archives from a volume that
 * a new app image does not touch. Without this fallback such an archive composes to `tokens: {}` and
 * the network's browser chrome quietly reverts to ocelot green, with nothing in any log to say so.
 * Reading one dead field is a cheaper price than that. It can go once no 0.1.x archive is in the wild.
 */
export function resolveThemeColor(theme?: {
  tokens?: Record<string, string>
  /** @deprecated Archives built before 0.1.2 — superseded by `tokens['color-primary']`. */
  themeColor?: string
}): string {
  // Deliberate `||`, not `??`: an empty-string colour is not a usable value either, so it must fall
  // back like an absent one — for the legacy field too, which the old build wrote as '' when a brand
  // declared no --color-primary.
  /* eslint-disable @typescript-eslint/prefer-nullish-coalescing */
  return theme?.tokens?.['color-primary'] || theme?.themeColor || DEFAULT_COLOR_PRIMARY
  /* eslint-enable @typescript-eslint/prefer-nullish-coalescing */
}

/** One colour in the two colour schemes, each a literal a meta tag or a manifest can use. */
export interface ColorPair {
  light: string
  dark: string
}

/** The token the browser chrome follows: the page header's background — what sits right below it. */
export const THEME_COLOR_TOKEN = 'color-header-background'
/** The token the manifest's `background_color` (the splash screen) follows: the page itself. */
export const BACKGROUND_COLOR_TOKEN = 'background-color-base'

// `var(--name)` with no fallback — the only shape the framework's own colour tokens use. The tokens
// a brand declares come out of the build with their references already flattened (see
// scripts/lib/emailTheme.ts resolveTokens); the framework's snapshot is raw, and a meta tag cannot
// read `var()`. Anything this cannot resolve is left as it stands, and theme.spec.ts fails on a
// framework default that is no literal any more.
const VAR_REFERENCE = /var\(\s*--([\w-]+)\s*\)/g
const MAX_DEPTH = 8
// The same map, typed as a lookup that may miss: a reference can name a token that does not exist.
const FRAMEWORK_LOOKUP: Record<string, string | undefined> = FRAMEWORK_TOKENS

type Scheme = 'light' | 'dark'
interface BrandTokens {
  tokens?: Record<string, string>
  darkTokens?: Record<string, string>
}

/**
 * A token's value in one scheme, down to a literal: the scheme's half of a `light-dark()` pair first,
 * then the references in it — looked up where the stylesheet would find them, in the brand's palette
 * before the framework's. A brand that only repaints `--color-neutral-100` thereby moves the header
 * that inherits from it. The dark half of a brand token sits in `darkTokens` where it differs.
 */
function resolveScheme(
  value: string,
  scheme: Scheme,
  theme: BrandTokens | undefined,
  depth = 0,
): string {
  const half = scheme === 'light' ? lightOf(value) : darkOf(value)
  if (depth > MAX_DEPTH) {
    return half
  }
  return half.replace(VAR_REFERENCE, (whole, name: string) => {
    // Deliberate `||`: an empty string is no colour.
    /* eslint-disable @typescript-eslint/prefer-nullish-coalescing */
    const own =
      (scheme === 'dark' ? theme?.darkTokens?.[name] : undefined) ||
      theme?.tokens?.[name] ||
      undefined
    /* eslint-enable @typescript-eslint/prefer-nullish-coalescing */
    const target = own ?? FRAMEWORK_LOOKUP[name]
    return target === undefined ? whole : resolveScheme(target, scheme, theme, depth + 1)
  })
}

/**
 * A colour token of the brand in both schemes. A token set as `light-dark(a, b)` gives `a` and `b`,
 * one set as a single literal gives it twice, and a token the brand leaves alone gives the
 * framework's own pair — with whatever the brand repainted underneath it (the header inherits its
 * colours from the neutral scale).
 *
 * The brand's value wins as a whole, like in the stylesheet: a brand that sets the token to one
 * literal on a page with both schemes has meant it for both (the build warns about that).
 */
export function resolveColorPair(theme: BrandTokens | undefined, token: string): ColorPair {
  // Deliberate `||`, as in resolveThemeColor: an empty string is no colour.
  /* eslint-disable @typescript-eslint/prefer-nullish-coalescing */
  const own = theme?.tokens?.[token] || undefined
  const light = resolveScheme(own || FRAMEWORK_TOKENS[token], 'light', theme)
  // The build stores the light half in `tokens` and, where it differs, the dark half beside it. A
  // value that still holds a whole pair (a config that never went through the build) reads either way.
  const darkOwn = own && theme?.darkTokens?.[token]
  const dark = resolveScheme(darkOwn || own || FRAMEWORK_TOKENS[token], 'dark', theme)
  /* eslint-enable @typescript-eslint/prefer-nullish-coalescing */
  return { light, dark }
}

/**
 * The browser-chrome colour (`<meta name="theme-color">`, the PWA manifest's `theme_color`) in light
 * and in dark: the page header's background, so the bar above the page and the header read as one.
 */
export function resolveThemeColors(theme?: BrandTokens): ColorPair {
  return resolveColorPair(theme, THEME_COLOR_TOKEN)
}

/** The page's own background in light and in dark: the manifest's `background_color`. */
export function resolveBackgroundColors(theme?: BrandTokens): ColorPair {
  return resolveColorPair(theme, BACKGROUND_COLOR_TOKEN)
}
