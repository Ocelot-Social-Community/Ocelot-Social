<!-- Example Reference: https://codesandbox.io/s/v-mapbox-with-nuxt-lbrt6?file=/pages/index.vue -->
<template>
  <div class="map-page">
    <client-only v-if="!isEmpty($env.MAPBOX_TOKEN) && !mapboxBlocked">
      <!-- No WebGL, no map: a word instead. mapbox-gl's own "Failed to initialize WebGL" was an
           unhandled rejection that ended the rendering of the page. -->
      <os-empty-state
        v-if="!mapDrawable"
        src="/img/empty/alert.svg"
        :message="$t('map.unavailable')"
      />
      <mgl-map
        v-else
        :mapbox-gl="drawableMapboxgl"
        :access-token="mapOptions.accessToken"
        :map-style.sync="mapOptions.style"
        :center="mapOptions.center"
        :zoom="mapOptions.zoom"
        :max-zoom="mapOptions.maxZoom"
        :cross-source-collisions="false"
        :fail-if-major-performance-caveat="false"
        :preserve-drawing-buffer="true"
        :hash="false"
        :min-pitch="0"
        :max-pitch="60"
        :locale="mapboxLocale"
        @load="onMapLoad"
      >
        <MglScaleControl />
        <div class="map-legend" :class="{ 'map-legend--open': legendOpen }">
          <button
            class="map-legend-toggle"
            :aria-expanded="String(legendOpen)"
            aria-controls="map-legend-content"
            @click="legendOpen = !legendOpen"
          >
            {{ $t('map.legend.title') }}
            <span class="map-legend-arrow" aria-hidden="true">{{ legendOpen ? '▼' : '▲' }}</span>
          </button>
          <div
            id="map-legend-content"
            :class="{ 'map-legend-content--hidden': isMobile && !legendOpen }"
            class="map-legend-content"
            role="region"
            :aria-label="$t('map.legend.title')"
          >
            <div
              v-for="type in legendTypes"
              :key="type.id"
              class="map-legend-item"
              data-test="marker-type-item"
            >
              <span :style="{ color: type.color }">
                <os-icon
                  :icon="icons.mapPinFilled"
                  size="xl"
                  :aria-label="$t('map.legend.' + type.id)"
                />
              </span>
              {{ $t('map.legend.' + type.id) }}
              <button
                type="button"
                class="map-legend-visibility-toggle"
                :aria-pressed="String(!isMarkerTypeHidden(type.id))"
                :aria-label="markerTypeToggleLabel(type.id)"
                v-os-tooltip="{ content: markerTypeToggleLabel(type.id), placement: 'top' }"
                @click="toggleMarkerTypeVisibility(type.id)"
              >
                <os-icon
                  :icon="isMarkerTypeHidden(type.id) ? icons.eyeSlash : icons.eye"
                  size="md"
                />
              </button>
              <button
                v-if="type.id === 'event'"
                type="button"
                class="map-legend-past-events-toggle"
                :aria-pressed="String(showPastEvents)"
                :aria-label="pastEventsToggleLabel"
                v-os-tooltip="{ content: pastEventsToggleLabel, placement: 'top' }"
                @click="toggleShowPastEvents"
              >
                <os-icon :icon="showPastEvents ? icons.clockSlash : icons.clock" size="md" />
              </button>
            </div>
          </div>
        </div>
      </mgl-map>
    </client-only>
    <os-empty-state
      v-else-if="mapboxBlocked"
      class="map-blocked-notice"
      src="/img/empty/alert.svg"
      :message="mapboxBlockedMessage"
    />
    <os-empty-state v-else src="/img/empty/alert.svg" :message="$t('map.alertMessage')" />
  </div>
</template>

<!-- eslint-disable vue/no-reserved-component-names -->
<script>
import Vue from 'vue'
import { isEmpty } from 'lodash'
import mapboxgl from 'mapbox-gl'
import { mapboxLocale } from '~/utils/mapboxLocale'
import MapboxGeocoder from '@mapbox/mapbox-gl-geocoder'
import '@mapbox/mapbox-gl-geocoder/dist/mapbox-gl-geocoder.css'
import { mapGetters } from 'vuex'
import { OsEmptyState, OsIcon, tooltipsFromTitles } from '@ocelot-social/ui'
import { setMapboxLocale } from '@ocelot-social/ui/ocelot'
import { iconRegistry } from '~/utils/iconRegistry'
import { isEventPast } from '~/utils/eventDate'
import { isDarkTheme, onThemeChange } from '~/utils/theme'
import { MAP_STYLES, defaultMapStyleUrl, mapStyleLabel } from '~/constants/mapStyles'
import { profileUserQuery } from '~/graphql/User'
import { mapQuery } from '~/graphql/MapQuery'
import { queryLocations } from '~/graphql/location'
import { backendErrorCode } from '~/plugins/backend-error'
import mapboxBlocked from '~/mixins/mapboxBlocked'
import mobile from '~/mixins/mobile'
import UserAvatarPopover from '~/components/UserAvatar/UserAvatarPopover'
import GroupAvatarPopover from '~/components/GroupAvatar/GroupAvatarPopover'
import MapEventPopover from '~/components/Map/MapEventPopover'

const maxMobileWidth = 639 // on this width and smaller the mapbox 'MapboxGeocoder' search gets bigger

// Same value as --opacity-soft in root-tokens.css, used only if that custom
// property can't be read yet (e.g. before the stylesheet is applied).
const PAST_EVENT_OPACITY_FALLBACK = 0.7

// Same cursor (glyph, hotspot, fallback) as OsLocationMap's own pick-location
// tool (its PICKER_CURSOR) — shown while the "place a new event here" pin
// tool below is armed, for visual consistency with the event form's map.
const EVENT_PIN_TOOL_CURSOR_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="33" viewBox="0 0 20 33">' +
  '<path d="M19.25,10.4a13.0663,13.0663,0,0,1-1.4607,5.2235,41.5281,41.5281,0,0,1-3.2459,5.5483c-1.1829,1.7369-2.3662,3.2784-3.2541,4.3859-.4438.5536-.8135.9984-1.0721,1.3046-.0844.1-.157.1852-.2164.2545-.06-.07-.1325-.1564-.2173-.2578-.2587-.3088-.6284-.7571-1.0723-1.3147-.8879-1.1154-2.0714-2.6664-3.2543-4.41a42.2677,42.2677,0,0,1-3.2463-5.5535A12.978,12.978,0,0,1,.75,10.4,9.4659,9.4659,0,0,1,10,.75,9.4659,9.4659,0,0,1,19.25,10.4Z" fill="black" stroke="white" stroke-width="1.5"/>' +
  '<path d="M13.55,10A3.55,3.55,0,1,1,10,6.45,3.5484,3.5484,0,0,1,13.55,10Z" fill="#fff"/>' +
  '</svg>'
const EVENT_PIN_TOOL_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(EVENT_PIN_TOOL_CURSOR_SVG)}") 10 30, crosshair`

// Number of popover cards mounted (and their queries fired) immediately when
// a stacked popup opens — enough to fill the visible list plus a little
// slack. The rest are mounted lazily as they scroll into view (see
// showPopup()/getLazyPopupObserver()), so clicking a large cluster doesn't
// synchronously create dozens of Vue instances and fire as many GraphQL
// queries at once.
const INITIAL_POPUP_BATCH_SIZE = 8

// How far past the scroll container's own visible edge a placeholder card
// still counts as "about to be scrolled into view" (see
// getLazyPopupObserver()) — gives its query a head start so the card is
// (ideally) already loaded by the time it's actually scrolled to, instead of
// popping in with its own loading spinner right as it appears.
const LAZY_POPUP_LOOKAHEAD = '200px 0px'

// How far into the popup list updatePopupScrollMask() fades the real
// content to transparent at whichever edge still has more to scroll to —
// same technique (and size) as InfiniteScrollList.vue's own member/
// follower lists use for the same purpose.
const POPUP_SCROLL_FADE_SIZE = '56px'

