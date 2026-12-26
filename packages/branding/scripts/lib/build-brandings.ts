// Core of the brand build, shared by build-brand-archive.ts (single-brand CLI + --watch), the dev
// scanner (build-dev-brandings.ts) and the maintenance generator (build-maintenance-branding.ts).
// Bundles a brand into ONE `<id>.tar.gz` as a LIBRARY of bucket instances: manifest.json +
// fragments/<type>.<name>.json (one sparse fragment per instance) + assets/ + html/. Consumers (webapp
// serverMiddleware, branding plugin, backend bootstrap, maintenance) read the manifest and COMPOSE the
// effective config (discover.composeArchive).
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, join, posix, resolve } from 'node:path'

import postcss from 'postcss'

import { BUCKET_NAMES, extractBucket, instanceFile, splitConfig } from '../../dist/buckets.js'
import { brandingDefaults } from '../../dist/defaults.js'
import { FRAMEWORK_TOKENS } from '../../dist/frameworkTokens.js'
import { deepMerge } from '../../dist/internal.js'
import { writeTarGz } from '../../dist/tar.js'
import { THEME_COLOR_TOKEN } from '../../dist/theme.js'
import { SCHEMA_VERSION } from '../../dist/version.js'
import { catalogAvailable, computeCatalog } from '../theme-catalog.ts'

import { customPropertiesIn } from './css.ts'
import { buildEmailBrandingCss, resolveTokens } from './emailTheme.ts'
import { readImage } from './imageSize.ts'
import { loadConfig } from './load-config.ts'

import type { ArchiveInstanceEntry } from '../../dist/buckets.js'
import type { BrandingConfig, CustomButton } from '../../dist/index.js'

interface TarEntry {
  name: string
  data: Buffer
}
interface BrandPkg {
  brandId?: string
  name?: string
  version?: string
}

export interface BuiltArchive {
  id: string
  version: string | null
  label: string
  gz: Buffer
  entries: TarEntry[]
  warnings: string[]
}
export interface PublishedArchive extends BuiltArchive {
  dir: string
  latest: string
  versioned: string | null
}

/** Where the backend expects a brand's e-mail stylesheet (overlayRuntimeFiles strips the `emails/`). */
const EMAIL_BRANDING_CSS = 'emails/templates/includes/branding.css'

// Recursively collect a directory's files as tar entries keyed by their path relative to the brand
// root (e.g. dir='assets' → 'assets/logo.svg').
function collectFiles(dir: string, prefix: string, entries: TarEntry[]): void {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    const rel = prefix ? `${prefix}/${name}` : name
    if (statSync(full).isDirectory()) {
      collectFiles(full, rel, entries)
    } else {
      entries.push({ name: rel, data: readFileSync(full) })
    }
  }
}

// A brand-relative asset path (namespaced to /branding/<id>/…). Absolute /… and http(s):/data:/
// mailto: paths are framework/external and left untouched — in any case, as URL schemes are (RFC 3986).
const isRelativeAsset = (v: unknown): v is string =>
  typeof v === 'string' &&
  v.length > 0 &&
  !v.startsWith('/') &&
  !/^(https?:|data:|mailto:)/i.test(v)

function namespacePath(value: string, id: string, brandDir: string, warnings: string[]): string {
  if (!isRelativeAsset(value)) {
    return value
  }
  if (!existsSync(join(brandDir, value))) {
    warnings.push(`  ! ${id}: referenced asset not found: ${value}`)
  }
  return `/branding/${id}/${value}`
}

const LOGO_KEYS = [
  'headerPath',
  'headerTabletPath',
  'headerMobilePath',
  'signupPath',
  'welcomePath',
  'logoutPath',
  'passwordResetPath',
] as const

/**
 * The logos of a theme the brand does not have: `logos.dark` (and the header button's
 * `customButton.dark` icon) with `theme.colorScheme: 'light'`, or `light` with `'dark'`. They would
 * never be shown, which is most likely a forgotten
 * `colorScheme`. The `welcomePath` of the theme the e-mails are laid out in (`theme.emailColorScheme`)
 * is left out: the mails are not the webapp, so a brand with only a dark theme gives its light mails a
 * logo for a light ground there, and one that lays its mails out in the dark theme the other way round.
 */
export function unusedThemeLogos(id: string, config: BrandingConfig): string[] {
  const scheme = config.theme.colorScheme
  if (scheme === 'light dark') {
    return []
  }
  const unused = scheme === 'light' ? 'dark' : 'light'
  // The theme of the mails; a config of an older package has none, its mails are light.
  const mailScheme = (config.theme as Partial<BrandingConfig['theme']>).emailColorScheme ?? 'light'
  // A resolved config of an older package (a `.mjs` export) has no theme blocks: nothing named.
  const own =
    (config.logos[unused] as unknown as Record<string, string | null | undefined> | undefined) ?? {}
  const named = LOGO_KEYS.filter(
    (k) => own[k] != null && !(unused === mailScheme && k === 'welcomePath'),
  ).map((k) => `logos.${unused}.${k}`)
  // The header button's icon of that theme is as unused.
  const button = (config.headerMenu as { customButton?: CustomButton } | undefined)?.customButton
  if (button?.[unused]?.iconPath != null) {
    named.push(`headerMenu.customButton.${unused}.iconPath`)
  }
  if (named.length === 0) {
    return []
  }
  return [
    `  ! ${id}: ${named.join(', ')} ${named.length === 1 ? 'is' : 'are'} never shown — ` +
      `theme.colorScheme is '${scheme}', so the brand has no ${unused} theme`,
  ]
}

/**
 * A resolved config of an older package (a `.mjs` export) has no `logos.light` and `logos.dark`, and
 * no `theme.emailColorScheme`. Fill them with the framework's own values, so that every reader sees
 * them and a brand that names none is not taken for one that customises its logos or its theme.
 * Explicit values stay unchanged.
 */
