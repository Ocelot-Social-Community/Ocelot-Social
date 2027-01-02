# Contributing to @ocelot-social/ui

Thank you for contributing to the ocelot.social UI library!

## Development Setup

```bash
# Install dependencies
npm install

# Start Storybook (http://localhost:6006)
npm run dev

# Run unit tests
npm test

# Run linter and type check
npm run lint
npm run typecheck

# Check that every component is complete (stories, tests, colours)
npm run verify
```

## Creating a New Component

### File Structure

```
src/components/
├── index.ts                    # Registers the component (exports + plugin)
└── OsBadge/
    ├── OsBadge.vue             # Component
    ├── badge.variants.ts       # Class variants (cva), if the component has any
    ├── OsBadge.spec.ts         # Unit tests
    ├── OsBadge.stories.ts      # Storybook stories
    ├── OsBadge.visual.spec.ts  # Visual regression + accessibility tests
    ├── __screenshots__/        # Reference images of the visual tests
    └── index.ts                # Exports of the component folder
```

Composite components built from `Os*` primitives for the ocelot.social apps live in
`src/ocelot/components/` and are exported from `src/ocelot/index.ts`.

### Naming Convention

- All components use the `Os` prefix: `OsButton`, `OsCard`, `OsModal`
- Files use PascalCase: `OsButton.vue`
- The variants file is named after the component without the prefix, in lower case:
  `badge.variants.ts` for `OsBadge` (`npm run verify` looks for it under that name)

### Starting Point

Take an existing component as the template instead of a copy in this guide, so the template is
checked by lint, tests and `verify` like any other code. [`OsBadge`](./src/components/OsBadge/) is a
compact one that shows the pattern all components follow:

- `defineComponent` and a render function from `vue-demi`, with a separate Vue 2 branch
- a `// @vue/component` comment right above `export default defineComponent(`: eslint-plugin-vue
  only recognises `defineComponent` from `vue`, so without the marker none of its component rules
  (prop comments, explicit emits, unused props) look at the file
- props typed with `PropType` and a JSDoc comment each
- classes from a `cva` variants file, merged with the caller's class via `cn` from `#src/utils`

Add a primitive to `src/components/index.ts`. That file is the single source of truth: from there
it becomes a named export of the package and is registered by the plugin.

Add a composite to `src/ocelot/index.ts` instead. From there it becomes a named export of the
package and of `@ocelot-social/ui/ocelot`. The plugin does not register it.

### What `npm run verify` requires

`scripts/check-completeness.ts` fails (CI: `ui-verify`) unless every component has:

