<template>
  <div>
    <form class="contribution-form" @submit.prevent="onSubmit" novalidate>
      <template>
        <!-- Beside the card, not on the image: the actions act on the image, not on the post -->
        <aside class="contribution-form__image-actions">
          <image-actions
            v-if="formData.image"
            :can-crop="imageActions.canCrop"
            :cropping="imageActions.cropping"
            @crop="$refs.imageUploader.initCropper()"
            @confirm="$refs.imageUploader.cropImage()"
            @cancel="$refs.imageUploader.closeCropper()"
            @delete="$refs.imageUploader.deleteImage()"
          >
            <div class="blur-toggle">
              <input
                type="checkbox"
                id="blur-img"
                v-model="formData.imageBlurred"
                @change="imageChangedByUser = true"
              />
              <label for="blur-img">{{ $t('contribution.inappropriatePicture') }}</label>
              <!-- a new tab: leaving the form here would ask to discard the post -->
              <page-params-link
                class="link"
                :pageParams="links.FAQ"
                force-target-blank
                :title="$t('contribution.inappropriatePicture')"
              >
                <os-icon :icon="icons.questionCircle" />
              </page-params-link>
            </div>
          </image-actions>
        </aside>
        <os-card>
          <template #heroImage>
            <!-- The existing (already saved) image has transformed w320/w640/w1024
                 URLs from the backend — routed through it here via
                 ResponsiveImage, same as the post detail page, rather than a
                 plain <img src> pointing straight at raw storage (unreliable
                 to fetch directly in local dev). A freshly picked, not yet
                 saved file only has a local data: URL (see addHeroImage) and
                 needs neither transforms nor that routing. -->
            <!-- Hidden while it is cropped: the cropper shows the image itself, and takes the
                 height it needs instead of this image's (#11411). -->
            <responsive-image
              v-if="formData.image && !formData.imageUpload"
              v-show="!imageActions.cropping"
              :image="formData.image"
              sizes="(max-width: 1024px) 640px, 1024px"
              loading="eager"
              :class="['image', formData.imageBlurred && '--blur-image']"
            />
            <img
              v-else-if="formData.image"
              v-show="!imageActions.cropping"
              :src="formData.image.url"
              :class="['image', formData.imageBlurred && '--blur-image']"
            />
            <image-uploader
              ref="imageUploader"
              :hasImage="!!formData.image"
              :class="[formData.imageBlurred && '--blur-image']"
              @addHeroImage="addHeroImage"
              @addImageAspectRatio="addImageAspectRatio"
              @addImageType="addImageType"
              @actionsChange="imageActions = $event"
            />
          </template>
          <div class="ds-mt-base ds-mb-large"></div>
          <ocelot-input
            model="title"
            :label="$t('contribution.title')"
            name="title"
            autofocus
            size="large"
            hide-error
            @blur="dirtyFields.title && touchField('title')"
          />
          <os-validation-hint
            :count="formData.title.trim().length"
            :min="formSchema.title.min"
            :max="formSchema.title.max"
            :variant="visibleErrors && visibleErrors.title ? 'danger' : null"
            :label="titleErrorText"
          />
          <p :id="`content-label-${_uid}`" class="ds-text select-label">
            {{ $t('contribution.content') }}
          </p>
          <div :class="{ 'ds-input-has-error': visibleErrors && visibleErrors.content }">
            <editor
              :mention-suggestions="mentionSuggestions"
              :value="formData.content"
              :hashtag-suggestions="hashtagSuggestions"
              :aria-labelledby="`content-label-${_uid}`"
              @input="updateEditorContent"
              @input-pending="editorInputPending = $event"
              @blur.native.capture="dirtyFields.content && touchField('content')"
            />
          </div>
          <os-validation-hint
            :count="contentLength"
            :variant="visibleErrors && visibleErrors.content ? 'danger' : null"
            :label="
              visibleErrors && visibleErrors.content
                ? $t('common.validations.contentNotEmpty')
                : null
            "
          />

          <!-- event data -->
          <div v-if="postType === 'Event'" class="eventData">
            <div class="ds-mt-x-small ds-mb-small"></div>
            <div class="ds-grid event-date-grid">
              <div class="event-grid-item">
                <label for="event-start-input" class="ds-text select-label">
                  {{ $t('post.viewEvent.eventStart') }}
                </label>
                <date-picker
                  name="eventStart"
                  v-model="formData.eventStart"
                  type="datetime"
                  value-type="date"
                  :minute-step="15"
                  format="DD.MM.YYYY HH:mm"
                  :input-attr="{ id: 'event-start-input' }"
                  :class="{ 'mx-datepicker-error': visibleErrors && visibleErrors.eventStart }"
                  :show-second="false"
                  @change="changeEventStart($event)"
                ></date-picker>
                <os-validation-hint
                  v-if="visibleErrors && visibleErrors.eventStart"
                  variant="danger"
                  :label="$t('post.viewEvent.eventStartNotEmpty')"
                />
                <os-validation-hint
                  v-else-if="eventStartIsInPast"
                  variant="warning"
                  :label="$t('post.viewEvent.eventStartInPast')"
                />
              </div>
              <div class="event-grid-item">
                <label for="event-end-input" class="ds-text select-label">
                  {{ $t('post.viewEvent.eventEnd') }}
                </label>
                <date-picker
                  v-model="formData.eventEnd"
                  name="eventEnd"
                  type="datetime"
                  value-type="date"
                  :minute-step="15"
                  :seconds-step="0"
                  format="DD.MM.YYYY HH:mm"
                  :input-attr="{ id: 'event-end-input' }"
                  :class="[
                    'event-grid-item-font-helper',
                    { 'mx-datepicker-error': visibleErrors && visibleErrors.eventEnd },
                  ]"
                  :show-second="false"
                  @change="changeEventEnd($event)"
                ></date-picker>
                <os-validation-hint
                  v-if="visibleErrors && visibleErrors.eventEnd"
                  variant="danger"
                  :label="$t('post.viewEvent.eventEndBeforeStart')"
                />
              </div>
            </div>
            <ocelot-input
              model="eventVenue"
              name="eventVenue"
              :label="$t('post.viewEvent.eventVenueLabel')"
              :placeholder="$t('post.viewEvent.eventVenue')"
              hide-error
              @blur="dirtyFields.eventVenue && touchField('eventVenue')"
            />
            <os-validation-hint
              :count="formData.eventVenue.length"
              :min="formSchema.eventVenue.min"
              :max="formSchema.eventVenue.max"
              :variant="visibleErrors && visibleErrors.eventVenue ? 'danger' : null"
              :label="venueErrorText"
            />
            <div class="event-online-checkbox">
              <input
                type="checkbox"
                id="event-is-online"
                v-model="formData.eventIsOnline"
                model="eventIsOnline"
                name="eventIsOnline"
                class="event-grid-item-font-helper"
                @change="changeEventIsOnline($event)"
              />
              <label for="event-is-online">{{ $t('post.viewEvent.eventIsOnline') }}</label>
            </div>
            <div
              :class="{
                'ds-input-has-error':
                  !locationSelectDisabled && visibleErrors && visibleErrors.eventLocationName,
              }"
            >
              <label for="city" class="ds-text select-label">
                {{ $t('post.viewEvent.eventLocationNameLabel') }}
              </label>
              <location-select
                v-model="formData.eventLocationName"
                types="country,region,postcode,district,place,locality,neighborhood,address,poi"
                :show-label="false"
                :placeholder="$t('post.viewEvent.eventLocationName')"
                :disabled="locationSelectDisabled"
                @input="onEventLocationSelectInput"
                @unpicked="locationUnpicked = $event"
              />
              <os-validation-hint
                v-if="!locationSelectDisabled && locationErrorText"
                data-test="event-location-hint"
                variant="danger"
                :label="locationErrorText"
              />
            </div>
            <location-picker-map
              v-if="!locationSelectDisabled"
              :location="formData.eventLocationName"
              class="location-picker-map-field"
              @input="onLocationPickerMapInput"
            />
          </div>
          <div class="ds-mt-x-small ds-mb-large"></div>
          <p v-if="categoriesActive" class="ds-text select-label">
            {{ $t('contribution.categoriesTitle') }}
          </p>
          <categories-select
            v-if="categoriesActive"
            model="categoryIds"
            :existingCategoryIds="formData.categoryIds"
          />
          <os-validation-hint
            v-if="categoriesActive"
            :count="formData.categoryIds.length"
            :min="branding.category.min"
            :max="branding.category.max"
            :variant="visibleErrors && visibleErrors.categoryIds ? 'danger' : null"
            :label="
              visibleErrors && visibleErrors.categoryIds
                ? $t('common.validations.categories', {
                    min: branding.category.min,
                    max: branding.category.max,
                  })
                : null
            "
          />
          <div class="ds-flex ds-flex-gap-xxx-small buttons-footer">
            <div style="flex: 3.5 0 0" class="buttons-footer-helper">
              <!-- The translation carries markup (<b>); the group name in it is escaped. -->
              <!-- eslint-disable-next-line vue/no-v-html -->
              <p class="ds-text" v-if="showGroupHint" v-html="groupHint" data-test="group-hint" />
            </div>
            <div style="flex: 0.15 0 0"></div>
            <div class="action-buttons-group" style="flex: 2 0 0">
              <os-button
                data-test="cancel-button"
                variant="primary"
                appearance="outline"
                :disabled="loading"
                @click="onCancel"
              >
                {{ $t('actions.cancel') }}
              </os-button>
              <os-button
                variant="primary"
                appearance="filled"
                type="submit"
                :loading="loading"
                :class="{ 'permission-denied': submitVisuallyDenied }"
                :aria-disabled="canSubmit ? undefined : true"
                v-os-tooltip="{
                  content: submitDeniedHint,
                }"
              >
                <template #icon>
                  <os-icon :icon="icons.check" />
                </template>
                {{ $t('actions.save') }}
              </os-button>
            </div>
          </div>
        </os-card>
      </template>
    </form>
  </div>