function withThemeLogoBlocks(config: BrandingConfig): void {
  const themeBlock = config.theme as Partial<BrandingConfig['theme']>
  themeBlock.emailColorScheme ??= brandingDefaults.theme.emailColorScheme
  const logos = config.logos as Partial<Pick<BrandingConfig['logos'], 'light' | 'dark'>>
  for (const theme of ['light', 'dark'] as const) {
    logos[theme] ??= structuredClone(brandingDefaults.logos[theme])
  }
}

/** Rewrite the known asset-path fields of a resolved config to the namespaced served location. The
 *  dynamic-key writes operate on loose record views (trusted, schema-fixed keys — see eslint config). */
function namespaceConfig(
  config: BrandingConfig,
  id: string,
  brandDir: string,
  warnings: string[],
): BrandingConfig {
  const ns = (v: string): string => namespacePath(v, id, brandDir, warnings)
  const c = structuredClone(config)

  const logos = c.logos as unknown as Record<string, string | undefined>
  for (const k of LOGO_KEYS) {
    const val = logos[k]
    if (val != null) {
      logos[k] = ns(val)
    }
  }
  // A theme's own logos: the same places, each one optional.
  for (const theme of ['light', 'dark'] as const) {
    const own = c.logos[theme] as unknown as Record<string, string | null | undefined>
    for (const k of LOGO_KEYS) {
      const val = own[k]
      if (val != null) {
        own[k] = ns(val)
      }
    }
  }
  c.metadata.ogImage = ns(c.metadata.ogImage) // ogImage is always set (merged default)
  if (Array.isArray(c.assets.css)) {
    c.assets.css = c.assets.css.map(ns)
  }
  if (c.assets.favicon != null) {
    c.assets.favicon = ns(c.assets.favicon)
  }
  if (c.assets.icon != null) {
    c.assets.icon = ns(c.assets.icon)
  }
  const html = c.assets.html as Record<string, Record<string, string>>
  for (const page of Object.keys(html)) {
    const locales = html[page]
    for (const locale of Object.keys(locales)) {
      locales[locale] = ns(locales[locale])
    }
  }
  // Brand web-font files live in the served assets folder too.
  // The header's custom-button icon is a brand asset like any logo (it used to be a framework-served
  // /img/custom/… path, which is why it was missed here at first).
  const customButton = c.headerMenu.customButton as unknown as Record<string, string | undefined>
  if (customButton.iconPath != null) {
    customButton.iconPath = ns(customButton.iconPath)
  }
  // The icon a theme has of its own is a brand asset too.
  for (const theme of ['light', 'dark'] as const) {
    const own = c.headerMenu.customButton[theme]
    if (own?.iconPath != null) {
      own.iconPath = ns(own.iconPath)
    }
  }
  return c
}

/** Read the brand's package.json once (or null). */
function readBrandPkg(brandDir: string): BrandPkg | null {
  const pkgPath = join(brandDir, 'package.json')
  if (!existsSync(pkgPath)) {
    return null
  }
  try {
    return JSON.parse(readFileSync(pkgPath, 'utf8')) as BrandPkg
  } catch {
    return null
  }
}

export function brandId(brandDir: string): string {
  const pkg = readBrandPkg(brandDir)
  if (pkg?.brandId) {
    return pkg.brandId
  }
  if (pkg?.name) {
    return pkg.name.replace(/-branding$/, '')
  }
  return basename(brandDir)
}

/**
 * The brand's published version = its package.json `version` (single source) verbatim, or null only
 * when there is no package.json / no version field. NOTE: `0.0.0` is NOT hidden — a brand always
 * carries the version it declares, so the archive is always versioned. Bump the brand's package.json
 * `version` to give it a real one.
 */
export function brandVersion(brandDir: string): string | null {
  return readBrandPkg(brandDir)?.version ?? null
}

// `.ts` (type-checked against the schema) or `.mjs` (plain ESM, no TypeScript). No `.js`: whether that
// loads as ESM or CommonJS depends on the brand repo's package.json, and no consumer accepted it anyway.
export function findConfig(brandDir: string): string | null {
  for (const name of ['brand.config.ts', 'brand.config.mjs']) {
    const p = join(brandDir, name)
    if (existsSync(p)) {
      return p
    }
  }
  return null
}

// A locale-code directory name (2–3 letters + optional region), e.g. 'en', 'de', 'pt-BR'. Plus a
// denylist for the legacy non-locale folders some brands still carry under locales/ (tmp/, html/).
// (Fully bounded + anchored quantifiers → no catastrophic backtracking; the heuristic is a false alarm.)
// eslint-disable-next-line security/detect-unsafe-regex
const LOCALE_CODE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/
const LEGACY_LOCALE_DIRS = new Set(['tmp', 'html'])

/**
 * Read a brand's i18n override files under `<brandDir>/locales/` and deep-merge them into
 * `config.locales` — so a brand can author overrides as conventional JSON instead of inline in
 * brand.config. Two layouts, both supported and mergeable:
 *   • `locales/<code>.json`            — the whole locale in one file.
 *   • `locales/<code>/<feature>.json`  — MODULAR: a locale split into per-feature namespace files, all
 *                                        merged into that locale's tree (filename organisational; the
 *                                        content uses the app's real key paths). Lets a feature own its
 *                                        locale slice; the build "links" them via deep-merge.
 * A file WINS over an inline `config.locales[code]`; within a locale, files merge in sorted order (deep,
 * later wins). The RUNTIME is unchanged (locales still ride in the composed config). Non-locale folders
 * (legacy `locales/tmp` / `locales/html`, or anything not matching a locale code) are ignored.
 */