export default {
  name: 'Map',
  mixins: [mapboxBlocked, mobile(maxMobileWidth)],
  components: {
    OsEmptyState,
    OsIcon,
  },
  head() {
    return {
      title: this.$t('map.pageTitle'),
    }
  },
  data() {
    mapboxgl.accessToken = this.$env.MAPBOX_TOKEN
    // Read once at page load, deliberately NOT reactive to later route
    // changes (e.g. toggling "show past events" also touches $route.query,
    // and v-mapbox's `center` watcher calls map.setCenter() on ANY new
    // array reference — a reactive computed here would re-snap the map to
    // this point on every unrelated query-param change, fighting the user's
    // own panning/zooming).
    const query = this.$route?.query || {}
    const lat = parseFloat(query.lat)
    const lng = parseFloat(query.lng)
    const initialCoordinates = Number.isFinite(lat) && Number.isFinite(lng) ? [lng, lat] : null
    // Deep-linked from a specific event's "view on map" — opens that
    // event's popup once its marker is on the map (see
    // openInitialEventPopup()), same one-time/non-reactive reasoning as
    // initialCoordinates above.
    const initialEventId = typeof query.eventId === 'string' ? query.eventId : null
    // Same idea, from a group's own "view on map" (see openInitialGroupPopup()).
    const initialGroupId = typeof query.groupId === 'string' ? query.groupId : null
    // Same idea, from a user's own "view on map" (see openInitialUserPopup()).
    // Matches against BOTH the 'user' and 'theUser' marker types (see
    // buildMarkersGeoJSON()) — this page can't know in advance which one the
    // linked id will turn out to be, since that depends on whether it's the
    // current user's own id.
    const initialUserId = typeof query.userId === 'string' ? query.userId : null
    return {
      // Whether this browser can draw the map at all (WebGL). Asked on the client only — the
      // server draws no map — and once: a browser does not gain or lose WebGL while on the page.
      mapDrawable: typeof window === 'undefined' || mapboxgl.supported(),
      isEmpty,
      mapboxgl,
      legendOpen: false,
      activeStyle: null,
      dark: typeof window !== 'undefined' && isDarkTheme(),
      initialCoordinates,
      initialEventId,
      initialGroupId,
      initialUserId,
      // ids from markers.types.id that the user hid via the legend's eye
      // toggle. Purely a local display preference (not deep-linked).
      hiddenMarkerTypes: [],
      defaultCenter: [10.452764, 51.165707], // center of Germany: https://www.gpskoordinaten.de/karte/land/DE
      currentUserLocation: null,
      currentUserCoordinates: null,
      users: null,
      groups: null,
      posts: null,
      markers: {
        types: [
          {
            id: 'theUser',
            color: 'var(--color-map-marker-current-user)',
            icon: {
              id: 'marker-orange',
              mapName: 'mapbox-marker-icon-20px-orange.png',
            },
          },
          {
            id: 'user',
            color: 'var(--color-map-marker-user)',
            icon: {
              id: 'marker-green',
              mapName: 'mapbox-marker-icon-20px-green.png',
            },
          },
          {
            id: 'group',
            color: 'var(--color-map-marker-group)',
            icon: {
              id: 'marker-red',
              mapName: 'mapbox-marker-icon-20px-red.png',
            },
          },
          {
            id: 'event',
            color: 'var(--color-map-marker-event)',
            icon: {
              id: 'marker-purple',
              mapName: 'mapbox-marker-icon-20px-purple.png',
            },
          },
        ],
        isImagesLoaded: false,
        geoJSON: [],
        isGeoJSON: false,
        isSourceAndLayerAdded: false,
        isFlyToCenter: false,
        popup: null,
      },
    }
  },
  created() {
    this.icons = iconRegistry
    // Vue instances mounted into the currently-open popup's DOM (see
    // showPopup()) — a plain (non-reactive) instance property, same pattern
    // as this.geocoder below, not data(): Vue 2 would otherwise walk these
    // component instances trying to make them reactive. Destroyed on the
    // next popup open/close instead of leaking (stale Apollo subscriptions,
    // event listeners) on every marker click.
    this.popupComponentInstances = []
    // Shared IntersectionObserver watching the not-yet-mounted placeholders
    // of the currently-open popup (see getLazyPopupObserver()), and the
    // feature properties behind each of those placeholders, keyed by
    // element since the observer callback only gets the element back. Both
    // torn down/recreated per popup open in destroyPopupComponents().
    this.popupIntersectionObserver = null
    this.lazyPopupCardProperties = null
    // Whether the currently-open popup's own CSS makes it scrollable (see
    // showPopup()/updatePopupScrollMask()) — an event-only popup isn't.
    this.popupHasScrollableContent = false
    // The feature(s)/lngLat behind the currently-open popup (see
    // showPopup()), and — separately — the ones behind a popup that got
    // auto-closed because its marker type was just hidden via the legend,
    // so toggling that type visible again can reopen the same popup (see
    // the hiddenMarkerTypes watcher below). Plain instance properties, not
    // data(): same reactivity-avoidance reasoning as
    // popupComponentInstances above.
    this.openPopup = null
    this.autoClosedPopup = null
    // Pending "show the hover popup" timer (see the 'mouseenter' handler on
    // the markers layer in onMapLoad) — plain instance property, cleared in
    // beforeDestroy() below.
    this.hoverPopupTimer = null
    // Pending "stop showing this popup's scrollbar again" timer (see
    // markPopupScrolling()) — cleared in beforeDestroy() below.
    this.popupScrollTimer = null
    // The style the map is built with (v-mapbox reads mapStyle once, at its mount); onMapLoad
    // compares it with the style wanted by then.
    this.initialMapStyle = this.mapOptions.style
    // The map tools' tooltips (see onMapLoad) — removed in beforeDestroy() below.
    this.controlTooltips = null
    // The style switcher's toggle and menu, relabelled in another language (relabelMapTools).
    this.styleSwitcherToggle = null
    this.styleSwitcherPopover = null
  },
  async mounted() {
    this.offThemeChange = onThemeChange(() => {
      this.dark = isDarkTheme()
    })
    this.updateMapPosition()
    window.addEventListener('resize', this.updateMapPosition)

    this.currentUserLocation = await this.getUserLocation(this.currentUser.id)
    this.currentUserCoordinates = this.currentUserLocation
      ? this.getCoordinates(this.currentUserLocation)
      : null
    this.addMarkersOnCheckPrepared()
  },
  beforeDestroy() {
    if (this.offThemeChange) this.offThemeChange()
    window.removeEventListener('resize', this.updateMapPosition)
    if (this.geocoderCollapseHandler) {
      window.removeEventListener('resize', this.geocoderCollapseHandler)
    }
    clearTimeout(this.hoverPopupTimer)
    clearTimeout(this.popupScrollTimer)
    if (this.controlTooltips) this.controlTooltips.destroy()
    // A still-open popup's mounted components (UserAvatarPopover etc.) each
    // run their own Apollo query — leaving on a route change without this
    // would leak that subscription instead of $destroy()ing it.
    this.markers.popup?.remove()
    this.destroyPopupComponents()
  },
  computed: {
    // mapbox-gl for v-mapbox, with a Map that gives up quietly without WebGL. `supported()` asks a
    // test canvas of its own; the map's canvas can still fail (GPU limits, a lost context). v-mapbox
    // builds the map in a promise without a catch, so thrown on, the failure would be an unhandled
    // rejection the page never learns of. Instead the word replaces the map, and v-mapbox waits for
    // a "load" that never comes — its component goes with the map. Anything else still throws.
    drawableMapboxgl() {
      const page = this
      function GuardedMap(options) {
        try {
          return new mapboxgl.Map(options)
        } catch (error) {
          if (!(error instanceof Error) || !/webgl/i.test(error.message)) throw error
          page.mapDrawable = false
          return { on() {} }
        }
      }
      return Object.create(mapboxgl, { Map: { value: GuardedMap } })
    },
    mapboxLocale() {
      return mapboxLocale(this.$t)
    },
    pastEventsToggleLabel() {
      return this.showPastEvents
        ? this.$t('map.legend.hidePastEvents')
        : this.$t('map.legend.showPastEvents')
    },
    ...mapGetters({
      currentUser: 'auth/user',
    }),
    groupsEnabled() {
      return this.$policy.get('groupsEnabled') === true
    },
    // The legend explains the markers on the map; with groups switched off there are none.
    legendTypes() {
      return this.markers.types.filter((type) => type.id !== 'group' || this.groupsEnabled)
    },
    isPreparedForMarkers() {
      return (
        !this.markers.isGeoJSON &&
        this.markers.isImagesLoaded &&
        this.currentUser &&
        this.users &&
        this.groups &&
        this.posts
      )
    },
    // Mapbox's icon-opacity paint property needs a resolved number, not a
    // live var() reference, hence getComputedStyle() instead of just passing
    // "var(--opacity-soft)" straight through — mirrors how LocationPickerMap
    // resolves --color-map-marker-event for the pin color.
    pastEventOpacity() {
      if (typeof window === 'undefined') return PAST_EVENT_OPACITY_FALLBACK
      const value = getComputedStyle(document.documentElement)
        .getPropertyValue('--opacity-soft')
        .trim()
      const parsed = parseFloat(value)
      return Number.isFinite(parsed) ? parsed : PAST_EVENT_OPACITY_FALLBACK
    },
    availableStyles() {
      return Object.fromEntries(
        MAP_STYLES.map(({ id, url }) => [id, { url, title: mapStyleLabel(this.$t, id) }]),
      )
    },
    // A page opens on the brand's default style for its theme (vanilla: outdoors in both); a style the user picked always wins.
    defaultStyleUrl() {
      return defaultMapStyleUrl(this.dark)
    },
    mapOptions() {
      return {
        // accessToken: this.$env.MAPBOX_TOKEN, // is set already above
        style: this.activeStyle || this.defaultStyleUrl,
        center: this.mapCenter,
        zoom: this.mapZoom,
        maxZoom: 22,
        // projection: 'globe', // the package is probably to old, because of Vue2: https://docs.mapbox.com/mapbox-gl-js/example/globe/
      }
    },
    mapCenter() {
      return this.initialCoordinates || this.currentUserCoordinates || this.defaultCenter
    },
    mapZoom() {
      if (this.initialCoordinates) return 15
      return this.currentUserCoordinates ? 10 : 4
    },
    // Driven by the route (not local data) so toggling it is a real
    // navigation — reliably reactive for the apollo `variables()` watcher,
    // bookmarkable/shareable, and consistent with the deep-link query params
    // above. Auto-enabled when deep-linking from a past event.
    showPastEvents() {
      return this.$route?.query?.showPastEvents === '1'
    },
  },
  watch: {
    dark() {
      this.followThemeStyle()
    },
    // The notice replaces the map (template) — late, when the check of the Mapbox host fails only after
    // the map and the markers are up. v-mapbox then removes the Mapbox map with its component, so the
    // page must let go of it: a later apollo result would otherwise ask the removed map for its source.
    mapboxBlocked(blocked) {
      if (!blocked) return
      clearTimeout(this.hoverPopupTimer)
      clearTimeout(this.popupScrollTimer)
      this.markers.popup?.remove()
      this.destroyPopupComponents()
      if (this.geocoderCollapseHandler) {
        window.removeEventListener('resize', this.geocoderCollapseHandler)
        this.geocoderCollapseHandler = null
      }
      // Mapbox takes the tools' container away as a whole, which their observer does not see.
      if (this.controlTooltips) {
        this.controlTooltips.destroy()
        this.controlTooltips = null
      }
      this.map = null
      this.markers.isSourceAndLayerAdded = false
      this.markers.isImagesLoaded = false
      this.markers.isGeoJSON = false
    },
    // Another language: the open map's tools follow (mapbox-gl reads its locale only once).
    mapboxLocale(locale) {
      this.relabelMapTools(locale)
    },
    isPreparedForMarkers(newValue) {
      if (newValue) {
        this.addMarkersOnCheckPrepared()
      }
    },
    // Hiding a marker type only affects the mapbox layer's own filter
    // (applyMarkerTypeFilter) — it doesn't touch an already-open popup,
    // since that's a separate DOM overlay, not part of the layer's render
    // state. So: close it explicitly if it's showing a feature of the
    // type that just got hidden (remembering it first), and reopen it if
    // that type — and every other type among its features — becomes
    // visible again.
    hiddenMarkerTypes(newHidden, oldHidden) {
      this.applyMarkerTypeFilter()
      const newlyHidden = newHidden.filter((id) => !oldHidden.includes(id))
      const newlyShown = oldHidden.filter((id) => !newHidden.includes(id))

      if (
        this.openPopup &&
        newlyHidden.some((typeId) =>
          this.openPopup.features.some((f) => f.properties.type === typeId),
        )
      ) {
        this.autoClosedPopup = this.openPopup
        // Also set directly (not just left to the popup's own 'close'
        // event, which does the same thing) — remove() fires it
        // synchronously on a real mapbox-gl Popup, but not on a bare test
        // mock, and this state shouldn't depend on that either way.
        this.openPopup = null
        this.markers.popup.remove()
        return
      }

      if (
        this.autoClosedPopup &&
        newlyShown.some((typeId) =>
          this.autoClosedPopup.features.some((f) => f.properties.type === typeId),
        ) &&
        this.autoClosedPopup.features.every(
          (f) => !this.isMarkerTypeHidden(f.properties.type) && this.findCurrentFeature(f),
        )
      ) {
        const { lngLat } = this.autoClosedPopup
        // Re-resolve the actual current feature objects, not the stale
        // ones from before whatever else changed while it was closed —
        // same reasoning as syncPopupWithCurrentData()'s own reopening.
        const features = this.autoClosedPopup.features.map((f) => this.findCurrentFeature(f))
        this.autoClosedPopup = null
        this.showPopup(features, lngLat)
      }
    },
  },
  methods: {
    markerTypeToggleLabel(typeId) {
      const type = this.$t(`map.legend.${typeId}`)
      return this.isMarkerTypeHidden(typeId)
        ? this.$t('map.legend.showType', { type })
        : this.$t('map.legend.hideType', { type })
    },
    isMarkerTypeHidden(typeId) {
      return this.hiddenMarkerTypes.includes(typeId)
    },
    // Shared by the hiddenMarkerTypes watcher above and
    // syncPopupWithCurrentData() below — both close-and-remember /
    // reopen-when-it-comes-back an auto-closed popup, and both need to
    // check the SAME two things before reopening it (the feature still
    // exists in the current data, and its marker type isn't hidden), not
    // just the one each watcher is itself responsible for.
    findCurrentFeature(feature) {
      return this.markers.geoJSON.find(
        (f) =>
          f.properties.type === feature.properties.type &&
          f.properties.id === feature.properties.id,
      )
    },
    toggleMarkerTypeVisibility(typeId) {
      this.hiddenMarkerTypes = this.isMarkerTypeHidden(typeId)
        ? this.hiddenMarkerTypes.filter((id) => id !== typeId)
        : [...this.hiddenMarkerTypes, typeId]
    },
    // Hides marker types purely via the layer's own filter — hidden
    // features are then simply not "rendered features", so hover/click
    // popups (queryRenderedFeatures) automatically skip them too.
    applyMarkerTypeFilter() {
      if (!this.map || !this.markers.isSourceAndLayerAdded) return
      const visibleTypes = this.markers.types
        .map((type) => type.id)
        .filter((id) => !this.isMarkerTypeHidden(id))
      this.map.setFilter('markers', ['in', ['get', 'type'], ['literal', visibleTypes]])
    },
    toggleShowPastEvents() {
      const query = { ...this.$route.query }
      if (this.showPastEvents) {
        delete query.showPastEvents
      } else {
        query.showPastEvents = '1'
      }
      this.$router.replace({ path: '/map', query })
    },
    relabelMapTools(locale) {
      if (!this.map) return
      setMapboxLocale(this.map, locale)
      const label = (element, text) => {
        element.title = text
        element.setAttribute('aria-label', text)
      }
      if (this.eventPinToolToggle) {
        label(this.eventPinToolToggle, this.$t('map.createEvent.pickLocation'))
      }
      if (this.geocoder) {
        this.geocoder.setPlaceholder(this.$t('map.controls.search'))
      }
      if (this.styleSwitcherToggle) {
        const styleLabel = this.$t('map.styles.title')
        label(this.styleSwitcherToggle, styleLabel)
        this.styleSwitcherPopover.setAttribute('aria-label', styleLabel)
        this.styleSwitcherPopover.querySelectorAll('.map-style-popover-btn').forEach((btn) => {
          btn.textContent = this.availableStyles[btn.dataset.style].title
        })
      }
    },
    addGeocoder() {
      this.geocoder = new MapboxGeocoder({
        accessToken: this.$env.MAPBOX_TOKEN,
        mapboxgl: this.mapboxgl,
        marker: false,
        collapsed: this.geocoderCollapsed,
        placeholder: this.$t('map.controls.search'),
      })
      this.map.addControl(this.geocoder, 'top-right')
      // Ensure geocoder stays at the top of the control group
      const container = this.geocoder.container
      const parent = container.parentNode
      if (parent && parent.firstChild !== container) {
        parent.insertBefore(container, parent.firstChild)
      }
    },
    // Reverse-geocodes the clicked point (same endpoint/types LocationPickerMap's
    // own onPinChange uses) so the create-event page opens with a resolved
    // address ready to submit, not just bare coordinates that would only
    // resolve later inside the form. Shows a busy cursor for that brief
    // request instead of navigating immediately — see the pin tool's own
    // comment in onMapLoad for why.
    async placeEventAtCoordinates({ lat, lng }) {
      this.map.getCanvas().style.cursor = 'wait'
      if (this.eventPinToolToggle) {
        this.eventPinToolToggle.title = this.$t('map.createEvent.resolvingLocation')
        this.eventPinToolToggle.setAttribute(
          'aria-label',
          this.$t('map.createEvent.resolvingLocation'),
        )
      }
      const query = { lat, lng }
      try {
        const {
          data: { queryLocations: results },
        } = await this.$apollo.query({
          query: queryLocations(),
          variables: {
            place: `${lng},${lat}`,
            lang: this.$i18n.locale(),
            types: 'address,poi,place',
          },
          fetchPolicy: 'network-only',
        })
        const match = results && results[0]
        if (match) {
          query.locationName = match.place_name
          if (match.id) query.locationId = match.id
        }
      } catch (error) {
        // Only a pin looked up, nothing saved: the backend's text speaks of a saved place put
        // back (#11468), so the lookup gets its own words.
        if (backendErrorCode(error) === 'LOCATION_SERVICE_UNREACHABLE') {
          this.$toast.error(this.$t('location.lookupUnreachable'))
        } else {
          this.$toastBackendError(error)
        }
      } finally {
        // The map can be gone by now (the Mapbox notice replaced it while the lookup ran).
        if (this.map) this.map.getCanvas().style.cursor = ''
        if (this.eventPinToolToggle) {
          const label = this.$t('map.createEvent.pickLocation')
          this.eventPinToolToggle.title = label
          this.eventPinToolToggle.setAttribute('aria-label', label)
        }
      }
      this.$router.push({ path: '/post/create/event', query })
    },
    updateMapPosition() {
      const navbar = document.getElementById('navbar')
      const footer = document.getElementById('footer')
      const el = this.$el
      if (navbar) {
        el.style.top = navbar.offsetHeight + 'px'
      }
      if (footer && window.getComputedStyle(footer).display !== 'none') {
        el.style.bottom = footer.offsetHeight + 'px'
      } else {
        el.style.bottom = '0px'
      }
    },
    onMapLoad({ map }) {
      this.map = map

      // set the default atmosphere style
      // this.map.setFog({}) // the package is probably to old, because of Vue2: https://docs.mapbox.com/mapbox-gl-js/example/globe/

      this.map.on('style.load', (value) => {
        // Triggered when `setStyle` is called.
        this.markers.isImagesLoaded = false
        this.markers.isSourceAndLayerAdded = false
        // Without this, addMarkersOnCheckPrepared() below would skip rebuilding
        // markers.geoJSON — isPreparedForMarkers requires !isGeoJSON, which
        // stays permanently true after the very first successful build — and
        // re-add the layer with whatever (possibly stale) data it last held.
        this.markers.isGeoJSON = false
        this.loadMarkersIconsAndAddMarkers()
      })

      // The theme (or a pick) changed while the map was still loading: v-mapbox's watcher called
      // setStyle before there was a loaded map, so the change is lost. Bring the map to the style
      // wanted now; style.load above rebuilds the markers.
      if (this.mapOptions.style !== this.initialMapStyle) {
        this.map.setStyle(this.mapOptions.style)
      }

      // add search field for locations
      this.geocoderCollapsed = window.innerWidth <= 810
      this.addGeocoder()
      this.geocoderCollapseHandler = () => {
        const shouldCollapse = window.innerWidth <= 810
        if (shouldCollapse !== this.geocoderCollapsed) {
          this.geocoderCollapsed = shouldCollapse
          this.map.removeControl(this.geocoder)
          this.addGeocoder()
        }
      }
      window.addEventListener('resize', this.geocoderCollapseHandler)

      // add "place a new event here" pin tool — directly below the search
      // field (added just above) and above zoom/fullscreen/geolocate (added
      // further below), matching the order requested for this control group.
      // Starts disarmed; same click-to-arm-then-click-the-map pattern as
      // OsLocationMap's own pick-location tool (see its buildLocationPicker()),
      // including the same pin glyph, for visual consistency with the event
      // form's own map.
      let isPlacingEvent = false
      const pinToolLabel = this.$t('map.createEvent.pickLocation')
      const pinTool = {
        onAdd: () => {
          const container = document.createElement('div')
          container.className = 'mapboxgl-ctrl map-event-pin-tool'
          const toggle = document.createElement('button')
          toggle.type = 'button'
          toggle.className = 'map-event-pin-tool-toggle'
          toggle.title = pinToolLabel
          toggle.setAttribute('aria-label', pinToolLabel)
          toggle.setAttribute('aria-pressed', 'false')
          toggle.innerHTML =
            '<svg viewBox="0 0 20 30.5" width="16" height="24" aria-hidden="true">' +
            '<path d="M19.25,10.4a13.0663,13.0663,0,0,1-1.4607,5.2235,41.5281,41.5281,0,0,1-3.2459,5.5483c-1.1829,1.7369-2.3662,3.2784-3.2541,4.3859-.4438.5536-.8135.9984-1.0721,1.3046-.0844.1-.157.1852-.2164.2545-.06-.07-.1325-.1564-.2173-.2578-.2587-.3088-.6284-.7571-1.0723-1.3147-.8879-1.1154-2.0714-2.6664-3.2543-4.41a42.2677,42.2677,0,0,1-3.2463-5.5535A12.978,12.978,0,0,1,.75,10.4,9.4659,9.4659,0,0,1,10,.75,9.4659,9.4659,0,0,1,19.25,10.4Z" fill="currentColor"/>' +
            '<path d="M13.55,10A3.55,3.55,0,1,1,10,6.45,3.5484,3.5484,0,0,1,13.55,10Z" style="fill: var(--background-color-base)"/>' +
            '</svg>'
          toggle.addEventListener('click', (e) => {
            e.stopPropagation()
            isPlacingEvent = !isPlacingEvent
            toggle.classList.toggle('map-event-pin-tool-toggle--active', isPlacingEvent)
            toggle.setAttribute('aria-pressed', String(isPlacingEvent))
            this.map.getCanvas().style.cursor = isPlacingEvent ? EVENT_PIN_TOOL_CURSOR : ''
          })
          container.appendChild(toggle)
          this.eventPinToolToggle = toggle
          return container
        },
        onRemove: () => {},
      }
      this.map.addControl(pinTool, 'top-right')

      this.map.on('click', (e) => {
        if (!isPlacingEvent) return
        // A click that lands on an existing marker should still open its
        // popup (see the 'markers' layer's own click handler below), not
        // place a new event on top of it — leave the tool armed and let
        // that handler take over. getLayer() guards queryRenderedFeatures,
        // which throws if asked about a layer that's briefly gone
        // mid-style-switch.
        if (this.map.getLayer('markers') && this.getFeaturesAtPoint(e.point).length > 0) {
          return
        }
        isPlacingEvent = false
        if (this.eventPinToolToggle) {
          this.eventPinToolToggle.classList.remove('map-event-pin-tool-toggle--active')
          this.eventPinToolToggle.setAttribute('aria-pressed', 'false')
        }
        this.placeEventAtCoordinates(e.lngLat)
      })

      // Zoom/fullscreen/geolocate added imperatively (not as declarative
      // <Mgl*Control> children) so their order in the top-right stack is
      // deterministic relative to the geocoder/pin-tool (above) and the
      // style switcher (below) — mapbox-gl stacks same-corner controls in
      // add order, and the three declarative components used to mount
      // independently of (and sometimes after) this method, making the
      // final order a race. This now matches OsLocationMap's own control
      // order (zoom → fullscreen → geolocate → style switcher).
      this.map.addControl(new mapboxgl.NavigationControl(), 'top-right')
      this.map.addControl(new mapboxgl.FullscreenControl(), 'top-right')
      this.map.addControl(new mapboxgl.GeolocateControl(), 'top-right')

      // add style switcher control
      let closePopoverHandler = null
      const styleSwitcher = {
        onAdd: () => {
          const container = document.createElement('div')
          container.className = 'mapboxgl-ctrl map-style-switcher'

          // Icon button (layers icon as SVG)
          const styleLabel = this.$t('map.styles.title') || 'Map style'
          const toggle = document.createElement('button')
          toggle.type = 'button'
          toggle.className = 'map-style-switcher-toggle'
          toggle.title = styleLabel
          toggle.setAttribute('aria-label', styleLabel)
          this.styleSwitcherToggle = toggle
          toggle.setAttribute('aria-expanded', 'false')
          toggle.innerHTML =
            '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">' +
            '<path d="M11.99 18.54l-7.37-5.73L3 14.07l9 7 9-7-1.63-1.27-7.38 5.74zM12 16l7.36-5.73L21 9l-9-7-9 7 1.63 1.27L12 16z"/>' +
            '</svg>'
          toggle.addEventListener('click', (e) => {
            e.stopPropagation()
            const isOpen = popover.classList.toggle('map-style-popover--open')
            toggle.setAttribute('aria-expanded', String(isOpen))
          })
          container.appendChild(toggle)

          // Popover with style options
          const popover = document.createElement('div')
          popover.className = 'map-style-popover'
          popover.setAttribute('role', 'listbox')
          popover.setAttribute('aria-label', styleLabel)
          this.styleSwitcherPopover = popover

          Object.entries(this.availableStyles).forEach(([key, style]) => {
            const btn = document.createElement('button')
            btn.type = 'button'
            btn.textContent = style.title
            btn.dataset.style = key
            btn.className = 'map-style-popover-btn'
            btn.setAttribute('role', 'option')
            btn.dataset.url = style.url
            btn.addEventListener('click', (e) => {
              e.stopPropagation()
              this.setStyle(style.url)
              popover.classList.remove('map-style-popover--open')
              toggle.setAttribute('aria-expanded', 'false')
            })
            popover.appendChild(btn)
          })
          container.appendChild(popover)
          this.stylePopover = popover
          this.markActiveStyle(this.mapOptions.style)

          // Close popover when clicking elsewhere on the map
          closePopoverHandler = () => {
            popover.classList.remove('map-style-popover--open')
            toggle.setAttribute('aria-expanded', 'false')
          }
          this.map.getContainer().addEventListener('click', closePopoverHandler)

          return container
        },
        // The map Mapbox hands in, not this.map: the page lets go of that one when the Mapbox notice
        // replaces the map, i.e. before v-mapbox removes it and this runs.
        onRemove: (map) => {
          if (closePopoverHandler) {
            map.getContainer().removeEventListener('click', closePopoverHandler)
            closePopoverHandler = null
          }
        },
      }
      // Added last (see the NavigationControl/FullscreenControl/
      // GeolocateControl comment above) so it lands at the bottom of the
      // top-right stack.
      this.map.addControl(styleSwitcher, 'top-right')

      // The tools' `title`s, mapbox-gl's own included, as tooltips like everywhere else in the
      // app — to the left, since the tools stand at the right edge. The search field has none: it
      // says what it is by its placeholder.
      this.controlTooltips = tooltipsFromTitles(
        this.map.getContainer().querySelector('.mapboxgl-control-container'),
        { placement: 'left' },
      )
      // A language changed while the map loaded found no map to relabel (relabelMapTools): the
      // tools follow now.
      this.relabelMapTools(this.mapboxLocale)

      // create a popup, but don't add it to the map yet
      this.markers.popup = new mapboxgl.Popup({
        closeButton: false,
        closeOnClick: true,
        maxWidth: '320px',
      })
      // Fires on clicking elsewhere on the map (closeOnClick above) or
      // Escape — not just our own explicit .remove() calls in showPopup()
      // — so this is the one place that reliably catches every way the
      // popup can close.
      this.markers.popup.on('close', () => {
        this.destroyPopupComponents()
        this.openPopup = null
      })

      // Desktop: show popup on hover, after the same 500ms delay as the
      // rest of the network's name/avatar popovers (UserAvatarHelper's own
      // hoverDelay default) — opening immediately, on every incidental
      // pass over the map, was popping up popups constantly and blocking
      // the view of the map and its pins underneath.
      this.map.on('mouseenter', 'markers', (e) => {
        const features = this.getFeaturesAtPoint(e.point)
        if (features.length === 0) return
        this.map.getCanvas().style.cursor = 'pointer'
        clearTimeout(this.hoverPopupTimer)
        this.hoverPopupTimer = setTimeout(() => {
          this.showPopup(features, e.lngLat)
        }, 500)
      })

      this.map.on('mouseleave', 'markers', () => {
        clearTimeout(this.hoverPopupTimer)
        this.map.getCanvas().style.cursor = isPlacingEvent ? EVENT_PIN_TOOL_CURSOR : ''
      })

      // Mobile: show popup on click/tap
      this.map.on('click', 'markers', (e) => {
        const features = this.getFeaturesAtPoint(e.point)
        if (features.length > 0) {
          // A desktop mouse can also fire this — clicking a marker within
          // the mouseenter hover delay above would otherwise leave that
          // delayed showPopup() still pending, re-running (and
          // re-mounting/re-querying) it a second time once its 500ms is up.
          clearTimeout(this.hoverPopupTimer)
          this.showPopup(features, e.lngLat)
          e.originalEvent.stopPropagation()
        }
      })

      this.loadMarkersIconsAndAddMarkers()
    },
    // Show popup for given features at coordinates. Also used to open the
    // popup programmatically for a deep-linked event (see
    // openInitialEventPopup()), not just on hover/click.
    //
    // Content is the same real, self-contained popover components used
    // elsewhere on the network for a name/avatar (UserAvatarPopover,
    // GroupAvatarPopover — each normally opens on hover over a name/avatar
    // there; here the marker click is that trigger instead) and a
    // PostTeaser-styled one for events (MapEventPopover, built for this,
    // since there's no existing compact single-post preview to reuse).
    // Each is a real, independently-mounted Vue instance (own Apollo query),
    // not the plain hand-built DOM the popup used before.
    showPopup(features, lngLat) {
      if (this.markers.popup.isOpen()) {
        this.markers.popup.remove()
      }
      this.destroyPopupComponents()
      // Fresh map for this popup's own not-yet-mounted placeholders (see
      // the lazy-mount branch below) — destroyPopupComponents() above just
      // cleared out the previous popup's.
      this.lazyPopupCardProperties = new Map()
      // Only user/group stacks actually get overflow-y: auto (see the CSS
      // further down) — an event-only popup stays overflow: visible so its
      // ribbon can poke out past the card's own edge. A mask-image clips
      // to the element's own box regardless of the overflow property, so
      // updatePopupScrollMask() has to skip it there, or that ribbon would
      // get cut off again despite overflow: visible.
      this.popupHasScrollableContent = features.some((f) =>
        ['user', 'theUser', 'group'].includes(f.properties.type),
      )
      // A new popup is opening (whether from a real hover/click, or the
      // hiddenMarkerTypes watcher reopening one it auto-closed) — any
      // still-pending "reopen once visible again" state is no longer
      // relevant to it.
      this.autoClosedPopup = null

      this.map.getCanvas().style.cursor = 'pointer'

      const coordinates = features[0].geometry.coordinates.slice()

      // Ensure popup appears over the correct copy when map is zoomed out
      while (Math.abs(lngLat.lng - coordinates[0]) > 180) {
        coordinates[0] += lngLat.lng > coordinates[0] ? 360 : -360
      }

      const container = document.createElement('div')
      container.className = 'map-popup-container'
      container.addEventListener('scroll', () => {
        // Native scrollbars are easy to miss, so this fades the
        // container's own content to transparent near whichever edge
        // still has more to scroll to instead — see
        // updatePopupScrollMask() for why a mask-image on the real
        // content, not a coloured overlay element.
        this.updatePopupScrollMask(container)
        this.markPopupScrolling(container)
      })

      // Old browsers without IntersectionObserver just get every card
      // mounted immediately, same as before this — a slower popup beats a
      // broken (never-loading) one.
      const supportsLazyLoading = typeof window !== 'undefined' && 'IntersectionObserver' in window

      features.forEach((feature, index) => {
        if (index > 0) {
          const separator = document.createElement('hr')
          separator.className = 'map-popup-separator'
          container.appendChild(separator)
        }
        // Vue's $mount(el) *replaces* el in the DOM rather than rendering
        // into it — this div (and any class on it) never survives past
        // mountPopupComponent() below, so styling only needs to target the
        // mounted popover's own root, a direct child of .map-popup-container
        // (see the CSS for it further down).
        const mountEl = document.createElement('div')
        container.appendChild(mountEl)
        if (index < INITIAL_POPUP_BATCH_SIZE || !supportsLazyLoading) {
          const instance = this.mountPopupComponent(feature.properties, mountEl)
          if (instance) this.popupComponentInstances.push(instance)
        } else {
          // Left as an empty placeholder for now — mounted (and its query
          // fired) only once it scrolls near the visible list, see
          // getLazyPopupObserver().
          this.lazyPopupCardProperties.set(mountEl, feature.properties)
          this.getLazyPopupObserver(container).observe(mountEl)
        }
      })

      this.markers.popup.setLngLat(coordinates).setDOMContent(container).addTo(this.map)
      this.openPopup = { features, lngLat }
      // Only measurable once addTo() above has actually attached container
      // to the document — scrollHeight/clientHeight on a still-detached
      // element are just 0, which would (wrongly) read as "nothing to
      // scroll" regardless of how many cards are in it.
      this.updatePopupScrollMask(container)
    },
    // mask-image (not a coloured overlay element) fades the popup's own
    // real content to transparent at whichever edge still have more to
    // scroll to — same technique InfiniteScrollList.vue's member/follower
    // lists use and for the same reason: alpha-masking the real content
    // always looks right regardless of what's behind it (a photo, a
    // coloured badge, whatever), and there's no separate overlay element
    // whose edges could ever drift from the container's real ones.
    // Called on every 'scroll' (see the listener in showPopup()) and once
    // more whenever a lazily-mounted card changes the container's
    // scrollHeight (see getLazyPopupObserver()).
    updatePopupScrollMask(container) {
      // Only the user/group case actually scrolls (overflow-y: auto) —
      // the event case stays overflow: visible so its ribbon can poke out
      // past the card's own edge, and a mask-image would clip that
      // regardless of overflow: visible (masking is a paint-time clip to
      // the element's own box, not a layout-level one). See the comment
      // where this flag is set in showPopup().
      if (!this.popupHasScrollableContent) {
        container.style.maskImage = ''
        container.style.webkitMaskImage = ''
        return
      }
      const canScrollUp = container.scrollTop > 0
      // 1px tolerance for sub-pixel scroll position rounding.
      const canScrollDown =
        container.scrollTop + container.clientHeight < container.scrollHeight - 1
      const top = canScrollUp ? POPUP_SCROLL_FADE_SIZE : '0px'
      const bottom = canScrollDown ? POPUP_SCROLL_FADE_SIZE : '0px'
      const mask = `linear-gradient(to bottom, transparent, black ${top}, black calc(100% - ${bottom}), transparent)`
      container.style.maskImage = mask
      container.style.webkitMaskImage = mask
    },
    // Reveals the container's scrollbar (see its .is-scrolling CSS) for as
    // long as it's actually being scrolled, then hides it again — same
    // 800ms-after-the-last-scroll-event debounce InfiniteScrollList.vue's
    // own onScroll() uses for its member/follower lists.
    markPopupScrolling(container) {
      container.classList.add('is-scrolling')
      clearTimeout(this.popupScrollTimer)
      this.popupScrollTimer = setTimeout(() => {
        container.classList.remove('is-scrolling')
      }, 800)
    },
    // Lazily created per popup — its root has to be that popup's own scroll
    // container (.map-popup-container), which only exists once showPopup()
    // builds it — and torn down again in destroyPopupComponents(). Mounts a
    // placeholder's real popover component (and fires its query) once it
    // scrolls within LAZY_POPUP_LOOKAHEAD of the container's visible area,
    // instead of every card beyond the initial batch mounting (and
    // querying) all at once when the popup opens.
    getLazyPopupObserver(scrollContainer) {
      if (!this.popupIntersectionObserver) {
        this.popupIntersectionObserver = new IntersectionObserver(
          (entries) => {
            entries.forEach((entry) => {
              if (!entry.isIntersecting) return
              this.popupIntersectionObserver.unobserve(entry.target)
              const properties = this.lazyPopupCardProperties.get(entry.target)
              this.lazyPopupCardProperties.delete(entry.target)
              const instance = this.mountPopupComponent(properties, entry.target)
              if (instance) this.popupComponentInstances.push(instance)
              // A newly-mounted card changes scrollHeight — e.g. it can be
              // what makes the list scrollable in the first place, or what
              // finally exhausts it.
              this.updatePopupScrollMask(scrollContainer)
            })
          },
          { root: scrollContainer, rootMargin: LAZY_POPUP_LOOKAHEAD },
        )
      }
      return this.popupIntersectionObserver
    },
    // Mounts the right popover component for one marker's properties into
    // mountEl, imperatively (parent: this gives it access to $apollo/$store/
    // $t exactly like a normally-declared child would have) since these are
    // built as native mapbox-gl DOM controls/popups, not part of the
    // template's own component tree.
    mountPopupComponent(properties, mountEl) {
      const { type, id, slug } = properties
      if (type === 'user' || type === 'theUser') {
        const instance = new Vue({
          parent: this,
          ...UserAvatarPopover,
          // userLink makes the whole card itself a nuxt-link (see UserAvatarPopover's
          // canNavigate) — the marker click is the only entry point on the map (unlike
          // elsewhere in the network, where hovering a name/avatar is already its own
          // link), so the whole card navigates, on both desktop and mobile.
          propsData: {
            userId: id,
            userLink: { path: `/profile/${encodeURIComponent(id)}/${encodeURIComponent(slug)}` },
          },
        })
        instance.$mount(mountEl)
        return instance
      }
      if (type === 'group') {
        const instance = new Vue({
          parent: this,
          ...GroupAvatarPopover,
          propsData: {
            groupId: id,
            groupLink: { path: `/groups/${encodeURIComponent(id)}/${encodeURIComponent(slug)}` },
          },
        })
        instance.$mount(mountEl)
        return instance
      }
      if (type === 'event') {
        const instance = new Vue({
          parent: this,
          ...MapEventPopover,
          propsData: { postId: id },
        })
        instance.$mount(mountEl)
        return instance
      }
      return null
    },
    destroyPopupComponents() {
      this.popupComponentInstances.forEach((instance) => instance.$destroy())
      this.popupComponentInstances = []
      // Any placeholders still waiting to scroll into view (see
      // getLazyPopupObserver()) are gone along with the popup itself —
      // disconnect() stops watching all of them at once and lets the next
      // showPopup() create a fresh observer for its own container.
      if (this.popupIntersectionObserver) {
        this.popupIntersectionObserver.disconnect()
        this.popupIntersectionObserver = null
      }
      this.lazyPopupCardProperties = null
    },
    // Query all features at the clicked/hovered point
    getFeaturesAtPoint(point) {
      return this.map.queryRenderedFeatures(point, { layers: ['markers'] })
    },
    language(map) {
      // example in mapbox-gl-language: https://github.com/mapbox/mapbox-gl-language/blob/master/index.js
      map.getStyle().layers.forEach(function (thisLayer) {
        if (thisLayer.id.indexOf('-label') > 0) {
          // seems to use user language. specific language would be `name_de`, but is not compatible with all maps
          // variant sets all 'text-field' layers to languages of their countries
          map.setLayoutProperty(thisLayer.id, 'text-field', ['get', 'name'])
        }
      })
    },
    // The theme changed: new default tiles, unless the user picked a style himself.
    // mapOptions.style changes with it and v-mapbox's watcher calls map.setStyle — once; a second
    // call of our own would race it. style.load (onMapLoad) re-adds the markers.
    followThemeStyle() {
      if (this.map && !this.activeStyle) {
        this.markActiveStyle(this.defaultStyleUrl)
      }
    },
    // The switcher marks the style the map shows — on a pick and on a theme switch alike.
    markActiveStyle(url) {
      if (!this.stylePopover) return
      this.stylePopover.querySelectorAll('.map-style-popover-btn').forEach((btn) => {
        const active = btn.dataset.url === url
        btn.classList.toggle('map-style-popover-btn--active', active)
        btn.setAttribute('aria-selected', String(active))
      })
    },
    // Sets the style the map shows: mapOptions.style follows activeStyle, v-mapbox's watcher
    // does the map.setStyle.
    setStyle(url) {
      this.activeStyle = url
      this.markActiveStyle(url)
    },
    loadMarkersIconsAndAddMarkers() {
      Promise.all(
        this.markers.types.map(
          (marker) =>
            new Promise((resolve, reject) => {
              // our images have to be in the 'static/img/*' folder otherwise they are not reachable via URL
              this.map.loadImage(
                'img/mapbox/marker-icons/' + marker.icon.mapName,
                (error, image) => {
                  if (error) throw error
                  // The map is gone (the Mapbox notice replaced it while the images loaded).
                  if (!this.map) return resolve()
                  // Two runs can overlap (the first load and the one after a style change in the
                  // meantime); the second finds the image there and leaves it.
                  if (!this.map.hasImage(marker.icon.id)) this.map.addImage(marker.icon.id, image)
                  resolve()
                },
              )
            }),
        ),
      ).then(() => {
        if (!this.map) return
        this.markers.isImagesLoaded = true
        this.language(this.map)
        this.addMarkersOnCheckPrepared()
      })
    },
    // Pure function of users/groups/posts/currentUser — reused for the
    // initial build and to refresh an already-added source (e.g. after the
    // "show past events" filter changes and new posts arrive).
    buildMarkersGeoJSON() {
      const geoJSON = []
      // add markers for "users"
      this.users.forEach((user) => {
        if (user.id !== this.currentUser.id && this.hasCoordinates(user.location)) {
          geoJSON.push({
            type: 'Feature',
            properties: {
              type: 'user',
              iconName: 'marker-green',
              iconRotate: 0.0,
              id: user.id,
              slug: user.slug,
              name: user.name,
              locationName: user.location.name,
              description: user.about ? user.about : undefined,
            },
            geometry: {
              type: 'Point',
              coordinates: this.getCoordinates(user.location),
            },
          })
        }
      })
      // add marker for "currentUser"
      if (this.currentUserCoordinates) {
        geoJSON.push({
          type: 'Feature',
          properties: {
            type: 'theUser',
            iconName: 'marker-orange',
            iconRotate: 45.0,
            id: this.currentUser.id,
            slug: this.currentUser.slug,
            name: this.currentUser.name,
            locationName: this.currentUserLocation.name,
            description: this.currentUser.about ? this.currentUser.about : undefined,
          },
          geometry: {
            type: 'Point',
            coordinates: this.currentUserCoordinates,
          },
        })
      }
      // add markers for "groups"
      this.groups.forEach((group) => {
        if (!this.hasCoordinates(group.location)) {
          return
        }
        geoJSON.push({
          type: 'Feature',
          properties: {
            type: 'group',
            iconName: 'marker-red',
            iconRotate: 0.0,
            id: group.id,
            slug: group.slug,
            name: group.name,
            locationName: group.location.name,
            description: group.about ? group.about : undefined,
          },
          geometry: {
            type: 'Point',
            coordinates: this.getCoordinates(group.location),
          },
        })
      })
      // add markers for "posts", post type "Event" with location coordinates
      this.posts.forEach((post) => {
        // hasLocation (the query filter) only guarantees the Post-[:IS_IN]->Location
        // relationship exists, not that that Location node itself got lat/lng —
        // see hasCoordinates() above.
        const pinLocation = this.eventPinLocation(post)
        if (!this.hasCoordinates(pinLocation)) {
          return
        }
        geoJSON.push({
          type: 'Feature',
          properties: {
            type: 'event',
            iconName: 'marker-purple',
            iconRotate: 0.0,
            id: post.id,
            slug: post.slug,
            name: post.title,
            locationName: pinLocation.name,
            description: this.$filters.removeHtml(post.content),
            // Mirrors the backend's own "past" definition (filterEventDates in
            // posts.ts): an event still counts as current while EITHER its
            // start or its end is in the future — i.e. it's only "past" once
            // both have elapsed. A still-running event must not render pale.
            isPast: this.isEventPast(post),
          },
          geometry: {
            type: 'Point',
            coordinates: this.getCoordinates(pinLocation),
          },
        })
      })

      // Nudge markers of different types sharing the same coordinates
      const coordGroups = {}
      geoJSON.forEach((feature) => {
        const key = feature.geometry.coordinates.join(',')
        if (!coordGroups[key]) coordGroups[key] = []
        coordGroups[key].push(feature)
      })
      const lngOffset = 0.0002 // small longitude offset (~15m at mid-latitudes)
      Object.values(coordGroups).forEach((group) => {
        // Deduplicate by type — only offset distinct types
        const uniqueTypes = [...new Set(group.map((f) => f.properties.type))]
        if (uniqueTypes.length <= 1) return
        const totalWidth = (uniqueTypes.length - 1) * lngOffset
        uniqueTypes.forEach((type, index) => {
          const offset = -totalWidth / 2 + index * lngOffset
          group
            .filter((f) => f.properties.type === type)
            .forEach((feature) => {
              feature.geometry.coordinates = [
                feature.geometry.coordinates[0] + offset,
                feature.geometry.coordinates[1],
              ]
            })
        })
      })

      return geoJSON
    },
    addMarkersOnCheckPrepared() {
      if (this.isPreparedForMarkers) {
        this.markers.geoJSON = this.buildMarkersGeoJSON()
        this.markers.isGeoJSON = true
      }

      // add source and layer
      if (!this.markers.isSourceAndLayerAdded && this.markers.isGeoJSON && this.map) {
        this.map.addSource('markers', {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: this.markers.geoJSON,
          },
        })
        this.map.addLayer({
          id: 'markers',
          type: 'symbol',
          source: 'markers',
          layout: {
            'icon-image': ['get', 'iconName'], // get the "icon-image" from the source's "iconName" property
            'icon-allow-overlap': true,
            'icon-size': 1.0,
            'icon-rotate': ['get', 'iconRotate'], // get the "icon-rotate" from the source's "iconRotate" property
            // 'text-field': ['get', 'name'], // get the "text-field" from the source's "name" property
            // 'text-font': ['Open Sans Semibold', 'Arial Unicode MS Bold'],
            // 'text-offset': [0, 0],
            // 'text-anchor': 'top',
            // 'text-allow-overlap': true,
          },
          paint: {
            // Past events (only fetched at all when "show past events" is
            // on) render paler than everything else.
            'icon-opacity': [
              'case',
              ['boolean', ['get', 'isPast'], false],
              this.pastEventOpacity,
              1,
            ],
          },
        })

        this.markers.isSourceAndLayerAdded = true
        // Re-applies any already-toggled hidden types — needed after a style
        // switch too, since that re-adds the layer without a filter.
        this.applyMarkerTypeFilter()
      }

      // fly to center if never done
      if (!this.markers.isFlyToCenter && this.markers.isSourceAndLayerAdded) {
        this.mapFlyToCenter()
        this.markers.isFlyToCenter = true
        this.openInitialEventPopup()
        this.openInitialGroupPopup()
        this.openInitialUserPopup()
      }
    },
    // Opens the popup for the event/group/user a "view on map" deep-link
    // pointed at, so arriving here immediately shows the same info instead
    // of just an unlabeled pin among possibly many others. The popup
    // positions itself from its own lngLat, so it doesn't need to wait for
    // the flyTo above to finish animating.
    openInitialEventPopup() {
      this.openInitialTypedPopup('event', this.initialEventId, () => {
        this.initialEventId = null
      })
    },
    openInitialGroupPopup() {
      this.openInitialTypedPopup('group', this.initialGroupId, () => {
        this.initialGroupId = null
      })
    },
    openInitialUserPopup() {
      this.openInitialTypedPopup(['user', 'theUser'], this.initialUserId, () => {
        this.initialUserId = null
      })
    },
    // types: either one marker type, or (see openInitialUserPopup above) an
    // array of the possible ones for an id that could match more than one.
    openInitialTypedPopup(types, id, clearId) {
      if (!id) return
      const typeMatches = Array.isArray(types) ? (t) => types.includes(t) : (t) => t === types
      const feature = this.markers.geoJSON.find(
        (f) => typeMatches(f.properties.type) && f.properties.id === id,
      )
      // Left set (not cleared) when the feature isn't found yet — the
      // deep-linked event/group may still be missing from an early cache
      // response and only arrive with a later network one, which retries
      // this via refreshMarkersData() below.
      if (!feature) return
      const [lng, lat] = feature.geometry.coordinates
      this.showPopup([feature], { lng, lat })
      clearId()
    },
    // Called when users/groups/posts change after the initial load (e.g. the
    // "show past events" filter re-triggered the apollo query, or a cache
    // response was followed by a network one) — updates the already-added
    // source in place instead of re-adding it.
    refreshMarkersData() {
      this.markers.geoJSON = this.buildMarkersGeoJSON()
      const source = this.map.getSource('markers')
      if (!source) {
        // The source can momentarily be gone mid-style-switch: mapbox-gl
        // clears every source/layer synchronously on setStyle(), before the
        // new style's own 'style.load' handler (above) has rebuilt them —
        // isSourceAndLayerAdded can still read stale-true in that window,
        // which is what routes an apollo update into this method at all.
        // Route through the same rebuild path style.load uses instead of
        // crashing on a missing source.
        this.markers.isSourceAndLayerAdded = false
        this.markers.isImagesLoaded = false
        this.markers.isGeoJSON = false
        this.loadMarkersIconsAndAddMarkers()
        return
      }
      source.setData({
        type: 'FeatureCollection',
        features: this.markers.geoJSON,
      })
      this.openInitialEventPopup()
      this.openInitialGroupPopup()
      this.openInitialUserPopup()
      this.syncPopupWithCurrentData()
    },
    // Toggling "show past events" re-runs the apollo query with a
    // different eventStart_gte filter — a past event's own feature can be
    // entirely absent from the new data, not just filtered out client-side
    // like hiddenMarkerTypes above. Same close-and-remember /
    // reopen-when-it-comes-back behavior as the hiddenMarkerTypes watcher,
    // but driven by whether the open (or previously auto-closed) popup's
    // feature(s) still exist in the freshly rebuilt geoJSON at all.
    syncPopupWithCurrentData() {
      if (
        this.openPopup &&
        !this.openPopup.features.every((feature) => this.findCurrentFeature(feature))
      ) {
        this.autoClosedPopup = this.openPopup
        this.openPopup = null
        this.markers.popup.remove()
        return
      }

      if (
        this.autoClosedPopup &&
        this.autoClosedPopup.features.every(
          (feature) =>
            this.findCurrentFeature(feature) && !this.isMarkerTypeHidden(feature.properties.type),
        )
      ) {
        const { lngLat } = this.autoClosedPopup
        // Re-resolve the actual current feature objects, not the stale
        // ones from before the refresh.
        const features = this.autoClosedPopup.features.map((feature) =>
          this.findCurrentFeature(feature),
        )
        this.autoClosedPopup = null
        this.showPopup(features, lngLat)
      }
    },
    mapFlyToCenter() {
      if (this.map) {
        // example: https://docs.mapbox.com/mapbox-gl-js/example/center-on-feature/
        this.map.flyTo({
          center: this.mapCenter,
          zoom: this.mapZoom,
        })
      }
    },
    getCoordinates(location) {
      return [location.lng, location.lat]
    },
    // A location relationship (Post-[:IS_IN]->Location, same for users/
    // groups) only guarantees the node exists, not that it has numeric
    // lat/lng — e.g. a region-level or otherwise-incompletely-geocoded one
    // doesn't. Pushing [null, null] into the GeoJSON breaks mapbox-gl's
    // rendering of every marker, not just this one, so anything without real
    // coordinates must be skipped before getCoordinates() is called on it.
    hasCoordinates(location) {
      return !!location && typeof location.lat === 'number' && typeof location.lng === 'number'
    },
    // Prefers the post's own precise pin (Post.lat/lng — the exact point
    // picked on the map) over eventLocation's coordinates (the shared
    // Location node's own point, e.g. a building's registered entrance,
    // reused across every other post/user/group at that same address).
    // Falls back to eventLocation only for events saved before Post gained
    // its own lat/lng.
    eventPinLocation(post) {
      if (this.hasCoordinates(post)) {
        return { lat: post.lat, lng: post.lng, name: post.eventLocation?.name }
      }
      return post.eventLocation
    },
    isEventPast,
    async getUserLocation(id) {
      try {
        const {
          data: { User: users },
        } = await this.$apollo.query({
          query: profileUserQuery(this.$i18n),
          variables: {
            id,
            followedByCount: 0,
            followingCount: 0,
          },
        })
        return users && users[0] && users[0].location ? users[0].location : null
      } catch (err) {
        this.$toastBackendError(err)
        return null
      }
    },
  },
  apollo: {
    mapData: {
      query() {
        return mapQuery(this.$i18n)
      },
      variables() {
        return {
          userFilter: { hasLocation: true },
          groupHasLocation: true,
          withGroups: this.groupsEnabled,
          postFilter: {
            postType_in: ['Event'],
            ...(this.showPastEvents ? {} : { eventStart_gte: new Date() }),
            hasLocation: true,
            skipPinnedFilter: true,
          },
        }
      },
      update({ User, Group, Post }) {
        this.users = User
        // No groups asked for while they are switched off — an empty list, so the markers
        // still get drawn (they wait for all three lists).
        this.groups = Group ?? []
        this.posts = Post
        // No map to draw on: the notice stands in for it.
        if (this.mapboxBlocked) return
        if (this.markers.isSourceAndLayerAdded) {
          this.refreshMarkersData()
        } else {
          this.addMarkersOnCheckPrepared()
        }
      },
      fetchPolicy: 'cache-and-network',
    },
  },
}
</script>
<!-- eslint-enable vue/no-reserved-component-names -->

