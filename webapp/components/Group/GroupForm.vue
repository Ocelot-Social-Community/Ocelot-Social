<template>
  <div>
    <form class="group-form" @submit.prevent="onSubmit" novalidate>
      <template>
        <!-- group Name -->
        <ocelot-input
          name="name"
          :label="$t('group.name')"
          :placeholder="$t('group.namePlaceholder')"
          model="name"
          autofocus
          hide-error
          @blur="dirtyFields.name && touchField('name')"
        />
        <os-validation-hint
          :count="formData.name.trim().length"
          :min="formSchema.name.min"
          :max="formSchema.name.max"
          :variant="visibleErrors && visibleErrors.name ? 'danger' : null"
          :label="nameErrorText"
        />

        <!-- group Slug -->
        <ocelot-input
          v-if="update"
          :label="$t('group.labelSlug')"
          :placeholder="$t('group.slugPlaceholder')"
          model="slug"
          prefix="&amp;"
          hide-error
          @blur="dirtyFields.slug && touchField('slug')"
        ></ocelot-input>
        <os-validation-hint
          v-if="update"
          :variant="visibleErrors && visibleErrors.slug ? 'danger' : null"
          :label="visibleErrors && visibleErrors.slug"
        />

        <div v-if="update" class="ds-mb-base"></div>

        <!-- visibility -->
        <!--
          Creating: ONE question, one card per template, over all of them. The old control was a
          select over the three VISIBILITIES, which left `channel` — a template that derives to
          `public` — with no way of being asked for at all. Everything else about the group is
          what the template brings, and is edited afterwards under Rights.
        -->
        <template v-if="!update">
          <p class="ds-text select-label">{{ $t('group.templateChoice') }}</p>
          <ul class="template-cards" data-test="template-cards">
            <!-- The hover sits on the item, not the card, and a refused card is aria-disabled
                 rather than disabled: a disabled button takes neither mouse events nor focus, and
                 a refused card is the one whose explanation matters most — to the keyboard too. -->
            <li
              v-for="choice in templateChoices"
              :key="choice.name"
              class="template-cards__item"
              @mouseenter="hoveredTemplate = choice.name"
              @mouseleave="hoveredTemplate = null"
            >
              <group-state-card
                tag="button"
                type="button"
                :icon="icons[choice.icon]"
                :active="choice.name === formData.template"
                :aria-disabled="String(!choice.allowed)"
                :title="choice.allowed ? null : $t('group.validations.typeNotAllowed')"
                :aria-describedby="
                  choice.name === describedTemplate ? 'template-description' : null
                "
                :data-test="`template-card-${choice.name}`"
                @pointerdown="lastPointerType = $event.pointerType"
                @click="chooseTemplate(choice, $event)"
                @focus="focusedTemplate = choice.name"
                @blur="focusedTemplate = null"
              >
                <template #title>{{ $t(`group.types.${choice.name}`) }}</template>
                <!-- Refused before it is clicked: the card says so itself, in words — on touch
                     there is no hover to show the reason underneath first. -->
                <template v-if="!choice.allowed" #default>
                  <span data-test="template-card-refused">{{ $t('group.templateRefused') }}</span>
                </template>
              </group-state-card>
            </li>
          </ul>
          <!-- The cards only NAME the templates; what one means stands here — for the card under
               the cursor (or keyboard focus), else for the one picked. Four cards each carrying
               their own sentence were as tall as the longest of them.

               Every sentence is rendered, stacked in one grid cell, and only the meant one is
               visible: the line is then always as tall as the longest of them. Rendering only the
               meant one let the form grow and jump under the cursor — empty until a card was
               pointed at, and a different height for every card. -->
          <div class="template-description">
            <p
              v-for="choice in templateChoices"
              :key="choice.name"
              :id="choice.name === describedTemplate ? 'template-description' : null"
              class="template-description__item"
              :class="{ 'template-description__item--shown': choice.name === describedTemplate }"
              :aria-hidden="choice.name === describedTemplate ? null : 'true'"
              :data-test="choice.name === describedTemplate ? 'template-description' : null"
            >
              <!-- Named first: the line explains the card pointed at, else the one picked, and
                   without the name it was not clear which of them it spoke about. Then the refusal,
                   as a hint of its own — "not possible, because" — before what it would have meant. -->
              <strong class="template-description__name">
                {{ $t(`group.types.${choice.name}`) }}:
              </strong>
              <span
                v-if="!choice.allowed"
                class="template-description__refused"
                :data-test="
                  choice.name === describedTemplate ? 'template-description-refused' : null
                "
              >
                <os-icon
                  :icon="icons.exclamationTriangle"
                  class="template-description__refused-icon"
                  aria-hidden="true"
                />
                {{ $t('group.validations.typeNotAllowed') }}
              </span>
              <!-- Under a refusal, the meaning starts a line of its own: run on after it, the two
                   sentences read as one. -->
              <span
                class="template-description__text"
                :class="{ 'template-description__text--own-line': !choice.allowed }"
              >
                {{ $t(`group.templateDescriptions.${choice.name}`) }}
              </span>
            </p>
          </div>
          <os-validation-hint
            v-if="visibleErrors && visibleErrors.template && formData.template === ''"
            variant="danger"
            :label="$t('group.validations.typeRequired')"
          />
        </template>

        <!-- Editing: the visibility stays a visibility here. Which template the group RUNS on is
             a different question with its own screen (Rights), where changing it replaces every
             role rather than the two non-member ones this writes. -->
        <template v-else>
          <p class="ds-text select-label">
            {{ $t('group.type') }}
          </p>
          <div
            class="select-wrap visibility-wrap"
            :class="{
              'ds-input-has-error':
                visibleErrors && visibleErrors.visibility && formData.visibility === '',
            }"
          >
            <select
              class="select ds-input appearance--auto"
              name="visibility"
              model="visibility"
              :value="formData.visibility"
              :disabled="!canInGroup('group.role.manage', group)"
              @change="changeVisibility($event)"
              @blur="touchField('visibility')"
            >
              <option
                v-for="visibility in visibilityOptions"
                :key="visibility"
                :value="visibility"
                :disabled="visibility !== group.visibility && !$can(`group.create_${visibility}`)"
              >
                {{ $t(`group.typesOptions.${visibility}`) }}
              </option>
            </select>
          </div>
          <os-validation-hint
            v-if="visibleErrors && visibleErrors.visibility && formData.visibility === ''"
            variant="danger"
            :label="$t('group.validations.typeRequired')"
          />
        </template>

        <!-- No member-list checkbox here any more: who may see the members is a right of the
             non-member role, set under Rights. A second control for it wrote that right on
             EVERY save of this form, and so quietly undid what had been set there. -->

        <!-- goal -->
        <ocelot-input
          name="about"
          :label="$t('group.goal')"
          :placeholder="$t('group.goalPlaceholder')"
          model="about"
          rows="3"
        />

        <div class="ds-mb-base"></div>

        <!-- description -->
        <p class="ds-text select-label">
          {{ $t('group.description') }}
        </p>
        <div :class="{ 'ds-input-has-error': visibleErrors && visibleErrors.description }">
          <editor
            name="description"
            model="description"
            :value="formData.description"
            @input="updateEditorDescription"
            @input-pending="editorInputPending = $event"
            @blur.native.capture="dirtyFields.description && touchField('description')"
          />
        </div>
        <os-validation-hint
          :count="descriptionLength"
          :variant="visibleErrors && visibleErrors.description ? 'danger' : null"
          :label="visibleErrors && visibleErrors.description"
        />

        <!-- actionRadius -->
        <p class="ds-text select-label">
          {{ $t('group.actionRadius') }}
        </p>
        <div
          class="select-wrap action-radius-wrap"
          :class="{
            'ds-input-has-error':
              visibleErrors && visibleErrors.actionRadius && formData.actionRadius === '',
          }"
        >
          <action-radius-select
            v-model="formData.actionRadius"
            @change.native="changeActionRadius($event)"
            @blur.native="touchField('actionRadius')"
          />
        </div>
        <os-validation-hint
          v-if="visibleErrors && visibleErrors.actionRadius && formData.actionRadius === ''"
          variant="danger"
          :label="$t('group.validations.actionRadiusRequired')"
        />

        <!-- location -->
        <location-select
          :value="formData.locationName"
          :types="groupLocationTypes"
          @input="onLocationSelectInput"
        />
        <p
          v-if="previousLocationName"
          class="ds-text ds-text-soft ds-text-size-small previous-location-hint"
        >
          {{ $t('common.previousLocation', { location: previousLocationName }) }}
        </p>
        <location-picker-map
          :location="formData.locationName"
          precision="resolved"
          :types="groupLocationTypes"
          marker-color-token="--color-map-marker-group"
          @input="onLocationPickerMapInput"
        />

        <div class="ds-mb-base"></div>

        <!-- category -->
        <div v-if="categoriesActive">
          <p class="ds-text select-label">
            {{ $t('group.categoriesTitle') }}
          </p>

          <categories-select
            model="categoryIds"
            name="categoryIds"
            :existingCategoryIds="formData.categoryIds"
          />
          <os-validation-hint
            :count="formData.categoryIds.length"
            :min="branding.category.min"
            :max="branding.category.max"
            :variant="visibleErrors && visibleErrors.categoryIds ? 'danger' : null"
            :label="visibleErrors && visibleErrors.categoryIds"
          />
        </div>
        <!-- submit -->
        <div class="buttons ds-mt-large ds-mb-large">
          <os-button as="nuxt-link" to="/groups" variant="primary" appearance="outline">
            {{ $t('actions.cancel') }}
          </os-button>
          <os-button
            variant="primary"
            appearance="filled"
            type="submit"
            :loading="loading"
            :disabled="loading"
            :class="{ 'permission-denied': submitVisuallyDenied }"
            :aria-disabled="canCreateSelectedGroup ? undefined : true"
            v-os-tooltip="{
              content: submitDeniedHint,
            }"
          >
            <template #icon><os-icon :icon="icons.save" /></template>
            {{ update ? $t('group.update') : $t('group.save') }}
          </os-button>
        </div>
      </template>
    </form>
  </div>