/**
 * A brand authors its theme as CSS. This reads the stylesheets it lists under `assets.css` for two
 * purposes, and stores nothing else about the theme:
 *
 *  1. `theme.tokens` — the brand's own `:root` declarations with every `var()` flattened against the
 *     framework palette. Those consumers have no browser to resolve custom properties for them (the
 *     PWA manifest is generated per request; the maintenance page is static HTML), so the values have
 *     to travel as literals. Read from an UNCONDITIONAL `:root` only: a value that holds just inside
 *     `@media (prefers-color-scheme: dark)` would be shipped as if it always applied.
 *  2. The specificity guarantee. A brand's `:root` only outranks the framework's `:root` by being
 *     loaded later, and it is not: with `build.extractCSS: false` the app CSS is injected by
 *     vue-style-loader during hydration, AFTER anything the server put in <head>. So the packed copy
 *     of each stylesheet has its `:root` selectors rewritten to `:root:root`, which wins on
 *     specificity no matter the order. The brand's source file is untouched — only what ships changes.
 */
/**
 * A brand with both schemes ('light dark') whose stylesheet sets a colour as ONE literal: that colour
 * then holds in light and dark alike — a white header in the middle of a dark page. A `light-dark()`
 * pair, or a var() onto a framework token (which carries its own pair), is what such a brand means.
 */
const NAMED_COLOURS = new Set([
  'aliceblue',
  'antiquewhite',
  'aqua',
  'aquamarine',
  'azure',
  'beige',
  'bisque',
  'black',
  'blanchedalmond',
  'blue',
  'blueviolet',
  'brown',
  'burlywood',
  'cadetblue',
  'chartreuse',
  'chocolate',
  'coral',
  'cornflowerblue',
  'cornsilk',
  'crimson',
  'cyan',
  'darkblue',
  'darkcyan',
  'darkgoldenrod',
  'darkgray',
  'darkgreen',
  'darkgrey',
  'darkkhaki',
  'darkmagenta',
  'darkolivegreen',
  'darkorange',
  'darkorchid',
  'darkred',
  'darksalmon',
  'darkseagreen',
  'darkslateblue',
  'darkslategray',
  'darkslategrey',
  'darkturquoise',
  'darkviolet',
  'deeppink',
  'deepskyblue',
  'dimgray',
  'dimgrey',
  'dodgerblue',
  'firebrick',
  'floralwhite',
  'forestgreen',
  'fuchsia',
  'gainsboro',
  'ghostwhite',
  'gold',
  'goldenrod',
  'gray',
  'green',
  'greenyellow',
  'grey',
  'honeydew',
  'hotpink',
  'indianred',
  'indigo',
  'ivory',
  'khaki',
  'lavender',
  'lavenderblush',
  'lawngreen',
  'lemonchiffon',
  'lightblue',
  'lightcoral',
  'lightcyan',
  'lightgoldenrodyellow',
  'lightgray',
  'lightgreen',
  'lightgrey',
  'lightpink',
  'lightsalmon',
  'lightseagreen',
  'lightskyblue',
  'lightslategray',
  'lightslategrey',
  'lightsteelblue',
  'lightyellow',
  'lime',
  'limegreen',
  'linen',
  'magenta',
  'maroon',
  'mediumaquamarine',
  'mediumblue',
  'mediumorchid',
  'mediumpurple',
  'mediumseagreen',
  'mediumslateblue',
  'mediumspringgreen',
  'mediumturquoise',
  'mediumvioletred',
  'midnightblue',
  'mintcream',
  'mistyrose',
  'moccasin',
  'navajowhite',
  'navy',
  'oldlace',
  'olive',
  'olivedrab',
  'orange',
  'orangered',
  'orchid',
  'palegoldenrod',
  'palegreen',
  'paleturquoise',
  'palevioletred',
  'papayawhip',
  'peachpuff',
  'peru',
  'pink',
  'plum',
  'powderblue',
  'purple',
  'rebeccapurple',
  'red',
  'rosybrown',
  'royalblue',
  'saddlebrown',
  'salmon',
  'sandybrown',
  'seagreen',
  'seashell',
  'sienna',
  'silver',
  'skyblue',
  'slateblue',
  'slategray',
  'slategrey',
  'snow',
  'springgreen',
  'steelblue',
  'tan',
  'teal',
  'thistle',
  'tomato',
  'turquoise',
  'violet',
  'wheat',
  'white',
  'whitesmoke',
  'yellow',
  'yellowgreen',
])

/**
 * A brand that opts into both schemes but gives a token ONE colour — the dark theme then shows the
 * light value.
 *
 * Only a token the framework itself declares as a light-dark() pair is checked: there a literal
 * really does replace two values with one. A token the framework keeps single (the primary, success
 * and danger colours, which are meant to be the same in both schemes), the brand's own variables and
 * third-party ones are none of this check's business — flagging them buried the real findings under
 * dozens of warnings. `transparent` and `color-mix(var(…))` are skipped for the same reason: the first
 * is the same in both schemes, the second follows whatever its variables do.
 */