<style>
/*  description: https: //github.com/geospoc/v-mapbox/tree/v1.11.2/docs */
/*    code example: https: //codesandbox.io/embed/v-mapbox-map-demo-k1l1n?autoresize=1&fontsize=14&hidenavigation=1&theme=dark */
@import 'mapbox-gl/dist/mapbox-gl.css';
@import 'v-mapbox/dist/v-mapbox.css';

/* The notice that stands in for the map when the browser blocks Mapbox: centred on the page, with a
   line length that stays readable on a wide screen. */
.map-blocked-notice {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
}

.map-blocked-notice .os-empty-state__message {
  display: inline-block;
  max-width: 28em;
}

.map-page {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  z-index: 1;
  font-family: var(--font-family-text);
  font-size: var(--font-size-base);
}

.mgl-map-wrapper {
  flex: 1;
  min-height: 0;
}

.mgl-map-wrapper {
  overflow: hidden;
}

.mapboxgl-ctrl-attrib.mapboxgl-compact {
  display: flex;
  align-items: center;
  min-height: 24px;
  padding: 0;
}

.mapboxgl-ctrl-attrib-button {
  position: static;
}

.mapboxgl-popup {
  /* Mapbox gives .mapboxgl-popup no z-index of its own (position: absolute
     only), while the control corners (.mapboxgl-ctrl-top-right etc.) sit at
     z-index: 2 and our own style switcher at z-index: 3 — positioned
     siblings with an explicit z-index always paint above ones without one,
     regardless of DOM order, so the popup was rendering behind both. */
  z-index: 4;
}

