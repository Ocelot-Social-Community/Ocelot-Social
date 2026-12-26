# @ocelot-social/branding

The shared **branding schema, framework defaults and runtime resolver** for [ocelot.social](https://ocelot.social) — the single source consumed by both the backend and the webapp so brand‑tunable constants (group limits, registration lengths, metadata, logo paths, menu, theme, …) cannot drift between the two.

Authored in TypeScript, built to a CommonJS `dist/` with type declarations. The package is `type: module`; the compiled `dist/` carries a `{"type":"commonjs"}` marker so `require()` keeps working (verified in CI with `publint` + `are-the-types-wrong`).

## Install

```bash
npm install @ocelot-social/branding
```

## Authoring a brand (config repos)

A brand declares only the values it overrides; everything else falls back to the framework default. Type‑checked against the schema:

```ts
// brand.config.ts
import { defineBranding } from '@ocelot-social/branding'

export default defineBranding({
  metadata: { applicationName: 'Acme' },
  theme: { cssVars: { 'color-primary': 'rgb(0, 120, 255)' } },
  group: { nameLengthMax: 40 },
})
```

`defineBranding` is the gate: a wrong **shape** is a TypeScript compile error, and a well‑typed but nonsensical **value** (e.g. `group.nameLengthMin > nameLengthMax`, a zero‑length nonce, an empty `applicationName`) throws at build time via `validateBranding` — so a brand can't ship a broken config.

Build it into a distributable archive with the bundled CLI (needs **Node ≥ 23** — it runs the TypeScript sources via native type‑stripping):

```bash
npx ocelot-brand-archive .        # → dist/<id>.tar.gz (+ versioned) + a DEFAULT marker with --default
```

The archive is a **library of bucket instances** (`manifest.json` + sparse `fragments/<type>.<name>.json` + `assets/` + `html/`), not a merged config — consumers compose the effective config at load time. The six bucket types are described in [Buckets](#buckets); how to read the resolved config in [Consuming the resolved config](#consuming-the-resolved-config-backend--webapp), the version check in [Schema compatibility](#schema-compatibility).

**i18n overrides** can be authored inline (`locales: { de: { … } }` in the config) or, more conveniently, as conventional JSON files in the brand dir: `locales/<code>.json` (whole locale) and/or `locales/<code>/<feature>.json` (modular — a locale split into per‑feature namespace files so a feature owns its slice). The build deep‑merges them all into `locales` (file wins per leaf). Either way the runtime is identical — the modular split is authoring‑only, not runtime tree‑shaking.

### Framework tokens in a file of their own

Optional. Overrides of framework tokens can go into one stylesheet named by `assets.tokens`:

```ts
assets: {
  tokens: 'assets/css/tokens.css', // framework tokens only, checked
  css: ['assets/css/theme.css'], // anything, not checked
}
```

Every `--custom-property` declared in that file, under whatever selector or at-rule, must be a framework
token (`FRAMEWORK_TOKENS`). Otherwise the build fails and names the unknown ones, as it does when the
file is missing, lies outside `assets/` or is no CSS. So a token that Ocelot renamed or removed, or a
typo, stops the build in place of going nowhere. The check uses the token list of the installed package
and runs wherever the brand is built.

`assets.css` stays free: variables of your own and those of third-party tools belong there, with any
name. A brand without `assets.tokens` builds as before, with a warning that points to the field. The
token file is loaded after the sheets of `assets.css`. It needs a release of this package that knows the field: with an older one a
`brand.config.ts` that sets it does not build (unknown property), and a `brand.config.mjs` ignores it, so
the file is not loaded.

### Logos of the light and the dark theme

Optional. A logo drawn for a light ground is hard to read on a dark one. `logos.light` and `logos.dark`
name the logos of their theme, with the same paths as `logos`, each one optional:

```ts
logos: {
  headerPath: 'assets/logo.svg', // the fallback, for a theme that names none
  light: { headerPath: 'assets/logo-light.svg' }, // the light theme's logo
  dark: { headerPath: 'assets/logo-dark.svg' }, // the dark theme's logo
}
```

Name a logo for each theme the brand has. A place shows `logos.<theme>.<path>`, else the plain
`logos.<path>` as the fallback. So a brand that names none keeps its logos, and one logo for both
themes is the plain field alone. The tablet header logo that has none of its own follows the header
logo of the same theme. Widths and the click target are shared.

- **The icon of the header button** (`headerMenu.customButton.iconPath`) works the same way:
  `headerMenu.customButton.light.iconPath` and `headerMenu.customButton.dark.iconPath` name an icon for
  their theme, and a theme without one shows the plain `iconPath`. Width, alt text and link are shared.
- **A brand with the dark theme only** (`theme.colorScheme: 'dark'`) needs nothing: its logos are the
  plain fields.
- **E-mails** are laid out in one theme of the brand ([below](#e-mails-in-the-dark-theme)), and their
  logo is that theme's `welcomePath`, else the plain one.
- The build warns when a brand names logos, or a button icon, for a theme it does not have.
- Not changed: the Open Graph image, the maintenance page and the logo preview in the admin.

A brand that uses the fields needs an Ocelot release that contains them, and its `OCELOT_VERSION`
raised to it. `OCELOT_VERSION` names the release of the application, which carries this package; it is
not this package's own version, which is numbered separately. The brand's image builds use the version
it pins, and with an older one a `brand.config.ts` that sets the fields does not build (unknown
property), and a `brand.config.mjs` ignores them.

### E-mails in the dark theme

Optional. A mail has no way to follow the reader's theme reliably, so the brand chooses the one its
e-mails are laid out in, among the themes it has:

```ts
theme: {
  colorScheme: 'light dark',
  emailColorScheme: 'dark', // 'light' | 'dark'; left out: see below
}
```

Left out, the mails are **light wherever the brand has a light theme**, and dark for a brand with only a
dark theme (`theme.colorScheme: 'dark'`). So a brand with a light theme sends the mails it always did
until it says otherwise. A theme the brand does not have is an **error**: `emailColorScheme: 'dark'`
with `colorScheme: 'light'`, or `'light'` with `'dark'`, fails the build.

A brand with only a dark theme that sets nothing sends dark mails from the release that brings this
field on. The stylesheet of a mail is written when the archive is built, so such a brand **rebuilds its
archive** once; with an archive from before, the mail says it is dark but has no ground painted.

With `'dark'`:

- The stylesheet the build generates for the mails (`emails/templates/includes/branding.css`, from the
  brand's theme tokens) uses the **dark half** of every `light-dark()` pair, and it paints the ground
  and sets the text colour, which a light mail leaves to the mail client. A light mail gets only what
  the brand changed; a dark one gets all of it, whether the brand set the tokens or not.
- The templates wrap the mail in a full-width table that carries the ground, because many clients
  ignore the background of `body`, and they say `color-scheme: dark`, so that Apple Mail and Gmail do
  not darken the mail a second time. A light mail renders none of this.
- The logo is `logos.dark.welcomePath`, else `welcomePath`.
- A hand-written `emails/templates/includes/branding.css` still outranks the generated one, and may
  adjust the look.

Mail clients differ a lot. Check a dark layout in the common ones (Apple Mail, Gmail, Outlook); the
colours are literals taken from the tokens, because most clients do not know CSS variables. A mail that
follows the reader's theme (`prefers-color-scheme` inside the mail) is not offered: its support is too
uneven.

### Several brands in one repo

A brand repo keeps its brands under `brandings/<name>/`, one folder each, and may hold several — for
example a current design and an older one the network can switch back to, or a theme that another
brand's identity is composed with. The image builds bake every one of them
(`scripts/bake-brand-repo.ts`), and the images do not choose among them: the deployment names the
active brand with `OCELOT_ACTIVE_BRANDING=<brandId>` (or an admin, via `activeBranding`). Only a
repo's sole brand is marked as the images' default. The static maintenance page gets one page per
brand and serves the one `OCELOT_ACTIVE_BRANDING` names (`scripts/build-maintenance-sites.ts`);
backend overlays (`middlewares/`, `data/`) are compiled in, so they belong to the repo, not to a
brand: they live in `overlays/`, and a brand folder that ships them fails the build. The former
single `branding/` folder is no longer built; a repo that still has it fails with the migration
steps. The rules: `scripts/lib/brand-repo.ts`.

## Buckets

The branding config is split into six **buckets**. Every leaf of the config except `locales` belongs to exactly one of them, so a brand can take one slice from another brand and the rest from itself — for example the colours of brand B with the identity of brand A.

| Bucket       | Owns                                                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `theme`      | The look: `theme` (colours, fonts), `donation`, `map`, the login and registration layouts, `assets.css`, `assets.tokens`        |
| `identity`   | Who the instance is: `metadata` (names, organisation, jurisdiction), `about`                                                    |
| `logos`      | The marks: `logos`, `assets.favicon`, `assets.icon`, `assets.iconSizes` (the sizes stay with their icon)                        |
| `legal`      | Static and legal content: `termsAndConditions`, `assets.html`, `links.pages`                                                    |
| `navigation` | `headerMenu`, `links.landingPage`, `links.footerOrder`                                                                          |
| `behavior`   | Framework rules and limits: `group`, `user`, `post`, `comment`, `dateTime`, `badges`, `category`, the registration code lengths |

Some domains are split by sub-path (`assets.css` belongs to `theme`, `assets.favicon` to `logos`, `assets.html` to `legal`); the longest matching path wins. `locales` belongs to no bucket: it rides along with every bucket instance of a brand and accumulates from every source. A brand that changes only `locales` provides no instance, so its `locales` are not composed.

An archive holds **instances** of these buckets, one sparse file per instance (`fragments/<type>.<name>.json`), listed in `manifest.json`. It may hold several instances of one type (a `dark` and a `light` theme) and need not provide every type. A bucket is only written if the brand actually changes it; everything else is inherited from the framework defaults at load time. A classic full brand yields one instance per type, named `default`.

Which instance fills which slot is chosen per type with a source string `<id>[@<version>][/<name>]`, for example `acme` (its `default` instance) or `acme@1.2.0/dark`. An empty source means the framework default.

Archives may become uploadable, so unpacking is capped at 128 MiB (`MAX_ARCHIVE_BYTES`); a larger archive throws instead of exhausting memory. Brand ids must match `BRAND_ID_PATTERN` before they are used as a lookup, so a `../` can never reach the file system.

## Consuming the resolved config (backend / webapp)

`branding` is a **named** export that resolves at _access_ time — read a value inside a function/component and it reflects the runtime‑injected brand (or the framework defaults when none is injected):

```ts
import { branding, getBranding, setBranding } from '@ocelot-social/branding'

branding.group.nameLengthMax // resolves now, honours a runtime-injected brand
setBranding(config) // a bootstrap injects a brand before the app reads values
setBranding(undefined) // reset to the framework defaults
```

Server‑only helpers (they use `node:fs`/`node:zlib`, so import them under a `process.server` guard, **not** from the index — keeps them out of the client bundle):

```ts
import { discoverArchives, composeComposition } from '@ocelot-social/branding/dist/discover.js'
```

### Schema compatibility

Every archive records the `@ocelot-social/branding` version it was built with (`manifest.schemaVersion`). Compare it against the running package to catch drift:

```ts
import { checkSchemaCompat, describeSchemaCompat } from '@ocelot-social/branding'

const verdict = checkSchemaCompat(archive.schemaVersion) // 'ok' | 'archive-newer' | 'archive-older' | 'unknown'
if (verdict !== 'ok') console.warn(describeSchemaCompat(verdict, archive.schemaVersion))
```

The breaking axis is the **major** version once ≥ 1.0.0, and the **minor** while 0.x (SemVer caret).

## Scripts

| Script                    | What it does                                                        |
| ------------------------- | ------------------------------------------------------------------- |
| `npm run build`           | Compile `src/` → CommonJS `dist/` (+ `.d.ts`, + the CJS marker)     |
| `npm run lint`            | ESLint (shared `eslint-config-it4c`), zero warnings                 |
| `npm run typecheck`       | `tsc --noEmit` over `src/` + `scripts/`                             |
| `npm run test`            | `node --test` (TypeScript via native type‑stripping)                |
| `npm run test:coverage`   | tests with a coverage gate (lines/functions 100, branches ≥ 90)     |
| `npm run validate`        | `publint` + `are-the-types-wrong` (published‑package correctness)   |
| `npm run schema:snapshot` | Regenerate the schema‑shape lock after an intentional schema change |
| `npm run check`           | build → lint → typecheck → test:coverage → validate                 |

## Changing the framework tokens

Every custom property the framework declares (`webapp/assets/css/root-tokens.css`,
`ocelot-ui-variables.css`) is something a brand may set — the admin lists them. Taking one away turns
every brand's value for it into a silent no-op, so it is a decision, never a side effect of a refactor.

The greys are the **neutral scale**, `--color-neutral-0` (almost black) to `--color-neutral-100`
(white), in steps of 5 to 10 with finer ones between (`-5`, `-12`, `-15`, `-47`, `-53`, `-73`).
They are fixed values and not for a brand to change: the semantic tokens (`--background-color-*`,
`--text-color-*`, `--border-color-*`, the chat and tooltip tokens) point at them, in the light half
and in the dark one of a pair, and it is those a brand sets. A grey that has no step yet gets a step
of its own rather than a literal.

- **Adding** a token needs no step of its own: `npm run tokens:snapshot` adds it to
  `scripts/public-tokens.snapshot.json`, the list of names that have been public.
- **Renaming or removing** one breaks the brands that set it, so it is a deliberate step. The
  `public token lock` test only sees a declaration disappear. The steps: remove the old name from the
  stylesheets, run `npm run tokens:snapshot` (it regenerates `src/frameworkTokens.generated.ts`, which
  the test reads — commit it), then delete the name from `scripts/public-tokens.snapshot.json` (the
  command only ever adds). Until the name is deleted there the test fails, which makes the break
  visible in the diff. A rename or a removal is a breaking change: give the squash commit a
  `BREAKING CHANGE:` footer, so the version moves on its breaking axis. In the release notes name the
  old token and, if there is one, the new one.
- **An alias does not count as a rename.** With `--old: var(--new)` left in the stylesheet `--old` is
  still declared, so the test stays green, yet a value a brand sets for `--old` reaches nobody. To
  break on purpose, remove the old name from the stylesheets and from the snapshot.

## The dark mode: what a brand sets

The dark mode is carried by the tokens themselves: most colours in `root-tokens.css` and
`ocelot-ui-variables.css` are a pair, `--x: light-dark(<light>, <dark>)`. Whether a brand has the dark
theme at all is `theme.colorScheme`: `'light'` (the default of every brand, the theme it always had),
`'dark'`, or `'light dark'` (the person chooses; vanilla has both).

- **A token a brand sets as one value applies to both themes.** `--color-primary: rgb(0, 122, 255)` is
  that colour in light and in dark. To give a theme its own colour, set the token as a pair, and derive
  the dark half from the light one in the brand's own CSS if you want to:

  ```css
  :root {
    --brand-ribbon: rgb(0, 168, 181);
    --color-ribbon-article: light-dark(
      var(--brand-ribbon),
      color-mix(in srgb, var(--brand-ribbon), black 18%)
    );
  }
  ```

  A variable of the brand's own (`--brand-ribbon`) that the brand's CSS reads is fine; it is not looked
  at as a token of the framework.

- **A surface that carries text has its own token.** `--color-primary-fill`, `-secondary-fill`,
  `-success-fill`, `-info-fill`, `-danger-fill` and `-warning-fill` are what badges, filled buttons,
  counters and toasts are painted with: the brand's colour in light, in dark darkened so that the text
  on it reads (about 4.5:1) and the surface still stands off the dark ground. They follow the colour
  a brand sets (`--color-primary`), so a brand needs no dark step of its own; it can set the `-fill`
  token as a pair when it wants one. The colour itself (`--color-primary`) stays what text, links and
  borders use, bright on the dark ground.
- **Surfaces of their own** (the ribbons, the donation bar, the chat bubbles) are tokens of their own and
  carry the dark half in the token: set it as one value or as a pair, as above. The own chat bubble
  and the active room are the primary colour mixed into the dark ground, so they follow a brand's primary.
- **Tokens that fewer places read than before the dark mode.** A brand that set one of them reaches
  fewer places now: `--text-color-inverse` is read in 3 places instead of 14 (text over video reads
  `--video-on-media-color`), `--background-color-primary` is read in none.
- **Browsers without `light-dark()`** (before Chrome 123, Firefox 120, Safari 17.5) get both themes from
  generated fallback blocks; `color-mix()` (Chrome 111) is taken out there, leaving the first colour.

## Changing the schema

The schema **shape** (the set of config leaf paths + their types + the bucket partition) is locked by a
committed snapshot (`test/schema-shape.snapshot.json`). Any add/remove/rename/retype of a field, or a
bucket reassignment, fails the `SCHEMA SHAPE LOCK` test — a shape change cannot ship unnoticed. When the
change is intentional:

1. Title the PR `feat(package/branding):` / `fix(package/branding):` so release-please bumps
   `SCHEMA_VERSION` (the archive‑compatibility axis surfaced via `checkSchemaCompat`). `SCHEMA_VERSION`
   (`src/version.ts`) is bumped in lock‑step with `package.json` by release-please (`extra-files`) — in
   its own release PR, _after_ yours is merged. Step 1 is therefore **not** enforced by the lock test:
   at the time it runs the version is unchanged by construction, and the test cannot see the diff that
   would tell it a shape change is in flight. Only step 2 is mechanically checked.
2. Run `npm run schema:snapshot` and commit the updated snapshot (its diff shows exactly which paths
   changed — useful for review).

A default _value_ change (e.g. `group.nameLengthMax` 50 → 60) is **not** a shape change and does not
trip the lock: old and new archives stay structurally compatible.

## License

MIT
