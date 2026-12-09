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

Everything in the webapp without a strong binding moves to the library, at least until the webapp
runs on Vue 3: what is left behind is only what uses Apollo or the store, and what exists for the
binding (PermissionGate, the translating ConfirmModal). A moved component that renders a bound one
takes it as a slot from a thin webapp wrapper. The list per component, with that boundary and
what has to be resolved on the way (`$t`, links, `$toast`, …), is in [KATALOG.md](./KATALOG.md)
(status 📦 and ❓). A task is done when the library component exists and the webapp uses it.

Generic components, into `@ocelot-social/ui`:

- [ ] OsDropdown replaces `Dropdown` and `DropdownFilter`
  - [ ] Decision: OsDropdown builds on floating-vue (a dependency of the library) or positions itself
- [ ] OsAvatar replaces `AvatarImage` (formerly ProfileAvatar)
- [ ] OsInput replaces `OcelotInput`, including the password toggle of `ShowPassword`
- [ ] OsSelect replaces `OcelotSelect`
- [ ] OsPagination replaces `PaginationButtons`
- [ ] OsTabs replaces `TabNavigation`
- [ ] OsProgressBar replaces `ProgressBar`
- [ ] OsAlert replaces `ConflictBanner` and `VideoCall/CallNotice`
- [ ] OsEmptyState replaces `Empty`
- [ ] OsSkeleton replaces `PostTeaserSkeleton`
- [ ] OsMasonryGrid replaces `MasonryGrid` and `MasonryGridItem`
- [ ] OsImage replaces `ResponsiveImage`, with a ViewModel instead of the API image object
- [ ] OsDateTime replaces `DateTime` and `DateTimeRange`, with the locale as a prop

Ocelot-specific components, into `@ocelot-social/ui/ocelot`:

- [ ] Avatars: `UserAvatar`, `UserAvatarHelper`, `GroupAvatar` (on OsAvatar; the bound popovers as slots). Most lists, tables and the editor render `UserAvatar`, so it moves first
- [ ] Badges: `Badges`, `BadgeSelection`, `BadgesSection`
- [ ] Posts, comments and search: `CommentList`, `Hashtag`, `HashtagsFilter`, `Category`, `LocationInfo`, `LocationTeaser`, `SearchPost`, `SearchGroup`, `SearchHeading`, `SearchableInput`
- [ ] Groups and profile lists: `GroupList`, `GroupStateCard`, `ProfileList`, `InfiniteScrollList`
- [ ] Invitations: `CreateInvitation`, `InvitationList`, `Invitation`
- [ ] Reports and notifications: `ReportRow`, `ReportsTable`, `FiledReportsTable`, `NotificationsTable`
- [ ] Account and registration: `PasswordForm`, `Strength` (on OsProgressBar), `EnterNonce`, `MySomethingList`, `EmailDisplayAndVerify`, `RegistrationSlider`, `RegistrationSlideNoPublic`, `ComponentSlider`, `ImageUploader`
- [ ] Navigation and layout: `AreaMenu`, `FilterMenuSection`, `HeaderButton`, `PageFooter`, `PageParamsLink`, `LayoutToggle` and `ThemeSwitch` (on OsToggleGroup), `Logo`, `RoomHeader`, `RoomTitleLink`, `CustomButton`, `CtaUnblockAuthor`, `DonationInfo`, `ActionRadiusSelect`
- [ ] Permissions: `GroupRightsSimple`, `PermissionMatrix`, `RoleTabs`
- [ ] Social media: `SocialMedia`, `SocialMediaListItem`, `Favicon`
- [ ] Video call: `CallChatToolbar`, `DeviceSelectors`, `DeviceSettings`, `VideoTile`
- [ ] Decision: the editor (`Editor`, `MenuBar`, `MenuLegend`, `ContextMenu`, `SuggestionList`, `ContentViewer`, `GroupDescription`) moves with tiptap as a peer dependency, or stays in the webapp
  - [ ] If it moves: the embed query (`$apollo` in `defaultExtensions`) stays in the webapp and is injected as an embed loader, so the library stays free of API calls
- [ ] Decision: the bound components are split into a webapp container (Apollo, store) and a presentational part in the library, or they wait for the Vue 3 migration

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
