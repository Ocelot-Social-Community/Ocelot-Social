---
plan-format: none
---

# Komponenten-Katalog

> Tracking der Katalogisierung aller bestehenden Komponenten.
> Diese Datei ermöglicht das Unterbrechen und Fortsetzen der Analyse.

---

## Fortschritt

### Übersicht
```
Phase 0: Analyse       ██████████ 100% (8/8 Schritte) ✅
Phase 3: OsButton      ██████████ 100% (133/133 Buttons) ✅
Phase 4: Tier 1        ██████████ 100% (OsButton, OsIcon, OsSpinner, OsCard) ✅
Phase 4: Tier A → HTML ██████████ 100% (10 ds-* Wrapper → Plain HTML) ✅
Phase 4: Tier B        ██████████ 100% (ds-chip→OsBadge✅, ds-tag→OsBadge✅, ds-grid✅, ds-number→OsNumber✅, ds-radio→HTML✅)
Phase 4: Tier B        ██████████ 100% (Chip→OsBadge, Tag→OsBadge, Grid→HTML, Number→OsNumber, Radio→HTML, Table→HTML) ✅
Phase 4: Tier 2+       ██████████ 100% (OsModal✅, OsConfirmDialog✅, ds-form✅, OcelotInput✅, OcelotSelect✅, OsMenu/OsMenuItem✅) | 0 ds-* Tags verbleibend ✅
```

### Statistiken
| Metrik | Wert |
|--------|------|
| Webapp Komponenten | 151 (Stand 2026-12-12; 139 bei der Analyse im Februar) |
| Styleguide Komponenten | 38 (23 in Webapp genutzt) |
| **Gesamt** | **189** |
| ✅ UI-Library | OsButton, OsIcon, OsSpinner, OsCard, OsBadge, OsNumber (6) |
| ✅ → Plain HTML | Section, Placeholder, List, ListItem, Container, Heading, Text, Space, Flex, FlexItem, Grid, GridItem, Table (13) |
| ✅ → OsBadge | Chip (20 Nutzungen → OsBadge), Tag (3 → OsBadge shape="square") |
| ✅ → OsNumber | Number (5 Nutzungen → OsNumber, CountTo.vue gelöscht, vue-count-to entfernt) |
| ✅ → Plain HTML | Radio (1 Datei → native `<input type="radio">` in ReportModal) |
| ✅ → OsModal | Modal (7 Nutzungen → OsModal, Focus-Trap, Scroll-Lock, A11y); Confirm-Dialoge → OsConfirmDialog (auf OsModal) |
| ✅ ds-input → OcelotInput | Input (23 Dateien → OcelotInput Webapp-Komponente, lokale Imports, formValidation-kompatibel) |
| ✅ ds-form entkoppelt | Form-Validierung → formValidation Mixin (async-validator), vuelidate entfernt |
| ✅ ds-select → OcelotSelect | Select (3 Dateien → OcelotSelect Webapp-Komponente, lokale Imports, click-outside inline) |
| ✅ → OsMenu/OsMenuItem | Menu, MenuItem (17 Nutzungen → packages/ui, dropdown Prop, eigene CSS) |
| ⬜ Nicht in Webapp | Code, CopyField, FormItem, InputError, InputLabel, Page, PageTitle, Logo, Avatar, TableCol, TableHeadCol (11) |
| ❌ Nicht geplant | OsLocaleSwitch — bricht Props-Only-Philosophie oder ist nur OsMenu-Wrapper (siehe Entscheidung unten) |
| ✅ Maintenance entkoppelt | Eigenständiges Nuxt 4-Projekt unter `maintenance/` — nutzt OsButton, OsIcon, OsCard aus packages/ui |

### Architektur-Entscheidungen

**OsLocaleSwitch: Nicht in packages/ui** (Session 34, 2026-03-27)

Evaluiert und abgelehnt. Eine LocaleSwitch-Komponente in der UI-Library würde entweder:
1. Die Props-Only-Philosophie brechen (i18n-Logik, Sprachnamen, Cookie-Handling eingebaut)
2. Oder nur ein triviales OsMenu-Wrapper sein (kein Mehrwert)

Stattdessen: Jede App baut ihre eigene LocaleSwitch mit UI-Library-Komponenten + app-spezifischer Logik.

**Maintenance-App: Entkopplung umgesetzt ✅** (Session 35, 2026-03-28)

Die Maintenance-App ist jetzt ein eigenständiges Nuxt 4-Projekt unter `maintenance/`:
- Eigene LocaleSwitch: OsButton (ghost/circle) + OsIcon (language) + floating-vue VDropdown
- @nuxtjs/i18n v10 mit 11 Sprachen, eigene Locale-Dateien
- Abhängigkeiten: @ocelot-social/ui, @nuxtjs/i18n, floating-vue, Tailwind CSS v4
- Kein Vuex, kein Apollo, kein v-tooltip — **vollständig von Webapp entkoppelt**
- Docker + nginx für statisches Hosting
- **Validiert packages/ui als echten Shared Layer** (erster externer Consumer)

### OsButton Migration (Phase 3) ✅

**133 Buttons migriert in 79 Dateien ✅** — BaseButton.vue gelöscht, base-components.js Plugin entfernt.

**Erkenntnisse aus der Migration:**
- `type="submit"` muss explizit gesetzt werden (OsButton Default: `type="button"`)
- `formErrors` ist ein Objekt → `!!formErrors` für Boolean-Cast bei `:disabled`
- CSS `.base-button` Selektoren → `> button` oder `button`
- Filter-Buttons nutzen `:appearance="condition ? 'filled' : 'outline'"` Pattern
- Circle-Buttons mit Icon: `<template #icon><os-icon :icon="..." /></template>`

---

## Styleguide Komponenten (38)

> Quelle: `../../styleguide/src/system/components/`
> Live: http://styleguide.ocelot.social/

### Data Display
| # | Komponente | Status | Notizen |
|---|------------|--------|---------|
| 1 | Avatar | ⬜ Nicht genutzt | Webapp nutzt eigenes ProfileAvatar |
| 2 | Card | ✅ UI-Library | → OsCard (BaseCard gelöscht) |
| 3 | Chip | ✅ UI-Library | → OsBadge (20 Nutzungen in 5 Dateien) |
| 4 | Code | ⬜ Nicht genutzt | Nicht in Webapp verwendet |
| 5 | Icon | ✅ UI-Library | → OsIcon (BaseIcon gelöscht, 82 Ocelot-Icons) |
| 6 | Number | ✅ UI-Library | → OsNumber (5 Dateien, CountTo.vue gelöscht, vue-count-to entfernt) |
| 7 | Placeholder | ✅ → HTML | Tier A: `<div class="ds-placeholder">` |
| 8 | Spinner | ✅ UI-Library | → OsSpinner (LoadingSpinner gelöscht) |
| 9 | Table | ✅ → HTML | 7 Dateien → Plain HTML `<table>` + CSS-Klassen (kein OsTable nötig) |
| 10 | TableCol | ✅ → HTML | Ersetzt durch native `<td class="ds-table-col">` |
| 11 | TableHeadCol | ✅ → HTML | Ersetzt durch native `<th class="ds-table-head-col">` |
| 12 | Tag | ✅ UI-Library | → OsBadge shape="square" (3 Nutzungen in 3 Dateien) |

### Data Input
| # | Komponente | Status | Notizen |
|---|------------|--------|---------|
| 13 | Button | ✅ UI-Library | → OsButton (133 Buttons in 79 Dateien, BaseButton gelöscht) |
| 14 | CopyField | ⬜ Nicht genutzt | Nicht in Webapp verwendet |
| 15 | Form | ⬜ Offen | 18 Dateien — HTML `<form>` oder OsForm? |
| 16 | FormItem | ⬜ Nicht genutzt | Nicht in Webapp verwendet |
| 17 | Input | ✅ → OcelotInput | 23 Dateien → OcelotInput (Webapp-Komponente, FormItem/Label/Error vereint) |
| 18 | InputError | ✅ → OcelotInput | In OcelotInput integriert |
| 19 | InputLabel | ✅ → OcelotInput | In OcelotInput integriert |
| 20 | Radio | ✅ → HTML | 1 Datei → native `<input type="radio">` in OsFieldset (ReportModal) |
| 21 | Select | ✅ → OcelotSelect | 3 Dateien → OcelotSelect (Webapp-Komponente, click-outside inline) |

### Layout
| # | Komponente | Status | Notizen |
|---|------------|--------|---------|
| 22 | Container | ✅ → HTML | Tier A: `<div class="ds-container ds-container-{width}">` |
| 23 | Flex | ✅ → HTML | Tier A: Plain HTML + CSS @media Queries |
| 24 | FlexItem | ✅ → HTML | Tier A: Plain HTML + CSS @media Queries |
| 25 | Grid | ✅ → HTML | 2 Dateien → CSS Grid (class="ds-grid") |
| 26 | GridItem | ✅ → HTML | 8 Dateien → CSS Grid |
| 27 | Modal | ✅ Tier 2 | → OsModal (h() Render, Focus-Trap, Scroll-Lock, A11y; ConfirmModal + ReportModal nutzen OsModal) |
| 28 | Page | ⬜ Nicht genutzt | Nicht direkt in Webapp verwendet |
| 29 | PageTitle | ⬜ Nicht genutzt | Nicht direkt in Webapp verwendet |
| 30 | Section | ✅ → HTML | Tier A: `<section class="ds-section">` |
| 31 | Space | ✅ → HTML | Tier A: `<div class="ds-mb-{size}">` / `<div class="ds-my-{size}">` |

### Navigation
| # | Komponente | Status | Notizen |
|---|------------|--------|---------|
| 32 | List | ✅ → HTML | Tier A: `<ul class="ds-list">` |
| 33 | ListItem | ✅ → HTML | Tier A: `<li class="ds-list-item">` |
| 34 | Logo | ⬜ Nicht genutzt | Webapp nutzt eigenes Logo |
| 35 | Menu | ✅ UI-Library | 11 Dateien → OsMenu (packages/ui, dropdown Prop) |
| 36 | MenuItem | ✅ UI-Library | 6 Dateien → OsMenuItem (packages/ui) |

### Typography
| # | Komponente | Status | Notizen |
|---|------------|--------|---------|
| 37 | Heading | ✅ → HTML | Tier A: `<h1-h4 class="ds-heading ds-heading-h{n}">` |
| 38 | Text | ✅ → HTML | Tier A: `<p class="ds-text ds-text-{color}">` |

