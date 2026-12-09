// Is the Mapbox API reachable from this browser? A script blocker (e.g. NoScript), an ad blocker or a
// firewall can stop the requests to the Mapbox domain although the app itself runs: mapbox-gl is part
// of our bundle, but the style, tiles, fonts and the place search come from there. The map then stays
// empty without a word, so the maps ask first and tell the visitor which domain to allow.
export const MAPBOX_HOST = 'api.mapbox.com'

/**
 * `true` unless the request to the Mapbox host is refused. `no-cors`, so no preflight or token is
 * needed: an unblocked host answers with an opaque response, a blocked one makes fetch reject.
 * Only a refusal counts as blocked; a slow answer does not.
 */
export async function isMapboxReachable(fetchFn = globalThis.fetch) {
  if (typeof fetchFn !== 'function') return true
  try {
    await fetchFn(`https://${MAPBOX_HOST}/`, { mode: 'no-cors', cache: 'no-store' })
    return true
  } catch (_e) {
    return false
  }
}
