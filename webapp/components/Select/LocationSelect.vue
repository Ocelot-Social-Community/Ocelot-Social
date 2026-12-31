<template>
  <div>
    <label v-if="showLabel" class="ds-input-label">
      {{ $t('settings.data.labelCity') }}
    </label>
    <ocelot-select
      ref="select"
      id="city"
      v-model="currentValue"
      :options="cities"
      icon="map-marker"
      :icon-right="null"
      :prefill-on-open="true"
      :keep-search-visible="true"
      :placeholder="placeholder !== null ? placeholder : $t('settings.data.cityPlaceholder')"
      :disabled="disabled"
      @input.native="handleCityInput"
    >
      <template
        v-if="((locationName !== '' && canBeCleared) || loadingGeo) && !disabled"
        #icon-right
      >
        <os-button
          data-test="clear-location-button"
          variant="primary"
          appearance="ghost"
          size="sm"
          circle
          :loading="loadingGeo"
          :aria-label="$t('actions.clear')"
          @click.stop="clearLocationName"
        >
          <template #icon><os-icon :icon="icons.close" /></template>
        </os-button>
      </template>
    </ocelot-select>
    <!-- Only a picked suggestion becomes the field's value: typed text alone is never saved, so
         say so once the user has left the field with some. Not on a disabled field: it takes no
         place at all then (e.g. an online event). -->
    <os-validation-hint
      v-if="!disabled && unpickedText && !selectOpen"
      variant="danger"
      :label="$t('common.validations.locationNotPicked')"
    />
  </div>
</template>

<script>
import { OsButton, OsIcon, OsValidationHint } from '@ocelot-social/ui'
import OcelotSelect from '~/components/OcelotSelect/OcelotSelect.vue'
import { iconRegistry } from '~/utils/iconRegistry'
import { queryLocations } from '~/graphql/location'
import { backendErrorCode } from '~/plugins/backend-error'