</template>

<script>
import { OsButton, OsIcon, OsValidationHint } from '@ocelot-social/ui'
import { branding } from '@ocelot-social/branding'
import { iconRegistry } from '~/utils/iconRegistry'
import CategoriesSelect from '~/components/CategoriesSelect/CategoriesSelect'
import Editor from '~/components/Editor/Editor'
import ActionRadiusSelect from '~/components/Select/ActionRadiusSelect'
import LocationSelect from '~/components/Select/LocationSelect'
import LocationPickerMap from '~/components/Map/LocationPickerMap'
import GetCategories from '~/mixins/getCategoriesMixin.js'
import formValidation from '~/mixins/formValidation'
import GroupStateCard from '~/components/Group/GroupStateCard'
import OcelotInput from '~/components/OcelotInput/OcelotInput.vue'
import groupRights from '~/mixins/groupRights'
import blockReloadWhileUnsaved from '~/mixins/blockReloadWhileUnsaved'
import { locationName, locationPayload, sameLocation } from '~/utils/locationPayload'
import { backendErrorCode } from '~/plugins/backend-error'

// One glyph per template, falling back to the one for the visibility it derives to — so a
// template nobody has drawn an icon for still shows what kind of group it makes.
const TEMPLATE_ICONS = {
  public: 'globe',
  closed: 'lock',
  hidden: 'eyeSlash',
  channel: 'volumeUp',
}