.mapboxgl-popup-content {
  max-height: 40vh;
  overflow: hidden;
  padding: 10px;
  border-radius: var(--border-radius-x-large);
}

/* The event popover renders its own edge-to-edge hero image (PostTeaser
   style) — it needs to reach this container's own rounded corners, so its
   ambient 10px padding has to get out of the way.
   overflow is switched to visible (like PostTeaser's own .os-card) instead
   of hidden: the image clips itself (see .image-wrapper in
   MapEventPopover.vue), same split PostTeaser uses between its card
   (visible) and its hero-image wrapper (hidden) — that's what lets the
   ribbon's folded-corner triangle poke out past the image's edge instead
   of being clipped away by this container.
   It also gets a taller budget than the plain 40vh other popover types
   use: its fixed-height image plus PostTeaser-matching padding around the
   avatar/title/location/date content need more room than a compact
   user/group card does. */
.mapboxgl-popup-content:has(.map-event-popover) {
  padding: 0;
  overflow: visible;
  max-height: 80vh;
}

/* Plain block flow, NOT a flex column: when several markers share a popup,
   their popovers stack here with a separator between each. A flex column
   with a max-height distributes the height deficit by *shrinking* the
   items — a shrunk card whose own content (or a scoped min-height) won't
   fit then overflows and overlaps the next card, and the avatar inside can
   collapse to a sliver. Block children just stack at their natural height
   and the container scrolls (see the overflow-y override for the
   user/group case below). */
