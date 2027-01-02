# @ocelot-social/ui — Architecture

How the library is built and why. How to work on it is in [CONTRIBUTING.md](./CONTRIBUTING.md), what
is still open in [PLAN.md](./PLAN.md), the inventory of the old webapp and styleguide
components in [KATALOG.md](./KATALOG.md).

## 1. Goal

ocelot.social's webapp runs on Vue 2.7 and Nuxt 2. It used to carry its components twice: in the
webapp itself and in the `styleguide` (Vue 2, Vue CLI 3, design tokens with Theo), with duplicates,
inconsistent styles and a design system that was not used throughout.

`@ocelot-social/ui` is the way out: a Vue 3 component library that also runs under Vue 2.7, so the
webapp can replace its components one at a time now and move to Vue 3 later without rewriting them
again. Its components respect ocelot.social's branding, which every instance overrides on its own.

The webapp has used no `ds-*` styleguide component since March 2026; the styleguide's CSS is no
longer loaded. What is left of its class names lives in `webapp/assets/css/ds-compat.css`.

## 2. Tech stack and conventions

| Topic         | Choice                                                               | Why                                                           |
| ------------- | -------------------------------------------------------------------- | ------------------------------------------------------------- |
| Framework     | Vue 3 + Vite                                                         | Modern tooling, fast builds                                   |
| Vue 2         | vue-demi, Vue 2.7 minimum                                            | One codebase for both; 2.7 brings the Composition API         |
| Styling       | Tailwind CSS v4 + CSS custom properties                              | Utility classes for structure, custom properties for branding |
| Variants      | CVA (class-variance-authority)                                       | Props map type-safely to classes                              |
| Class merging | `cn()` = clsx + tailwind-merge                                       | A `class` from outside overrides the component's own          |
| Tests         | Vitest, Playwright (visual), axe-core (a11y)                         | Vite-native; screenshots and a11y checks in one run           |
| Documentation | Storybook 11                                                         | Interactive stories, autodocs                                 |
| Lint          | eslint-config-it4c (flat config)                                     | Shared rules across the monorepo's packages                   |
| Release       | release-please (manifest)                                            | Own versions and changelog for `packages/ui`                  |
| Package       | `@ocelot-social/ui`, Apache 2.0, in the monorepo under `packages/ui` |                                                               |
| Browsers      | Last two versions of Chrome, Firefox, Safari, Edge                   |                                                               |
| SSR           | Supported                                                            | Nuxt is the main consumer                                     |

Conventions (details and examples in [CONTRIBUTING.md](./CONTRIBUTING.md)):

- Components are prefixed `Os` and live in PascalCase files (`OsButton.vue`).
- TypeScript `strict`, English for code, comments and documentation.
- **i18n only through props:** every visible and accessible text is a prop, so the library needs no
  i18n framework and has no texts of its own: no text prop has a default. A text the component
  always shows is `required` (`closeLabel` of `OsModal`, `OsConfirmDialog`, `OsDrawer`); one only a
  configuration needs warns in development when that configuration comes without it (`OsModal`
  without `title` needs `ariaLabel`, a semantic `OsSpinner` needs `aria-label`, `OsLocationMap`'s
  controls their labels). Lint (`ui/no-library-text`) rejects a default on a text prop and a literal
  text in `h()`, as a child or a text attribute. Controls mapbox-gl builds outside the render follow
  their label props by hand.
- Prop scales follow Tailwind (`size`, `shadow`, breakpoints), corners are named by `shape` (`pill`,
  `square`), the semantic variants are `default`, `primary`, `secondary`, `danger`, `warning`,
  `success`, `info`, the fill styles (`appearance`) `filled`, `outline`, `ghost`. A component offers
  the subset of a scale it needs, but only values of the shared vocabulary (`src/types.d.ts`), and a
  value means the same in every component. `npm run verify` checks it.
- 100 % unit test coverage; every component has stories, visual tests with an a11y check and a
  keyboard test. `npm run verify` checks that these files and checks exist; it runs no test. The
  tests and the coverage threshold run in `npm run test:coverage`, the visual tests in
  `npm run test:visual`.

## 3. Package and distribution

### Entry points