</template>
<script>
import { OsButton, OsCard, OsIcon, OsValidationHint } from '@ocelot-social/ui'
import { branding } from '@ocelot-social/branding'
import { iconRegistry } from '~/utils/iconRegistry'
import { mapGetters } from 'vuex'
import { escape } from 'lodash'
import Editor from '~/components/Editor/Editor'
import { fetchMentionSuggestions } from '~/components/Editor/mentionSuggestions'
import { fetchHashtagSuggestions } from '~/components/Editor/hashtagSuggestions'
import PostMutations from '~/graphql/PostMutations.js'
import CategoriesSelect from '~/components/CategoriesSelect/CategoriesSelect'
import ImageActions from '~/components/Uploader/ImageActions'
import ImageUploader from '~/components/Uploader/ImageUploader'
import links from '~/constants/links.js'
import PageParamsLink from '~/components/_new/features/PageParamsLink/PageParamsLink.vue'
import DatePicker from 'vue2-datepicker'
import 'vue2-datepicker/index.css'
import GetCategories from '~/mixins/getCategoriesMixin.js'
import formValidation from '~/mixins/formValidation'
import blockReloadWhileUnsaved, { whenNavigationFails } from '~/mixins/blockReloadWhileUnsaved'
import OcelotInput from '~/components/OcelotInput/OcelotInput.vue'
import LocationSelect from '~/components/Select/LocationSelect'
import LocationPickerMap from '~/components/Map/LocationPickerMap'
import ResponsiveImage from '~/components/ResponsiveImage/ResponsiveImage.vue'
import { locationCoordinates, locationName, sameLocation } from '~/utils/locationPayload'
import { backendErrorCode } from '~/plugins/backend-error'