export default {
  name: 'LocationSelect',
  components: { OsButton, OsIcon, OsValidationHint, OcelotSelect },
  props: {
    value: {
      type: [String, Object],
      required: true,
    },
    canBeCleared: {
      type: Boolean,
      required: false,
      default: true,
    },
    types: {
      type: String,
      required: false,
      default: 'region,place,country',
    },
    placeholder: {
      type: String,
      required: false,
      default: null,
    },
    showLabel: {
      type: Boolean,
      required: false,
      default: true,
    },
    disabled: {
      type: Boolean,
      required: false,
      default: false,
    },
  },
  async created() {
    this.icons = iconRegistry
    this._cityQueryId = 0
    this._proximityPromise = null
    await this.resolveLocalizedLocation()
  },
  mounted() {
    this.$watch(
      () => this.$refs.select && this.$refs.select.isOpen,
      (isOpen) => {
        this.selectOpen = !!isOpen
        if (isOpen) this.onSelectOpen()
      },
    )
  },
  beforeDestroy() {
    clearTimeout(this.debounceTimeout)
  },
  data() {
    return {
      currentValue: this.value,
      loadingGeo: false,
      debounceTimeout: null,
      cities: [],
      // What was last typed into the search, picked or not, and whether the dropdown is open.
      typedText: '',
      selectOpen: false,
    }
  },
  computed: {
    locationName() {
      return typeof this.value === 'object' ? this.value.value : this.value
    },
    // Text typed but no place picked: the field has no value, whatever it shows.
    unpickedText() {
      return this.locationName ? '' : this.typedText
    },
    currentLocale() {
      return this.$store && this.$store.state.i18n && this.$store.state.i18n.locale
    },
    userProximity() {
      const loc =
        this.$store &&
        this.$store.state.auth &&
        this.$store.state.auth.user &&
        this.$store.state.auth.user.location
      if (loc && loc.lng != null && loc.lat != null) {
        return `${loc.lng},${loc.lat}`
      }
      return null
    },
  },
  watch: {
    // Tells the form, which only ever receives a picked place: a field that holds unpicked text
    // is not empty to the user, and explains itself (see the hint in the template).
    unpickedText(text, previous) {
      if (!!text !== !!previous) this.$emit('unpicked', !!text)
    },
    currentValue() {
      if (this.currentValue !== this.value) {
        this.$emit('input', this.currentValue)
      }
    },
    value(newVal, oldVal) {
      // Distinguishes a genuinely external value change (e.g. loaded from DB
      // on the settings page) from the round-trip echo of the user's own
      // typing: #city's v-model="currentValue" already emits 'input' on
      // every keystroke, which the parent reflects straight back down as
      // this same value prop. Without this check, resolveLocalizedLocation()
      // below would fire an un-debounced geocode request on every keystroke
      // too, racing (and sometimes overwriting) the input's own debounced
      // search in handleCityInput().
      const isExternalChange = newVal !== this.currentValue
      if (isExternalChange) {
        this.currentValue = newVal
      }
      if (!isExternalChange) return
      // A place taken away from outside (a form putting the saved, empty one back) leaves no typed
      // text behind: it would be taken for text nobody picked a place for.
      if (!newVal) {
        this.typedText = ''
        this.$refs.select?.resetSearch()
      }
      // Only re-resolve when the incoming value is a plain string. An object
      // means the user already selected a result from the dropdown — no
      // re-query needed.
      if (typeof newVal === 'object') return
      const oldName = typeof oldVal === 'object' ? oldVal.value : oldVal
      if (newVal && newVal !== oldName) {
        this.resolveLocalizedLocation()
      }
    },
    currentLocale() {
      this.resolveLocalizedLocation()
    },
  },
  methods: {
    handleCityInput(event) {
      const value = event.target ? event.target.value.trim() : ''
      this.typedText = value
      clearTimeout(this.debounceTimeout)
      if (value.length < 3) {
        this.cities = []
        return
      }
      this.debounceTimeout = setTimeout(() => this.requestGeoData(value), 500)
    },
    processLocationsResult(places) {
      if (!places.length) {
        return []
      }
      const result = []
      places.forEach((place) => {
        result.push({
          label: place.place_name,
          value: place.place_name,
          id: place.id,
          lat: place.lat,
          lng: place.lng,
        })
      })

      return result
    },
    getProximityFromBrowser() {
      return new Promise((resolve) => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
          resolve(null)
          return
        }
        let resolved = false
        const fallbackTimer = setTimeout(() => {
          if (!resolved) {
            resolved = true
            resolve(null)
          }
        }, 3000)
        const done = (value) => {
          if (!resolved) {
            resolved = true
            clearTimeout(fallbackTimer)
            resolve(value)
          }
        }
        navigator.geolocation.getCurrentPosition(
          (pos) => done(`${pos.coords.longitude},${pos.coords.latitude}`),
          () => done(null),
          { timeout: 3000, maximumAge: 300000 },
        )
      })
    },
    async requestGeoData(value) {
      if (value === '') {
        this.cities = []
        return
      }

      const reqId = ++this._cityQueryId

      try {
        this.loadingGeo = true

        const lang = this.$i18n.locale()
        if (!this.userProximity && !this._proximityPromise) {
          this._proximityPromise = this.getProximityFromBrowser()
        }
        const proximity = this.userProximity || (await this._proximityPromise)

        const {
          data: { queryLocations: result },
        } = await this.$apollo.query({
          query: queryLocations(),
          variables: { place: value, lang, types: this.types, proximity },
          fetchPolicy: 'network-only',
        })

        if (reqId !== this._cityQueryId) return

        this.cities = this.processLocationsResult(result)
        this.loadingGeo = false

        return this.cities.find((city) => city.value === value)
      } catch (error) {
        if (reqId === this._cityQueryId) {
          // Not the backend's words: they speak of a saved place put back (#11468).
          if (backendErrorCode(error) === 'LOCATION_SERVICE_UNREACHABLE') {
            this.$toast.error(this.$t('location.lookupUnreachable'))
          } else {
            this.$toastBackendError(error)
          }
        }
      } finally {
        if (reqId === this._cityQueryId) this.loadingGeo = false
      }
    },
    async resolveLocalizedLocation() {
      if (!this.locationName) return
      // Already a fully resolved selection (has real coordinates) — nothing
      // to look up. Re-geocoding here would strip lat/lng back down to a
      // bare string even on success, since the geocoder result never carries
      // over an id/coordinate pair matching an already-saved location.
      if (
        typeof this.value === 'object' &&
        this.value !== null &&
        typeof this.value.lat === 'number' &&
        typeof this.value.lng === 'number'
      ) {
        return
      }
      const result = await this.requestGeoData(this.locationName)
      this.$nextTick(() => {
        this.currentValue = result || (this.cities.length ? this.cities[0] : this.locationName)
      })
    },
    onSelectOpen() {
      if (this.locationName && !this.cities.some((c) => c.value === this.locationName)) {
        this.requestGeoData(this.locationName)
      }
    },
    clearLocationName() {
      this.currentValue = ''
      this.typedText = ''
      this.$refs.select.resetSearch()
    },
  },
}
</script>

<style scoped>
::v-deep .ocelot-select-icon-right {
  right: 4px;
}

/* The hint belongs to the field above it, like every other field's: no form-item gap between. */
.ds-form-item:has(+ .os-validation-hint) {
  margin-bottom: 0;
}
</style>