| Export                              | Content                                                                                                                                                                                                                                                        |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@ocelot-social/ui`                 | The generic components (`OsButton`, `OsIcon`, `OsAvatar`, `OsSpinner`, `OsCard`, `OsBadge`, `OsEmptyState`, `OsNumber`, `OsModal`, `OsConfirmDialog`, `OsDrawer`, `OsMenu`/`OsMenuItem`, `OsValidationHint`, `OsToggleGroup`, `OsFieldset`, `OsTooltip`/`v-os-tooltip`, `OsPopover`, `OsDropdown`, `OsTabs`), their CVA variants and types, `cn()`, the `OcelotUI` plugin |
| `@ocelot-social/ui/ocelot`          | ocelot.social-specific parts, moved from the webapp for its Vue 3 migration (§6.1): `ocelotIcons` and components built from `Os*` primitives (`OsActionButton`, `OsCounterIcon`, `OsLabeledButton`, `OsLocationMap`, `OsRibbon`)                               |
| `@ocelot-social/ui/style.css`       | Precompiled utilities plus the styles that are no utilities (spinner keyframes, OsMenu)                                                                                                                                                                        |
| `@ocelot-social/ui/tailwind.preset` | `requiredCssVariables`, `validateCssVariables()`; `ocelotPreset` is deprecated and empty                                                                                                                                                                       |

ESM and CJS builds with their own type declarations; `publint` and `arethetypeswrong` check the
exports in CI. The build also writes `dist/ui.css`, the `<style>` blocks of components such as
`OsActionButton`; it is not in `exports`, the webapp includes it by path. `vue` (`^2.7 || ^3`) is a peer dependency, `tailwindcss` an optional one.

The stylesheet has no cascade layers: the build takes Tailwind's only one, `@layer properties`, out
(`scripts/flatten-layers.ts`). postcss-preset-env, which the webapp's build runs, answers a layer by
raising every other class of the file to the specificity of an id, and no override of an app would
win against the library.

### With or without Tailwind

Both ways share the branding through CSS custom properties.

Without Tailwind, the app imports the precompiled stylesheet:

```js
import '@ocelot-social/ui/style.css'
```

The components of the `ocelot` entry point (e.g. `OsActionButton`'s count badge) also need
`dist/ui.css`. It is published, but not in `exports`, so `@ocelot-social/ui/ui.css` does not
resolve; until the export task in [PLAN.md](./PLAN.md) is done, an app includes it by file path,
as the webapp does:

```css
/* path relative to the app's stylesheet */
@import '../node_modules/@ocelot-social/ui/dist/ui.css';
```

With Tailwind (4.1 or later; the classes use its v4.1 names such as `wrap-break-word`), the app
compiles the library's utility classes itself. Tailwind does not scan
`node_modules`, so the app's stylesheet points `@source` at the library build; the path is
relative to that stylesheet. No preset is needed: `ocelotPreset` is empty and only kept for
backward compatibility.

```css
@import 'tailwindcss';
@source '../node_modules/@ocelot-social/ui/dist/**/*.mjs';
```

**This path is incomplete:** `@source` yields only utilities. The spinner's keyframes, OsMenu's
styles and `ui.css` are not delivered, so the spinner stands still and the menu is unstyled; the
Tailwind example apps have the same gap. Both apps in the monorepo use the precompiled stylesheet.
Closing the gap is a task in [PLAN.md](./PLAN.md).

### Consumers in the monorepo

- **webapp** (Nuxt 2, Vue 2.7): depends on `file:../packages/ui`; `npm run build:file-packages`
  builds the library first. Webpack aliases point `@ocelot-social/ui`, `/ocelot` and `/style.css`
  at `dist/`, and `vue-demi` at the webapp's own Vue 2.7. It loads `dist/style.css` and
  `dist/ui.css`.
- **maintenance** (Nuxt 4, Vue 3): an independent app, also on `file:../packages/ui`. It imports
  nothing from the webapp (see §6.3) and is the proof that the library works on its own.

## 4. Icons

Icons are split in two:

- **System icons in the library** (`src/components/OsIcon/icons/svgs/`: `check`, `close`, `plus`,
  `questionCircle`, `warning`): what a library component itself needs, e.g. the close button of a
  modal or the icons of `OsValidationHint`. It must work without any icon configuration of the app.
  More come only when a component needs them.
- **ocelot icons in the separate entry point** (`src/ocelot/icons/svgs/`, currently 86;
  `ocelotIcons` contains the system icons too): the feature and category icons the webapp migrated from its own `BaseIcon`. They are a migration aid
  and will leave the library after the move to Vue 3. The styleguide's 616 Font Awesome 4 icons
  were not taken over.

A custom Vite plugin (`src/plugins/vite-svg-icon.ts`) turns `*.svg?icon` into a Vue render function
(`path`, `rect`, `circle`, `polygon`, `polyline`, `ellipse`, `line`). `ocelotIcons` maps the file
name to camelCase (`heart-o.svg` → `heartO`).

```vue
<OsIcon name="close" />
<!-- system icon by name -->
<OsIcon :icon="ocelotIcons.heartO" />
<!-- any component; wins over name -->
<OsIcon name="close" aria-label="Close" />
<!-- semantic instead of decorative -->