.map-popup-container {
  max-height: calc(40vh - 20px);
  overflow: hidden;
  /* Hidden by default, revealed only while actively scrolling
     (.is-scrolling, toggled in showPopup()'s own 'scroll' listener) —
     same technique and values as InfiniteScrollList.vue's own member/
     follower lists, kept consistent with those rather than the plain
     native scrollbar this used to fall back to. */
  scrollbar-width: none;
}

.map-popup-container.is-scrolling {
  scrollbar-width: thin;
  scrollbar-color: var(--scrollbar-thumb-color) transparent;
}

.map-popup-container::-webkit-scrollbar {
  width: 0;
}

.map-popup-container::-webkit-scrollbar-track {
  background: transparent;
}

.map-popup-container::-webkit-scrollbar-thumb {
  background: transparent;
  border-radius: 3px;
}

.map-popup-container.is-scrolling::-webkit-scrollbar {
  width: 6px;
}

.map-popup-container.is-scrolling::-webkit-scrollbar-thumb {
  background: var(--scrollbar-thumb-color);
}

/* 16px horizontal inset matches the cards' own padding (UserAvatarPopover/
   GroupAvatarPopover both use 16px) — the popup's own ambient padding is
   removed for that stacked case (see the :has() rule below) so the
   scrollbar can reach the popup's true right edge instead of sitting 10px
   short of it, and the separator needs its own inset to still visually
   align with the now edge-to-edge cards' content instead of spanning
   truly edge-to-edge itself.
   width: auto overrides the global `hr { width: 100% }` reset
   (assets/css/main.css) — with that 100%, the 16px side margins added on
   top of an already-100%-wide box push it 16px past the container's true
   right edge, and .map-popup-container's own overflow-x: hidden then
   silently clips that away — so the separator looked flush right with a
   gap only on the left, instead of the intended even inset on both
   sides. */