// Shared by both the location-select text search and the location-picker-map
// below it, so a group's location can land on a city district — deliberately
// coarser than an event's exact pin, but not so coarse it only ever offers a
// city as a whole. Both 'neighborhood' and 'locality' are listed since which
// one Mapbox actually uses for a given city's districts varies: German
// Stadtteile (Hamburg's Ottensen, Berlin's Kreuzberg) come back under
// 'locality', not 'neighborhood', verified directly against the API.
const GROUP_LOCATION_TYPES = 'neighborhood,locality,place,region,country'

export default {
  name: 'GroupForm',
  mixins: [GetCategories, formValidation, groupRights, blockReloadWhileUnsaved],
  components: {
    CategoriesSelect,
    GroupStateCard,
    Editor,
    ActionRadiusSelect,
    LocationSelect,
    LocationPickerMap,
    OsButton,
    OsIcon,
    OsValidationHint,
    OcelotInput,
  },
  props: {
    update: {
      type: Boolean,
      required: false,
      default: false,
    },
    /**
     * The templates a new group can start from, `{ name, visibility }` — runtime data, so the
     * page fetches it and hands it over rather than this component carrying a list that goes
     * stale the moment an operator adds one. Empty while editing, where no template is picked.
     */
    templates: {
      type: Array,
      required: false,
      default: () => [],
    },
    group: {
      type: Object,
      required: false,
      default: () => ({}),
    },
  },
  data() {
    const { name, slug, visibility, about, description, actionRadius, locationName, categories } =
      this.group
    const initialCategoryIds = categories ? categories.map((category) => category.id) : []
    return {
      disabled: false,
      loading: false,
      // The three VISIBILITIES, which the edit form offers as a preset to write onto the
      // non-member role. They double as the names of three templates — a backend drift guard
      // keeps one template per visibility — which is why the create form can fall back to them
      // while `groupTemplates` has not answered.
      visibilityOptions: ['public', 'closed', 'hidden'],
      loadingGeo: false,
      cities: [],
      // Whether the location has actually been changed by the user (map
      // drag/click, or picking/typing a new one in the search box) — as
      // opposed to LocationSelect's own auto-resolve of the group's already-
      // saved locationName into a normalized object right on mount (e.g.
      // "Hamburg" -> "Hamburg, Germany"). Without this, previousLocationName
      // below would compare that normalized text against the raw saved
      // string and show the hint immediately, even though nothing was
      // actually picked yet.
      locationChangedByUser: false,
      // The description editor has text on its way that it reports only after its throttle.
      editorInputPending: false,
      // The auto-resolve above only ever fires once, and only when there
      // was already a saved locationName to resolve — with nothing saved,
      // every location-select input from the very start is a genuine pick.
      ignoreNextLocationInput: !!locationName,
      // The location as of the last successful save — starts as the
      // group's own saved value, and is refreshed to match whatever was
      // just saved after each further save (see submit()'s done callback).
      // Read instead of this.group.locationName directly in
      // previousLocationName below because the group prop itself doesn't
      // necessarily update after a save (no refetch/navigation happens —
      // the user just stays on the same edit form), so without this the
      // hint would keep comparing against the value from when the form was
      // first opened and never clear once saved.
      savedLocationName: locationName || '',
      // The same place as the full value the field holds, not just its name: a bare string is
      // looked up at Mapbox again as soon as it is put back into the field, and a failed lookup
      // toasts a second time (see done() in submit()). Starts as the bare string, and becomes the
      // resolved object once LocationSelect has looked the saved place up on mount.
      savedLocationValue: locationName || '',
      // The template cards under the cursor and under keyboard focus, whose meaning is spelled
      // out under the row. Two fields, not one: focus leaving a card must not forget the cursor
      // still resting on it, nor the cursor leaving forget the focus.
      hoveredTemplate: null,
      // How the last press on a template card came: 'mouse', 'touch' or 'pen' (chooseTemplate).
      lastPointerType: null,
      // The card last tapped: a tap has no hover to keep its reason in view, so it stays
      // explained until another pick. Its own field, so clearing it never drops a live hover.
      touchPinnedTemplate: null,
      focusedTemplate: null,
      // Exposed for the template (see the category validation hint below) —
      // bare module-scope reads don't resolve there, unlike in the script.
      branding,
      formData: {
        name: name || '',
        slug: slug || '',
        // Which preset a NEW group starts from. Empty while editing: the group already runs on
        // one, and changing it belongs to the rights screen.
        template: '',
        // What the group can be seen as. On create this is DERIVED from the template picked
        // above, so everything keyed off it — the create cap, the member-list rule — keeps
        // reading one visibility rather than learning about templates.
        visibility: visibility || '',
        about: about || '',
        description: description || '',
        locationName: locationName || '',
        actionRadius: actionRadius || '',
        categoryIds: [...initialCategoryIds],
      },
      formSchema: {
        name: {
          required: true,
          min: branding.group.nameLengthMin,
          max: branding.group.nameLengthMax,
          // Without this, "   " (only whitespace) passes required/min/max
          // as-is — they check the raw string, and whitespace still counts
          // toward its length — silently accepting a name with no real
          // content. Mirrors ContributionForm.vue's own title validator.
          validator: (_, value = '') => {
            const trimmed = value.trim()
            if (!trimmed) {
              return [new Error(this.$t('group.validations.nameNotEmpty'))]
            }
            if (
              trimmed.length < branding.group.nameLengthMin ||
              trimmed.length > branding.group.nameLengthMax
            ) {
              return [
                new Error(
                  this.$t('common.validations.nameLength', {
                    min: branding.group.nameLengthMin,
                    max: branding.group.nameLengthMax,
                  }),
                ),
              ]
            }
            return []
          },
        },
        slug: {
          type: 'string',
          // Only rendered/editable in update mode (see the template's
          // v-if="update") — on create, formData.slug stays empty and the
          // backend derives a fresh one from the name instead, so it must
          // stay optional there or an untouched create form could never
          // be submitted.
          required: this.update,
          min: branding.group.nameLengthMin,
          validator: (_, value = '') => {
            if (!this.update) return []
            if (!value.trim()) {
              return [new Error(this.$t('group.validations.slugNotEmpty'))]
            }
            // Mirrors the backend's own slug pattern (db/schema/entities/patterns.ts'
            // SLUG) — without this, an invalid value typed here only surfaces as a
            // generic save failure after the round trip to the server.
            if (!/^[a-z0-9_-]+$/.test(value)) {
              return [new Error(this.$t('group.validations.slugInvalidCharacters'))]
            }
            return []
          },
        },
        // One of the two, never both: creating asks for a TEMPLATE, editing for a VISIBILITY.
        // Requiring both would report an empty create form as missing two choices when it is
        // missing one — the visibility is derived from the template the moment it is picked.
        ...(this.update
          ? { visibility: { required: true, min: 1 } }
          : { template: { required: true, min: 1 } }),
        about: { required: false },
        description: {
          type: 'string',
          required: true,
          min: branding.group.descriptionMinLength,
          validator: (_, value = '') => {
            const plainText = this.$filters.removeHtml(value)
            if (plainText.length < this.formSchema.description.min) {
              // Same empty-vs-too-short distinction as nameErrorText: someone who
              // typed a few characters did enter a description, so telling them
              // to "enter a description" (descriptionNotEmpty) would be wrong —
              // only a genuinely empty field gets that message.
              // A bare new Error() (no message) leaves formErrors.description as
              // '' — falsy, so a plain `visibleErrors && visibleErrors.description`
              // check (the validation hint's :text binding) never actually fires.
              return [
                new Error(
                  plainText.trim()
                    ? this.$t('group.validations.descriptionLength', {
                        min: this.formSchema.description.min,
                      })
                    : this.$t('group.validations.descriptionNotEmpty'),
                ),
              ]
            }
            return []
          },
        },
        actionRadius: { required: true, min: 1 },
        locationName: { required: false },
        categoryIds: {
          type: 'array',
          required: this.categoriesActive,
          validator: (_, value = []) => {
            if (
              this.categoriesActive &&
              (value.length < branding.category.min || value.length > branding.category.max)
            ) {
              return [
                new Error(
                  this.$t('common.validations.categories', {
                    min: branding.category.min,
                    max: branding.category.max,
                  }),
                ),
              ]
            }
            return []
          },
        },
      },
    }
  },
  computed: {
    groupLocationTypes() {
      return GROUP_LOCATION_TYPES
    },
    // The name the location field shows; the rest of the place goes with the mutation
    // (utils/locationPayload.js).
    formLocationName() {
      return locationName(this.formData.locationName)
    },
    // The group's originally saved location — shown as a small note next to
    // the field while editing, but only once the user has actually changed
    // it to something else (so opening the form without touching the
    // location shows nothing — locationChangedByUser guards against
    // LocationSelect's own mount-time auto-resolve of the saved value
    // otherwise counting as a change; see its own doc comment above).
    // Meaningless on create, where nothing was ever saved yet —
    // LocationSelect's own built-in "previous value" caption is turned off
    // entirely for that same reason (see template); it only ever echoed the
    // CURRENT value, not a genuine prior one.
    previousLocationName() {
      if (!this.update || !this.locationChangedByUser) return null
      const original = this.savedLocationName
      if (!original || original === this.formLocationName) return null
      return original
    },
    descriptionLength() {
      return this.$filters.removeHtml(this.formData.description).length
    },
    nameErrorText() {
      if (!this.visibleErrors?.name) return null
      return !this.formData.name.trim()
        ? this.$t('group.validations.nameNotEmpty')
        : this.$t('common.validations.nameLength', {
            min: this.formSchema.name.min,
            max: this.formSchema.name.max,
          })
    },
    /**
     * Which template the line under the cards explains: the one pointed at, else the one
     * tapped, else the one focused, else the one picked.
     */
    describedTemplate() {
      return (
        this.hoveredTemplate ||
        this.touchPinnedTemplate ||
        this.focusedTemplate ||
        this.formData.template ||
        null
      )
    },
    /**
     * The cards on the create form: every template, with the glyph and the right it costs.
     *
     * The cost is read off the VISIBILITY the template derives to, not off its name — the same
     * rule the server applies, and the reason the visibility travels with the name in the query.
     * A template the viewer may not create is shown and refused rather than hidden: "there is a
     * kind of group I am not allowed to make" is information, an absent card is not.
     *
     * Falls back to the three visibility-named templates while the query has not answered, so a
     * slow or failed request leaves the form usable rather than empty. Those three always exist
     * — a drift guard in the backend keeps one template per visibility.
     */
    templateChoices() {
      const choices = this.templates.length
        ? this.templates
        : this.visibilityOptions.map((name) => ({ name, visibility: name }))
      return choices.map((choice) => ({
        ...choice,
        icon: TEMPLATE_ICONS[choice.name] ?? TEMPLATE_ICONS[choice.visibility],
        allowed: this.$can(`group.create_${choice.visibility}`),
      }))
    },
    // Flat per-type create rights (mirrors the backend group.create_* shield): the
    // "create group" entry point is open if the user may create at least one type, and
    // the submit gate keys off the currently selected type.
    canCreateAnyGroup() {
      return this.templateChoices.some((choice) => choice.allowed)
    },
    // Switching an existing group TO hidden additionally needs
    // group.create_hidden (the privacy-raising transition); editing an
    // already-hidden group is fine. Mirrors onSubmit's own guard below —
    // shared so the visually-denied button state can't drift out of sync
    // with what onSubmit actually blocks (it used to: canCreateSelectedGroup
    // short-circuited to true for every edit, so this specific denial left
    // the submit button looking fully enabled while clicking it silently
    // did nothing).
    canSubmitHiddenTransition() {
      if (this.formData.visibility !== 'hidden' || this.group.visibility === 'hidden') return true
      return this.$can('group.create_hidden')
    },
    canCreateSelectedGroup() {
      if (this.update) return this.canSubmitHiddenTransition
      // No type chosen yet (e.g. the form was just opened) — checking
      // `group.create_` (an empty suffix, matching no real permission)
      // would wrongly flag "denied" for someone who can create every
      // type, just hasn't picked one. Fall back to "can create at least
      // one type" until they do.
      if (!this.formData.visibility) return this.canCreateAnyGroup
      return this.$can(`group.create_${this.formData.visibility}`) && this.canSubmitHiddenTransition
    },
    // Exposed (via $refs) for the page component's own beforeRouteLeave
    // guard, and asked by blockReloadWhileUnsaved, which holds back a reload
    // and has the browser ask before the tab is left. dirtyFields
    // covers every field wired through updateFormField()/$parentForm.update
    // (name, slug, visibility, about, description, actionRadius,
    // categoryIds) — locationChangedByUser covers the location field
    // separately, since it's set directly rather than through
    // updateFormField (see onLocationSelectInput/onLocationPickerMapInput;
    // it already excludes LocationSelect's own mount-time auto-resolve of
    // an already-saved value, which dirtyFields has no equivalent for).
    hasUnsavedChanges() {
      return (
        Object.keys(this.dirtyFields).length > 0 ||
        this.editorInputPending ||
        this.locationChangedByUser
      )
    },
    // Same grey-but-still-clickable treatment the submit button already
    // uses for a missing permission (see canCreateSelectedGroup) — not an
    // actual :disabled, deliberately: hasUnsavedChanges only tracks whether
    // something was TOUCHED, not whether it truly differs from what's
    // saved, so a gap in that tracking (a future field that forgets to wire
    // itself up, the way the location one once did) must
    // never make a real save unreachable. Worst case here is an invitingly-
    // styled click that just re-saves the same values — never a blocked one.
    // Deliberately NOT reflected in aria-disabled (see the template) — the
    // button genuinely still works when this is true for the "nothing
    // changed yet" reason, and telling assistive tech it's disabled would
    // be actively wrong, not just cosmetically off.
    submitVisuallyDenied() {
      return !this.canCreateSelectedGroup || (this.update && !this.hasUnsavedChanges)
    },
    submitDeniedHint() {
      if (!this.canCreateSelectedGroup) return this.$t('permissions.deniedHint')
      if (this.update && !this.hasUnsavedChanges) return this.$t('common.noChangesHint')
      return ''
    },
  },
  created() {
    this.icons = iconRegistry
  },
  methods: {
    changeVisibility(event) {
      this.updateFormField('visibility', event.target.value)
    },
    /**
     * Picking a template on the create form also fixes the visibility, because the template's
     * rights are what the visibility is read from. Both are written: the template is what gets
     * sent, the visibility is what every rule on this form already asks about.
     */
    chooseTemplate(choice, event) {
      // The focus a mouse click leaves on the card is not the keyboard's: without this it kept
      // explaining the card clicked — a refused one included — after the pointer had left it, as
      // if it had been picked. The hover stays: while the pointer is on the card its reason stays
      // in view, and leaving the card goes back to the template picked. Activated from the
      // keyboard (`detail` 0) the focus is real and stays described.
      if (event && event.detail > 0) {
        if (this.lastPointerType === 'touch') {
          // A tap has no hover to keep the reason in view, and a browser may report the finger
          // leaving the card before the click: the tapped card stays explained, until the next tap.
          this.touchPinnedTemplate = choice.name
        } else {
          this.touchPinnedTemplate = null
          this.focusedTemplate = null
        }
      } else {
        // Space or Enter: the keyboard is on this card, even where an earlier mouse click had
        // dropped the focus it left (the focus itself did not move, so no focus event says so).
        this.focusedTemplate = choice.name
        // A card pinned by an earlier tap would outrank it; a live mouse hover stays, leaving
        // that card goes back to this one.
        this.touchPinnedTemplate = null
      }
      // Refused cards stay focusable (aria-disabled, not disabled) so the keyboard reaches the
      // reason under the row; picking one is what is refused, here.
      if (!choice.allowed) return
      this.updateFormField('template', choice.name)
      this.updateFormField('visibility', choice.visibility)
      this.touchField('template')
    },
    changeActionRadius(event) {
      this.updateFormField('actionRadius', event.target.value)
    },
    changeLocation(event) {
      this.formData.locationName = event.target.value
    },
    onLocationPickerMapInput(location) {
      this.locationChangedByUser = true
      this.formData.locationName = location
    },
    // Changed by the user, or named differently than the saved place. The second catches a pick
    // taken for the lookup of the saved place on mount — which never comes while Mapbox cannot be
    // reached, so the first real pick would be dropped. That lookup gives back the saved name.
    locationChanged() {
      return (
        this.locationChangedByUser ||
        locationName(this.formData.locationName) !== this.savedLocationName
      )
    },
    onLocationSelectInput(location) {
      // See ignoreNextLocationInput's own doc comment (data()) — the first
      // input after mount is LocationSelect normalizing the already-saved
      // value on its own, not a pick the user made. An empty value never is:
      // that is the user clearing the place, which matters most when the
      // normalizing lookup could not reach the map service and never came
      // (#11468).
      const normalizing = this.ignoreNextLocationInput && locationName(location) !== ''
      this.ignoreNextLocationInput = false
      if (normalizing) {
        this.savedLocationValue = location
      } else {
        this.locationChangedByUser = true
      }
      this.formData.locationName = location
    },
    updateEditorDescription(value) {
      this.updateFormField('description', value)
    },
    onSubmit() {
      // Block creating a group of a type the user may not create (the button is grayed;
      // this also guards keyboard Enter and direct navigation to the form). Only once a
      // type is actually chosen — same fix as canCreateSelectedGroup: checking
      // `$can('group.create_')` (empty suffix) for an untouched, still-empty visibility
      // is never true for anyone, so this used to silently block every submit attempt
      // on a fresh form (no validation, no toast, nothing) even for an admin who can
      // create every type. Submitting with no type chosen should fall through to
      // formSubmit() instead, so the schema's own "visibility is required" catches it
      // and shows the usual error + toast like any other invalid field.
      if (
        !this.update &&
        this.formData.visibility &&
        !this.$can(`group.create_${this.formData.visibility}`)
      )
        return
      // Switching an existing group TO hidden additionally needs group.create_hidden
      // (the privacy-raising transition) — see canSubmitHiddenTransition, shared with
      // the visually-denied button state so the two can't drift apart again.
      if (!this.canSubmitHiddenTransition) return
      this.formSubmit(this.submit, () => {
        this.$toast.error(this.$t('common.validations.formHasErrors'))
      })
    },
    submit() {
      this.loading = true
      const { name, slug, about, description, template, visibility, actionRadius, categoryIds } =
        this.formData
      const variables = {
        name,
        slug,
        // Creating names a TEMPLATE, editing writes a VISIBILITY: one picks the whole set of
        // roles a group starts with, the other rewrites the two non-member ones of a group that
        // already has them. The two mutations ask for exactly that, so the form sends exactly
        // that rather than one value standing in for both.
        ...(this.update ? { visibility } : { template }),
        about: typeof about === 'string' ? about.trim() : about,
        description,
        actionRadius,
        // On an edit, only a changed place: the backend checks each one sent at Mapbox, and one
        // left out stays as it is — so the rest can be saved while Mapbox cannot be reached
        // (#11468). A new group has no place to keep; an empty one needs no Mapbox either.
        ...((!this.update || this.locationChanged()) &&
          locationPayload(this.formData.locationName)),
        categoryIds,
      }
      // Snapshot exactly what's being submitted — submit() to done() is a
      // real network round-trip (not instantaneous), so the user may touch
      // the form again while the mutation is still in flight. done(true)
      // below must only clear a field if its value still matches what THIS
      // submit actually sent — a bare key snapshot isn't enough: if an
      // already-dirty field (e.g. "name", already in dirtyFields at submit
      // time) gets edited AGAIN before done() runs, its key was already
      // "part of this submit" even though the newer value never got sent,
      // so it must stay dirty rather than being wiped out alongside the
      // fields that really were saved. JSON.stringify sidesteps reference
      // inequality for array/object fields (e.g. categoryIds) that get
      // re-assigned a new-but-equal-content array on every edit.
      const submittedFieldValues = Object.keys(this.dirtyFields).reduce((snapshot, key) => {
        snapshot[key] = JSON.stringify(this.formData[key])
        return snapshot
      }, {})
      const submittedLocationName = this.formLocationName
      const submittedLocationValue = this.formData.locationName
      // pages/groups/edit/_id/index.vue calls this with `true` once the
      // mutation actually succeeds (nothing on failure) — the edit form
      // stays open afterwards rather than navigating away, so without this
      // the previous-location hint above would keep comparing against the
      // value from when the form was first opened and never clear once the
      // new one is actually saved.
      const done = (success, error) => {
        this.loading = false
        // The map service could not check the new place: back to the saved one, as the message
        // says, and the rest is saved with the next try (#11468).
        // Only while the field still holds what was sent: a place picked while the save was under
        // way is the user's newer choice, and stays.
        if (
          !success &&
          backendErrorCode(error) === 'LOCATION_SERVICE_UNREACHABLE' &&
          sameLocation(this.formData.locationName, submittedLocationValue)
        ) {
          this.formData.locationName = this.savedLocationValue
          this.ignoreNextLocationInput =
            typeof this.savedLocationValue === 'string' && !!this.savedLocationValue
          this.locationChangedByUser = false
        }
        if (success) {
          // Only clear fields whose current value still matches the
          // snapshot — see the comment above. Anything changed again since
          // (whether newly dirtied or re-edited) stays dirty.
          Object.keys(submittedFieldValues).forEach((key) => {
            if (JSON.stringify(this.formData[key]) === submittedFieldValues[key]) {
              this.$delete(this.dirtyFields, key)
            }
          })
          // The whole place, not its name: another place of the same name, picked meanwhile, is
          // not what was saved.
          if (sameLocation(this.formData.locationName, submittedLocationValue)) {
            this.savedLocationName = submittedLocationName
            this.savedLocationValue = submittedLocationValue
            this.locationChangedByUser = false
          }
          // A created group is navigated to (pages/groups/create.vue): a waiting reload happens
          // there (blockReloadWhileUnsaved). The edit form stays open, and reloads in place.
          if (!this.update) this.holdReloadUntilGone()
        }
      }
      this.update
        ? this.$emit('updateGroup', { ...variables, id: this.group.id }, done)
        : this.$emit('createGroup', variables, done)
    },
  },
}
</script>