---

## Webapp Komponenten (151)

> Quelle: `../../webapp/components/` (Stand 2026-12-12, `*.vue` ohne Specs und Stories).
> Ziel: möglichst viel nach `packages/ui`, damit die Vue-3-Migration der Webapp nur noch die
> gebundenen Komponenten betrifft. Alles ohne starke Bindung an die App zieht um, mindestens
> vorübergehend (ARCHITECTURE.md §6.1):
> - **Starke Bindung** (bleibt): Apollo/GraphQL, Vuex-Store — direkt oder über ein Mixin.
> - **Schwere Abhängigkeit** (bleibt, vorerst): der Editor mit tiptap.
> - **Schwache Bindung** (zieht um, wird dabei aufgelöst): `$t`, Links/Router, `$toast`, `$filters`,
>   Rechte, Cookies/`localStorage`, Konstanten, Mixins ohne Store.
>
> Die Spalte „Ziel / Notiz“ nennt, was beim Umzug aufzulösen ist. **Grenze:** Rendert ein Kandidat
> eine gebundene Komponente (direkt oder über eine andere), nimmt er sie als Slot entgegen; ein
> dünner Webapp-Wrapper füllt ihn. Bindungen gefunden per Textsuche nach Code-Mustern (`$apollo`,
> `gql`, `$store`, `mapGetters`, …) in der Komponente und ihren Mixins, Grenzen über ihre Imports;
> keine 🏠-Einordnung beruht nur auf einem Kommentar.

### Status-Legende
- 📦 `ui` — generische Komponente für `@ocelot-social/ui` (16)
- 📦 `ui/ocelot` — Ocelot-spezifisch, in den Entry Point `@ocelot-social/ui/ocelot` (61)
- 🏠 Bleibt Webapp — starke Bindung, Zweck ist die Bindung oder schwere Abhängigkeit (73)

Die Aufgaben dazu stehen in [PLAN.md](./PLAN.md) unter „Library candidates“.

### Aktuelle Komponenten