export function singleSchemeColours(
  id: string,
  colorScheme: string,
  declared: Record<string, string>,
  framework: Record<string, string> = FRAMEWORK_TOKENS,
): string[] {
  if (colorScheme !== 'light dark') {
    return []
  }
  return Object.entries(declared)
    .filter(([name, value]) => {
      if (!Object.hasOwn(framework, name) || !framework[name].includes('light-dark(')) {
        return false
      }
      const v = value.trim()
      if (v.includes('var(')) {
        return false
      }
      return (
        /^(#|rgba?\(|hsla?\(|hwb\(|lab\(|lch\(|oklab\(|oklch\(|color\(|color-mix\()/i.test(v) ||
        NAMED_COLOURS.has(v.toLowerCase())
      )
    })
    .map(
      ([name]) =>
        `  ! ${id}: --${name} is one colour for both schemes — declare it as light-dark(light, dark)`,
    )
}

function loadThemeFromStylesheets(
  dir: string,
  id: string,
  config: BrandingConfig,
  warnings: string[],
): Record<string, string> {
  const declared: Record<string, string> = {}
  const unconditional: Record<string, string> = {}
  for (const rel of config.assets.css) {
    const file = join(dir, rel)
    if (!existsSync(file)) {
      warnings.push(`  ! ${id}: assets.css lists '${rel}', which does not exist`)
      continue
    }
    const css = readFileSync(file, 'utf8')
    try {
      Object.assign(declared, customPropertiesIn(css))
      Object.assign(unconditional, customPropertiesIn(css, { topLevelOnly: true }))
    } catch (err) {
      // A brand's own file — warn and carry on with what the other sheets declared, rather than
      // failing everyone else's build over one unparseable stylesheet.
      warnings.push(
        `  ! ${id}: assets.css '${rel}' is not parseable CSS — ${(err as Error).message}`,
      )
    }
  }
  // Resolved against the FRAMEWORK palette, then narrowed back to the brand's own keys: a brand may
  // well write `--color-primary: var(--color-neutral-0)`, which only means something with the
  // framework's map at hand — but storing what that map contributed would freeze it into the archive.
  const merged = { ...FRAMEWORK_TOKENS, ...unconditional }
  const resolved = resolveTokens(merged)
  config.theme.tokens = Object.fromEntries(
    Object.keys(unconditional)
      .filter((name) => Object.hasOwn(resolved, name))
      .map((name) => [name, resolved[name]]),
  )
  // The dark halves, for what has one: `tokens` keeps the light half of a light-dark() pair, and the
  // browser chrome in dark mode needs the other. Only where it differs — a single literal is the same
  // in both schemes and needs no entry.
  const resolvedDark = resolveTokens(merged, 'dark')
  config.theme.darkTokens = Object.fromEntries(
    Object.keys(config.theme.tokens)
      .filter((name) => Object.hasOwn(resolvedDark, name) && resolvedDark[name] !== resolved[name])
      .map((name) => [name, resolvedDark[name]]),
  )
  // Unconditional only: a literal that holds just inside a media rule is the dark half of a pair the
  // brand may well have written as light-dark() on :root.
  warnings.push(...singleSchemeColours(id, config.theme.colorScheme, unconditional))
  if (!unconditional[THEME_COLOR_TOKEN] && declared[THEME_COLOR_TOKEN]) {
    warnings.push(
      `  ! ${id}: --${THEME_COLOR_TOKEN} is only declared inside an at-rule, so it cannot become the` +
        ` browser-chrome colour — declare it on a plain ':root' as well`,
    )
  }
  return declared
}

/**
 * `assets.tokens` — the stylesheet that may only declare names of the framework. Checks it and folds it
 * into `assets.css`, as the last sheet, so that nothing after the build has to know about it.
 *
 * Without the field it only warns. With it, it THROWS, unlike the other findings of this build: a brand
 * that names this file asks for exactly this check, and a file that cannot be read or parsed cannot be checked. Every declaration counts, whatever
 * its selector or at-rule: a name the framework does not know does nothing anywhere.
 */
function foldTokenStylesheet(
  dir: string,
  id: string,
  config: BrandingConfig,
  warnings: string[],
): void {
  const rel = config.assets.tokens
  if (rel == null) {
    // A warning, never an error: a brand is free to leave it out, but then nothing tells it when a
    // token it sets is renamed or removed.
    warnings.push(
      `  ! ${id}: no assets.tokens — framework token overrides in a file of their own are checked ` +
        `against the framework, so a renamed or removed token fails the build instead of doing ` +
        `nothing (README: "Framework tokens in a file of their own")`,
    )
    return
  }
  const fail = (reason: string): never => {
    throw new Error(`${id}: assets.tokens '${rel}' ${reason}`)
  }
  // Only what lies under assets/ is packed, and only what is packed gets its `:root` raised. Asked of
  // the normalized path: `assets/../tokens.css` starts like one that does and is none.
  const path = posix.normalize(rel)
  if (!path.startsWith('assets/')) {
    fail('must be a file under assets/')
  }
  // The webapp serves a stylesheet by its extension: under any other the browser does not apply it.
  if (!path.toLowerCase().endsWith('.css')) {
    fail('must be a .css file')
  }
  const file = join(dir, path)
  if (!existsSync(file)) {
    fail('does not exist')
  }
  const unknown = new Set<string>()
  try {
    postcss.parse(readFileSync(file, 'utf8')).walkDecls(/^--/, (decl) => {
      if (!Object.hasOwn(FRAMEWORK_TOKENS, decl.prop.slice(2))) {
        unknown.add(decl.prop)
      }
    })
  } catch (err) {
    fail(`is not parseable CSS — ${(err as Error).message}`)
  }
  if (unknown.size) {
    fail(
      `declares names that are no framework token: ${[...unknown].join(', ')}. Renamed or removed ` +
        `tokens are named in the release notes; variables of your own belong in a stylesheet listed ` +
        `in assets.css.`,
    )
  }
  config.assets.css = [
    ...config.assets.css.filter((sheet) => posix.normalize(sheet) !== path),
    path,
  ]
  config.assets.tokens = null
}

/**
 * `:root` → `:root:root` in a packed stylesheet — see loadThemeFromStylesheets for why.
 *
 * Rewrites SELECTORS, which is why it parses rather than replaces text: to a regex a `}` inside a
 * string or a comment looks exactly like the end of a rule, so `content: "}:root {"` used to come out
 * of the build silently altered. Everything postcss did not touch is re-serialised from its original
 * raws, so the packed file keeps the author's formatting verbatim.
 *
 * An unparseable stylesheet is shipped unchanged: it loses the specificity boost, which is a styling
 * problem for that one brand, rather than failing a build that may cover many. loadThemeFromStylesheets
 * has already warned about the same file by the time we get here.
 */
export function outSpecifyRoot(css: string): string {
  let root
  try {
    root = postcss.parse(css)
  } catch {
    return css
  }
  root.walkRules((rule) => {
    rule.selectors = rule.selectors.map((s) => s.replace(/^:root(?!:root)/, ':root:root'))
  })
  return root.toString()
}

function loadLocaleFiles(
  dir: string,
  id: string,
  config: BrandingConfig,
  warnings: string[],
): void {
  const localesDir = join(dir, 'locales')
  if (!existsSync(localesDir)) {
    return
  }
  const merge = (code: string, file: string, label: string): void => {
    try {
      const strings = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
      config.locales[code] = deepMerge(config.locales[code] ?? {}, strings)
    } catch {
      warnings.push(`  ! ${id}: invalid locale JSON: ${label}`)
    }
  }
  const entries = readdirSync(localesDir, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : 1,
  )
  for (const entry of entries) {
    if (entry.isFile() && entry.name.endsWith('.json')) {
      merge(basename(entry.name, '.json'), join(localesDir, entry.name), `locales/${entry.name}`)
    } else if (
      entry.isDirectory() &&
      LOCALE_CODE.test(entry.name) &&
      !LEGACY_LOCALE_DIRS.has(entry.name)
    ) {
      const code = entry.name
      const featureFiles = readdirSync(join(localesDir, code))
        .filter((n) => n.endsWith('.json'))
        .sort()
      for (const f of featureFiles) {
        merge(code, join(localesDir, code, f), `locales/${code}/${f}`)
      }
    }
  }
}

// Levenshtein edit distance (single-row rolling — bounded, build-time only).
function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j]
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return row[b.length]
}