.map-popup-separator {
  width: auto;
  margin: 8px 16px;
}

/* GroupAvatarPopover's own scoped min-height: 260px is a single-card hint
   that leaves dead space between short cards when they're stacked.
   !important because the map's own unscoped popup CSS and the component's
   scoped rule otherwise tie on specificity. Vue's $mount() replaces the
   mounting div with the component's own root, so the mounted popover ends
   up a direct child of .map-popup-container — that's the selector to
   target, not a wrapper (there isn't one). Scoped this way so the
   standalone hover popover elsewhere in the app is untouched. */
.map-popup-container > .group-avatar-popover {
  min-height: 0 !important;
}

/* No "open profile"/"open group" button on the map — mountPopupComponent passes
   userLink/groupLink, so the whole card is itself a nuxt-link (see UserAvatarPopover/
   GroupAvatarPopover's canNavigate) and already shows the native pointer cursor; this rule is
   just a safety net in case a future change ever renders the card as a plain, non-link div here. */
.map-popup-container > .user-avatar-popover,
.map-popup-container > .group-avatar-popover {
  cursor: pointer;
}

.mapboxgl-popup-content:has(.map-event-popover) .map-popup-container {
  max-height: 80vh;
  overflow: visible;
}

/* User and group popovers render their full real component
   (UserAvatarPopover / GroupAvatarPopover) — the plain 40vh cap can still
   clip a short/mobile viewport (see the taller override in the mobile
   media query further down), so this gives them a bit more headroom than
   that here too, and lets them scroll rather than lose content if they
   still don't fit. 65vh rather than the mobile-only 80vh — on a normal
   desktop viewport, a stack of several cards filling 80% of the window
   height looked oversized for what's usually just a couple of short
   cards.
   padding: 0, same reasoning as the event popover above — both card
   components already carry their own 16px padding, so the ambient one here
   would double up. More importantly, it also lets the scrollbar (from the
   overflow-y: auto below, when several markers stack) sit flush against
   the popup's true right edge instead of 10px short of it. */