export default {
  mixins: [GetCategories, formValidation, blockReloadWhileUnsaved],
  components: {
    CategoriesSelect,
    DatePicker,
    Editor,
    ImageActions,
    ImageUploader,
    OsButton,
    OsCard,
    OsIcon,
    PageParamsLink,
    OcelotInput,
    LocationSelect,
    LocationPickerMap,
    OsValidationHint,
    ResponsiveImage,
  },
  props: {
    contribution: {
      type: Object,
      default: () => ({}),
    },
    group: {
      type: Object,
      default: () => null,
    },
    postType: {
      type: String,
      default: 'Article',
      validator: (v) => ['Article', 'Event'].includes(v),
    },
    // When provided, the form uses this object as its source of truth (by reference).
    // Lets callers hoist form state so it survives remounts (e.g. type switch).
    externalFormData: {
      type: Object,
      default: null,
    },
    // Where "Cancel" should navigate to — the page the user actually
    // arrived from, captured by the hosting page's own beforeRouteEnter
    // (there isn't just one place this form is reached from, and within
    // /post/create/* switching the article/event type itself does a
    // route navigation, so $router.back() could just undo that switch
    // instead of leaving the flow). Falls back to $router.back() when not
    // provided, e.g. for any other future caller that doesn't wire this up.
    cancelTo: {
      type: String,
      default: null,
    },
  },
  data() {
    const formData = this.externalFormData || this.buildInitialFormData()
    return {
      imageActions: { canCrop: false, cropping: false },
      links,
      branding,
      formData,
      loading: false,
      // eventLocationName and the hero image are set directly rather than
      // through updateFormField()/$parentForm.update, so dirtyFields has no
      // equivalent for them — same reasoning as GroupForm.vue's own
      // locationChangedByUser (see hasUnsavedChanges below).
      locationChangedByUser: false,
      // LocationSelect holds typed text no place was picked for (its 'unpicked' event).
      locationUnpicked: false,
      // The place and the online flag as of the last save, to tell whether this save has to send
      // them at all (eventPlaceChanged): an event saved without them keeps its place, and so
      // needs no Mapbox (#11468).
      savedEventLocationName: locationName(formData.eventLocationName),
      // The full value too, to put it back after a place that cannot be checked: the contribution
      // prop does not follow a save, so it may hold a place that is no longer the saved one.
      savedEventLocationValue: formData.eventLocationName,
      savedEventIsOnline: this.contribution.eventIsOnline || false,
      imageChangedByUser: false,
      // The editor has text on its way that it reports only after its throttle.
      editorInputPending: false,
      // The type as of the last successful save — starts as the
      // contribution's own saved value, refreshed after each further save
      // (see submit()'s success handler), since the contribution prop
      // itself never updates after a save (submit() navigates away
      // immediately, no refetch happens first). Compared against the
      // postType prop below rather than contribution.postType directly for
      // the same reason GroupForm.vue reads its own savedLocationName
      // instead of the group prop's locationName.
      savedPostType: this.contribution.postType?.[0] ?? null,
      // See GroupForm.vue's own ignoreNextLocationInput for the full
      // explanation: LocationSelect resolves an already-saved location into
      // a normalized object right on mount, purely to display it — not a
      // pick the user made. Only relevant when eventLocationName starts out
      // as a plain string with something already in it — an already-
      // resolved { lat, lng, ... } object (the common case once an event has
      // been geocoded once) makes LocationSelect skip that resolve entirely,
      // so there's nothing here to suppress.
      ignoreNextLocationInput:
        typeof formData.eventLocationName === 'string' && !!formData.eventLocationName,
    }
  },
  async mounted() {
    try {
      await import(`vue2-datepicker/locale/${this.currentUser.locale}`)
    } catch {
      await import('vue2-datepicker/locale/en')
    }
  },
  computed: {
    ...mapGetters({
      currentUser: 'auth/user',
    }),
    formSchema() {
      return {
        title: {
          min: branding.post.titleLengthMin,
          max: branding.post.titleLengthMax,
          validator: (_, value = '') => {
            const trimmed = value.trim()
            if (!trimmed) {
              return [new Error(this.$t('common.validations.titleNotEmpty'))]
            }
            if (
              trimmed.length < branding.post.titleLengthMin ||
              trimmed.length > branding.post.titleLengthMax
            ) {
              return [
                new Error(
                  this.$t('common.validations.titleLength', {
                    min: branding.post.titleLengthMin,
                    max: branding.post.titleLengthMax,
                  }),
                ),
              ]
            }
            return []
          },
        },
        content: {
          validator: (_, value, callback) => {
            if (!value || this.$filters.removeHtml(value).trim().length === 0) {
              callback(new Error(this.$t('common.validations.contentNotEmpty')))
              return
            }
            callback()
          },
        },
        imageBlurred: { required: false },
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
        eventStart: {
          validator: (_, value, callback) => {
            if (this.postType === 'Event' && !value) {
              callback(new Error(this.$t('post.viewEvent.eventStartNotEmpty')))
              return
            }
            callback()
          },
        },
        eventEnd: {
          validator: (_, value, callback) => {
            if (this.postType !== 'Event' || !value || !this.formData.eventStart) {
              callback()
              return
            }
            if (new Date(value) <= new Date(this.formData.eventStart)) {
              callback(new Error(this.$t('post.viewEvent.eventEndBeforeStart')))
              return
            }
            callback()
          },
        },
        eventVenue: {
          required: this.postType === 'Event',
          min: 3,
          max: 100,
          validator: (_, value = '') => {
            if (this.postType !== 'Event') return []
            const trimmed = value.trim()
            if (!trimmed) {
              return [new Error(this.$t('common.validations.eventVenueNotEmpty'))]
            }
            if (trimmed.length < 3 || trimmed.length > 100) {
              return [
                new Error(this.$t('common.validations.eventVenueLength', { min: 3, max: 100 })),
              ]
            }
            return []
          },
        },
        eventLocationName: {
          required: this.postType === 'Event' && !this.formData.eventIsOnline,
          validator: (_, value = '') => {
            if (this.postType !== 'Event') return []
            if (this.formData.eventIsOnline) return []
            const name = (typeof value === 'object' ? value?.value : value)?.trim() ?? ''
            if (!name) {
              return [new Error(this.$t('common.validations.eventLocationNameNotEmpty'))]
            }
            if (name.length < 3 || name.length > 100) {
              return [
                new Error(
                  this.$t('common.validations.eventLocationNameLength', { min: 3, max: 100 }),
                ),
              ]
            }
            // Typed but never picked: the server takes an event's place only with the coordinates
            // it was picked with (#7239) — a search result or a pin on the map. A place that is
            // not sent stays as it is and needs none (#11468).
            if (!locationCoordinates(value) && this.eventPlaceChanged) {
              return [new Error(this.$t('common.validations.eventLocationNotPicked'))]
            }
            return []
          },
        },
      }
    },
    eventStartIsInPast() {
      return (
        this.postType === 'Event' &&
        this.formData.eventStart &&
        new Date(this.formData.eventStart) < new Date()
      )
    },
    // A new event always sends its place. An edited one only when the user picked another, or the
    // place named differs from the saved one (a pick taken for the lookup of the saved place on
    // mount, which never comes while Mapbox cannot be reached), or the online flag changed.
    eventPlaceChanged() {
      return (
        !this.contribution.id ||
        this.locationChangedByUser ||
        locationName(this.formData.eventLocationName) !== this.savedEventLocationName ||
        this.formData.eventIsOnline !== this.savedEventIsOnline
      )
    },
    eventInput() {
      if (this.postType === 'Event') {
        const locationValue = this.formData.eventLocationName
        // The coordinates a search result or map pin was picked with (utils/locationPayload.js);
        // the validator above keeps typed text from getting this far.
        const coordinates = locationCoordinates(locationValue)
        return {
          eventStart: new Date(this.formData.eventStart).toISOString(),
          eventVenue: this.formData.eventVenue,
          eventEnd: this.formData.eventEnd ? new Date(this.formData.eventEnd).toISOString() : null,
          eventIsOnline: this.formData.eventIsOnline,
          // Left out on an edit that did not touch the place: the backend then keeps it, and
          // checks nothing at Mapbox (#11468).
          ...(this.eventPlaceChanged && {
            eventLocationName: !this.formData.eventIsOnline
              ? locationName(locationValue) || null
              : null,
            lat: !this.formData.eventIsOnline ? (coordinates?.lat ?? null) : null,
            lng: !this.formData.eventIsOnline ? (coordinates?.lng ?? null) : null,
          }),
        }
      }
      return undefined
    },
    contentLength() {
      return this.$filters.removeHtml(this.formData.content).length
    },
    titleErrorText() {
      if (!this.visibleErrors?.title) return null
      return !this.formData.title.trim()
        ? this.$t('common.validations.titleNotEmpty')
        : this.$t('common.validations.titleLength', {
            min: this.formSchema.title.min,
            max: this.formSchema.title.max,
          })
    },
    // The validator's own message (length, a place held without coordinates), except for an empty
    // field, which keeps explaining when an address is needed at all. Nothing while LocationSelect
    // holds typed text it explains itself: to the form that field is empty, to the user it is not.
    locationErrorText() {
      const error = this.visibleErrors?.eventLocationName
      if (!error || this.locationUnpicked) return null
      return locationName(this.formData.eventLocationName).trim()
        ? error
        : this.$t('post.viewEvent.eventLocationRequired')
    },
    venueErrorText() {
      if (!this.visibleErrors?.eventVenue) return null
      return !this.formData.eventVenue.trim()
        ? this.$t('common.validations.eventVenueNotEmpty')
        : this.$t('common.validations.eventVenueLength', {
            min: 3,
            max: this.formSchema.eventVenue.max,
          })
    },
    groupId() {
      // formData.groupId (from the create-flow draft) is the authoritative
      // source: it is set synchronously from ?groupId=… while `group` only
      // populates once Apollo resolves. Fall through to `group.id` for the
      // edit flow, which passes group directly without external formData.
      return (this.formData && this.formData.groupId) || (this.group && this.group.id) || null
    },
    showGroupHint() {
      return this.groupId && this.group && ['closed', 'hidden'].includes(this.group.visibility)
    },
    groupName() {
      return this.group && this.group.name
    },
    groupHint() {
      // The group name is user content and lands in v-html: escape it, so only the
      // translation's own markup is rendered.
      return this.$t('contribution.visibleOnlyForMembersOfGroup', { name: escape(this.groupName) })
    },
    groupCategories() {
      return this.group && this.group.categories
    },
    locationSelectDisabled() {
      return this.formData.eventIsOnline
    },
    canSubmit() {
      return !!this.contribution.id || this.$can('post.create')
    },
    // Switching the type (postType is passed straight through as a prop by
    // the hosting page's own sidebar menu — see pages/post/edit/_id.vue) is
    // itself a change worth reflecting here, same as any other field. Only
    // meaningful while editing — creating has no saved type to differ from.
    postTypeChanged() {
      return !!this.contribution.id && !!this.savedPostType && this.postType !== this.savedPostType
    },
    // Exposed (via $refs) for the page's own beforeRouteLeave guard, and
    // asked by blockReloadWhileUnsaved — same pattern as GroupForm.vue.
    // dirtyFields covers every field wired through updateFormField()/
    // $parentForm.update (title, content, eventVenue, eventIsOnline,
    // eventEnd, eventStart, categoryIds) — eventLocationName and the hero
    // image are tracked separately (see data() above), since they're set
    // directly rather than through updateFormField.
    hasUnsavedChanges() {
      return (
        Object.keys(this.dirtyFields).length > 0 ||
        this.editorInputPending ||
        this.locationChangedByUser ||
        this.imageChangedByUser ||
        this.postTypeChanged
      )
    },
    // Same grey-but-still-clickable treatment GroupForm.vue's submit button
    // uses — not an actual :disabled, deliberately: hasUnsavedChanges only
    // tracks whether something was TOUCHED, not whether it truly differs
    // from what's saved, so a gap in that tracking must never make a real
    // save unreachable. Worst case here is an invitingly-styled click that
    // just re-saves the same values — never a blocked one.
    // Deliberately NOT reflected in aria-disabled (see the template) — the
    // button genuinely still works when this is true for the "nothing
    // changed yet" reason, and telling assistive tech it's disabled would
    // be actively wrong, not just cosmetically off.
    submitVisuallyDenied() {
      return !this.canSubmit || (!!this.contribution.id && !this.hasUnsavedChanges)
    },
    submitDeniedHint() {
      if (!this.canSubmit) return this.$t('permissions.deniedHint')
      if (this.contribution.id && !this.hasUnsavedChanges) return this.$t('common.noChangesHint')
      return ''
    },
  },
  watch: {
    groupCategories() {
      if (!this.formData.categoryIds.length && this.groupCategories)
        this.formData.categoryIds = this.groupCategories.map((cat) => cat.id)
    },
    // Re-validate when the schema-shaping inputs change so newly-required
    // fields (e.g. eventStart when switching to "event") surface errors
    // immediately rather than hiding behind a stale "green" state.
    postType() {
      this.touchedFields = {}
      this.submitAttempted = false
      this.$validateForm()
    },
    groupId() {
      this.$validateForm()
    },
    // Lets a hosting page mirror this outside the component instance itself
    // — pages/post/create/_type.vue needs it, since switching the
    // article/event type there does a real route navigation that remounts
    // this whole form (see its own cancelReturnPath/sharedDraftIsDirty
    // comments), wiping dirtyFields/locationChangedByUser/imageChangedByUser
    // (plain instance data) even though externalFormData's actual content
    // survives via its own module-level cache.
    hasUnsavedChanges(value) {
      this.$emit('has-unsaved-changes-change', value)
    },
  },
  created() {
    this.icons = iconRegistry
  },
  methods: {
    hashtagSuggestions(query) {
      return fetchHashtagSuggestions(this.$apollo, { query })
    },
    mentionSuggestions(query) {
      return fetchMentionSuggestions(this.$apollo, {
        query,
        postId: this.contribution.id,
        groupId: this.groupId,
      })
    },
    buildInitialFormData() {
      const {
        title,
        content,
        image,
        categories,
        eventStart,
        eventEnd,
        eventLocationName,
        eventVenue,
        eventIsOnline,
        eventLocation,
        lat,
        lng,
      } = this.contribution
      const {
        sensitive: imageBlurred = false,
        aspectRatio: imageAspectRatio = null,
        type: imageType = null,
      } = image || {}
      return {
        title: title || '',
        content: content || '',
        image: image || null,
        imageAspectRatio,
        imageType,
        imageBlurred,
        imageUpload: null,
        categoryIds: categories ? categories.map((category) => category.id) : [],
        eventStart: eventStart ? new Date(eventStart) : null,
        eventEnd: eventEnd ? new Date(eventEnd) : null,
        // A selection object (same { label, value, id, lat, lng } shape
        // LocationSelect/LocationPickerMap produce when the user picks a
        // result), not just the bare name — otherwise LocationPickerMap has
        // no coordinates to show a pin for on an event being edited, even
        // though it was already geocoded once. Falls back to the plain
        // string when there's no saved location (online events) or no
        // coordinates were ever geocoded for it.
        //
        // Prefers the post's own precise lat/lng (the exact point picked)
        // over eventLocation's (the shared Location node's own point, e.g.
        // a building's registered entrance) — using eventLocation's here
        // would re-show the pin at the wrong spot on every edit, snapping it
        // away from where it was actually placed. Falls back to eventLocation
        // only for events saved before Post had its own lat/lng.
        eventLocationName:
          typeof lat === 'number' && typeof lng === 'number'
            ? { label: eventLocationName || '', value: eventLocationName || '', id: null, lat, lng }
            : eventLocation &&
                typeof eventLocation.lat === 'number' &&
                typeof eventLocation.lng === 'number'
              ? {
                  label: eventLocationName || '',
                  value: eventLocationName || '',
                  id: eventLocation.id ?? null,
                  lat: eventLocation.lat,
                  lng: eventLocation.lng,
                }
              : eventLocationName || '',
        eventVenue: eventVenue || '',
        eventIsOnline: eventIsOnline || false,
      }
    },
    onCancel() {
      // beforeRouteLeave (confirmLeaveIfUnsavedChanges, wired up on the
      // hosting page) still intercepts this navigation exactly like any
      // other, so an unsaved-changes prompt still applies here too.
      if (this.cancelTo) {
        this.$router.push(this.cancelTo)
      } else {
        this.$router.back()
      }
    },
    onSubmit() {
      if (!this.canSubmit) {
        this.$toast.error(this.$t('permissions.deniedHint'))
        return
      }
      this.formSubmit(this.submit, () => {
        this.$toast.error(this.$t('common.validations.formHasErrors'))
      })
    },
    submit() {
      let image = null

      const { title, content, categoryIds } = this.formData
      if (this.formData.image) {
        image = {
          sensitive: this.formData.imageBlurred,
        }
        if (this.formData.imageUpload) {
          image.upload = this.formData.imageUpload
          image.aspectRatio = this.formData.imageAspectRatio
          image.type = this.formData.imageType
        }
      }
      this.loading = true

      // Snapshot exactly what's being submitted — submit() to the .then()
      // below is a real network round-trip (not instantaneous), so the user
      // may touch the form again while the mutation is still in flight. The
      // success handler must only clear a field's dirty status if its value
      // still matches what THIS submit actually sent — a bare "clear
      // everything" would wipe out an edit made in that window too, right
      // before navigating away, without ever asking about it. Same fix as
      // GroupForm.vue's own submit(); JSON.stringify sidesteps reference
      // inequality for array/object fields (categoryIds, eventLocationName)
      // that get re-assigned a new-but-equal-content value on every edit.
      const submittedFieldValues = Object.keys(this.dirtyFields).reduce((snapshot, key) => {
        snapshot[key] = JSON.stringify(this.formData[key])
        return snapshot
      }, {})
      const submittedEventLocationName = JSON.stringify(this.formData.eventLocationName)
      const submittedEventLocationValue = this.formData.eventLocationName
      const submittedEventIsOnline = this.formData.eventIsOnline
      // An article sends no event fields (eventInput), so what its hidden event fields hold is
      // nothing that was saved.
      const submittedWithEvent = !!this.eventInput
      // Whether that request carried the place, or left it as it is (eventPlaceChanged).
      const submittedPlaceSent = submittedWithEvent && this.eventPlaceChanged
      // The hero image isn't one field but several (image.url, the raw
      // upload, its aspect ratio/type, the blur toggle) — imageUpload is a
      // raw File, so it's compared by reference (a genuinely new pick is a
      // new File object; the untouched one stays the same reference).
      const submittedImageSnapshot = {
        imageUrl: this.formData.image?.url ?? null,
        imageUpload: this.formData.imageUpload,
        imageAspectRatio: this.formData.imageAspectRatio,
        imageType: this.formData.imageType,
        imageBlurred: this.formData.imageBlurred,
      }
      const submittedPostType = this.postType
      const imageStillMatchesSubmitted = () =>
        (this.formData.image?.url ?? null) === submittedImageSnapshot.imageUrl &&
        this.formData.imageUpload === submittedImageSnapshot.imageUpload &&
        this.formData.imageAspectRatio === submittedImageSnapshot.imageAspectRatio &&
        this.formData.imageType === submittedImageSnapshot.imageType &&
        this.formData.imageBlurred === submittedImageSnapshot.imageBlurred

      this.$apollo
        .mutate({
          mutation: this.contribution.id ? PostMutations().UpdatePost : PostMutations().CreatePost,
          variables: {
            title,
            content,
            categoryIds,
            id: this.contribution.id || null,
            image,
            groupId: this.groupId,
            postType: this.postType,
            eventInput: this.eventInput,
          },
        })
        .then(({ data }) => {
          this.loading = false
          this.$toast.success(this.$t('contribution.success'))
          const result = data[this.contribution.id ? 'UpdatePost' : 'CreatePost']
          // Navigates to the post below: a waiting reload happens there (blockReloadWhileUnsaved).
          this.holdReloadUntilGone()

          // Clear unsaved-changes tracking before navigating away — this is
          // the very save the leave-confirmation guard (beforeRouteLeave,
          // see confirmLeaveIfUnsavedChanges) would otherwise still see as
          // dirty for the push() below, wrongly asking to confirm discarding
          // what was just saved. Only clears what still matches the
          // snapshot above — see its own comment for why.
          Object.keys(submittedFieldValues).forEach((key) => {
            if (JSON.stringify(this.formData[key]) === submittedFieldValues[key]) {
              this.$delete(this.dirtyFields, key)
            }
          })
          // The place counts as unchanged only for an event: an article sent none of it.
          if (
            submittedWithEvent &&
            JSON.stringify(this.formData.eventLocationName) === submittedEventLocationName
          ) {
            this.locationChangedByUser = false
          }
          // What an edit that follows (a navigation that was cancelled) has to compare with is
          // what the request persisted, whatever was edited while it ran: the newer edits are
          // still found by the comparison with it.
          if (submittedWithEvent) {
            this.savedEventIsOnline = submittedEventIsOnline
            if (submittedPlaceSent) {
              this.savedEventLocationValue = submittedEventIsOnline
                ? ''
                : submittedEventLocationValue
              this.savedEventLocationName = locationName(this.savedEventLocationValue)
            }
          }
          if (imageStillMatchesSubmitted()) {
            this.imageChangedByUser = false
          }
          if (this.postType === submittedPostType) {
            this.savedPostType = submittedPostType
          }
          // The has-unsaved-changes-change watcher (see watch: below) only
          // fires on Vue's own async nextTick — too late here, since
          // $router.push() right below triggers the leave-confirmation
          // guard (confirmLeaveIfUnsavedChanges) synchronously, before that
          // watcher gets a chance to run. Emitting explicitly closes that
          // gap, so the page's own mirrored dirty flag (e.g.
          // pages/post/create/_type.vue's sharedDraftIsDirty) is already
          // correct by the time the guard checks it — without this, saving
          // a brand-new post would wrongly show the discard-changes modal
          // on its own immediate post-save navigation.
          this.$emit('has-unsaved-changes-change', this.hasUnsavedChanges)

          whenNavigationFails(
            this.$router.push({
              name: 'post-id-slug',
              params: { id: result.id, slug: result.slug },
            }),
            () => this.releaseReloadHold(),
          )
        })
        .catch((err) => {
          this.$toastBackendError(err)
          this.loading = false
          // The map service could not check the new place: back to the saved one, as the message
          // says, and the rest is saved with the next try (#11468).
          // Only while the field still holds what was sent: a place picked while the save was
          // under way is the user's newer choice, and stays.
          if (
            backendErrorCode(err) === 'LOCATION_SERVICE_UNREACHABLE' &&
            sameLocation(this.formData.eventLocationName, submittedEventLocationValue)
          ) {
            this.formData.eventLocationName = this.savedEventLocationValue
            // Picking a place switched "online" off; without it the empty saved place would
            // block the next save. A new event has no saved place: it can only go without one
            // as an online event.
            this.formData.eventIsOnline = this.savedEventIsOnline || !this.savedEventLocationValue
            this.ignoreNextLocationInput =
              typeof this.formData.eventLocationName === 'string' &&
              !!this.formData.eventLocationName
            this.locationChangedByUser = false
          }
        })
    },
    updateEditorContent(value) {
      this.updateFormField('content', value)
    },
    changeEventIsOnline() {
      this.updateFormField('eventIsOnline', this.formData.eventIsOnline)
    },
    // See ignoreNextLocationInput's own doc comment (data()) — the first
    // input after mount can be LocationSelect normalizing an already-saved
    // plain-string value on its own, not a pick the user made.
    onEventLocationSelectInput() {
      if (this.ignoreNextLocationInput) {
        this.ignoreNextLocationInput = false
      } else {
        this.locationChangedByUser = true
      }
      this.touchField('eventLocationName')
      this.$validateForm()
    },
    onLocationPickerMapInput(location) {
      this.locationChangedByUser = true
      this.formData.eventLocationName = location
      this.touchField('eventLocationName')
      this.$validateForm()
    },
    changeEventEnd(event) {
      this.touchField('eventEnd')
      this.updateFormField('eventEnd', event)
    },
    changeEventStart(event) {
      this.touchField('eventStart')
      this.$set(this.dirtyFields, 'eventStart', true)
      this.$set(this.formData, 'eventStart', event)
      this.$validateForm()
    },
    addHeroImage(file) {
      this.imageChangedByUser = true
      this.formData.image = null
      this.formData.imageUpload = null
      if (file) {
        const reader = new FileReader()
        reader.onload = ({ target }) => {
          this.formData.image = {
            ...this.formData.image,
            url: target.result,
          }
        }
        reader.readAsDataURL(file)
        this.formData.imageUpload = file
      }
    },
    addImageAspectRatio(aspectRatio) {
      this.imageChangedByUser = true
      this.formData.imageAspectRatio = aspectRatio
    },
    addImageType(imageType) {
      this.imageChangedByUser = true
      this.formData.imageType = imageType
    },
  },
}
</script>