<OsButton variant="primary">
  <template #icon><OsIcon name="check" /></template>
  Save
</OsButton>
```

`OsButton` takes its icon through a slot, so it does not depend on any icon system.

## 5. Design tokens, branding and themes

### Three levels

```
1. base tokens       --color-green: rgb(23, 181, 63)
2. semantic tokens   --color-primary: var(--color-green)
3. component tokens  --button-primary-bg: var(--color-primary)
```

A branding can intervene at any level, e.g. a button that uses the secondary colour as its primary
background.

### Who defines what

- **The library defines no values.** Components read custom properties through arbitrary values
  (`bg-[var(--color-primary)]`); a literal is allowed only as the fallback of `var()`.
- **The app defines the default branding**, an instance's branding overrides it. In the webapp
  these are `root-tokens.css`, `ocelot-ui-variables.css` and `theme-dark.css`.
- `requiredCssVariables` lists what the library expects; `validateCssVariables()` warns in
  development about missing ones.

### What branding can change

| Level                            | Overridable | How                                                 |
| -------------------------------- | ----------- | --------------------------------------------------- |
| Colours, hover, active, contrast | Yes         | Custom properties                                   |
| Sizes and spacing                | No          | Fixed Tailwind scale, so components stay consistent |
| A single instance                | Yes         | `class` prop, merged by `cn()`                      |

```ts
export const buttonVariants = cva('inline-flex items-center font-semibold', {
  variants: {
    variant: { primary: 'bg-[var(--color-primary)] text-[var(--color-primary-contrast)]' },
    size: { sm: 'h-8 px-3 text-sm', md: 'h-10 px-4 text-base' },
  },
})

cn('h-10 px-4', 'h-12 px-8') // → 'h-12 px-8', the later class wins
```

### Light and dark

The theme lives in the tokens, not in the components: the app's tokens carry a light and a dark
value, so a component follows the theme without `dark:` classes. A literal colour would stay the
same in both themes; `npm run verify` rejects it outside a documented exception list. The visual
tests run in both themes (`chromium` and `chromium-dark`), each with its own reference images.

## 6. Library and app

### 6.1 Where a component belongs

The library is purely presentational: no business logic, no API calls, no app state, no direct
`$t()` or `$router`. To make the webapp's move to Vue 3 small, **everything in the webapp without a
strong binding moves to the library**, at least for the time of the migration:

- **Strong binding, stays in the app:** Apollo/GraphQL or the Vuex store, directly or through a
  mixin; or a component whose purpose is the binding (a permission gate, a translating adapter).
- **Weak binding, moves and is resolved on the way:** `$t()` becomes props, links use `as`,
  `$router`/`$toast` become events, `$filters` utilities, permissions boolean props, mixins
  without store composables.
- **Boundaries:** a moved component that renders a bound one (directly or through another) takes
  it as a slot; a thin webapp wrapper fills it. The library never imports webapp code.
- **Heavy dependencies stay out:** the library keeps its own dependencies light, at least for now.
  So the editor stays in the webapp although parts of it have no strong binding: `Editor`,
  `MenuBar`, `MenuLegend`, `ContextMenu`, `SuggestionList` and `ContentViewer` would bring tiptap
  into the library. A component that renders the editor takes it as a slot, like a bound one.
- **Generic** components go to `@ocelot-social/ui`, **ocelot-specific** ones to the
  `@ocelot-social/ui/ocelot` entry point. The latter may leave the library again once the webapp
  runs on Vue 3.

```
Apollo/GraphQL or store, also through a mixin?  → app
Is the binding its purpose?                     → app
Needs a heavy dependency (the editor, tiptap)?  → app
Generically reusable?                           → @ocelot-social/ui
Otherwise                                       → @ocelot-social/ui/ocelot
```

The status of every webapp component is in [KATALOG.md](./KATALOG.md).

| Component                                       | Place   | Why                                                                                 |
| ----------------------------------------------- | ------- | ----------------------------------------------------------------------------------- |
| `OsButton`, `OsCard`, `OsModal`                 | Library | Presentational; logic only through events                                           |
| `OsConfirmDialog`                               | Library | All texts as props; reports only `confirm`/`cancel`                                 |
| `ConfirmModal`                                  | Webapp  | Adapter on `OsConfirmDialog`: translates, keeps the `modalData` API, runs callbacks |
| `PostTeaser`, `CommentForm`, `NotificationMenu` | Webapp  | GraphQL, store                                                                      |

### 6.2 Splitting borderline cases

A component with both UI and business parts is split: the library part takes texts and state as
props and reports through events; the app part wraps it, translates and talks to the API.

```vue
<!-- webapp: the app side of the split -->
<OsConfirmDialog
  :open="open"
  :title="$t('user.delete.title')"
  :message="$t('user.delete.warning', { name: user.name })"
  :confirm-label="$t('actions.delete')"
  :cancel-label="$t('actions.cancel')"
  :close-label="$t('actions.close')"
  variant="danger"
  @confirm="deleteUser"
  @cancel="open = false"