<style>
/* One card per template (GroupStateCard): a glyph, what it is called and what it makes the
   group — the same card the rights screen states the group with, so the choice made here is
   recognisable there. In one row on a wide screen however many templates there are: they are
   one scale, and a second row read as a second, lesser set. */
.template-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: var(--space-x-small);
  list-style: none;
  padding: 0;
  margin: 0 0 var(--space-base);

  @media (--vp-desktop-up) {
    grid-template-columns: none;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
  }
}

.template-cards:has(+ .template-description),
.template-cards:has(+ .os-validation-hint) {
  margin-bottom: 0;
}

.template-description {
  display: grid;
  margin: var(--space-xx-small) 0 var(--space-base);
  color: var(--text-color-soft);
  font-size: 0.9em;
}

/* The "pick a template" error hangs off the description, the last line of the template choice:
   tight to it, the gap to the next field after the hint (see .os-validation-hint below). */
.template-description:has(+ .os-validation-hint) {
  margin-bottom: 0;
}

.template-description__item {
  grid-area: 1 / 1;
  margin: 0;
  visibility: hidden;
}

.template-description__item--shown {
  visibility: visible;
}

/* Why the template in question cannot be picked — said where its meaning is, not only in a
   tooltip that keyboard and touch never see, and ahead of that meaning. */