<style>
/* .select-label (ds-compat.css) has margin-bottom: 0 and a 4px padding-bottom.
   Not all the way to 0 here — that 4px alone read as too tight; this adds
   another 4px on top of it (~8px total, matching --space-x-small). Scoped
   with .contribution-form so it wins over the global rule. */
.contribution-form .select-label {
  margin-bottom: var(--space-xx-small);
}

/* OcelotInput bundles its own label+input into one .ds-form-item, which the
   rule below (.os-card__content > .ds-form-item) already zeroes the margin
   on. Fields with a bare .select-label instead (date-picker, location-select)
   have no such wrapper, so it's the sibling's own default top margin
   creating the remaining gap — remove it directly. */
.contribution-form .select-label + * {
  margin-top: 0;
}

/* Beginn/Ende (date-picker) and Adresse (location-select) sit right next to
   Titel/Ortsbeschreibung (both OcelotInput, whose bundled .ds-input-label
   gets only its own 4px padding-bottom — see .ds-form-item above), so the
   full extra 4px margin-bottom the shared .select-label rule adds on top of
   its own 4px padding-bottom (8px total, see that rule's own comment) read
   as a visibly bigger gap right where the two patterns sit side by side.
   Dropping it to 0 (matching OcelotInput's 4px exactly) then read as
   visibly tighter instead — these three end up next to a boxed control
   with no validation-hint/description line underneath eating into the
   whitespace the way OcelotInput's own fields have, so the same token
   value doesn't read the same. 2px (--space-xxx-small) splits the
   difference. */
