---
plan-format: 1
---

# @ocelot-social/ui — Plan

What is still open for the component library. How it is built and why is in
[ARCHITECTURE.md](./ARCHITECTURE.md), how to work on it in [CONTRIBUTING.md](./CONTRIBUTING.md), the
inventory of the old webapp and styleguide components in [KATALOG.md](./KATALOG.md). The earlier
session notes, progress bars and work log are in the git history of `PROJEKT.md`.

## Checks and rules

The checks have to hold before more components move in, otherwise they arrive unchecked. Each rule
fixes what it finds in the same PR.

The PRs are stacked: #11539 ← #11540 ← #11541 ← the case-2 PRs #11543–#11547 and #11548–#11551. Each
is rebased onto `master` once its base is merged; a rebase onto #11541 renders the webapp's screenshots
again (`npm run test:visual:docker` in `webapp/`), because the library's sizes changed there.

- #11539 lint and verify check what they claim to (Vue rules on vue-demi components, import boundaries, colour check gap, one shared `checkA11y`)
- #11540 components require the texts they render (#11313)
- #11541 arbitrary values the Tailwind scale has exactly are written as the scale, and lint (`eslint-plugin-better-tailwindcss`) keeps it that way
- [x] Decision: the library sizes in `rem` like the Tailwind scale and follows the root font size, so a user's browser font setting reaches its components; in the webapp (`html { font-size: 15px }`) they come out 15/16 of the library's size until the root follows the browser
- [x] Lint allows arbitrary values only for `var()`, `em` sizes that grow with the text, listed layout expressions and listed exceptions with a reason
  - [x] Decision: values without a scale equivalent snap to the nearest scale value, decided per component on the screenshots
    - [x] OsNumber, the OsModal title and OsValidationHint: `text-[12px]`, `text-[1.5rem]`, `text-[0.75rem]` on the scale (`text-xs/none` is exact for the hint)
      - [x] Decision: `text-2xl` and `text-xs` bring the scale's line height (about 1.33) instead of inheriting one
    - #11547 OsButton: `rounded-[5px]`, `text-[15px]`, `tracking-[0.6px]`, `border-[0.8px]`, `leading-[normal]`, `ease-[cubic-bezier(…)]` on the scale, or kept with a reason
      - [x] Decision: medium text `text-base` (16px, at the webapp's 15px root exactly today's 15px), not `text-sm` (13.1px there)
    - #11543 OsCard: `rounded-[5px]` on the scale, or kept with a reason
      - [x] Decision: `rounded-md` (containers round more than controls), not `rounded-sm` like OsButton
    - #11544 OsFieldset: `rounded-[5px]`, `tracking-[0.03em]` on the scale, or kept with a reason
      - [x] Decision: `rounded-md`, the same as OsCard
    - #11546 OsBadge: `leading-[1.3]` on the scale, or kept with a reason
      - [x] Decision: `leading-tight` (1.25), not `leading-snug` (1.375); the pill keeps `rounded-[2em]`, so wrapping text stays on the background
    - #11545 OsMenu: `ease-[cubic-bezier(…)]` on the scale, or kept with a reason
    - #11673 OsButton's inset ring (`inset-ring`) and transition (`transition-colors`), OsModal's scroll fade (`right-2.5`) on the scale
      - [x] Decision: `transition-colors` also fades border and outline; the modal's viewport sizes are listed exceptions, not theme values
  - [x] Decision: layout expressions go on the scale where they can (`w-[min(320px,85vw)]` → `w-80 max-w-[85vw]`), the rest become named theme values of the library (`@theme`) or listed exceptions
  - [x] The drawer and modal layout expressions are written that way
  - #11551 OsModal and OsDrawer take their z-index from `--z-index-modal`, listed in `requiredCssVariables`, instead of `z-9998`/`z-9999`; the webapp defines it in its z-index scale as today, the library has no value and no variable of its own