/**
 * Warn on a declared custom property that is a near-miss of a known theme token (likely a typo → a
 * silent no-op at runtime). The set is intentionally OPEN — a brand may define custom `--vars` for its CSS
 * — so only CLOSE matches are flagged (edit distance ≤ 2, similar length), never every unknown key.
 */
function warnThemeTokenTypos(
  declared: Record<string, string>,
  id: string,
  warnings: string[],
): void {
  // Live from the webapp's stylesheets. Where they are not reachable (a brand's own repo) there is
  // nothing to compare against, and a guess would produce false warnings — so skip the check.
  //
  // Excluded from coverage rather than tested: reaching it needs `../../../webapp/assets/css` to be
  // absent, which inside this monorepo it never is, and `catalogAvailable()` is called without the
  // directory argument it accepts — so no seam exists to drive it from a spec. The guard was equally
  // unexercised before, it was simply invisible: as a single-line `if (...) return` the line counted
  // as covered because the condition ran. Removing this pragma requires threading a `cssDir` through
  // `buildBrandArchive`, not just a new test.
  /* node:coverage ignore next 3 */
  if (!catalogAvailable()) {
    return
  }
  const known = Object.keys(computeCatalog())
  for (const key of Object.keys(declared)) {
    if (known.includes(key)) {
      continue
    }
    const near = known.find(
      (k) => Math.abs(k.length - key.length) <= 1 && editDistance(key, k) <= 2,
    )
    if (near) {
      warnings.push(`  ! ${id}: --${key} is not a known theme token — did you mean --${near}?`)
    }
  }
}

// Stylesheet SOURCE formats. The archive packs assets/ verbatim and the runtime only ever injects the
// files listed in `assets.css` as <link rel=stylesheet> — nothing compiles. So a source stylesheet in
// a brand is always dead weight.
const STYLE_SOURCE_EXT = /\.(scss|sass|less|styl)$/i

/**
 * Warn on a SOURCE stylesheet under assets/. Brands migrated from the old mechanism still carry the
 * build-time `assets/styles/imports/_branding.scss` overlay, which the webapp Dockerfile used to copy
 * over webapp/ before `yarn build`. The nuxt bundle is brand-agnostic now — that file is packed into
 * the archive but NEVER compiled or served, so every rule in it silently stopped applying. Port it to
 * plain CSS (resolving SCSS variables to literals / `var(--…)` theme tokens) and list it in
 * `assets.css`, which IS injected at runtime.
 */
function warnUncompiledStylesheets(entries: TarEntry[], id: string, warnings: string[]): void {
  for (const entry of entries) {
    if (!entry.name.startsWith('assets/') || !STYLE_SOURCE_EXT.test(entry.name)) {
      continue
    }
    warnings.push(
      `  ! ${id}: ${entry.name} is a SOURCE stylesheet — it is packed but NEVER compiled or served. ` +
        `Port it to plain CSS and list it in assets.css.`,
    )
  }
}

/**
 * The size an install icon is USEFUL at: browsers pick the PWA install / splash icon at up to 512px
 * square, so anything smaller is upscaled to fill that slot. The manifest no longer *claims* this size
 * for a smaller file (it declares the measured one — `assets.iconSizes`), which is why the check below
 * reads as advice about the artwork rather than as a mismatch with a declaration.
 */
const ICON_MIN_PX = 512

/**
 * Measure `assets.icon` into `assets.iconSizes` and warn when the file cannot do the job the slot
 * exists for: the iOS home-screen icon and the PWA install icon. Both consume it as a fixed-size square
 * bitmap, and neither reports back — a wrong file shows up as a stretched or blurred icon on someone's
 * phone, or as no icon at all, long after the build that accepted it.
 *
 * MUTATES the config, so it has to run BEFORE namespaceConfig: what it writes travels into the archive
 * as data the manifest reads back (webapp/server-middleware/manifest.js). A size that cannot be
 * measured stays null and the manifest then declares none, which is the honest answer — better than
 * the fixed 192/512 pair it used to assert about every file.
 *
 * Warnings only, like every other check here: a brand's icon is not worth failing a deployment over,
 * and the slot is optional to begin with.
 */