.event-grid-item > .select-label,
.eventData label[for='city'].select-label {
  margin-bottom: var(--space-xxx-small);
}

/* Editor's own margin-top lives on .editor-content (the space between its
   own toolbar and the text area), nested inside the error-state wrapper div
   that's the label's actual sibling here — out of reach of the
   adjacent-sibling rule above, which only touches that wrapper div itself,
   not its descendants. Matched to the label's own gap above the toolbar
   (--space-xx-small padding-bottom + --space-xx-small margin-bottom = 8px)
   rather than 0, so both gaps read the same. */
.contribution-form .select-label + div .editor-content {
  margin-top: var(--space-x-small);
}

/* Same .os-card__content > .ds-form-item margin reset as the rule above it,
   but for form-items nested one level deeper inside .eventData — otherwise
   they keep .ds-form-item's own default margin-bottom, spacing them further
   from their validation-hint than every other field in this form. */
.eventData > .ds-form-item {
  margin-bottom: 0;
}

.eventData {
  .chipbox {
    display: flex;
    justify-content: flex-end;

    > .os-badge {
      margin-top: -10px;
    }
  }
  .event-date-grid {
    grid-template-columns: repeat(2, 1fr);
    grid-auto-rows: auto;
    gap: var(--space-small);
    margin-bottom: var(--space-x-small);
  }

  .event-online-checkbox {
    margin-bottom: var(--space-x-small);
  }

  .location-picker-map-field {
    margin-top: var(--space-small);
    margin-bottom: var(--space-x-small);
  }

  .event-grid-item {
    grid-row-end: span 3;

    > .ds-form-item {
      margin-bottom: 0;
    }
  }
  .event-grid-item-margin-helper {
    margin-top: 10px;
  }
  .event-grid-item-font-helper {
    font-size: larger;
  }
}