.mapboxgl-popup-content:has(.user-avatar-popover),
.mapboxgl-popup-content:has(.group-avatar-popover) {
  padding: 0;
  max-height: 65vh;
}

.mapboxgl-popup-content:has(.user-avatar-popover) .map-popup-container,
.mapboxgl-popup-content:has(.group-avatar-popover) .map-popup-container {
  max-height: 65vh;
  overflow-y: auto;
  /* Explicit, not left to the CSS Overflow spec's own coercion (pairing
     overflow-y: auto with an inherited/earlier overflow-x: visible — e.g.
     from the event rule below — would otherwise compute overflow-x to
     auto too), which was letting the list drag-scroll sideways by however
     far its widest bit of content (or the reserved ribbon padding below)
     happened to exceed the container. The list only ever needs to scroll
     vertically. */
  overflow-x: hidden;
}

/* When an event is stacked together with a user/group popover, the rule
   above wins the tie on overflow-y (same specificity, later in source).
   Its own overflow-x: hidden already stops any sideways scrolling, but it
   also clips right at the container's edge — so the event ribbon's few
   pixels of overhang past its own card's right edge (see
   .event-ribbon/.event-ribbon-w-img in MapEventPopover.vue) would get cut
   off. This reserves just enough padding for the ribbon to land inside the
   container's padding box (not clipped) instead of past it. A standalone
   event popup doesn't need this — .map-popup-container stays
   overflow: visible there, with nothing to clip against. */