- a story file `OsX.stories.ts`
- the `// @vue/component` marker (see [Starting Point](#starting-point))
- a visual test file `OsX.visual.spec.ts` that imports `checkA11y` from `#src/test/visual` and calls
  it (a text search: review has to confirm that every test calls it). The helper runs axe with the
  same configuration for every component; for what a component renders outside the story (a popover
  on `body`), pass its selector: `checkA11y(page, ['.os-x-popover'])`
- a unit test file `OsX.spec.ts` with a `describe('keyboard accessibility', …)` block
- a visual test for every story except `Playground`
- every value of every variant in its variants file demonstrated in a story. This is a text search
  for `variant="primary"`, `variant: 'primary'` and the like anywhere in the story file, so a match
  in a comment or on another component counts too. It only covers values with an unquoted key and a
  class array (`primary: [...]`, as in `OsButton`); string values (`primary: '...'`, as in
  `OsBadge`) and quoted keys (`'2xl': [...]`) are not checked. Review has to confirm that each value
  is really demonstrated
- no literal colours in its source (see [Styling](#styling))
- props that speak the shared vocabulary, and documented slots and events (see [Props](#props))

For the whole package it also requires that there is no custom CSS: no `<style>` block in a
component and no selector rule in `src/styles`, only Tailwind classes. The exceptions in
`scripts/check-completeness.ts` name their reason; OsLocationMap keeps its CSS for the controls
mapbox-gl creates itself, the others are migrations still to do.

### What lint enforces

Beyond the shared `eslint-config-it4c` rules, `eslint.config.ts` holds the library's own:

- every prop has a JSDoc comment (`vue/require-prop-comment`), every emitted event is declared and
  every declared prop and event is used
- shipped code imports Vue from `vue-demi`, never from `vue`, and nothing that binds it to an app
  (`vue-router`, `vuex`, `pinia`, `vue-i18n`, Nuxt): texts, links and state come in as props
- no text of the library's own (`ui/no-library-text`, `scripts/no-library-text.ts`): a text prop
  (`label`, `title`, `*Label`, …) has no default but `undefined`, and a render call (`h()`,
  `createElement()`, also in a helper in `src/utils`) gets no literal text as a child, from a slot
  function (also Vue 2's `scopedSlots`) or as a text attribute (`aria-label`, `title`,
  `placeholder`, `alt`, a text prop, also through `elementData()`). The rule follows `?:`,
  `||`/`&&`/`??`, arrays, template interpolations, TypeScript's `as`/`satisfies`/`!` and `const`s
  to the text, and counts a letter of any script as text. The app passes every text; make it
  `required` when the component always shows it, and warn with Vue's `warn` from `vue-demi` when
  only a configuration needs it (an `OsModal` without `title` needs `ariaLabel`). It is silent in
  production builds, adds the component trace and goes through the app's `warnHandler`; specs
  check it with `takeVueWarnings()`
- generic components (`src/components`, `src/utils`, `src/plugin.ts`) and their stories never import
  from `src/ocelot`; the dependency runs the other way. An icon a generic component needs becomes a
  system icon (`src/components/OsIcon/icons/svgs/`)
- Tailwind classes are written as the scale where it has the value (`h-9`, not `h-[36px]`), and a
  class string holds no two classes for the same property (`eslint-plugin-better-tailwindcss`). It
  reads the strings in `cva()`, `cn()`, `h(…, { class })` (also in arrays and as the keys of
  Vue's object form) and in constants named `…_BASE`,
  `…_CLASS`, `…Class`; name a new class constant like that so it is checked. `bg-[var(--x)]` stays
  as written, the colour check reads `var(`
- no `dark:` variants and no Tailwind palette colours (`bg-red-500`): the theme and the brand live
  in the tokens, so a colour is always `var(--…)`
- `focus-visible:`, never `focus:`: the focus ring is for keyboard users, a mouse click shows none
- arbitrary values (`-[…]`) only for a token (`bg-[var(--x)]`, also inside `calc()`) and for `em`
  sizes that grow with the text (`h-[1.2em]`); a value without a scale equivalent snaps to the
  nearest scale value, and what cannot (viewport sizes of the overlays) is listed with its reason
  in `ARBITRARY_CLASSES` in `eslint.config.ts`

## Code Standards

### TypeScript

- `strict: true` is enabled
- All props must be typed
- Every prop gets a JSDoc comment, every slot and event a line in the component's comment:
  `@slot icon - Optional icon`, `@event close - The modal closes. Payload: what closed it`

### Props

Name props after the shared vocabulary in `src/types.d.ts`. A component picks the subset of
values that makes sense for it (e.g. `OsButton` only has the sizes `sm` to `xl`), but no value of
its own: a value missing from the vocabulary goes into `src/types.d.ts` first, so it means the same
in every component:

| Prop         | Values                                                                    |
| ------------ | ------------------------------------------------------------------------- |
| `size`       | `xs`, `sm`, `md`, `lg`, `xl`, `2xl`                                       |
| `shape`      | `pill`, `square`                                                          |
| `shadow`     | `none`, `sm`, `md`, `lg`, `xl`, `2xl`                                     |
| `variant`    | `default`, `primary`, `secondary`, `danger`, `warning`, `success`, `info` |
| `appearance` | `filled`, `outline`, `ghost`                                              |

`npm run verify` fails on

- a value that is not in the vocabulary, and a scale under another name (`rounded`, `color`)
- a look as a boolean (`danger`, `filled`): it is a value of `variant` or `appearance`
- a text prop called `text` or `caption`, or ending in `Text` or `Caption` (`helpText`): a visible
  text is `label`, an accessible one `*Label`
- an event `update:x` without a prop `x`
- a slot or event without its line in the component's comment, or a line without the slot or event
- a slot under a computed name (`slots[name]`, `<slot :name="name">`): which slot it is cannot be
  checked, so write the name out (`slots.icon`, `<slot name="icon">`)

Every component follows: `API_EXCEPTIONS` in `scripts/check-completeness.ts` is empty, and new
components get no entry.

### Styling

- Use Tailwind utility classes
- Colours come from the theme tokens (CSS custom properties), never as literals: the app's tokens
  carry the light and the dark value, so a component follows the theme without `dark:` classes
- A literal is allowed only as the **fallback** of `var()`, for apps that ship no tokens

```vue
<template>
  <div class="bg-[var(--background-color-base,white)]">
    <slot />
  </div>
</template>
```

`npm run verify` fails on a literal colour anywhere else: it would stay the same in light and dark,
as OsDrawer's white panel did. A deliberate exception, such as a backdrop that darkens the page in
both themes, goes into `LITERAL_COLOUR_EXCEPTIONS` in `scripts/check-completeness.ts`, with its
reason.

The guard is a safety net, not a full CSS parser — review still has to catch what it cannot see:

- **Scanned:** `src/**/*.{vue,ts,css}`, without `*.spec.ts`, `*.stories.ts`, `*.d.ts` and
  `src/test/`. Comments are ignored.
- **Recognised:** Tailwind colour utilities (`bg-white`, `text-gray-500`, `border-black/50`, …),
  hex values (`#fff`), colour functions (`rgb(…)`, `hsl(…)`, `oklch(…)`, …) and, in CSS (`.css`
  files and `<style>` blocks), the names `white` and `black`.
- **Not recognised:** any other named colour (`background: red`), and literals built at runtime
  (string concatenation, values from props).

### Visual tests in light and dark

The visual tests (`*.visual.spec.ts`) run twice: as `chromium` in the light theme and as
`chromium-dark` in the dark one, each with its own reference images in `__screenshots__/`.
`npm run test:visual:docker` renders both in the same container as CI and updates the reference
images that differ. In Storybook the toolbar switches the theme.

The webapp renders the library too, so a change of its look can also change the webapp's reference
images (CI: `webapp-visual`). `npm run test:visual:docker` in `webapp/` builds this package and the
webapp's Storybook and updates them the same way. The webapp sets its root font size to 15px, so the
library's `rem` sizes come out at 15/16 there.

The dark values of Storybook's tokens are in `.storybook/storybook.css`. A story takes its own
colours from tokens or from `light-dark()`, so that it is readable in both themes.

### Colour schemes in Storybook

Beside the theme, the toolbar switches the colour scheme: **Watercolour**, the default, and
**ocelot.social**, each in light and dark. In the URL it is `&globals=colourScheme:ocelot`, with the
theme `&globals=colourScheme:ocelot;theme:dark`. The visual tests render the default scheme.

ocelot.social has no values here: `.storybook/colour-schemes.ts` reads the webapp's
`root-tokens.css` and `ocelot-ui-variables.css`, and the font comes from `webapp/static/fonts`.
Building Storybook therefore needs the `webapp/` folder beside `packages/`. Sizes differ from the
webapp, whose root font size is 15px. Brands have their colours in repositories of their own, not here.

### Vue 2/3 Compatibility

Always import from `vue-demi`, not `vue`:

```typescript
// Correct
import { ref, computed } from 'vue-demi'

// Wrong
import { ref, computed } from 'vue'
```

## Testing

### Requirements

- **100% code coverage** is required (threshold in `vite.config.ts`)
- The unit tests run with Vue 3. Code that only runs in Vue 2 is excluded with
  `/* v8 ignore start -- Vue 2 only */` … `/* v8 ignore stop */`
- The [example apps](#example-apps) are linted, tested and built against the built library in CI
  (`ui-compatibility`), also with Vue 2.7. They only load the stylesheet and render no component yet.
- The Vue 2 branches run in the webapp's unit tests, which CI (`test-webapp`) also runs on changes
  to this package: they load the built library (`dist/index.cjs`) with the webapp's Vue 2.7. That
  covers what the webapp's tests render, not a component they stub (as `LocationPickerMap.spec.js`
  does with `OsLocationMap`); check anything else in Vue 2 by hand, e.g. in the webapp after
  `npm run build:file-packages` (run in `webapp/`)

### Writing Tests

```typescript
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import OsButton from './OsButton.vue'

describe('OsButton', () => {
  it('renders slot content', () => {
    const wrapper = mount(OsButton, {
      slots: { default: 'Click me' },
    })
    expect(wrapper.text()).toBe('Click me')
  })

  it('applies size class', () => {
    const wrapper = mount(OsButton, {
      props: { size: 'lg' },
    })
    expect(wrapper.classes()).toContain('os-button--lg')
  })
})
```

### Running Tests

```bash
# Run once
npm test

# Watch mode
npm run test:watch

# With coverage
npm run test:coverage

# Visual tests (builds Storybook first)
npm run test:visual
```

`npm run test:visual` compares against the reference images. Locally it builds Storybook first,
but if a server already runs on port 6006, Playwright reuses it without building: stop it first, or
the comparison runs against stale content. CI (`ui-visual`) runs it in the image
`mcr.microsoft.com/playwright` of the Playwright version in `package-lock.json`, so on another
system fonts and anti-aliasing differ. `npm run test:visual:docker` runs the same image locally
(amd64) and **overwrites** every reference image that differs. It therefore passes
for unintended changes too: look at each changed image in the diff before you commit it.

## Commit Conventions

We use [Conventional Commits](https://www.conventionalcommits.org/) for automatic releases
(release-please). By convention, changes to this package use the scope `package/ui`:

```bash
# Features
feat(package/ui): add loading state to OsButton

# Bug fixes
fix(package/ui): correct focus trap behavior of OsModal

# Breaking changes
feat(package/ui)!: rename value prop to modelValue

# Other types
docs(package/ui): update README
test(package/ui): add OsButton accessibility tests
refactor(package/ui): simplify OsMenu logic
```

While the package is below 1.0.0, a breaking change bumps the minor version and a feature the
patch version.

## Pull Request Checklist

Before submitting a PR, ensure:

- [ ] Tests pass with 100% coverage (`npm run test:coverage`)
- [ ] Linter and type check pass (`npm run lint`, `npm run typecheck`)
- [ ] Completeness check passes (`npm run verify`)
- [ ] Visual tests pass (`npm run test:visual`, CI: `ui-visual`)
- [ ] Changed reference images are rendered in Docker (`npm run test:visual:docker`) and each change
      is intended
- [ ] Build, package validation and size limit pass (`npm run build`, `npm run validate`, `npm run size`)
- [ ] New primitives are added to `src/components/index.ts`, new composites to `src/ocelot/index.ts`
- [ ] Props have JSDoc documentation (lint), slots and events too (checked in review)
- [ ] Commit messages follow Conventional Commits

## Example Apps

Test your changes in the example apps. They use the built package (`file:../..`), so build it
first and again after each change:

```bash
npm run build

# Vue 3 + Tailwind
cd examples/vue3-tailwind && npm install && npm run dev

# Vue 3 + CSS
cd examples/vue3-css && npm install && npm run dev

# Vue 2 + Tailwind
cd examples/vue2-tailwind && npm install && npm run dev

# Vue 2 + CSS
cd examples/vue2-css && npm install && npm run dev
```

## Questions?

- Check the [main CONTRIBUTING.md](../../CONTRIBUTING.md) for general guidelines
- Join the [Discord](https://discord.gg/AJSX9DCSUA) for questions
- Open an issue for bugs or feature requests