function resolveIconAsset(
  dir: string,
  id: string,
  config: BrandingConfig,
  warnings: string[],
): void {
  // Never inherited from an author: the whole point is that it describes the file this build read.
  config.assets.iconSizes = null

  const rel = config.assets.icon
  if (rel == null) {
    // The slot being empty is the ONE case with no file to point at, and it is also the one that used
    // to pass silently while every brand shipped an unreferenced assets/icon.png — the vanilla ocelot
    // then served as apple-touch-icon and PWA icon on every branded instance. Say so.
    warnings.push(
      `  ! ${id}: no assets.icon — the iOS home-screen and PWA install icons fall back to the ` +
        `framework's own, so a branded instance installs under the vanilla icon; ship a ` +
        `${ICON_MIN_PX}px square PNG and name it here`,
    )
    return
  }
  // Only a brand-relative path names a file this build can read; an external URL or an absolute
  // framework path is not ours to inspect (see namespacePath).
  if (!isRelativeAsset(rel)) {
    return
  }
  const file = join(dir, rel)
  if (!existsSync(file)) {
    return
  } // already reported by namespacePath as "referenced asset not found"

  // existsSync says a path RESOLVES, not that it can be read as a file: a directory passes it and then
  // throws EISDIR here, as does an unreadable file (EACCES) or a mid-build I/O error. Every other
  // verdict in this function is a warning, and the slot is optional to begin with — a brand's icon must
  // not be the one thing that aborts the archive.
  let bytes
  try {
    bytes = readFileSync(file)
  } catch (err) {
    warnings.push(`  ! ${id}: assets.icon '${rel}' cannot be read — ${(err as Error).message}`)
    return
  }

  const image = readImage(bytes)
  if (!image) {
    warnings.push(`  ! ${id}: assets.icon '${rel}' is not an image format this build recognises`)
    return
  }
  if (!image.raster) {
    // The consumers label the icon by EXTENSION, so this travels into the manifest as
    // `type: image/svg+xml` — and a browser that took the declared type at its word drops an install
    // icon it will not rasterise, rather than falling back to sniffing the file.
    warnings.push(
      `  ! ${id}: assets.icon '${rel}' is ${image.format.toUpperCase()}, not a raster image — the PWA ` +
        `manifest and apple-touch-icon need a bitmap; ship a ${ICON_MIN_PX}px square PNG`,
    )
    return
  }
  if (image.width === null || image.height === null) {
    warnings.push(
      `  ! ${id}: assets.icon '${rel}' is a truncated ${image.format.toUpperCase()} file`,
    )
    return
  }
  // Declared even when the shape or size draws a warning below: the dimensions are what they are, and
  // a manifest that reports them truthfully is what lets the browser scale the icon itself.
  config.assets.iconSizes = `${image.width}x${image.height}`
  if (image.width !== image.height) {
    warnings.push(
      `  ! ${id}: assets.icon '${rel}' is ${image.width}×${image.height}, not square — a home-screen ` +
        `tile stretches it to fit`,
    )
  } else if (image.width < ICON_MIN_PX) {
    warnings.push(
      `  ! ${id}: assets.icon '${rel}' is ${image.width}px — browsers pick an install icon at up to ` +
        `${ICON_MIN_PX}px, so it will be upscaled`,
    )
  }
}

/** The MIME type each raster format is announced under in `og:image:type`. */
const OG_IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
}

/** A brand-relative file's bytes, or null when there is no readable file to inspect. */
function readBrandFile(dir: string, rel: string): Buffer | null {
  try {
    return readFileSync(join(dir, rel))
  } catch {
    return null
  }
}

/**
 * Settle the Open Graph image: which file a link preview shows, and the size and type it is announced
 * with. MUTATES the config, so it runs before namespaceConfig, like resolveIconAsset.
 *
 * A brand that sets no ogImage of its own gets its squared logo (logos.signupPath). The old deploy
 * baked the brand's `static/img/custom/logo-squared.*` over the vanilla file; at runtime the brand's
 * logo lives under /branding/<id>/… instead, so without this a brand's previews would show the vanilla
 * ocelot logo. But only a RASTER logo can stand in: Discord, Facebook, X and the messengers render no
 * SVG preview at all — and squared logos are usually SVG. Such a brand keeps the vanilla image, which
 * previews at least, and is told to ship one.
 *
 * Width, height and type are measured from the file whenever this build can read it, never inherited:
 * the defaults describe the vanilla PNG, and kept next to a brand's image they announce the wrong
 * picture. For a file this build cannot inspect (an external URL, a framework path) only what the
 * brand set itself stays; the inherited values are dropped (see dropInheritedOgFields).
 */
/**
 * Clear what the vanilla defaults say about the vanilla picture once another image takes its place.
 * Only fields still AT the default: a value the brand set is its own statement about its image. An
 * empty field makes the consumers omit the tag — the Open Graph size and type are optional, and a
 * preview that measures the image itself beats one that trusts a wrong size. The alt text of a logo
 * standing in can still be written truthfully; for a brand's own image only the brand knows it.
 */
function dropInheritedOgFields(config: BrandingConfig, logoStandsIn: boolean): void {
  const metadata = config.metadata
  const defaults = brandingDefaults.metadata
  for (const key of ['ogImageWidth', 'ogImageHeight', 'ogImageType'] as const) {
    if (metadata[key] === defaults[key]) {
      metadata[key] = ''
    }
  }
  if (metadata.ogImageAlt === defaults.ogImageAlt) {
    metadata.ogImageAlt = logoStandsIn ? `${metadata.applicationName} Logo` : ''
  }
}

