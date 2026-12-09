import { MAPBOX_HOST, isMapboxReachable } from '~/utils/mapboxReachable'

// For a component that shows a Mapbox map: `mapboxBlocked` turns true when the visitor's browser
// refuses the requests to Mapbox (see utils/mapboxReachable.js). The component then shows
// `mapboxBlockedMessage` in place of the map.
export default {
  data() {
    return { mapboxBlocked: false }
  },
  computed: {
    mapboxBlockedMessage() {
      return this.$t('map.blockedMessage', { domain: MAPBOX_HOST })
    },
  },
  async mounted() {
    // Only a browser can tell; the server renders the map as it is. Without a token there is no map
    // to ask for.
    if (!this.$env || !this.$env.MAPBOX_TOKEN) return
    this.mapboxBlocked = !(await isMapboxReachable())
  },
}