- [ ] `eslint-plugin-vuejs-accessibility` is back in the lint config with the library's first `<template>` (#11539 removed it, because all components render with `h()` and axe covers the rendered result)
- #11548 lint forbids `dark:` variants and Tailwind palette colours in the library
- #11550 OsButton shows its focus ring with `focus-visible:` instead of `focus:` (the ring no longer appears on mouse click)
- [x] `verify` checks the prop vocabulary with `vue-component-meta`: values only from the shared scales, no colour booleans, `label` for visible and `*Label` for accessible text, an `update:x` only next to a prop `x`, JSDoc on slots and events
  - [x] Decision: a component offers the subset of a scale it needs, with values of the shared vocabulary only, meaning the same everywhere (ARCHITECTURE §2 and decision 64 corrected)
  - [x] Decision: `appearance` (`filled`, `outline`, `ghost`) is part of the vocabulary; events are documented with `@event` in the component's comment, like `@slot`
  - [x] The props that differ are listed in `API_EXCEPTIONS`; each change under [API alignment](#api-alignment) removes its entries
  - [x] `default`, used by OsButton and OsBadge, is part of the variant vocabulary in `src/types.d.ts`
- [x] Decision: no `<style>` blocks in the library, except for DOM that Tailwind cannot reach (the controls Mapbox creates in OsLocationMap)
  - #11549 `verify` fails on custom CSS outside the listed exceptions
  - [x] OsActionButton, OsRibbon, OsCounterIcon and OsLabeledButton styled with Tailwind, their `<style>` blocks removed
    - [x] OsActionButton
      - [x] Decision: the count badge scales in `em` of the button's text (18/24/27/30px for sm to xl, was 18/25/32/38px)
    - [x] OsLabeledButton
    - [x] OsCounterIcon
      - [x] Decision: the count is `text-2xs` (new theme value, 10px as before) in a pill 14px high (`h-3.5`, was 16px). Fixed, not `em` like OsActionButton: in the small text of the search results it would become unreadable
    - [x] OsRibbon
  - [x] OsTooltip and OsPopover styled with Tailwind, their rules removed from `src/styles/index.css`
  - [x] OsTooltip, OsPopover and OsDropdown show above the dialog (`aria-modal`) their trigger sits in, at `--z-index-modal` + 1; elsewhere they stay below dialogs (#11686)

Kept as an option, not planned: component tokens such as `--button-radius`. They would make single
components brandable, but contradict §5 (the library defines no values), grow
`requiredCssVariables` and the token check of `packages/branding`. Tailwind's own theme variables
(`--radius-sm`, `--text-sm`, `--spacing` …) already let a brand change the scale for all components
at once.

## API alignment

Breaking, each in a small PR per component that also moves the webapp.

- [x] OsValidationHint: `variant` `error` renamed to `danger`, `text` to `label`
- [x] OsCounterIcon: the booleans `danger` and `soft` replaced by `variant`
  - [x] Decision: `soft` is `variant="default"`, the neutral colour, not an `appearance`; without `variant` the count stays `primary`
- [x] OsActionButton and OsLabeledButton: `filled` replaced by `appearance`, the toggle state as `aria-pressed`, OsLabeledButton reads its label once
  - [x] Decision: `pressed` is a prop of its own and sets the look, too (filled or outline); `appearance` overrides it, for a button that toggles nothing
- [x] OsMenu: `linkTag` replaced by `as`; OsCard: `as` takes components too
  - [x] Decision: `as` of OsMenu and OsMenuItem names the element of the links, the menu itself stays a `<nav>`
- [x] OsMenuItem: `variant` colours an item by what it does (`warning`, `danger`), as OsButton's; also as the route's `variant`
  - [x] Decision: text and icon take the colour and keep it on hover, where the line at the left edge comes in it: a darker shade would lose contrast in the dark theme. The colours are custom properties the menu's own rules read, so the variant never competes with them
- [x] OsToggleGroup works with v-model
  - [x] Decision: `modelValue`/`update:modelValue` in Vue 2 as well, through the component option `model`, not `value`/`input`: one API for both; it replaces `value` and `select`
- [x] OsRibbon: `text` renamed to `label`, and required, because the ribbon always shows it
- [x] OsBadge: `shape` is part of the vocabulary, `rounded` is dropped from `types.d.ts`
  - [x] Decision: `shape`, not `rounded`: the badge's radius follows its font size, so wrapping text stays on the background; no component used the scale
- [x] Icons go in through the slot `#icon` everywhere, a prop only as a shorthand (OsConfirmDialog, OsActionButton, OsLabeledButton, OsCounterIcon)
  - [x] Decision: OsConfirmDialog has two buttons, so its slots are `confirmIcon` and `cancelIcon`, named like the props
- [ ] One event scheme: Escape is `'escape'` in OsModal and OsDrawer, OsActionButton passes the event, OsLocationMap emits camelCase
- [ ] OsMenu styled with Tailwind, its styles in `src/styles/index.css` removed
- [x] A click on an OsMenuItem fires `click` and the menu's `select` (before: `navigate`) once, without the caller stopping propagation
- [x] OsModal creates its title id without `Math.random()` (no hydration mismatch)
- [ ] A link OsButton sets `aria-disabled`, OsMenuItem sets `aria-current`, OsNumber respects `prefers-reduced-motion`
- [x] `eventProps()` exists once, the 99+ logic of OsBadge and OsCounterIcon once
- [x] Fieldset, ValidationHint, ConfirmDialog and the Ocelot components merge classes with `cn()`
  - [x] OsConfirmDialog needs nothing of its own: its root is OsModal, which merges already
- [ ] ARCHITECTURE decision 34 (`<script setup>`) matches the code

## Base and Ocelot

- [ ] Decision: the split stays two entry points with a lint boundary (A), adds an `Oc` prefix (B), or becomes a package `@ocelot-social/ui-ocelot` (C)
- [ ] The main entry point no longer re-exports `./ocelot`
- [ ] OsCounterIcon, OsActionButton and OsLabeledButton move to the generic components once aligned
- [ ] OsLocationMap is its own entry point `/map`
- [ ] size-limit measures the shared chunk, not the re-export stub of `dist/ocelot.mjs`

## Components

- [ ] OsButton: a test that a disabled button emits no `click` (only `loading` is tested so far)
- [ ] The browser error `Cannot read properties of undefined (reading 'heartO')` (ocelotIcons undefined despite the webpack aliases) is reproduced and fixed, or confirmed gone

## Library candidates

Everything in the webapp without a strong binding moves to the library, at least until the webapp
runs on Vue 3. Left behind is only what uses Apollo or the store, what exists for the binding
(PermissionGate, the translating ConfirmModal) and, for now, the editor, which would bring tiptap
into the library. A moved component that renders one of them takes it as a slot from a thin
webapp wrapper. The list per component, with that boundary and
what has to be resolved on the way (`$t`, links, `$toast`, …), is in [KATALOG.md](./KATALOG.md)
(status 📦). A move is done when the library component exists and the webapp uses it; a decision
is done when its outcome is recorded here or in [ARCHITECTURE.md](./ARCHITECTURE.md).

Generic components, into `@ocelot-social/ui`:

- [x] OsDropdown (positioning, click and hover mode) replaces `Dropdown` and the hover popovers (#11726, #11742)
  - [x] Decision: OsDropdown builds on `@floating-ui/dom`, through OsPopover (#11695), as OsTooltip does (#10613); not on floating-vue, which ships a different major version per Vue version
- [ ] One set for all menus: OsMenu on a page, OsMenu in an OsDropdown as a popup; no OsDropdownMenu
  - [x] Decision: no component of its own. OsDropdown, OsPopover and OsMenu have all the parts, they only were not connected
  - [x] An OsMenu in an OsDropdown is its menu: focus, arrow keys, Home and End, Tab, closes on a choice; entries have `label` and `icon`, one that leads nowhere is a button, `select` tells the choice once
  - [x] LocaleSwitch, DropdownFilter, AvatarMenu, ContentMenu, GroupContentMenu, CallParticipants, VideoTile and the login button of `layouts/basic.vue` use it without code of their own
  - [ ] The lists of the mobile header menu (profile, pages, languages, "more") are OsMenus
- [ ] OsTable (column definitions, a slot per cell, an empty slot) replaces the 15 `ds-table` tables
- [ ] OsAvatar replaces `AvatarImage` (formerly ProfileAvatar)
  - [x] OsAvatar exists, `AvatarImage` only maps the profile to its props
    - [x] Decision: the sizes are on the Tailwind scale (36/48/68/120px, at the webapp's 15px root 33.75/45/63.75/112.5px), not the webapp's tokens `--size-avatar-*` (34/44/64/114px): they follow the user's font size, and no app has to define them
  - [ ] The webapp uses OsAvatar directly, `AvatarImage` is deleted
- [ ] OsInput replaces `OcelotInput`, including the password toggle of `ShowPassword`
- [ ] OsCombobox (`@search`, `loading`, no-results text, option slot) replaces `OcelotSelect`, which is an async search in all four uses
- [ ] OsSelect, a styled native `<select>`, replaces the 13 native selects and `ActionRadiusSelect`
- [ ] OsPagination replaces `PaginationButtons`
- [ ] OsTabs replaces `TabNavigation` and the tabs of `CallChatTabs`
  - [x] OsTabs in the library: large (`size="lg"`, title and count) and compact (`size="sm"`, symbol, title and round count; the title gives way when its tab is too narrow), `v-model`, arrow keys, Home and End
  - [x] TabNavigation on OsTabs (search, group list, profile); stays a thin webapp wrapper for the sticky header
    - [x] Each tab controls its page's `tabpanel` (`panelId`, tab ids from `tabIds.js`); the panel is always there and holds everything below the tabs, the create buttons included
  - [ ] CallChatTabs on OsTabs
- [ ] OsProgressBar replaces `ProgressBar`
- [ ] OsAlert replaces `ConflictBanner`, `VideoCall/CallNotice` and the hand-built notices
- [ ] OsEmptyState replaces `Empty` and the `ds-placeholder` texts
- [ ] OsSkeleton, a primitive (line, circle, rectangle); `PostTeaserSkeleton` stays an Ocelot composition
- [ ] OsMasonryGrid replaces `MasonryGrid` and `MasonryGridItem`
- [ ] OsImage replaces `ResponsiveImage`, with a ViewModel instead of the API image object
- [ ] OsDateTime replaces `DateTime`, with the locale as a prop; `DateTimeRange` stays Ocelot-specific and shares the formatter
- [ ] OsBadge gets `success`, `as` and `removable` with `@remove`; `Hashtag` and `HeaderButton` become uses of it
- [ ] OsToggleGroup gets icon options, an icon-only mode and `size`; `LayoutToggle` becomes a use
- [ ] OsDisclosure replaces the two "N expired" disclosures (InviteCodeList, api-keys)
- [ ] OsCopyButton or `useClipboard` replaces the copied clipboard code (Invitation, api-keys)
- [ ] OsDropzone replaces `vue-dropzone` in `ImageUploader` and `AvatarUploader`
- [ ] Decision: OsCheckbox and OsRadioGroup are added now
- [ ] `GroupStateCard` moves as a generic selectable card

Ocelot-specific components, into `@ocelot-social/ui/ocelot`:

- [ ] Avatars: `UserAvatar`, `UserAvatarHelper`, `GroupAvatar` (on OsAvatar; the bound popovers as slots). Most lists, tables and the editor render `UserAvatar`, so it moves first
- [ ] Badges: `Badges`, `BadgeSelection`, `BadgesSection`
- [ ] Posts, comments and search: `CommentList`, `HashtagsFilter`, `Category` (a thin wrapper of OsBadge), `LocationInfo`, `LocationTeaser`, `SearchableInput` (on OsCombobox; `SearchPost`, `SearchGroup` and `SearchHeading` become its slot content)
- [ ] Groups and profile lists: `GroupDescription` (the `ContentViewer` as a slot), `InfiniteScrollList` (absorbs `ProfileList`); `GroupList` stays in the webapp
- [ ] Invitations: `CreateInvitation`, `InvitationList`, `Invitation`
- [ ] Reports and notifications: `ReportRow`, `ReportsTable`, `FiledReportsTable`, `NotificationsTable`
- [ ] Account and registration: `PasswordForm`, `Strength` (on OsProgressBar), `EnterNonce`, `MySomethingList`, `EmailDisplayAndVerify`, `RegistrationSlider`, `RegistrationSlideNoPublic`, `ComponentSlider`, `ImageUploader`, `ImageActions`
- [ ] Navigation and layout: `AreaMenu`, `FilterMenuSection`, `PageFooter`, `PageParamsLink`, `ThemeSwitch` (an OsButton cycling the themes), `Logo`, `RoomHeader`, `RoomTitleLink`, `CustomButton`, `DonationInfo` (`HeaderButton`, `CtaUnblockAuthor` and `ActionRadiusSelect` become uses of OsBadge, OsEmptyState and OsSelect)
- [ ] Permissions: `GroupRightsSimple`, `PermissionMatrix`, `RoleTabs`
- [ ] Social media: `SocialMedia`, `SocialMediaListItem`, `Favicon`
- [ ] Video call: `CallChatToolbar`, `DeviceSelectors`, `DeviceSettings`, `VideoTile`
- [ ] Decision: the bound components are split into a webapp container (Apollo, store) and a presentational part in the library, or they wait for the Vue 3 migration

## Webapp

- [ ] The 37 raw `<button>` use OsButton, exceptions have a reason
- [ ] A round icon OsButton takes one `label` that sets both `aria-label` and the tooltip
- [ ] The hand-built badges (admin config, roles, branding, VideoTile) use OsBadge
- [ ] OsCard replaces `.available-card` and the own card `box-shadow`s
- [ ] The webapp's root font size follows the browser (no `font-size: 15px` on `html` and `body`), so the user's font setting applies and the library renders at its own size
  - [ ] Decision: the webapp's `rem` sizes grow with it (16/15), or they keep today's sizes: the `rem` tokens in `root-tokens.css` rescaled and every literal `rem` value (about 220 in `.vue` and CSS files, e.g. `0.875rem` in `RegistrationSlideCreate.vue`) converted
- [ ] Decision: OsModal renders into a target element, so the dialogs of the video call (CallParticipants, VideoCall) can use it in fullscreen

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