.template-description__name {
  color: var(--text-color-base);
}

/* Inline, not an inline-flex box: a box cannot break inside, so on a narrow screen it jumped
   to a line of its own as a whole instead of wrapping like the text around it. */
.template-description__refused {
  color: var(--color-danger);
}

.template-description__refused-icon {
  vertical-align: -0.125em;
}

.template-description__text--own-line {
  display: block;
}

.appearance--auto {
  -webkit-appearance: auto;
  -moz-appearance: auto;
  appearance: auto;
}

.textarea-label {
  padding-bottom: 14px;
}

/* Editor's own margin-top lives on .editor-content (the space between its
   own toolbar and the text area) — same override ContributionForm.vue
   uses for its own description-style editor field, matched to the
   label's own gap above the toolbar rather than the component's larger
   default. */
.group-form .select-label + div .editor-content {
  margin-top: var(--space-x-small);
}

.group-form {
  display: flex;
  flex-direction: column;

  > .ds-form-item {
    margin: 0;
  }

  /* Same zeroed margin as .ds-form-item above (OcelotInput's own root) —
     without it, the visibility/actionRadius selects sat noticeably further
     from their validation hint below than name/description do, since
     those two are the only fields wrapped in an extra div (for the
     ds-input-has-error red border; see the template) and that div had no
     margin reset of its own. */
  > .select-wrap {
    margin: 0;
  }

  /* Both selects are followed by the next field and keep the same
     space-base gap every other field-to-field transition uses — there is
     no explicit spacer div for either (see template). */
  > .visibility-wrap,
  > .action-radius-wrap {
    margin-bottom: var(--space-base);
  }

  /* ...unless the hint is actually showing: then the tight field+hint gap
     (the hint's own 4px top margin) is what should apply here instead, and
     the gap to the next field is the hint itself plus its margin-bottom
     below. Without this, the two would add up and push the hint away from
     its select. */
  > .visibility-wrap:has(+ .os-validation-hint),
  > .action-radius-wrap:has(+ .os-validation-hint) {
    margin-bottom: 0;
  }

  /* The hint sits in the gap to the next field instead of adding its own height to it: a field
     without a hint is followed by --space-base, one with a hint by its 4px lead-in, the ~19px hint
     and this — about the same. Same as the settings page (pages/settings/index.vue). */
  > .os-validation-hint {
    margin-bottom: var(--space-xx-small);
    cursor: default;
  }

  /* Same double-margin problem as above, one field over: the slug field's
     own space-base spacer div (see template) assumes it sits right after
     the input — when the slug hint renders between them instead (error
     state), the hint already fills that gap, so the spacer's margin would
     otherwise add a second one on top. */
  > .os-validation-hint + .ds-mb-base {
    margin-bottom: 0;
  }

  /* :not(.os-validation-hint) — without it, this ALSO matches
     os-validation-hint's own root div directly (it's a bare <div> too,
     for the fields not wrapped in an extra one, e.g. name/description):
     matches both this selector and the .os-validation-hint rule above at
     equal specificity for shared properties, but this one is MORE
     specific overall (div + two :not()s beats a single class), so ITS
     flex-direction: column silently won over the component's own default
     row layout — stacking the message and the count/icon badge instead of
     spreading them left/right across the row. Not something
     ContributionForm.vue hits: its fields sit inside plain-block
     os-card__content, not a div matched by a rule like this one.

     :not(.template-description) for the same reason: it is a grid that stacks
     every template's sentence in one cell, and turning it into a column put
     them below each other again. */
  > div:not(.buttons):not(.os-validation-hint):not(.template-description) {
    display: flex;
    flex-direction: column;

    /* As the top-level hint above: in the gap, not on top of it. */
    > .os-validation-hint {
      margin-bottom: var(--space-xx-small);
      cursor: default;
    }
  }

  > .select-field {
    align-self: flex-end;
  }

  /* Tight to the field it's a note about, same as a validation hint would
     be — overrides .ds-text's own sizeable default margin-bottom (1em),
     which would otherwise push the map down further than intended. */
  > .previous-location-hint {
    margin-top: var(--space-xxx-small);
    margin-bottom: var(--space-x-small);
  }

  /* Tight coupling to the location field it belongs to — same value
     ContributionForm.vue uses for its own LocationSelect+LocationPickerMap
     pairing. The following ds-mb-base spacer (see template) still provides
     the usual gap from here to the next field group. Also the gap used when
     .previous-location-hint (above) isn't rendered, so the map still sits
     close to location-select either way. */
  > .location-picker-map {
    margin-top: var(--space-small);
  }

  > .buttons {
    align-self: flex-end;
    margin-top: var(--space-base);
    display: flex;
    gap: var(--space-small);
  }

  > .location-hint {
    margin-top: calc(-1 * var(--space-base) + var(--space-xxx-small));
  }
}
</style>