.mapboxgl-popup-content:has(.map-event-popover):has(.user-avatar-popover) .map-popup-container,
.mapboxgl-popup-content:has(.map-event-popover):has(.group-avatar-popover) .map-popup-container {
  padding-right: var(--space-x-small);
}

.map-popup-header {
  font-weight: bold;
  font-size: var(--font-size-large);
  margin-bottom: 4px;
  padding-right: 16px;
  flex-shrink: 0;
}

.map-popup-body {
  overflow-y: auto;
  flex: 1;
  min-height: 0;
}

/*  Smaller geocoder on mobile (expanded) */
@media (--vp-mobile) {
  .mapboxgl-ctrl-geocoder {
    font-size: 13px;
    line-height: 18px;
    min-width: 180px;
    max-width: 240px;
  }

  .mapboxgl-ctrl-geocoder--input {
    height: 29px;
    padding: 4px 28px;
  }

  .mapboxgl-ctrl-geocoder--icon-search {
    width: 15px;
    height: 15px;
    top: 7px;
    left: 7px;
  }

  /* Mapbox positions .pin-right's children at top: 7px, with the close
     icon carrying margin-top: 8px — tuned for its default ~36px input, so
     it hangs below our shortened 29px one. Centre it in the input
     instead. The compound selector matches mapbox's own
     .mapboxgl-ctrl-geocoder .--pin-right > * rule for specificity. */
  .mapboxgl-ctrl-geocoder .mapboxgl-ctrl-geocoder--pin-right > .mapboxgl-ctrl-geocoder--button {
    top: 50%;
    right: 6px;
    transform: translateY(-50%);
    display: flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
  }

  .mapboxgl-ctrl-geocoder--icon-close {
    width: 14px;
    height: 14px;
    margin: 0;
  }

  .mapboxgl-ctrl-geocoder.mapboxgl-ctrl-geocoder--collapsed {
    width: 29px;
    height: 29px;
    min-width: 29px;
    border-radius: var(--border-radius-x-large);
    box-shadow: 0 0 0 2px var(--shadow-color);
    overflow: hidden;

    .mapboxgl-ctrl-geocoder--icon-search {
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: 17px;
      height: 17px;
    }

    .mapboxgl-ctrl-geocoder--input {
      display: none;
    }

    .mapboxgl-ctrl-geocoder--pin-right > * {
      display: none;
    }
  }

  /* Back up to the taller budget on short/mobile viewports specifically —
     this is the case the 65vh default above still isn't enough for (see
     the comment there). */
  .mapboxgl-popup-content:has(.user-avatar-popover),
  .mapboxgl-popup-content:has(.group-avatar-popover) {
    max-height: 80vh;
  }

  .mapboxgl-popup-content:has(.user-avatar-popover) .map-popup-container,
  .mapboxgl-popup-content:has(.group-avatar-popover) .map-popup-container {
    max-height: 80vh;
  }
}

.map-legend {
  position: absolute;
  bottom: 30px;
  left: 10px;
  background: var(--background-color-translucent);
  backdrop-filter: blur(4px);
  border-radius: var(--border-radius-x-large);
  z-index: 1;
  font-size: var(--font-size-base);
  color: var(--text-color-strong);
}

.map-legend-toggle {
  display: none;
  width: 100%;
  padding: 4px 8px;
  border: none;
  background: var(--background-color-hover);
  color: var(--text-color-strong);
  border-radius: var(--border-radius-x-large);
  cursor: pointer;
  font-size: var(--font-size-base);
  text-align: left;
  order: 1;
  align-items: center;
  justify-content: space-between;

  &:hover,
  &:active {
    background: var(--background-color-pressed);
  }
}

.map-legend-arrow {
  font-size: var(--font-size-small);
  line-height: 1;
}

.map-legend-content {
  padding: 4px 8px 2px;
}

.map-legend-item {
  display: flex;
  align-items: center;
  gap: 4px;
}

.map-legend-visibility-toggle,
.map-legend-past-events-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-left: 2px;
  padding: 2px;
  border: none;
  border-radius: var(--border-radius-base, 4px);
  background: none;
  color: inherit;
  cursor: pointer;

  &:hover {
    background: var(--background-color-hover);
  }
}

@media (max-width: 639px) {
  .map-legend {
    display: flex;
    flex-direction: column;
  }

  .map-legend-toggle {
    display: flex;
  }

  .map-legend-content {
    order: 0;
  }

  .map-legend-content--hidden {
    visibility: hidden;
    height: 0;
    padding: 0 8px;
    overflow: hidden;
  }

  .map-legend--open .map-legend-content {
    border-bottom: 1px solid var(--border-color-softest);
  }

  .map-legend--open .map-legend-toggle {
    border-top-left-radius: 0;
    border-top-right-radius: 0;
  }
}

/* The page's own map controls (event pin tool, style switcher) share one chrome. */
.map-event-pin-tool,
.map-style-switcher {
  background: var(--background-color-base);
  border-radius: var(--border-radius-x-large);
  box-shadow: 0 0 0 2px var(--shadow-color);
}

.map-event-pin-tool-toggle,
.map-style-switcher-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 29px;
  height: 29px;
  padding: 0;
  border: none;
  background: none;
  cursor: pointer;
  color: var(--text-color-strong);

  &:hover {
    background: var(--background-color-hover);
  }
}

.map-event-pin-tool-toggle--active {
  background: var(--background-color-pressed);
  /* Same "map tool" accent as OsLocationMap's own pick-location toggle —
     shares its --os-location-map-accent-color override hook, not
     --color-primary, which is this app's unrelated brand accent. */
  color: var(--os-location-map-accent-color, var(--color-secondary));
}

.map-style-switcher {
  position: relative;
  /* Mapbox gives every top-level control (.mapboxgl-ctrl, including this one
     and the scale control) `transform: translate(0)`, which makes each its
     own stacking context. That containment means a z-index set on a
     *descendant* (e.g. the popover below) can never win against a sibling
     .mapboxgl-ctrl no matter how high it is — the z-index has to sit here,
     on the .mapboxgl-ctrl element itself, to out-rank the scale control's
     container. */
  z-index: 3;
}

.map-style-switcher-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 29px;
  height: 29px;
  padding: 0;
  border: none;
  background: none;
  cursor: pointer;
  color: var(--text-color-strong);

  &:hover {
    background: var(--background-color-hover);
  }
}

.map-style-popover {
  display: none;
  position: absolute;
  top: 0;
  right: 100%;
  margin-right: 6px;
  background: var(--background-color-base);
  border-radius: var(--border-radius-x-large);
  box-shadow: 0 0 4px var(--shadow-color-strong);
  white-space: nowrap;
  overflow: hidden;
}

.map-style-popover--open {
  display: block;
}

.map-style-popover-btn {
  display: block;
  width: 100%;
  padding: 6px 12px;
  border: none;
  background: none;
  cursor: pointer;
  font-size: var(--font-size-base);
  text-align: left;

  &:not(:last-child) {
    border-bottom: 1px solid var(--border-color-softest);
  }

  &:hover {
    background: var(--background-color-hover);
  }
}

.map-style-popover-btn--active {
  font-weight: bold;
  background: var(--background-color-selected);
}
</style>
