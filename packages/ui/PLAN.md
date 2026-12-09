---
plan-format: 1
---

# @ocelot-social/ui — Plan

What is still open for the component library. How it is built and why is in
[ARCHITECTURE.md](./ARCHITECTURE.md), how to work on it in [CONTRIBUTING.md](./CONTRIBUTING.md), the
inventory of the old webapp and styleguide components in [KATALOG.md](./KATALOG.md). The earlier
session notes, progress bars and work log are in the git history of `PROJEKT.md`.

## Components

- [ ] OsButton: a test that a disabled button emits no `click` (only `loading` is tested so far)
- #11313 ui: components require the texts they render instead of falling back to English
- [ ] The browser error `Cannot read properties of undefined (reading 'heartO')` (ocelotIcons undefined despite the webpack aliases) is reproduced and fixed, or confirmed gone

## Library candidates

Generic webapp components that belong in the library: status 📦 and ❓ in [KATALOG.md](./KATALOG.md).
Each one is done when the library component exists and the webapp component is replaced or built on it.

- [ ] OsDropdown replaces `Dropdown` and `DropdownFilter`
  - [ ] Decision: OsDropdown in the library, or the webapp keeps its dropdown on floating-vue
- [ ] OsAvatar replaces `AvatarImage` (formerly ProfileAvatar); `UserAvatar` and `GroupAvatar` build on it
- [ ] OsInput replaces `OcelotInput`, including the password toggle of `ShowPassword`
- [ ] OsSelect replaces `OcelotSelect`
- [ ] OsPagination replaces `PaginationButtons`
- [ ] OsTabs replaces `TabNavigation`
- [ ] OsProgressBar replaces `ProgressBar`; `Password/Strength` builds on it
- [ ] OsAlert replaces `ConflictBanner` and `VideoCall/CallNotice`
- [ ] OsEmptyState replaces `Empty`
- [ ] OsSkeleton replaces `PostTeaserSkeleton`
- [ ] OsMasonryGrid replaces `MasonryGrid` and `MasonryGridItem`
- [ ] `LayoutToggle` and `ThemeSwitch` use OsToggleGroup
- [ ] Decision: `ResponsiveImage` becomes OsImage (a ViewModel instead of the API image object), or stays in the webapp
- [ ] Decision: `DateTime` and `DateTimeRange` become OsDateTime (locale as a prop), or stay in the webapp
- [ ] Decision: `ComponentSlider` becomes OsStepper, or stays in the webapp
- [ ] Decision: `Logo` stays in the webapp or moves to `packages/branding`

## Webapp

- [ ] No `ds-*` class left in the webapp, `webapp/assets/css/ds-compat.css` deleted
  - [ ] Decision: the `ds-*` classes are replaced by Tailwind or by classes of the webapp's own
- [ ] Decision: a webapp test that the default branding defines every variable of `requiredCssVariables`, or the token check of `packages/branding` (#11197) covers it

## Release and hosting

- [ ] An app with Tailwind gets the library's styles that are no utilities (spinner keyframes, OsMenu, the `<style>` blocks in `ui.css`) from an exported stylesheet, and the Tailwind example apps include it
- [ ] `ui.css` is in the package's `exports`, or merged into `style.css`
- [-] `NPM_TOKEN` as a GitHub secret (dropped: `ui-release.yml` publishes through trusted publishing)
- [x] Build verified as an npm package (releases up to 0.0.9, `publint` and `arethetypeswrong` in CI)
- [ ] Decision: where and how Storybook is hosted publicly
- [ ] Decision: an ocelot release checks that `packages/ui` has no unreleased changes, or this is dropped

## Documentation

- [x] ARCHITECTURE.md written from the reference parts of this file
- [x] This file reduced to the open plan
- [ ] README.md complete: theming and branding, icons, the `ocelot` entry point, link to Storybook
- [ ] Decision: generated component docs and a JSDoc coverage check in CI (vue-component-meta), or dropped
- [ ] KATALOG.md archived once the remaining migration decisions above are taken