| # | Komponente | Pfad | Status | Ziel / Notiz |
|---|------------|------|--------|--------------|
| 1 | ActionRadiusSelect | `Select/ActionRadiusSelect.vue` | 📦 `ui/ocelot` | `$t` → Props |
| 2 | ActiveVideoCallCard | `Dock/modules/ActiveVideoCalls/ActiveVideoCallCard.vue` | 🏠 Bleibt Webapp | Bindung: Store |
| 3 | ActiveVideoCalls | `Dock/modules/ActiveVideoCalls/ActiveVideoCalls.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL, Store |
| 4 | AddChatRoomByUserSearch | `Chat/AddChatRoomByUserSearch.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL; Chat-spezifisch |
| 5 | AddGroupMember | `Group/AddGroupMember.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL; Group-spezifisch |
| 6 | AreaMenu | `_new/generic/AreaMenu/AreaMenu.vue` | 📦 `ui/ocelot` | Links → `as`, Router → Props/Events; nutzt OsMenu |
| 7 | AvatarImage | `_new/generic/AvatarImage/AvatarImage.vue` | 📦 `ui` | → OsAvatar (vorhanden; `AvatarImage` ist nur noch die Hülle) |
| 8 | AvatarMenu | `AvatarMenu/AvatarMenu.vue` | 🏠 Bleibt Webapp | Bindung: Store |
| 9 | AvatarUploader | `Uploader/AvatarUploader.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL |
| 10 | Badges | `Badges.vue` | 📦 `ui/ocelot` | ohne App-Bindung |
| 11 | BadgeSelection | `BadgeSelection.vue` | 📦 `ui/ocelot` | ohne App-Bindung |
| 12 | BadgesSection | `_new/features/Admin/Badges/BadgesSection.vue` | 📦 `ui/ocelot` | `$t` → Props |
| 13 | CallChatTabs | `VideoCall/CallChatTabs.vue` | 🏠 Bleibt Webapp | Bindung: Store; Tabs → OsTabs (`size="sm"`) |
| 14 | CallChatToolbar | `VideoCall/CallChatToolbar.vue` | 📦 `ui/ocelot` | `$t` → Props |
| 15 | CallNotice | `VideoCall/CallNotice.vue` | 📦 `ui` | → OsAlert |
| 16 | CallParticipants | `VideoCall/CallParticipants.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL, Store |
| 17 | CategoriesFilter | `FilterMenu/CategoriesFilter.vue` | 🏠 Bleibt Webapp | Bindung: Store, Store über getCategoriesMixin |
| 18 | CategoriesSelect | `CategoriesSelect/CategoriesSelect.vue` | 🏠 Bleibt Webapp | Bindung: Store über getCategoriesMixin; Buttons → OsButton (icon) |
| 19 | Category | `Category/index.vue` | 📦 `ui/ocelot` | ohne App-Bindung; nutzt OsBadge |
| 20 | Chat | `Chat/Chat.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL, Store; Chat-spezifisch |
| 21 | ChatNotificationMenu | `ChatNotificationMenu/ChatNotificationMenu.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL, Store; Chat-spezifisch |
| 22 | CommentCard | `CommentCard/CommentCard.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL, Store; Buttons → OsButton, BaseCard → OsCard |
| 23 | CommentForm | `CommentForm/CommentForm.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL |
| 24 | CommentList | `CommentList/CommentList.vue` | 📦 `ui/ocelot` | Grenze: `CommentCard` (Webapp) als Slot; `$t` → Props, Mixins → Composables |
| 25 | ComponentSlider | `ComponentSlider/ComponentSlider.vue` | 📦 `ui/ocelot` | `$t` → Props |
| 26 | ConfirmModal | `Modal/ConfirmModal.vue` | 🏠 Bleibt Webapp | übersetzender Adapter um OsConfirmDialog — die Library-Seite ist OsConfirmDialog |
| 27 | ConflictBanner | `ConflictBanner.vue` | 📦 `ui` | → OsAlert |
| 28 | ContentMenu | `ContentMenu/ContentMenu.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL |
| 29 | ContentViewer | `Editor/ContentViewer.vue` | 🏠 Bleibt Webapp | Schwere Abhängigkeit: tiptap, die Library bleibt (vorerst) frei davon; Bindung: `defaultExtensions` → Embed-Abfrage (`$apollo`) und `EmbedComponent` (Apollo, Store) |
| 30 | ContextMenu | `Editor/ContextMenu.vue` | 🏠 Bleibt Webapp | Schwere Abhängigkeit: tiptap, die Library bleibt (vorerst) frei davon |
| 31 | ContributionForm | `ContributionForm/ContributionForm.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL, Store, Store über getCategoriesMixin; Buttons → OsButton, ds-* → HTML |
| 32 | CreateInvitation | `_new/features/Invitations/CreateInvitation.vue` | 📦 `ui/ocelot` | `$t` → Props, `$toast` → Events, Rechte → Props |
| 33 | CtaJoinLeaveGroup | `Empty/CallToAction/CtaJoinLeaveGroup.vue` | 🏠 Bleibt Webapp | Bindung: Store |
| 34 | CtaUnblockAuthor | `Empty/CallToAction/CtaUnblockAuthor.vue` | 📦 `ui/ocelot` | `$t` → Props, Links → `as`; Nutzt OsButton (icon, as="nuxt-link") |
| 35 | CustomButton | `CustomButton/CustomButton.vue` | 📦 `ui/ocelot` | `$t` → Props, Links → `as` |
| 36 | DateTime | `DateTime/index.vue` | 📦 `ui` | → OsDateTime |
| 37 | DateTimeRange | `DateTimeRange/DateTimeRange.vue` | 📦 `ui/ocelot` | Ocelot-spezifisch, teilt den Formatter von OsDateTime |
| 38 | DeleteData | `DeleteData/DeleteData.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL, Store |
| 39 | DeviceSelectors | `VideoCall/DeviceSelectors.vue` | 📦 `ui/ocelot` | `$t` → Props |
| 40 | DeviceSettings | `VideoCall/DeviceSettings.vue` | 📦 `ui/ocelot` | `$t` → Props |
| 41 | Dock | `Dock/Dock.vue` | 🏠 Bleibt Webapp | Bindung: Store; nutzt OsDrawer |
| 42 | DonationInfo | `DonationInfo/DonationInfo.vue` | 📦 `ui/ocelot` | `$t` → Props, Konstanten → Props; Button → OsButton |
| 44 | DropdownFilter | `DropdownFilter/DropdownFilter.vue` | 📦 `ui` | nutzt OsDropdown (#11742) mit OsMenu |
| 45 | Editor | `Editor/Editor.vue` | 🏠 Bleibt Webapp | Schwere Abhängigkeit: tiptap, die Library bleibt (vorerst) frei davon; Bindung: `defaultExtensions` → Embed-Abfrage (`$apollo`) und `EmbedComponent` (Apollo, Store) |
| 46 | EmailDisplayAndVerify | `Registration/EmailDisplayAndVerify.vue` | 📦 `ui/ocelot` | `$t` → Props |
| 47 | EmbedComponent | `Embed/EmbedComponent.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL, Store; Buttons → OsButton |
| 48 | Empty | `Empty/Empty.vue` | 📦 `ui` | → OsEmptyState |
| 49 | EnterNonce | `EnterNonce/EnterNonce.vue` | 📦 `ui/ocelot` | `$t` → Props, Mixins → Composables; Auth, Submit → OsButton |
| 50 | EventsByFilter | `FilterMenu/EventsByFilter.vue` | 🏠 Bleibt Webapp | Bindung: Store |
| 51 | Favicon | `SocialMedia/Favicon.vue` | 📦 `ui/ocelot` | ohne App-Bindung |
| 52 | FiledReportsTable | `features/FiledReportsTable/FiledReportsTable.vue` | 📦 `ui/ocelot` | Grenze: über `UserAvatar` → `UserAvatarNonAnonymous` (Webapp), den Slot durchreichen; `$t` → Props |
| 53 | FilterMenu | `FilterMenu/FilterMenu.vue` | 🏠 Bleibt Webapp | Bindung: Store |
| 54 | FilterMenuComponent | `FilterMenu/FilterMenuComponent.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL, Store, Store über getCategoriesMixin |
| 55 | FilterMenuSection | `FilterMenu/FilterMenuSection.vue` | 📦 `ui/ocelot` | ohne App-Bindung |
| 56 | FollowingFilter | `FilterMenu/FollowingFilter.vue` | 🏠 Bleibt Webapp | Bindung: Store |
| 57 | FollowList | `features/ProfileList/FollowList.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL |
| 58 | GroupAvatar | `GroupAvatar/GroupAvatar.vue` | 📦 `ui/ocelot` | Grenze: `GroupAvatarPopover` (Webapp) als Slot; ohne App-Bindung |
| 59 | GroupAvatarPopover | `GroupAvatar/GroupAvatarPopover.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL |
| 60 | GroupContentMenu | `ContentMenu/GroupContentMenu.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL |
| 61 | GroupDescription | `Group/GroupDescription.vue` | 📦 `ui/ocelot` | Grenze: `ContentViewer` (Webapp, tiptap) als Slot; `$t` → Props, `branding.group.descriptionCollapsedLines` → Prop, `utils/cleanCut` zieht mit |
| 62 | GroupElevation | `Group/GroupElevation.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL |
| 63 | GroupForm | `Group/GroupForm.vue` | 🏠 Bleibt Webapp | Bindung: Store über getCategoriesMixin; Buttons → OsButton |
| 64 | GroupList | `Group/GroupList.vue` | 🏠 Bleibt Webapp | rendert nur `GroupTeaser` (Webapp) im Raster, in der Library bliebe nur ein Slot |
| 65 | GroupMember | `Group/GroupMember.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL, Store; Button → OsButton |
| 66 | GroupMemberList | `features/ProfileList/GroupMemberList.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL |
| 67 | GroupPageMemberList | `features/ProfileList/GroupPageMemberList.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL |
| 68 | GroupRightsSimple | `Permissions/GroupRightsSimple.vue` | 📦 `ui/ocelot` | `$t` → Props, Konstanten → Props; nutzt OsToggleGroup, OsFieldset |
| 69 | GroupStateCard | `Group/GroupStateCard.vue` | 📦 `ui` | generische auswählbare Karte; ohne App-Bindung |
| 70 | GroupTeaser | `Group/GroupTeaser.vue` | 🏠 Bleibt Webapp | Bindung: Store über getCategoriesMixin |
| 71 | Hashtag | `Hashtag/Hashtag.vue` | 📦 `ui/ocelot` | Links → `as`; nutzt OsBadge `shape="square"` |
| 72 | HashtagsFilter | `HashtagsFilter/HashtagsFilter.vue` | 📦 `ui/ocelot` | `$t` → Props |
| 73 | HeaderButton | `FilterMenu/HeaderButton.vue` | 📦 `ui/ocelot` | ohne App-Bindung |
| 74 | HeaderMenu | `HeaderMenu/HeaderMenu.vue` | 🏠 Bleibt Webapp | Bindung: Store, Store über getCategoriesMixin, Apollo über localeUpdate-Mixin |
| 75 | ImageActions | `Uploader/ImageActions.vue` | 📦 `ui/ocelot` | `$t` → Props; Aktionen als Events; nutzt OsButton, OsFieldset, OsIcon |
| 76 | ImageUploader | `Uploader/ImageUploader.vue` | 📦 `ui/ocelot` | `$t` → Props, `$toast` → Events; Spinner → OsSpinner; die Bildaktionen zeigt ImageActions |
| 77 | InfiniteScrollList | `features/ProfileList/InfiniteScrollList.vue` | 📦 `ui/ocelot` | `$t` → Props |
| 78 | InternalPage | `_new/features/InternalPage/InternalPage.vue` | 🏠 Bleibt Webapp | Bindung: Store |
| 79 | Invitation | `_new/features/Invitations/Invitation.vue` | 📦 `ui/ocelot` | `$t` → Props, `$toast` → Events |
| 80 | InvitationList | `_new/features/Invitations/InvitationList.vue` | 📦 `ui/ocelot` | `$t` → Props, Rechte → Props |
| 81 | InviteCodeList | `_new/features/Invitations/InviteCodeList.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL, Store |
| 82 | JoinLeaveButton | `Button/JoinLeaveButton.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL; Nutzt OsButton intern |
| 83 | LayoutToggle | `LayoutToggle/LayoutToggle.vue` | 📦 `ui/ocelot` | `$t` → Props, Persistenz → Events, Mixins → Composables |
| 84 | LocaleSwitch | `LocaleSwitch/LocaleSwitch.vue` | 🏠 Bleibt Webapp | Bindung: Apollo über localeUpdate-Mixin |
| 85 | LocationInfo | `LocationInfo/LocationInfo.vue` | 📦 `ui/ocelot` | `$t` → Props |
| 86 | LocationPickerMap | `Map/LocationPickerMap.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL; nutzt OsLocationMap |
| 87 | LocationSelect | `Select/LocationSelect.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL, Store; Close-Button → OsButton (icon) |
| 88 | LocationTeaser | `LocationTeaser/LocationTeaser.vue` | 📦 `ui/ocelot` | `$t` → Props, Links → `as` |
| 89 | LoginForm | `LoginForm/LoginForm.vue` | 🏠 Bleibt Webapp | Bindung: Store; Auth |
| 90 | Logo | `Logo/Logo.vue` | 📦 `ui/ocelot` | Konstanten → Props |
| 91 | MapEventPopover | `Map/MapEventPopover.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL |
| 92 | MasonryGrid | `MasonryGrid/MasonryGrid.vue` | 📦 `ui` | → OsMasonryGrid |
| 93 | MasonryGridItem | `MasonryGrid/MasonryGridItem.vue` | 📦 `ui` | → OsMasonryGrid |
| 94 | MenuBar | `Editor/MenuBar.vue` | 🏠 Bleibt Webapp | Schwere Abhängigkeit: tiptap, die Library bleibt (vorerst) frei davon |
| 95 | MenuLegend | `Editor/MenuLegend.vue` | 🏠 Bleibt Webapp | Schwere Abhängigkeit: tiptap, die Library bleibt (vorerst) frei davon |
| 96 | MySomethingList | `_new/features/MySomethingList/MySomethingList.vue` | 📦 `ui/ocelot` | Grenze: `ConfirmModal` (Webapp) → OsConfirmDialog mit Texten als Props; `$t` → Props, Mixins → Composables; Buttons → OsButton |
| 97 | NotificationMenu | `NotificationMenu/NotificationMenu.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL, Store; Buttons → OsButton |
| 98 | NotificationsTable | `NotificationsTable/NotificationsTable.vue` | 📦 `ui/ocelot` | Grenze: über `UserAvatar` → `UserAvatarNonAnonymous` (Webapp), den Slot durchreichen; `$t` → Props, Links → `as`, Router → Props/Events, `$filters` → Utils, Mixins → Composables |
| 99 | OcelotInput | `OcelotInput/OcelotInput.vue` | 📦 `ui` | → OsInput |
| 100 | OcelotSelect | `OcelotSelect/OcelotSelect.vue` | 📦 `ui` | → OsCombobox (in allen vier Verwendungen eine asynchrone Suche) |
| 101 | OrderByFilter | `FilterMenu/OrderByFilter.vue` | 🏠 Bleibt Webapp | Bindung: Store |
| 102 | PageFooter | `PageFooter/PageFooter.vue` | 📦 `ui/ocelot` | `$t` → Props, Konstanten → Props |
| 103 | PageParamsLink | `_new/features/PageParamsLink/PageParamsLink.vue` | 📦 `ui/ocelot` | Links → `as` |
| 104 | PaginationButtons | `_new/generic/PaginationButtons/PaginationButtons.vue` | 📦 `ui` | → OsPagination; `$t` → Props |
| 105 | PasswordForm | `Password/PasswordForm.vue` | 📦 `ui/ocelot` | `$t` → Props, Mixins → Composables |
| 106 | PermissionGate | `_new/generic/PermissionGate/PermissionGate.vue` | 🏠 Bleibt Webapp | Berechtigungsprüfung ist ihr Zweck |
| 107 | PermissionMatrix | `Permissions/PermissionMatrix.vue` | 📦 `ui/ocelot` | ohne App-Bindung; nutzt OsFieldset |
| 108 | PostTeaser | `PostTeaser/PostTeaser.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL, Store, Store über getCategoriesMixin |
| 109 | PostTeaserSkeleton | `PostTeaser/PostTeaserSkeleton.vue` | 📦 `ui` | → OsSkeleton |
| 110 | PostTypeFilter | `FilterMenu/PostTypeFilter.vue` | 🏠 Bleibt Webapp | Bindung: Store |
| 111 | PreJoin | `VideoCall/PreJoin.vue` | 🏠 Bleibt Webapp | Bindung: Store |
| 112 | ProfileList | `features/ProfileList/ProfileList.vue` | 📦 `ui/ocelot` | Grenze: über `UserAvatar` → `UserAvatarNonAnonymous` (Webapp), den Slot durchreichen; `$t` → Props |
| 113 | ProgressBar | `ProgressBar/ProgressBar.vue` | 📦 `ui` | → OsProgressBar |
| 114 | RegistrationSlideCreate | `Registration/RegistrationSlideCreate.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL, Store; Auth |
| 115 | RegistrationSlideEmail | `Registration/RegistrationSlideEmail.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL; Auth |
| 116 | RegistrationSlideInvite | `Registration/RegistrationSlideInvite.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL; Auth |
| 117 | RegistrationSlideNonce | `Registration/RegistrationSlideNonce.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL; Auth |
| 118 | RegistrationSlideNoPublic | `Registration/RegistrationSlideNoPublic.vue` | 📦 `ui/ocelot` | `$t` → Props, Router → Props/Events; Auth |
| 119 | RegistrationSlider | `Registration/RegistrationSlider.vue` | 📦 `ui/ocelot` | Grenze: die Slides `RegistrationSlideCreate`, `-Email`, `-Invite`, `-Nonce` und `LocaleSwitch` (Webapp) als Slots; `$t` → Props, Links → `as`, Router → Props/Events, Konstanten → Props; Auth |
| 120 | ReportList | `features/ReportList/ReportList.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL |
| 121 | ReportModal | `Modal/ReportModal.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL; nutzt OsModal `size="lg"` |
| 122 | ReportRow | `features/ReportRow/ReportRow.vue` | 📦 `ui/ocelot` | Grenze: über `UserAvatar` → `UserAvatarNonAnonymous` (Webapp), den Slot durchreichen; `$t` → Props, Links → `as`, `$filters` → Utils; More Details → OsButton |
| 123 | ReportsTable | `features/ReportsTable/ReportsTable.vue` | 📦 `ui/ocelot` | Grenze: über `UserAvatar` → `UserAvatarNonAnonymous` (Webapp), den Slot durchreichen; `$t` → Props |
| 124 | Request | `PasswordReset/Request.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL |
| 125 | ResponsiveImage | `ResponsiveImage/ResponsiveImage.vue` | 📦 `ui` | → OsImage |
| 126 | RoleTabs | `Permissions/RoleTabs.vue` | 📦 `ui/ocelot` | ohne App-Bindung; nutzt OsToggleGroup |
| 127 | RoomHeader | `_new/generic/RoomHeader/RoomHeader.vue` | 📦 `ui/ocelot` | ohne App-Bindung |
| 128 | RoomTitleLink | `_new/generic/RoomTitleLink/RoomTitleLink.vue` | 📦 `ui/ocelot` | Links → `as` |
| 129 | SearchableInput | `generic/SearchableInput/SearchableInput.vue` | 📦 `ui/ocelot` | Grenze: über `UserAvatar` → `UserAvatarNonAnonymous` (Webapp), den Slot durchreichen; `$t` → Props, Router → Props/Events |
| 130 | SearchField | `features/SearchField/SearchField.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL |
| 131 | SearchGroup | `generic/SearchGroup/SearchGroup.vue` | 📦 `ui/ocelot` | ohne App-Bindung; Search |
| 132 | SearchHeading | `generic/SearchHeading/SearchHeading.vue` | 📦 `ui/ocelot` | `$t` → Props |
| 133 | SearchPost | `generic/SearchPost/SearchPost.vue` | 📦 `ui/ocelot` | ohne App-Bindung; Search |
| 134 | SearchResults | `_new/features/SearchResults/SearchResults.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL; Search |
| 135 | SelectUserSearch | `generic/SelectUserSearch/SelectUserSearch.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL |
| 136 | ShowPassword | `ShowPassword/ShowPassword.vue` | 📦 `ui` | → OsInput (Passwort-Sichtbarkeit) |
| 137 | Signup | `Registration/Signup.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL; Auth |
| 138 | SocialMedia | `SocialMedia/SocialMedia.vue` | 📦 `ui/ocelot` | `$t` → Props, Rechte → Props |
| 139 | SocialMediaListItem | `_new/features/SocialMedia/SocialMediaListItem.vue` | 📦 `ui/ocelot` | ohne App-Bindung |
| 140 | Strength | `Password/Strength.vue` | 📦 `ui/ocelot` | `$t` → Props |
| 141 | SuggestionList | `Editor/SuggestionList.vue` | 🏠 Bleibt Webapp | Schwere Abhängigkeit: tiptap, die Library bleibt (vorerst) frei davon |
| 142 | TabNavigation | `_new/generic/TabNavigation/TabNavigation.vue` | 🏠 Bleibt Webapp | dünne Hülle um OsTabs (`lg`) für die klebende Karte; Name der Leiste per `ariaLabel` |
| 143 | ThemeSwitch | `ThemeSwitch/ThemeSwitch.vue` | 📦 `ui/ocelot` | `$t` → Props, Persistenz → Events |
| 144 | UserAvatar | `UserAvatar/UserAvatar.vue` | 📦 `ui/ocelot` | Grenze: `UserAvatarNonAnonymous` (Webapp) als Slot; `$t` → Props, Rechte → Props |
| 145 | UserAvatarHelper | `UserAvatar/UserAvatarHelper.vue` | 📦 `ui/ocelot` | Links → `as`, Mixins → Composables |
| 146 | UserAvatarNonAnonymous | `UserAvatar/UserAvatarNonAnonymous.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL, Store |
| 147 | UserAvatarPopover | `UserAvatar/UserAvatarPopover.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL, Store |
| 148 | UserBadges | `_new/features/Admin/UserBadges/UserBadges.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL |
| 149 | UserList | `_new/features/Admin/UserList/UserList.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL, Store |
| 150 | VideoCall | `VideoCall/VideoCall.vue` | 🏠 Bleibt Webapp | Bindung: Apollo/GraphQL, Store |
| 151 | VideoTile | `VideoCall/VideoTile.vue` | 📦 `ui/ocelot` | `$t` → Props |

### Nicht mehr in der Webapp

| Komponente | Verbleib |
|------------|----------|
| ~~ActionButton~~ | → `OsActionButton` in `@ocelot-social/ui/ocelot` (`src/ocelot/`) (#9470) |
| ~~LabeledButton~~ | → `OsLabeledButton` in `@ocelot-social/ui/ocelot` (`src/ocelot/`) (#9470) |
| ~~CounterIcon~~ | → `OsCounterIcon` in `@ocelot-social/ui/ocelot` (`src/ocelot/`) (#9471) |
| ~~EmotionButton, FollowButton, InviteButton, LoginButton, ObserveButton, ShoutButton~~ | gelöscht, Aufrufer nutzen OsActionButton/OsLabeledButton (#9470) |
| ~~CategoriesMenu, Emotions, GroupButton, GroupLink, LinkInput, MapButton~~ | gelöscht, inline in den Aufrufern (#9214) |
| ~~MenuBarButton~~ | gelöscht, MenuBar nutzt OsButton direkt (#9208) |
| ~~MapStylesButtons~~ | gelöscht (#9481) |
| ~~Change~~ | → `Password/PasswordForm` umbenannt (#9469) |
| ~~ChangePassword~~ | gelöscht, Inhalt in `pages/password-reset/change-password.vue` (#9469) |
| ~~ProfileAvatar~~ | → `AvatarImage` umbenannt (#9973) |
| ~~UserTeaser, UserTeaserHelper, UserTeaserNonAnonymous, UserTeaserPopover~~ | → `UserAvatar*` umbenannt (#9973) |
| ~~GroupTeaser (GroupTeaser/), GroupTeaserPopover~~ | → `GroupAvatar*` umbenannt (#9973) |
| ~~BaseButton, BaseCard, BaseIcon, LoadingSpinner, CountTo~~ | → OsButton, OsCard, OsIcon, OsSpinner, OsNumber |
| ~~Modal, DeleteUserModal, DisableModal, ReleaseModal~~ | → OsModal bzw. ConfirmModal (inline modalData) |
| ~~Dropdown~~ | gelöscht, Aufrufer nutzen OsDropdown (#11742) |

## Identifizierte Duplikate & Konsolidierung

### Direkte Duplikate (Webapp ↔ Styleguide)
| Webapp | Styleguide | Aktion | Status |
|--------|------------|--------|--------|
| Logo | Logo | → `ui/ocelot`, Logo-Daten als Props | ⬜ Ausstehend |
| Modal | Modal | Konsolidieren zu OsModal | ✅ Erledigt |
| ~~BaseCard~~ | Card | → OsCard | ✅ Erledigt (BaseCard gelöscht) |
| ~~BaseIcon~~ | Icon | → OsIcon | ✅ Erledigt (BaseIcon gelöscht) |
| ~~LoadingSpinner~~ | Spinner | → OsSpinner | ✅ Erledigt (LoadingSpinner gelöscht) |

### Button-Familie ✅ (alle nutzen OsButton)
| Komponente | Status | Notizen |
|------------|--------|---------|
| ~~Button (Styleguide)~~ | ✅ Ersetzt | → OsButton |
| ~~BaseButton~~ | ✅ Gelöscht | → OsButton (133 Buttons) |
| CustomButton | ✅ Nutzt OsButton | Feature-Wrapper |
| ActionButton | ✅ Nutzt OsButton | Feature-Wrapper |
| HeaderButton | ✅ Nutzt OsButton | Feature-Wrapper |
| LabeledButton | ✅ Nutzt OsButton | Feature-Wrapper |
| MenuBarButton | ✅ Nutzt OsButton | Feature-Wrapper |
| FollowButton | ✅ Nutzt OsButton | Feature-spezifisch |
| GroupButton | ✅ Nutzt OsButton | Feature-spezifisch |
| InviteButton | ✅ Nutzt OsButton | Feature-spezifisch |
| LoginButton | ✅ Nutzt OsButton | Feature-spezifisch |
| EmotionButton | ✅ Nutzt OsButton | Feature-spezifisch |
| JoinLeaveButton | ✅ Nutzt OsButton | Feature-spezifisch |
| MapButton | ✅ Nutzt OsButton | Feature-spezifisch |
| MapStylesButtons | ✅ Nutzt OsButton | Feature-spezifisch |
| PaginationButtons | ✅ Nutzt OsButton | Feature-spezifisch |
| CtaJoinLeaveGroup | ✅ Nutzt OsButton | Feature-spezifisch |
| CtaUnblockAuthor | ✅ Nutzt OsButton | Feature-spezifisch |

### Modal-Familie ✅ (alle nutzen OsModal)
| Komponente | Status | Notizen |
|------------|--------|---------|
| ~~Modal (Styleguide)~~ | ✅ Ersetzt | → OsModal |
| ~~Modal (Webapp)~~ | ✅ Ersetzt | → OsModal |
| ConfirmModal | ✅ Nutzt OsConfirmDialog | Übersetzender Adapter: modalData-API, $t, Callbacks |
| ~~DeleteUserModal~~ | ✅ Gelöscht | → ConfirmModal |
| ~~DisableModal~~ | ✅ Gelöscht | → ConfirmModal |
| ~~ReleaseModal~~ | ✅ Gelöscht | → ConfirmModal |
| ReportModal | ✅ Nutzt OsModal (`size="lg"`) | Feature-spezifisch |

### Menu-Familie (zur Konsolidierung)
| Komponente | Beschreibung | Ziel |
|------------|--------------|------|
| Menu (Styleguide) | Basis-Menu | OsMenu |
| MenuItem (Styleguide) | Menu-Item | OsMenuItem |
| HeaderMenu | Header-Navigation | → OsMenu |
| ContentMenu | Kontext-Menu | → OsMenu variant |
| ContextMenu | Kontext-Menu | → OsMenu variant |
| FilterMenu | Filter-Menu | → OsMenu variant |
| NotificationMenu | Benachrichtigungen | Feature-spezifisch |
| CategoriesMenu | Kategorien | Feature-spezifisch |
| AvatarMenu | User-Menu | Feature-spezifisch |

---

## Kategorisierung

### Basis-Komponenten — UI-Library ✅
- ~~Button → OsButton~~ ✅
- ~~Card → OsCard~~ ✅
- ~~Icon → OsIcon~~ ✅
- ~~Spinner → OsSpinner~~ ✅

### Basis-Komponenten — UI-Library (weitere, seit Februar)
- Modal → OsModal ✅, Confirm-Dialoge → OsConfirmDialog ✅
- Menu, MenuItem → OsMenu, OsMenuItem ✅
- OsDrawer, OsToggleGroup, OsValidationHint, OsFieldset ✅ (neu, ohne Styleguide-Pendant)
- OsTooltip/`v-os-tooltip`, OsPopover, OsDropdown ✅ (auf `@floating-ui/dom`; ersetzen v-tooltip, v-popover und `Dropdown`)
- ActionButton, LabeledButton, CounterIcon → `@ocelot-social/ui/ocelot` (`src/ocelot/`) ✅

### Library-Kandidaten (ausstehend)
Siehe Status 📦 in der Webapp-Tabelle; Aufgaben in [PLAN.md](./PLAN.md).

Generisch, nach `@ocelot-social/ui`:
- OsDropdown ← Dropdown, DropdownFilter
- OsAvatar ← AvatarImage
- OsInput ← OcelotInput, ShowPassword; OsCombobox ← OcelotSelect
- OsPagination ← PaginationButtons; OsTabs ← CallChatTabs (TabNavigation ist umgestellt, CallChatTabs folgt)
- OsProgressBar ← ProgressBar; OsAlert ← ConflictBanner, CallNotice; OsEmptyState ← Empty
- OsSkeleton ← PostTeaserSkeleton; OsMasonryGrid ← MasonryGrid, MasonryGridItem
- OsImage ← ResponsiveImage; OsDateTime ← DateTime (DateTimeRange bleibt Ocelot-spezifisch)
- GroupStateCard als generische auswählbare Karte

Ocelot-spezifisch, nach `@ocelot-social/ui/ocelot` (bis zur Vue-3-Migration der Webapp): alle
übrigen Komponenten mit Status 📦 `ui/ocelot`, nach Bereichen in PLAN.md.

Bleibt (vorerst) in der Webapp: der Editor (tiptap) mit MenuBar, MenuLegend, ContextMenu,
SuggestionList und ContentViewer; die Library soll frei von schweren Abhängigkeiten bleiben.

### Layout & Typography — → Plain HTML ✅ (Tier A)
- ~~Container, Flex, FlexItem, Section, Space~~ ✅ → HTML + CSS
- ~~Heading, Text, List, ListItem, Placeholder~~ ✅ → HTML + CSS
- ~~Chip, Tag~~ ✅ → OsBadge (UI-Library)

### Tier B ✅
- ~~Number~~ ✅ → OsNumber, ~~Radio~~ ✅ → native `<input type="radio">`
- ~~Grid, GridItem~~ ✅ → CSS Grid (Plain HTML)

### Feature-Komponenten (bleiben in Webapp)
- Was Apollo oder den Store nutzt (Chat, Filter-Menüs, Registrierung mit API, Video-Call-Steuerung, …) — Status 🏠 in der Webapp-Tabelle

---

## Analyse-Protokoll

| Datum | Bearbeiter | Aktion | Details |
|-------|------------|--------|---------|
| 2026-02-04 | Claude | Katalog erstellt | 177 Komponenten erfasst |
| 2026-02-04 | Claude | Duplikate identifiziert | Button, Modal, Menu Familien |
| 2026-02-04 | Claude | Button-Analyse | Props-Vergleich, Konsolidierungsvorschlag, Token-Extraktion |
| 2026-02-04 | Claude | Modal-Analyse | Architektur erkannt: DsModal = Basis, Feature-Modals nutzen DsModal |
| 2026-02-04 | Claude | Menu-Analyse | DsMenu, Dropdown, Feature-Menus - 3 separate Patterns identifiziert |
| 2026-02-04 | Claude | Priorisierung | 15 Komponenten in 4 Tiers priorisiert |
| 2026-02-04 | Claude | Konsolidierungsplan | 3 Phasen definiert, Token-Liste erstellt |
| 2026-02-04 | Claude | **Phase 0 abgeschlossen** | Bereit für Phase 2 (Projekt-Setup) |
| 2026-02-08 | Claude | OsButton entwickelt | CVA-Varianten, Vue 2/3 kompatibel via vue-demi |
| 2026-02-08 | Claude | Webapp-Integration | Jest Mock, Docker Build, CI-Kompatibilität |
| 2026-02-08 | Claude | **16 Buttons migriert** | Alle ohne icon/circle/loading Props, validiert |
| 2026-02-08 | Claude | OsButton erweitert | attrs/listeners Forwarding für Vue 2 ($listeners) |
| 2026-02-09 | Claude | Scope erweitert | ~90 Buttons identifiziert (16 migriert, 14 ohne Props, ~60 mit Props) |
| 2026-02-09 | Claude | **Milestone 4a: 8 Buttons** | DisableModal, DeleteUserModal, ReleaseModal, ContributionForm, EnterNonce, MySomethingList, ImageUploader (2x) |
| 2026-02-09 | Claude | **Milestone 4a abgeschlossen** | 6 weitere: donations, profile (2x), badges, notifications/index, ReportRow |
| 2026-02-11 | Claude | **M4b: icon + circle** | icon-Slot implementiert, circle-Prop mit CVA |
| 2026-02-11 | Claude | **9 icon-Buttons migriert (M4c)** | DisableModal, DeleteUserModal, CtaUnblockAuthor, LocationSelect, CategoriesSelect, my-email-address, profile Chat, PaginationButtons (2x circle) |
| 2026-02-11→18 | Claude | **Sessions 12-26** | OsButton M4c abgeschlossen, OsIcon, OsSpinner, OsCard implementiert + Webapp-Migration, BaseButton/BaseCard/BaseIcon/LoadingSpinner gelöscht |
| 2026-02-19 | Claude | **Tier A Migration** | 10 ds-* Vue-Wrapper → Plain HTML + CSS, _ds-compat.scss, ~450 Nutzungen in ~90 Dateien |
| 2026-02-19 | Claude | **Katalog konsolidiert** | Styleguide- und Webapp-Tabellen aktualisiert, veraltete Status korrigiert |
| 2026-03-23 | Claude | **ds-input → OcelotInput** | 23 Dateien migriert, Webapp-Komponente mit lokalen Imports (tree-shakeable), FormItem/Label/Error vereint |
| 2026-03-23 | Claude | **ds-select → OcelotSelect** | 3 Dateien migriert, Webapp-Komponente, DsSelect+inputMixin+multiinputMixin vereint, Form-Kopplung entfernt, DsChip→OsBadge, DsSpinner→OsSpinner, click-outside inline |
| 2026-03-23 | Claude | **ds-menu → OsMenu/OsMenuItem** | packages/ui Komponenten mit h() Render, vue-demi, provide/inject, dropdown Prop, eigene CSS in index.css. 17 Nutzungen in 11 Dateien migriert. Vite-Build: ui.css in style.css integriert. Action-Menüs nutzen `<a>` statt router-link. 0 ds-* Tags verbleibend in Webapp. |
| 2026-10-15 | Claude | **OsConfirmDialog (#10283)** | packages/ui OsConfirmDialog (i18n-frei) auf OsModal; ConfirmModal → Adapter, ReportModal → `size="lg"`. Status-Widerspruch korrigiert: ConfirmModal/ReportModal/Modal standen in den Tabellen als ausstehend, DeleteUserModal/DisableModal/ReleaseModal als migriert statt gelöscht |
| 2026-12-11 | Claude | **OsFieldset** | packages/ui OsFieldset (natives `<fieldset>`/`<legend>`, schlicht oder `framed`); ReportModal, PermissionMatrix, GroupRightsSimple und admin/policy nutzen sie statt eigener fieldset-Styles, ImageActions die gerahmte. Überschriften der schlichten Gruppen einheitlich (klein, grau, Großbuchstaben) |
| 2026-12-30 | Claude | **OsTooltip, OsPopover, OsDropdown nachgetragen** | auf `@floating-ui/dom` (#10613, #11695, #11726); Menüs und Avatar-Popover der Webapp auf OsDropdown, `Dropdown.vue` gelöscht (#11742), v-tooltip entfernt (#11745). Tooltip- und Popover-CSS aus `index.css` in Tailwind-Klassen |
| 2026-12-31 | Claude | **OsTabs** | packages/ui OsTabs: groß (`lg`, Titel und Zähler wie TabNavigation) und kompakt (`sm`, Symbol, Titel und runder Zähler wie CallChatTabs; der Titel weicht, wenn sein Tab zu schmal ist), `v-model`, Tooltip und Beschreibung je Tab, ausgegraute Tabs per Pfeiltaste erreichbar, aber nicht zu öffnen. TabNavigation und CallChatTabs folgen in eigenen PRs |
| 2027-01-01 | Claude | **TabNavigation auf OsTabs** | Suche, Gruppenliste und Profil: Tastatur nach WAI-ARIA, Name je Leiste (`search.tabsLabel`, `group.tabsLabel`, `profile.tabsLabel`), Titel vom Server, Zahlen zählen im Browser hoch; Test-Selektoren `<typ>-tab` am Tab-Knopf, Zustand über `aria-selected`/`aria-disabled` |
| 2027-01-01 | Claude | **OsAvatar** | packages/ui OsAvatar (Bild, Initialen, Anonym-Icon; Größen auf der Tailwind-Skala); `AvatarImage` bildet nur noch das Profil auf die Props ab (`utils/avatarProps.js`) |
| 2027-01-01 | Claude | **TabNavigation: Tab-Panels** | jeder Tab steuert per `aria-controls` das `tabpanel` seiner Seite (`panelId`), das Panel nennt sich nach dem offenen Tab (`aria-labelledby`); es ist immer da, auch ohne Treffer, und umfasst alles unter den Tabs, die Plus-Knöpfe eingeschlossen |
| 2027-01-02 | Claude | **OsMenu im OsDropdown** | statt eines eigenen OsDropdownMenu sind OsPopover, OsDropdown und OsMenu verbunden: Fokus, Pfeiltasten, Pos1/Ende, Tab, Schließen nach der Auswahl; `label` und `icon` je Eintrag, Einträge ohne Ziel sind Knöpfe, `select` (bisher `navigate`) meldet die Auswahl, ein Klick zählt einmal. Die Menüs der Webapp folgen |

---

## Nächste Schritte

### Phase 0: Analyse ✅
1. [x] Webapp-Komponenten auflisten
2. [x] Styleguide-Komponenten auflisten
3. [x] Duplikate und Familien identifizieren
4. [x] Button/Modal/Menu im Detail analysieren
5. [x] Priorisierung und Konsolidierungsplan

### Phase 3: OsButton Migration ✅
6. [x] OsButton entwickeln (CVA, vue-demi)
7. [x] 133 Buttons in 79 Dateien migriert
8. [x] BaseButton.vue gelöscht, base-components.js Plugin entfernt

### Phase 4: Tier 1 — UI-Library Kern ✅
9. [x] OsIcon + 82 Ocelot-Icons, BaseIcon gelöscht
10. [x] OsSpinner + Webapp-Migration, LoadingSpinner gelöscht
11. [x] OsCard + Webapp-Migration, BaseCard gelöscht

### Phase 4: Tier A — ds-* → Plain HTML ✅
12. [x] _ds-compat.scss Utility-Klassen
13. [x] 10 ds-* Wrapper → HTML + CSS (~450 Nutzungen, ~90 Dateien)

### Phase 4: Tier B — ds-* Migration (60%)
14. [x] ds-chip (5 Dateien, 20 Nutzungen) → OsBadge (UI-Library)
15. [x] ds-tag (3 Dateien) → OsBadge shape="square" (UI-Library)
16. [x] ds-grid / ds-grid-item (10 Dateien) → CSS Grid (Plain HTML)
17. [x] ds-number (5 Dateien) → OsNumber (UI-Library) ✅
18. [x] ds-radio (1 Datei) → native `<input type="radio">` + `<fieldset>` (ReportModal) ✅

### Phase 4: Tier 2-4 — UI-Library
19. [x] OsModal (h() Render, Focus-Trap, Scroll-Lock, A11y; ConfirmModal + ReportModal nutzen OsModal; DeleteUserModal/DisableModal/ReleaseModal gelöscht) ✅
20. [x] ds-form → formValidation Mixin (async-validator), 18 Dateien migriert, vuelidate entfernt ✅
21. [x] ds-input → OcelotInput (23 Dateien, Webapp-Komponente mit lokalen Imports, FormItem/Label/Error vereint, formValidation-kompatibel) ✅
22. [x] OsMenu / OsMenuItem (packages/ui, 17 Nutzungen in 11 Dateien, dropdown Prop, eigene CSS) ✅
23. [x] ds-select → OcelotSelect (3 Dateien, Webapp-Komponente, click-outside inline, DsChip→OsBadge) ✅

---

**✅ Phase 0-3 abgeschlossen. Phase 4: Alle ds-* Komponenten migriert! Tier 1 ✅, Tier A ✅, Tier B ✅, Tier 2: OsModal ✅, OcelotInput ✅, OcelotSelect ✅, Tier 3: OsMenu/OsMenuItem ✅. 0 ds-* Tags in Webapp.**

---

## Detailanalyse: Button-Familie

### Styleguide Button (DsButton)

**Pfad:** `styleguide/src/system/components/navigation/Button/Button.vue`

**Props:**
| Prop | Typ | Default | Beschreibung |
|------|-----|---------|--------------|
| path | String\|Object | null | URL oder Vue Router Pfad |
| size | String | null | `small` \| `base` \| `large` |
| linkTag | String | auto | `router-link` \| `a` \| `button` |
| name | String | null | Accessibility name |
| primary | Boolean | false | Primärer Stil (grün) |
| secondary | Boolean | false | Sekundärer Stil (blau) |
| danger | Boolean | false | Danger Stil (rot) |
| hover | Boolean | false | Hover-State erzwingen |
| ghost | Boolean | false | Transparenter Hintergrund |
| icon | String | null | Icon-Name |
| right | Boolean | false | Icon rechts positionieren |
| fullwidth | Boolean | false | Volle Breite |
| loading | Boolean | false | Ladezustand |

**Besonderheiten:**
- Automatische Link-Erkennung (router-link/a/button)
- Icon-Only Modus wenn kein Slot-Content
- Spinner bei loading
- CSS-Klassen: `ds-button`, `ds-button-primary`, etc.

---

### Webapp BaseButton

**Pfad:** `webapp/components/_new/generic/BaseButton/BaseButton.vue`

**Props:**
| Prop | Typ | Default | Beschreibung |
|------|-----|---------|--------------|
| bullet | Boolean | false | Kleiner runder Punkt (18px) |
| circle | Boolean | false | Runder Button |
| danger | Boolean | false | Danger-Farbschema |
| filled | Boolean | false | Gefüllter Hintergrund |
| ghost | Boolean | false | Ohne Border |
| icon | String | - | Icon-Name |
| loading | Boolean | false | Ladezustand |
| size | String | 'regular' | `tiny` \| `small` \| `regular` \| `large` |
| padding | Boolean | false | Extra Padding |
| type | String | 'button' | `button` \| `submit` |
| disabled | Boolean | false | Deaktiviert |

**Besonderheiten:**
- Kein automatischer Link-Support (nur `<button>`)
- Nutzt `buttonStates` Mixin für Farben
- CSS-Klassen: `base-button`, `--filled`, `--ghost`, etc.
- Zusätzliche Größe: `tiny`
- Zusätzliche Form: `bullet`

---

### Vergleich: Styleguide vs Webapp

| Feature | Styleguide (DsButton) | Webapp (BaseButton) |
|---------|----------------------|---------------------|
| **Sizes** | small, base, large | tiny, small, regular, large |
| **Varianten** | primary, secondary, danger | danger (+ filled) |
| **Formen** | icon-only (auto) | circle, bullet, icon-only (auto) |
| **Ghost** | ✅ | ✅ |
| **Loading** | ✅ Spinner | ✅ LoadingSpinner |
| **Link-Support** | ✅ path prop | ❌ |
| **Fullwidth** | ✅ | ❌ |
| **Icon-Position** | ✅ left/right | ❌ nur links |
| **Submit-Type** | ❌ | ✅ |
| **CSS-Prefix** | ds-button | base-button |

---

### Wrapper-Komponenten (nutzen BaseButton)

| Komponente | Zweck | Eigene Props | Migration |
|------------|-------|--------------|-----------|
| **ActionButton** | Button + Counter Badge | count, text, icon, filled | Eigene Komponente behalten |
| **LabeledButton** | Button + Label darunter | icon, label, filled | Eigene Komponente behalten |
| **HeaderButton** | Filter-Button + Remove | title, clickButton, titleRemove, clickRemove | Feature-spezifisch |
| **MenuBarButton** | Editor-Toolbar | isActive, icon, label, onClick | Feature-spezifisch |
| **CustomButton** | Button mit externem Icon | settings (Object) | Feature-spezifisch |

**Erkenntnis:** Diese Wrapper fügen Layout/Logik hinzu, nicht Button-Varianten.

---

### Feature-Buttons (Business-Logik) ✅

Feature-Buttons behalten Business-Logik, nutzen aber intern alle OsButton:

| Komponente | Status |
|------------|--------|
| FollowButton | ✅ Nutzt OsButton |
| GroupButton | ✅ Nutzt OsButton |
| InviteButton | ✅ Nutzt OsButton |
| LoginButton | ✅ Nutzt OsButton |
| ShoutButton | ✅ Nutzt OsButton |
| ObserveButton | ✅ Nutzt OsButton |
| EmotionButton | ✅ Nutzt OsButton |
| JoinLeaveButton | ✅ Nutzt OsButton |
| MapButton | ✅ Nutzt OsButton |
| MapStylesButtons | ✅ Nutzt OsButton |
| PaginationButtons | ✅ Nutzt OsButton |

---

### Konsolidierungsvorschlag: OsButton ✅ IMPLEMENTIERT

> **Hinweis:** Die tatsächliche API weicht vom ursprünglichen Vorschlag ab.
> Siehe `packages/ui/src/components/OsButton/OsButton.vue` für die aktuelle Implementierung.

**Implementierte API (CVA-basiert):**
```typescript
interface OsButtonProps {
  variant?: 'default' | 'primary' | 'secondary' | 'danger' | 'warning' | 'success' | 'info'
  appearance?: 'filled' | 'outline' | 'ghost'  // statt separate booleans
  size?: 'sm' | 'md' | 'lg' | 'xl'             // vereinfachte Größen
  circle?: boolean
  fullWidth?: boolean
  loading?: boolean
  disabled?: boolean
  as?: 'button' | 'a' | 'nuxt-link' | 'router-link' | Component  // polymorphes Rendering
  type?: 'button' | 'submit' | 'reset'
  // Icon: slot-basiert (<template #icon>), nicht prop-basiert
}
```

---

### Verwendete Design-Tokens (tatsächlich genutzt)

**Farben:**
- `$color-primary`, `$color-primary-dark`, `$color-primary-light`
- `$color-danger`, `$color-danger-dark`, `$color-danger-light`
- `$color-neutral-60`, `$color-neutral-80`, `$color-neutral-100`
- `$text-color-base`, `$text-color-primary-inverse`, etc.
- `$background-color-*`

**Größen:**
- `$size-button-tiny`, `$size-button-small`, `$size-button-base`, `$size-button-large`
- `$input-height`, `$input-height-small`, `$input-height-large`, `$input-height-x-large`

**Spacing:**
- `$space-x-small`, `$space-xx-small`, `$space-small`, `$space-base`

**Typography:**
- `$font-size-small`, `$font-size-base`, `$font-size-large`
- `$font-weight-bold`
- `$letter-spacing-large`

**Border:**
- `$border-size-base`
- `$border-radius-x-large`, `$border-radius-base`, `$border-radius-rounded`

**Animation:**
- `$duration-short`

---

### Offene Fragen ✅ (alle gelöst)

1. ~~secondary Variante~~ → ✅ Ja, implementiert als `variant="secondary"`
2. ~~x-large Size~~ → ✅ Implementiert als `size="xl"`
3. ~~bullet Form~~ → ✅ Nicht übernommen, `circle` + custom CSS reicht
4. ~~hover Prop~~ → ✅ Nicht übernommen, CSS `:hover` reicht
5. ~~padding Prop~~ → ✅ Nicht übernommen, Abstände kommen über `size`

---

## Detailanalyse: Modal-Familie

### Architektur-Übersicht

```
┌─────────────────────────────────────────────────────────────┐
│  DsModal (Styleguide)                                       │
│  = Basis-Modal-Komponente                                   │
├─────────────────────────────────────────────────────────────┤
│       ↓ wird genutzt von                                    │
├─────────────────────────────────────────────────────────────┤
│  ConfirmModal, DisableModal, ReportModal, etc.              │
│  = Feature-Modals mit Business-Logik                        │
├─────────────────────────────────────────────────────────────┤
│       ↓ werden gerendert von                                │
├─────────────────────────────────────────────────────────────┤
│  Modal.vue (Webapp)                                         │
│  = Modal-Manager (Router via Vuex-State)                    │
└─────────────────────────────────────────────────────────────┘
```

**Erkenntnis:** Die Webapp `Modal.vue` ist **KEIN Duplikat** von DsModal, sondern ein State-basierter Modal-Router.

---

### Styleguide DsModal

**Pfad:** `styleguide/src/system/components/layout/Modal/Modal.vue`

**Props:**
| Prop | Typ | Default | Beschreibung |
|------|-----|---------|--------------|
| title | String | null | Modal-Titel |
| isOpen | Boolean | false | Geöffnet-Status (v-model) |
| force | Boolean | false | Schließen verhindern (kein ESC, kein Backdrop-Click) |
| extended | Boolean | false | Breiterer Modal (600px statt 400px) |
| cancelLabel | String | 'Cancel' | Text für Abbrechen-Button |
| confirmLabel | String | 'Confirm' | Text für Bestätigen-Button |

**Events:**
- `@opened` - Modal wurde geöffnet
- `@cancel` - Abbrechen geklickt
- `@confirm` - Bestätigen geklickt
- `@close` - Modal geschlossen (mit type: 'close', 'cancel', 'confirm', 'backdrop')
- `@update:isOpen` - v-model Support

**Slots:**
- `default` - Modal-Inhalt
- `footer` - Footer mit Buttons (erhält confirm/cancel Funktionen als Slot-Props)

**Features:**
- ESC-Taste zum Schließen
- Backdrop-Click zum Schließen
- Scroll-Lock auf Body
- Animations (fade + scale)
- Nutzt DsCard für Layout

---

### Feature-Modals ✅ (nutzen OsModal)

| Modal | Status | Notizen |
|-------|--------|---------|
| **ConfirmModal** | ✅ Nutzt OsConfirmDialog | Generischer Confirm-Dialog mit Callbacks; Erfolg meldet der Toast des Aufrufers (keine Success-Animation mehr) |
| ~~**DisableModal**~~ | ✅ Gelöscht | → ConfirmModal (inline modalData) |
| **ReportModal** | ✅ Nutzt OsModal | Report-Logik mit Radio-Auswahl, `size="lg"` |
| ~~**DeleteUserModal**~~ | ✅ Gelöscht | → ConfirmModal (inline modalData) |
| ~~**ReleaseModal**~~ | ✅ Gelöscht | → ConfirmModal (inline modalData) |

**Ergebnis:** DsModal vollständig durch OsModal ersetzt. Vuex Modal Store entfernt — Modals werden inline gerendert (v-if + showConfirmModal). DeleteUserModal, DisableModal, ReleaseModal wurden in ConfirmModal konsolidiert.

---

### ~~Webapp Modal.vue (Modal-Manager)~~ ✅ Gelöscht

**Vuex Modal Store (`store/modal.js`) und Modal-Router (`components/Modal.vue`) wurden entfernt.**

Modals werden jetzt inline gerendert: Jede Komponente hat eigenes `showConfirmModal`/`currentModalData` State und rendert `<confirm-modal v-if="showConfirmModal">` direkt.

---

### ~~Konsolidierungsvorschlag~~ OsModal ✅ (implementiert)

```typescript
interface OsModalProps {
  // Basis
  title?: string
  isOpen: boolean           // v-model:open

  // Verhalten
  persistent?: boolean      // = force (Schließen verhindern)
  closeOnBackdrop?: boolean // Default: true
  closeOnEsc?: boolean      // Default: true

  // Größe
  size?: 'default' | 'large' | 'fullscreen'

  // Footer
  showFooter?: boolean
  cancelLabel?: string
  confirmLabel?: string
  confirmVariant?: 'primary' | 'danger'
}
```

**Slots:**
- `default` - Inhalt
- `header` - Custom Header (ersetzt title)
- `footer` - Custom Footer

**Nicht übernommen:**
- `extended` prop → wird zu `size="large"`

---

### Verwendete Design-Tokens (tatsächlich genutzt)

**Layout:**
- `$z-index-modal` (9999)
- `$space-base`, `$space-small`, `$space-x-small`, `$space-large`
- `$border-radius-x-large`

**Farben:**
- `$background-color-softer` (Footer)

**Shadows:**
- `$box-shadow-x-large`

**Animation:**
- `$ease-out-bounce`

---

## Detailanalyse: Menu-Familie

### Architektur-Übersicht

```
┌─────────────────────────────────────────────────────────────┐
│  DsMenu / DsMenuItem (Styleguide)                           │
│  = Routen-basierte Navigationskomponenten                   │
├─────────────────────────────────────────────────────────────┤
│       ↓ wird genutzt von                                    │
├─────────────────────────────────────────────────────────────┤
│  ContentMenu, GroupContentMenu                              │
│  = Dropdown + DsMenu für Kontext-Menüs                      │
├─────────────────────────────────────────────────────────────┤
│  Dropdown (Webapp)                                          │
│  = Eigenständiger Popover-Wrapper (v-popover)               │
├─────────────────────────────────────────────────────────────┤
│  HeaderMenu                                                 │
│  = Komplexes Layout (DsFlex-basiert), KEIN DsMenu           │
├─────────────────────────────────────────────────────────────┤
│  AvatarMenu, NotificationMenu, FilterMenu, etc.             │
│  = Feature-spezifische Menüs mit eigener Logik              │
└─────────────────────────────────────────────────────────────┘
```

**Erkenntnis:** DsMenu wird nur für strukturierte Routen-Navigation verwendet. Die meisten Webapp-Menüs sind Feature-spezifisch und bauen eigene Strukturen.

---

### Styleguide DsMenu

**Pfad:** `styleguide/src/system/components/navigation/Menu/Menu.vue`

**Props:**
| Prop | Typ | Default | Beschreibung |
|------|-----|---------|--------------|
| routes | Array | null | Array von Route-Objekten |
| inverse | Boolean | false | Dunkler Hintergrund |
| navbar | Boolean | false | Horizontale Navbar-Darstellung |
| linkTag | String | 'router-link' | Link-Komponente |
| urlParser | Function | default | URL-Parser für Routes |
| nameParser | Function | default | Name-Parser für Routes |
| matcher | Function | default | Active-State Matcher |
| isExact | Function | default | Exact-Match Checker |

**Slots:**
- `default` - Custom Menu-Items
- `menuitem` (scoped) - Custom MenuItem Template

**Features:**
- Automatische URL-Generierung aus Route-Namen
- Submenu-Support via `route.children`
- Active-State Tracking

---

### Styleguide DsMenuItem

**Pfad:** `styleguide/src/system/components/navigation/Menu/MenuItem.vue`

**Props:**
| Prop | Typ | Default | Beschreibung |
|------|-----|---------|--------------|
| route | Object | null | Route-Objekt |
| parents | Array | [] | Parent-Routes (für Submenu) |
| linkTag | String | from parent | Link-Komponente |

**Features:**
- Automatische Submenu-Erkennung via `route.children`
- Hover/Click Submenu Toggle (bei navbar)
- Click-Outside zum Schließen
- Level-basierte CSS-Klassen

---

### Webapp Dropdown

**Pfad:** `webapp/components/Dropdown.vue`

**Props:**
| Prop | Typ | Default | Beschreibung |
|------|-----|---------|--------------|
| placement | String | 'bottom-end' | Popover-Position |
| disabled | Boolean | false | Deaktiviert |
| offset | String\|Number | '16' | Abstand vom Trigger |
| noMouseLeaveClosing | Boolean | false | Verhindert Schließen bei Mouse-Leave |

**Slot-Props:**
- `toggleMenu()` - Toggle Funktion
- `openMenu()` - Öffnen Funktion
- `closeMenu()` - Schließen Funktion
- `isOpen` - Geöffnet-State

**Features:**
- Nutzt v-popover
- Hover-Verzögerung (500ms open, 300ms close)
- Body-Class bei Open

**Erkenntnis:** Dies ist das **primäre Dropdown-Pattern** in der Webapp - nicht DsMenu!

---

### Kategorisierung der Menu-Komponenten

| Komponente | Typ | Nutzt DsMenu | Migration |
|------------|-----|--------------|-----------|
| **ContentMenu** | Kontext-Menü | ✅ | OsDropdown + OsMenu |
| **GroupContentMenu** | Kontext-Menü | ✅ | OsDropdown + OsMenu |
| **HeaderMenu** | Layout | ❌ | Bleibt Feature-spezifisch |
| **AvatarMenu** | Feature | ❌ | Bleibt Feature-spezifisch |
| **NotificationMenu** | Feature | ❌ | Bleibt Feature-spezifisch |
| **FilterMenu** | Feature | ❌ | Bleibt Feature-spezifisch |
| **CategoriesMenu** | Feature | ❌ | Bleibt Feature-spezifisch |
| **ChatNotificationMenu** | Feature | ❌ | Bleibt Feature-spezifisch |
| **MenuBar** | Editor | ❌ | Bleibt Feature-spezifisch |
| **ContextMenu** (Editor) | Editor | ❌ | Bleibt Feature-spezifisch |

---

### Konsolidierungsvorschlag

**Drei separate Komponenten:**

1. **OsMenu** (für Navigation)
```typescript
interface OsMenuProps {
  routes?: RouteItem[]
  orientation?: 'vertical' | 'horizontal'
  inverse?: boolean
}
```

2. **OsMenuItem** (für Menu-Items)
```typescript
interface OsMenuItemProps {
  to?: string | RouteLocationRaw
  href?: string
  icon?: string
  active?: boolean
}
```

3. **OsDropdown** (für Popover-Menüs) - **NEU**
```typescript
interface OsDropdownProps {
  placement?: 'top' | 'bottom' | 'left' | 'right' | 'top-start' | 'top-end' | ...
  offset?: number
  disabled?: boolean
  closeOnClick?: boolean
  closeOnOutsideClick?: boolean
}
```

**Erkenntnis:** OsDropdown ist wichtiger als OsMenu, da es häufiger verwendet wird!

---

### Verwendete Design-Tokens (tatsächlich genutzt)

**Spacing:**
- `$space-x-small`, `$space-xx-small`

**Typography:**
- Font-Size via DsText

**Farben:**
- Inverse-Modus Farben

---

## Priorisierung der Komponenten

### Tier 1: Kern-Komponenten ✅

| # | Komponente | Status |
|---|------------|--------|
| 1 | **OsButton** | ✅ 133 Buttons in 79 Dateien, BaseButton gelöscht |
| 2 | **OsIcon** | ✅ 131 Nutzungen, 82 Ocelot-Icons, BaseIcon gelöscht |
| 3 | **OsSpinner** | ✅ 4 Spinner migriert, LoadingSpinner gelöscht |
| 4 | **OsCard** | ✅ ~30 Dateien, BaseCard gelöscht |

### Tier A: Triviale ds-* → Plain HTML ✅

| # | Komponente | Status |
|---|------------|--------|
| — | ds-section, ds-placeholder, ds-list, ds-list-item | ✅ → HTML-Elemente + CSS-Klassen |
| — | ds-container, ds-heading, ds-text | ✅ → HTML-Elemente + CSS-Klassen |
| — | ds-space | ✅ → div + Margin-Utility-Klassen |
| — | ds-flex, ds-flex-item | ✅ → HTML + CSS @media Queries |

### Tier B: Einfache ds-* Migration ✅

| # | Komponente | Dateien | Ziel | Status |
|---|------------|---------|------|--------|
| 5 | **OsBadge** | — | ds-chip (20 Nutzungen, 5 Dateien) + ds-tag (3 Dateien) | ✅ |
| — | ds-grid / ds-grid-item | 10 | CSS Grid (Plain HTML) | ✅ |
| — | ds-number | 5 | OsNumber (UI-Library) | ✅ |
| — | ds-radio | 1 | native `<input type="radio">` | ✅ |

### Tier 2: Layout & Feedback

| # | Komponente | Dateien | Abhängigkeiten | Status |
|---|------------|---------|----------------|--------|
| 5 | **OsModal** | 7 | OsButton | ✅ |
| 5a | **OsConfirmDialog** | 1 (ConfirmModal-Adapter, 18 Aufrufer) | OsModal, OsButton, OsIcon | ✅ |
| 6 | **OsDropdown** | — | OsButton | ⬜ |
| 7 | **OsAvatar** | — | AvatarImage | ✅ |
| 8 | **OsInput** | 23 | ds-form Kopplung aufgelöst (formValidation Mixin) | ⬜ |

### Tier 3: Navigation (ausstehend)

| # | Komponente | Dateien | Abhängigkeiten |
|---|------------|---------|----------------|
| 9 | **OsMenu** | 11 | OsMenuItem |
| 10 | **OsMenuItem** | 6 | - |

### Tier 4: Spezial-Komponenten (ausstehend)

| # | Komponente | Dateien |
|---|------------|---------|
| 11 | OsSelect | 3 |
| 12 | OsTable | 7 |
| 13 | ~~ds-form~~ | — | ✅ entkoppelt via formValidation Mixin (async-validator) |

> **Hinweis:** OsHeading, OsText, OsTag sind nicht mehr geplant — wurden zu Plain HTML migriert (Tier A).

---

## Finaler Konsolidierungsplan

> **Hinweis:** "Tier 1/A/B/2/3/4" bezeichnet die Migrations-Reihenfolge innerhalb von Phase 4.

### Tier 1: Kern-Komponenten ✅

```
1. OsIcon    ✅ Vereint: DsIcon + BaseIcon → 82 Ocelot-Icons
2. OsSpinner ✅ Vereint: DsSpinner + LoadingSpinner
3. OsButton  ✅ Vereint: DsButton + BaseButton → 133 Buttons in 79 Dateien
4. OsCard    ✅ Vereint: DsCard + BaseCard → ~30 Dateien
5. OsBadge   ✅ Vereint: ds-chip (20 Nutzungen) + ds-tag (3 Dateien)
```

### Tier A: Triviale ds-* Wrapper → Plain HTML ✅

```
ds-section, ds-placeholder, ds-list, ds-list-item  ✅ → HTML + CSS-Klassen
ds-container, ds-heading, ds-text                   ✅ → HTML + CSS-Klassen
ds-space                                             ✅ → div + Margin-Utilities
ds-flex, ds-flex-item                                ✅ → HTML + CSS @media Queries
```

### Tier B: Einfache ds-* Migration (60%)

```
ds-chip → OsBadge (UI-Library)               ✅
ds-tag  → OsBadge shape="square" (UI-Library) ✅
ds-grid / ds-grid-item → CSS Grid (HTML)     ✅
ds-number → OsNumber (UI-Library)             ✅
ds-radio  → native <input type="radio">      ✅ (1 Datei)
```

### Tier 2-4: UI-Library

```
5. OsModal    → Basis: DsModal, Feature-Modals bleiben in Webapp  ✅
6. OsDropdown → Basis: Dropdown (Webapp) — wichtiger als gedacht!
7. OsAvatar   → Vereint: DsAvatar + ProfileAvatar
8. OsInput    → Basis: DsInput (ds-form Kopplung aufgelöst via formValidation Mixin)
9. OsMenu     → Basis: DsMenu/DsMenuItem
10. OsSelect  → Basis: DsSelect
11. OsTable   → Basis: DsTable
```

---

## Erkenntnisse aus der Analyse

### Was funktioniert gut:
1. **DsModal als Basis** - Feature-Modals nutzen bereits DsModal → OsModal wird gleich funktionieren
2. **Dropdown-Pattern** - Funktioniert gut mit v-popover
3. **Tier A Migration** - 10 ds-* Wrapper durch HTML + CSS ersetzt, kein Funktionsverlust

### Was gelöst wurde: ✅
1. ~~Button-Varianten~~ → OsButton mit CVA-Varianten vereinheitlicht
2. ~~Inkonsistente Naming~~ → os-* Prefix für Library, ds-* CSS-Klassen temporär beibehalten
3. ~~Doppelte Komponenten~~ → BaseCard, BaseIcon, LoadingSpinner gelöscht (3/5 Duplikate aufgelöst)
4. ~~Layout-Shift bei ds-flex~~ → CSS @media Queries statt JavaScript window.innerWidth

### Noch offen:
1. **Logo** - Existiert doppelt (Webapp + Styleguide)
2. ~~**Modal** - Existiert doppelt~~ → OsModal migriert ✅
3. ~~**ds-form Kopplung**~~ → aufgelöst via formValidation Mixin (async-validator), vuelidate entfernt ✅

---

## Token-Extraktion (aus Analyse)

### Benötigte Design-Tokens für Phase 1

**Farben:**
```scss
// Primär/Sekundär/Danger
$color-primary, $color-primary-dark, $color-primary-light
$color-secondary, $color-secondary-dark, $color-secondary-light
$color-danger, $color-danger-dark, $color-danger-light

// Neutral
$color-neutral-60, $color-neutral-80, $color-neutral-100

// Semantisch
$text-color-base, $text-color-inverse
$background-color-softer, $background-color-soft
$border-color-base
```

**Größen:**
```scss
$size-button-tiny: 24px
$size-button-small: 32px
$size-button-base: 40px
$size-button-large: 48px
```

**Spacing:**
```scss
$space-xx-small: 4px
$space-x-small: 8px
$space-small: 16px
$space-base: 24px
```

**Border:**
```scss
$border-size-base: 1px
$border-radius-base: 4px
$border-radius-x-large: 5px
$border-radius-rounded: 2em
```

**Animation:**
```scss
$duration-short: 0.08s
```

**Z-Index:**
```scss
$z-index-modal: 9999
$z-index-dropdown: 8888
```

**Shadows:**
```scss
$box-shadow-x-large: 0 15px 30px 0 rgba(0,0,0,.11), ...
$box-shadow-small-inset: inset 0 0 0 1px rgba(0,0,0,.05)
```

---

## Phase 3: Webapp-Integration (Tracking)

### OsButton Migration - Abgeschlossen (133/133) ✅

| # | Datei | Button | Status |
|---|-------|--------|--------|
| 1 | UserTeaserPopover.vue | Open Profile | ✅ Migriert |
| 2 | GroupForm.vue | Cancel | ✅ Migriert |
| 3 | EmbedComponent.vue | Cancel | ✅ Migriert |
| 4 | EmbedComponent.vue | Play Now | ✅ Migriert |
| 5 | DonationInfo.vue | Donate | ✅ Migriert |
| 6 | CommentCard.vue | Show More | ✅ Migriert |
| 7 | MapStylesButtons.vue | Style Toggle | ✅ Migriert |
| 8 | GroupMember.vue | Remove | ✅ Migriert |
| 9 | embeds.vue | Allow All | ✅ Migriert |
| 10 | embeds.vue | Deny All | ✅ Migriert |
| 11 | notifications.vue | Check All | ✅ Migriert |
| 12 | notifications.vue | Uncheck All | ✅ Migriert |
| 13 | notifications.vue | Save | ✅ Migriert |
| 14 | privacy.vue | Save | ✅ Migriert |
| 15 | terms-and-conditions-confirm.vue | Read T&C | ✅ Migriert |
| 16 | terms-and-conditions-confirm.vue | Save | ✅ Migriert |

### OsButton Migration - Alle Milestones abgeschlossen ✅

| Milestone | Status | Details |
|-----------|--------|---------|
| M4a: Buttons ohne neue Props | ✅ | 14 Buttons (Modals, Forms, Pages) |
| M4b: Props implementieren | ✅ | icon (Slot), circle, loading |
| M4c: Buttons mit icon/circle/loading | ✅ | Alle verbleibenden Buttons migriert |

### OsButton Features - Alle implementiert ✅

| Feature | Status |
|---------|--------|
| `variant` (7 Varianten) | ✅ |
| `appearance` (filled/outline/ghost) | ✅ |
| `size` (sm/md/lg/xl) | ✅ |
| `icon` Slot | ✅ |
| `suffix` Slot | ✅ |
| `as` Prop (Link/Router ohne Abhängigkeit) | ✅ |
| `circle` Prop | ✅ |
| `loading` Prop | ✅ |
| `disabled` mit hover/active-Override | ✅ |
| `fullWidth` Prop | ✅ |
| `type` Prop (button/submit/reset) | ✅ |

### Status

**OsButton Migration: ✅ Vollständig abgeschlossen.**
- BaseButton.vue gelöscht, base-components.js Plugin entfernt
- Alle Tests, Snapshots, Cypress E2E-Selektoren aktualisiert
- Nächster Schritt: Tier B Rest (ds-number, ds-radio) oder Tier 2 (OsModal)