function resolveOgImage(dir: string, id: string, config: BrandingConfig, warnings: string[]): void {
  const metadata = config.metadata
  const ownImage = metadata.ogImage !== brandingDefaults.metadata.ogImage
  const logo = config.logos.signupPath
  if (!ownImage && (!logo || logo === brandingDefaults.logos.signupPath)) {
    return
  }
  // An own image replaces the vanilla one whatever its file turns out to be (a broken one is warned
  // about below, not swapped back), so the defaults describe nothing on the page any more.
  if (ownImage) {
    dropInheritedOgFields(config, false)
  }
  const rel = ownImage ? metadata.ogImage : logo
  // A data: URL is no address a link preview can fetch — whatever image it holds, the crawler gets
  // nothing, and the page would carry the whole payload in a <meta> tag.
  const inline = /^data:/i.test(rel)
  if (!isRelativeAsset(rel)) {
    // Nothing to measure. An own image is the brand's call, only flagged when it cannot work; a logo
    // elsewhere can only be judged by its name, and an .svg one is exactly the file this function
    // exists to keep out of the previews.
    if (ownImage && inline) {
      warnings.push(
        `  ! ${id}: metadata.ogImage is a data: URL — link previews fetch the image from a URL, so ` +
          `they show none; ship a PNG or JPEG file, ideally 1200×630`,
      )
    } else if (!ownImage && !inline && !/\.svg([?#]|$)/i.test(rel)) {
      metadata.ogImage = rel
      dropInheritedOgFields(config, true)
    }
    return
  }
  const bytes = readBrandFile(dir, rel)
  if (!bytes) {
    return
  } // a missing file is already reported by namespacePath as "referenced asset not found"
  const image = readImage(bytes)
  if (!image || !image.raster || image.width === null || image.height === null) {
    const what = !image
      ? 'is not an image format this build recognises'
      : !image.raster
        ? `is ${image.format.toUpperCase()}, which link previews do not render`
        : `is a truncated ${image.format.toUpperCase()} file`
    warnings.push(
      ownImage
        ? `  ! ${id}: metadata.ogImage '${rel}' ${what} — ship a PNG or JPEG, ideally 1200×630`
        : `  ! ${id}: no metadata.ogImage, and the squared logo '${rel}' ${what} — link previews ` +
            `show the vanilla ocelot image; ship a PNG or JPEG, ideally 1200×630, as metadata.ogImage`,
    )
    return
  }
  metadata.ogImage = rel
  if (!ownImage) {
    dropInheritedOgFields(config, true)
  }
  metadata.ogImageWidth = String(image.width)
  metadata.ogImageHeight = String(image.height)
  metadata.ogImageType = OG_IMAGE_TYPES[image.format]
}

/**
 * Warn on a leftover `public/` folder. That bucket used to be overlaid onto the BACKEND's on-disk
 * `public/` at bootstrap, and every brand used it for exactly one thing: badge SVGs. It is gone —
 * badges are served brand files like logos, so they belong in `assets/badges/` and are read straight
 * from the archive. A brand that still ships `public/` would silently lose those icons (they are no
 * longer packed at all), so say so loudly at build time.
 */
function warnRemovedPublicBucket(dir: string, id: string, warnings: string[]): void {
  if (!existsSync(join(dir, 'public'))) {
    return
  }
  warnings.push(
    `  ! ${id}: public/ is NO LONGER PACKED — move its files to assets/badges/ and point the badge ` +
      `seed data at /branding/${id}/assets/badges/<file>.svg.`,
  )
}

/** Bundle ONE brand directory into a `<id>.tar.gz` buffer (manifest.json + fragments/ + assets/ + html/). */
export async function buildBrandArchive(brandDir: string): Promise<BuiltArchive> {
  const dir = resolve(brandDir)
  const id = brandId(dir)
  const version = brandVersion(dir)
  const warnings: string[] = []
  const configPath = findConfig(dir)
  if (!configPath) {
    throw new Error(`no brand.config.(ts|mjs) in ${dir}`)
  }
  const config = await loadConfig(configPath)
  withThemeLogoBlocks(config)
  // Brands may author i18n overrides as conventional locales/<code>.json files (in addition to, or
  // instead of, inline config.locales) — merge those in now. Runtime shape is unchanged.
  loadLocaleFiles(dir, id, config, warnings)
  // First: from here on the token stylesheet is one of `assets.css` like any other.
  foldTokenStylesheet(dir, id, config, warnings)
  // Theme authored as CSS: the brand's stylesheets are the single source. Only the PWA colour is
  // lifted out of them into the config; the declarations themselves stay in the files.
  const declaredTokens = loadThemeFromStylesheets(dir, id, config, warnings)
  warnThemeTokenTypos(declaredTokens, id, warnings)
  warnings.push(...unusedThemeLogos(id, config))
  resolveOgImage(dir, id, config, warnings)
  // Before namespacing: this READS a brand-relative path off disk and WRITES the measured size back
  // into the config, so it has to see the authored path and be seen by the config that gets packed.
  resolveIconAsset(dir, id, config, warnings)
  const namespaced = namespaceConfig(config, id, dir, warnings)
  // The brand id + version live in manifest.json only (below), NOT in any config leaf: splitConfig
  // would drop a top-level `id` anyway (it is not a bucket-owned path), and injecting version into
  // metadata would make the identity bucket always look "customised", breaking partial-package
  // detection. Consumers read id/version from the manifest (see src/discover.ts).
  // The name the admin's brand list shows. A brand that names no network of its own (a style-only
  // brand, composed with another brand's identity) would otherwise inherit the framework default and
  // be listed as "ocelot.social" — show its id instead.
  const label =
    config.metadata.applicationName === brandingDefaults.metadata.applicationName
      ? id
      : config.metadata.applicationName

  // Archive = a LIBRARY of bucket instances: each bucket type's
  // fragment is its own file `fragments/<type>.<name>.json`, indexed by manifest.json. A bucket is
  // emitted ONLY when the brand actually customises it (its owned slice differs from the framework
  // default) — so a package that defines only some buckets is genuinely PARTIAL. Unprovided buckets
  // are inherited from the framework default (or another source) at compose time (composeFromArchives).
  const entries: TarEntry[] = []
  const fragments = splitConfig(namespaced)
  const instances: ArchiveInstanceEntry[] = []
  for (const type of BUCKET_NAMES) {
    const owned = JSON.stringify(extractBucket(namespaced, type))
    const ownedDefault = JSON.stringify(extractBucket(brandingDefaults, type))
    if (owned === ownedDefault) {
      continue
    } // not customised → don't provide this bucket
    const name = 'default'
    const file = instanceFile(type, name)
    entries.push({ name: file, data: Buffer.from(`${JSON.stringify(fragments[type], null, 2)}\n`) })
    instances.push({ type, name, file })
  }
  const manifest = { id, version: version ?? null, schemaVersion: SCHEMA_VERSION, label, instances }
  entries.push({
    name: 'manifest.json',
    data: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`),
  })

  // Raw brand file trees packed verbatim into the archive for runtime consumers to extract:
  //   assets/  served brand files (logos, favicon, fonts, css, badge SVGs) — /branding/<id>/assets/…
  //   html/    brand static-page HTML (per locale), served the same way
  //   emails/  backend e-mail templates (pug) + locales, overlaid onto the defaults at bootstrap
  //
  // Only `emails/` is written to disk at runtime: email-templates reads from the filesystem, so HTTP
  // is not an option there. Everything else is served straight FROM the archive by the webapp's
  // branding-assets middleware — nothing is copied into an image.
  for (const sub of ['assets', 'html', 'emails']) {
    const src = join(dir, sub)
    if (existsSync(src)) {
      collectFiles(src, sub, entries)
    }
  }

  // The brand's theme, translated into the one stylesheet the e-mails load (backend
  // templates/includes/branding.css — an empty placeholder in the framework, overlaid from here by
  // branding/overlayRuntimeFiles at bootstrap). Without it a branded network sends ocelot-green
  // buttons: nothing else connects `assets.css` to a mail, and none of the brands ship the file
  // themselves.
  //
  // Added AFTER the raw `emails/` tree above, and only when the brand did not put a file there
  // itself: a hand-written one is a deliberate choice and outranks anything generated.
  if (!entries.some((entry) => entry.name === EMAIL_BRANDING_CSS)) {
    // From `theme.tokens`, not from the raw declarations: those are already resolved AND already
    // narrowed to unconditional ones, which is what a mail needs too — no client evaluates a media
    // query in a <style> block reliably enough to hang a brand's colour on it.
    // A dark mail takes the dark half of what the brand set as well (`darkTokens` is sparse: only
    // where the two halves differ).
    const dark = config.theme.emailColorScheme === 'dark'
    const css = buildEmailBrandingCss(
      FRAMEWORK_TOKENS,
      dark ? { ...config.theme.tokens, ...config.theme.darkTokens } : config.theme.tokens,
      config.theme.emailColorScheme,
    )
    if (css) {
      entries.push({ name: EMAIL_BRANDING_CSS, data: Buffer.from(css) })
    }
  }

  // The brand's own stylesheets ship with their `:root` raised to `:root:root` — see
  // loadThemeFromStylesheets. Applied to the PACKED copy only; the file in the brand repo stays as the
  // author wrote it.
  const sheetEntries = new Set(
    config.assets.css.map((href) => href.replace(/^\/branding\/[^/]+\//, '')),
  )
  for (const entry of entries) {
    if (!sheetEntries.has(entry.name)) {
      continue
    }
    entry.data = Buffer.from(outSpecifyRoot(entry.data.toString('utf8')))
  }
  warnUncompiledStylesheets(entries, id, warnings)
  warnRemovedPublicBucket(dir, id, warnings)
  return { id, version, label, gz: writeTarGz(entries), entries, warnings }
}

/**
 * The file names a brand is published under: `<id>.tar.gz` (latest) and, with a version,
 * `<id>-<version>.tar.gz`. The one place that spells them, so a check for collisions between the
 * brands of a repo (brand-repo.ts) sees exactly what will be written.
 */
export function archiveFileNames(
  id: string,
  version: string | null,
): { latest: string; versioned: string | null } {
  return { latest: `${id}.tar.gz`, versioned: version ? `${id}-${version}.tar.gz` : null }
}

/**
 * Build ONE brand and PUBLISH it into a dist directory as `<id>.tar.gz` (latest — the name consumers
 * mount) plus, when the package.json version is set, `<id>-<version>.tar.gz` (immutable history).
 * `outDir` defaults to `<brandDir>/dist`. `markDefault` additionally writes a `DEFAULT` marker (the
 * brand id) so an image baking this brand renders branded out of the box.
 */
export async function publishBrandArchive(
  brandDir: string,
  { outDir, markDefault = false }: { outDir?: string; markDefault?: boolean } = {},
): Promise<PublishedArchive> {
  const built = await buildBrandArchive(brandDir)
  const dir = outDir ? resolve(outDir) : join(resolve(brandDir), 'dist')
  mkdirSync(dir, { recursive: true })
  const names = archiveFileNames(built.id, built.version)
  const latest = join(dir, names.latest)
  writeFileSync(latest, built.gz)
  let versioned: string | null = null
  if (names.versioned) {
    versioned = join(dir, names.versioned)
    writeFileSync(versioned, built.gz)
  }
  if (markDefault) {
    writeFileSync(join(dir, 'DEFAULT'), `${built.id}\n`)
  }
  return { ...built, dir, latest, versioned }
}