/>
```

Checklist for a new component: run the questions above; in the library, every text is a prop and
there is no store or router import; for a borderline case, check whether it can be split.

### 6.3 Webapp and maintenance

The maintenance page used to live inside the webapp (`webapp/maintenance/`). Since it has no
business logic, it was fully decoupled in March 2026 instead of sharing code with the webapp:

| Question                               | Answer                               |
| -------------------------------------- | ------------------------------------ |
| Where is a UI component?               | `@ocelot-social/ui`                  |
| Where is a business component?         | `webapp/components/`                 |
| Where is a maintenance-only component? | `maintenance/app/components/`        |
| Do webapp and maintenance share code?  | No, only through `@ocelot-social/ui` |

Shared domain packages (`@ocelot-social/auth`, …) are an option for later, once clear patterns
show up.

### 6.4 ViewModels and mappers

Components should not know the GraphQL schema (`__typename`, `_count` fields, nested API
structures). The target pattern for the webapp:

```
GraphQL / API  →  mappers (the only place that knows the API)  →  ViewModels  →  components
```

1. A component declares what it **needs** (a ViewModel), not what the API delivers.
2. Mappers are the only code that knows the API; a schema change touches only them.
3. Composables wrap fetching and mapping (`useUser()` returns a `UserCardViewModel`).
4. Presentational components stay API-agnostic and are tested with plain objects.

```ts
export function toUserCardViewModel(user: UserGraphQL): UserCardViewModel {
  return {
    id: user.id,
    displayName: user.name || user.slug || 'Anonymous',
    avatarUrl: user.avatar?.url ?? null,
    isFollowedByMe: user.followedByCurrentUser ?? false,
  }
}
```

## 7. Vue 2 and Vue 3

The library must work in four combinations: Vue 3 and Vue 2.7, each compiling the classes with Tailwind
and with the precompiled CSS.

- Components import from `vue-demi`, not from `vue`. Where the render APIs differ, they use `h()`
  with an `isVue2` branch (attributes under `attrs`, listeners, slots).
- The library's own unit tests run with Vue 3 only; an inline Vue 2/3 matrix caused peer dependency
  conflicts.
- Vue 2 is covered by the example apps `examples/{vue3,vue2}-{tailwind,css}`. Each one is linted,
  tested and built against the freshly built library in CI (`ui-compatibility.yml`). What this does
  not cover is described in [CONTRIBUTING.md](./CONTRIBUTING.md#vue-23-compatibility).

## 8. Quality and CI

Every workflow starts on pull requests, in the merge queue and on `master`, without a path filter.
Its check job runs only when `packages/ui` or one of the `ui-*` workflows changed
(`.github/file-filters.yml`); otherwise it is skipped:

| Workflow               | Checks                                                                                                |
| ---------------------- | ----------------------------------------------------------------------------------------------------- |
| `ui-lint.yml`          | ESLint and `vue-tsc`                                                                                  |
| `ui-test.yml`          | Vitest with coverage (100 %)                                                                          |
| `ui-verify.yml`        | Completeness of every component (stories, visual and keyboard tests, variants) and no literal colours |
| `ui-visual.yml`        | Playwright screenshots of the Storybook build in light and dark, with axe-core                        |
| `ui-build.yml`         | Vite build, `publint`, `arethetypeswrong`                                                             |
| `ui-size.yml`          | Bundle size limits (size-limit)                                                                       |
| `ui-storybook.yml`     | Storybook build                                                                                       |
| `ui-compatibility.yml` | The four example apps                                                                                 |
| `ui-docker.yml`        | Docker image                                                                                          |

When a component replaces old ones, it has to reach feature parity first: the props, events, slots
and defaults that are in use, the same look (screenshot comparison) and at least the same
accessibility. Variants nobody uses are not carried over.

## 9. Release

- release-please runs in manifest mode for `packages/ui` alone (`.github/release-please/`): only
  its commits count, with its own version and changelog. Merging the release PR releases.
- `ui-release.yml` publishes to npm through **trusted publishing (OIDC)**, without an `NPM_TOKEN`
  and with a provenance attestation, and the same build to GitHub Packages. The npm trusted
  publisher pins the workflow file name; renaming the file breaks publishing.
- Storybook is built in CI but not hosted publicly yet (see [PLAN.md](./PLAN.md)).

## 10. Decision log

The numbers are the original ones; decisions that were later dropped or replaced stay listed with
what holds now.

### Vision and stack

| #   | Question              | Decision                         | Reason                                                             |
| --- | --------------------- | -------------------------------- | ------------------------------------------------------------------ |
| 1   | Main goal             | Prepare the migration            | Vue 2 → Vue 3 step by step                                         |
| 2   | Framework             | Vue 3 + Vite                     | Modern, fast, good DX                                              |
| 3   | Documentation tool    | Storybook 11                     | Works with Tailwind v4 out of the box                              |
| 4   | Styling               | Tailwind + CSS custom properties | Modern and compatible with branding                                |
| 6   | Testing               | Vitest                           | Vite-native, Jest-compatible                                       |
| 9   | Vue 2 compatibility   | vue-demi                         | The library works in both versions                                 |
| 16  | Lint                  | eslint-config-it4c               | TypeScript, Vue, Prettier and more                                 |
| 34  | Vue API               | `<script setup>`                 | Composition API                                                    |
| 36  | Package manager       | npm                              | Already used in the project                                        |
| 41  | TypeScript            | `strict: true`                   |                                                                    |
| 43  | Vue 2 minimum         | 2.7                              | Needed for the Composition API                                     |
| 56  | External dependencies | Resolved                         | eslint-config-it4c is modular (flat config) and supports ESLint 10 |
| 69  | Variant system        | CVA                              | Type-safe props, composable                                        |
| 70  | Class utility         | `cn()` (clsx + tailwind-merge)   | Conditional classes, Tailwind deduplication                        |

### Build and distribution

| #      | Question      | Decision                                                                                | Reason                                        |
| ------ | ------------- | --------------------------------------------------------------------------------------- | --------------------------------------------- |
| 8      | Format        | npm library                                                                             | Reusable                                      |
| 25     | Name          | `@ocelot-social/ui`                                                                     | ocelot-social npm organisation                |
| 31     | Build         | Dual build                                                                              | Tailwind `@source` or precompiled CSS         |
| 32     | License       | Apache 2.0                                                                              | Permissive with patent protection             |
| 33, 42 | Repository    | Monorepo, `packages/ui`                                                                 | Extensible                                    |
| 44     | Local linking | ~~Nuxt alias with `LOCAL_UI=true`~~ → `file:` dependency and webpack aliases on `dist/` | The alias on the sources was never introduced |

### CI and release

| #      | Question         | Decision                                                                      | Reason                               |
| ------ | ---------------- | ----------------------------------------------------------------------------- | ------------------------------------ |
| 15     | Release tool     | release-please (manifest)                                                     | Monorepo-capable, only `packages/ui` |
| 17, 50 | CI workflows     | One workflow per check (§8)                                                   | A failing check is visible by name   |
| 18     | npm publish      | On release, trusted publishing (OIDC)                                         | No long-lived token                  |
| 19, 46 | Storybook deploy | ~~On release, webhook and script on a server~~ → open                         | Never built; see PLAN.md             |
| 45     | Release check    | ~~Git-based check for unreleased UI changes before an ocelot release~~ → open | Never built; see PLAN.md             |

### Testing and quality

| #   | Question          | Decision                                             | Reason                   |
| --- | ----------------- | ---------------------------------------------------- | ------------------------ |
| 20  | Visual regression | Playwright screenshots, no differing pixel tolerated |                          |
| 21  | Accessibility     | @axe-core/playwright inside the visual tests         |                          |
| 22  | Bundle size       | size-limit                                           | Fails above the limit    |
| 23  | Feature parity    | Checked per component (§8)                           | Nothing in use gets lost |
| 37  | Coverage          | 100 %                                                |                          |
| 57  | Compatibility     | Four example apps in CI (§7)                         | Vue 2/3 × Tailwind/CSS   |

### Design system and branding

| #      | Question                       | Decision                                                                       | Reason                                              |
| ------ | ------------------------------ | ------------------------------------------------------------------------------ | --------------------------------------------------- |
| 5      | Tokens                         | Three levels (base, semantic, component)                                       | Maximum branding flexibility                        |
| 29, 63 | Dark mode                      | ~~`dark:` classes~~ → tokens carry light and dark                              | Components follow the theme without knowing it (§5) |
| 30, 51 | Icons                          | Hybrid: system icons in the library, the rest in the app or the `ocelot` entry | §4                                                  |
| 59     | Size props                     | Tailwind scale, per component                                                  |                                                     |
| 60     | Rounded props                  | ~~`none` … `full`~~ → `shape`: `pill`, `square`                                | The radius follows the component's text             |
| 61     | Shadow props                   | `none` … `2xl`                                                                 | Consistent with Tailwind                            |
| 62     | Variant props                  | Semantic                                                                       | Common UI colour variants                           |
| 64     | Prop completeness              | A subset of the shared vocabulary, same meaning everywhere                     | Consistent API without unused variants              |
| 65     | Defaults for custom properties | None in the library                                                            | The library is design-agnostic                      |
| 66     | Branding hierarchy             | Webapp default, overridden per instance                                        |                                                     |
| 67     | Validation                     | `validateCssVariables()` warns in development                                  |                                                     |
| 68     | Branding test                  | A test that the default branding defines every required variable → open        | See PLAN.md                                         |
| 72     | Webapp ↔ maintenance           | ~~Webapp as source of truth~~ → full decoupling                                | §6.3                                                |
| 73     | Data decoupling                | ViewModels and mappers                                                         | §6.4                                                |

### Component API

| #   | Question       | Decision                                  | Reason                   |
| --- | -------------- | ----------------------------------------- | ------------------------ |
| 26  | Prefix         | `Os`                                      |                          |
| 27  | Browsers       | Modern only                               |                          |
| 28  | SSR            | Yes                                       | Nuxt                     |
| 35  | Language       | English                                   | Code, comments, docs     |
| 38  | File names     | PascalCase                                |                          |
| 39  | i18n           | Props only, no default texts              | #11313                   |
| 40  | Breakpoints    | Tailwind default                          |                          |
| 55  | Library or app | Everything without a strong binding moves | §6.1                     |

### Documentation and process

| #      | Question                      | Decision                                         | Reason                                                                |
| ------ | ----------------------------- | ------------------------------------------------ | --------------------------------------------------------------------- |
| 7      | Order                         | As needed                                        |                                                                       |
| 10     | Migration                     | Component by component                           | Controlled                                                            |
| 11, 12 | Analysis, spec                | Before implementing                              | Find duplicates and define props, variants, a11y first                |
| 13, 14 | Component docs                | Public                                           | See #19                                                               |
| 24     | Deprecation warnings          | ~~Console warnings in old components~~ → dropped | Old components were replaced and deleted instead                      |
| 47, 71 | Component status              | ~~`STATUS.md` per component~~ → dropped          | The only one (OsButton) went stale; the API is in JSDoc and Storybook |
| 48     | Inventory                     | KATALOG.md                                       |                                                                       |
| 49, 58 | Progress, complexity analysis | ~~Computed per phase~~ → dropped                 | The plan derives progress from its tasks                              |
| 52, 53 | Generated docs, docs check    | vue-component-meta, JSDoc coverage in CI → open  | See PLAN.md                                                           |
| 54     | After the migration           | ARCHITECTURE.md from PROJEKT.md                  | Done; PROJEKT.md became PLAN.md, which keeps only the plan            |