/* The image actions sit in a rail beside the card, as wide as the post type menu on the other side
   (both --size-width-form-sidebar).
   The rail is there with or without an image, so the card does not jump when one is added. On a
   phone the actions come above the card, next to the image they act on. */
.contribution-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-small);
}

@media (--vp-tablet-up) {
  .contribution-form {
    grid-template-columns: minmax(0, 1fr) var(--size-width-form-sidebar);
    align-items: start;

    > .contribution-form__image-actions {
      grid-column: 2;
      grid-row: 1;
    }
  }
}

.contribution-form__image-actions {
  /* The frame's legend sits on its top border, one line of 0.8em high (OsFieldset framed). Pulled
     up by half of it, the border lines up with the top of the image. On the wrapper: the
     fieldset's own utility classes outrank styles set on it. */
  margin-top: -0.4em;

  &:empty {
    display: none;
  }

  .blur-toggle {
    display: flex;
    align-items: flex-start;
    gap: var(--space-x-small);
    margin-top: var(--space-xx-small);
    font-size: var(--font-size-small);

    > input {
      flex: none;
      margin: var(--space-xxx-small) 0 0;
    }

    > .link {
      flex: none;
    }
  }
}

.contribution-form > .os-card {
  display: flex;
  flex-direction: column;

  > .os-card__hero-image {
    position: relative;
    max-height: var(--size-image-max-height);
    overflow: hidden;

    > .image {
      width: 100%;
      object-fit: contain;
    }
  }

  .image.--blur-image {
    filter: blur(var(--blur-radius));
  }

  > .os-card__content {
    display: flex;
    flex-direction: column;

    > .ds-form-item {
      margin: 0;
    }

    > .os-badge {
      align-self: flex-end;
      margin: var(--space-xx-small) 0 var(--space-base);
      cursor: default;
    }

    /* Not align-self: flex-end — os-validation-hint switches its OWN inner
       layout depending on whether it has text (flex + justify-between,
       spreading a left-aligned message and a right-aligned count/icon
       badge across the full width) or not (just the badge, flex-end).
       Forcing flex-end here shrinks the whole element to its content's
       width before that inner layout gets a chance to use the space,
       which squashed message + badge into a narrow, centered-looking
       stack instead of message-left/badge-right. Letting it stretch (the
       flex column's own default) gives it the full width to actually do
       that with; the badge-only case still ends up flush right either
       way, since its own inner justify-end doesn't need the full width to
       do that.

       margin-bottom: the hint sits in the gap to the next field instead of
       adding its own height to it — its 4px lead-in, the ~19px hint and
       this come to about the --space-base a field without a hint is
       followed by. Same as the settings page (pages/settings/index.vue). */
    > .os-validation-hint {
      margin-bottom: var(--space-xx-small);
      cursor: default;
    }

    > .select-field {
      align-self: flex-end;
    }

    > .buttons-footer {
      justify-content: flex-end;
      align-self: flex-end;
      width: 100%;
      margin-top: var(--space-base);

      > .action-buttons-group {
        margin-left: auto;
        display: flex;
        justify-content: flex-end;

        > button {
          margin-left: 1em;
          min-width: fit-content;
        }
      }

      > .buttons-footer-helper {
        margin-right: 16px;
        /*  important needed because of component inline style */
        margin-bottom: 6px !important;
      }
    }
  }

  @media screen and (max-width: 656px) {
    > .os-card__content > .buttons-footer {
      flex-direction: column;
      margin-top: 5px;

      > .action-buttons-group {
        > button {
          margin-left: 1em;
        }
      }
    }
  }

  @media screen and (max-width: 280px) {
    > .os-card__content > .buttons-footer {
      > .action-buttons-group {
        flex-direction: column;

        > button {
          margin-bottom: 5px;
        }
      }
    }
  }

  .mx-datepicker {
    width: 100%;
  }
  .mx-datepicker input {
    font-size: 1rem;
    height: var(--input-height);
    padding: 8px 8px;
    background-color: var(--background-color-soft);
    border-color: var(--border-color-softer);
    color: var(--text-color-base);
  }
  .mx-datepicker input:hover {
    border-color: var(--border-color-softer);
  }
  .mx-datepicker input:focus {
    border-color: var(--border-color-active);
    background-color: var(--background-color-base);
  }
  .mx-datepicker-error input {
    border-color: var(--color-danger);
  }
}
</style>
