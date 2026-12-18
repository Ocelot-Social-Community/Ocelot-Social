/* eslint-disable @typescript-eslint/restrict-plus-operands */
/* eslint-disable @typescript-eslint/no-unsafe-argument */
/* eslint-disable @typescript-eslint/restrict-template-expressions */
/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-return */
/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/prefer-nullish-coalescing */
/* eslint-disable @typescript-eslint/no-loop-func */

import { Errors } from '@graphql/errorRegistry'
import { AppError } from '@graphql/errors'

import type { Context } from '@src/context'

const locales = ['en', 'de', 'fr', 'nl', 'it', 'es', 'pt', 'pl', 'ru', 'sq']

const REQUEST_TIMEOUT = 3000

// Mapbox will not serve us: a bad or missing token, the rate limit, or an outage on its side.
const mapboxRefuses = (status: number | undefined) =>
  status === 401 || status === 403 || status === 429 || (status ?? 0) >= 500

/**
 * Every lookup at Mapbox goes through here. Not reaching it — no connection, a timeout, or one of
 * the answers above — says nothing about the place asked for, so it is no "place not found": it is
 * LOCATION_SERVICE_UNREACHABLE, which tells the user that saving without a new place still works.
 */
const fetchMapbox = async (url: string): Promise<any> => {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT) })
    if (mapboxRefuses(response.status)) {
      throw new AppError(Errors.LOCATION_SERVICE_UNREACHABLE)
    }
    // Awaited in here: the timeout also runs out while the answer is still being read, when
    // Mapbox sent its headers and then stalled.
    return await response.json()
  } catch (error) {
    // An answer that is no JSON did arrive: that is a fault of its own, not Mapbox out of reach.
    if (error instanceof AppError || error instanceof SyntaxError) {
      throw error
    }
    throw new AppError(Errors.LOCATION_SERVICE_UNREACHABLE)
  }
}

const createLocation = async (session, mapboxData) => {
  const data = {
    id: mapboxData.id + (mapboxData.address ? `-${mapboxData.address}` : ''),
    nameEN: mapboxData.text_en,
    nameDE: mapboxData.text_de,
    nameFR: mapboxData.text_fr,
    nameNL: mapboxData.text_nl,
    nameIT: mapboxData.text_it,
    nameES: mapboxData.text_es,
    namePT: mapboxData.text_pt,
    namePL: mapboxData.text_pl,
    nameRU: mapboxData.text_ru,
    nameSQ: mapboxData.text_sq,
    type: mapboxData.id.split('.')[0].toLowerCase(),
    address: mapboxData.address,
    lng: mapboxData.center?.length ? mapboxData.center[0] : null,
    lat: mapboxData.center?.length ? mapboxData.center[1] : null,
  }

  let mutation =
    'MERGE (l:Location {id: $id}) ' +
    'SET l.name = $nameEN, ' +
    'l.nameEN = $nameEN, ' +
    'l.nameDE = $nameDE, ' +
    'l.nameFR = $nameFR, ' +
    'l.nameNL = $nameNL, ' +
    'l.nameIT = $nameIT, ' +
    'l.nameES = $nameES, ' +
    'l.namePT = $namePT, ' +
    'l.namePL = $namePL, ' +
    'l.nameRU = $nameRU, ' +
    'l.nameSQ = $nameSQ, ' +
    'l.type = $type'

  // Not a truthy check — a place sitting exactly on the equator or the
  // prime meridian (lat/lng === 0) is a real, valid coordinate, not a
  // missing one.
  if (typeof data.lat === 'number' && typeof data.lng === 'number') {
    mutation += ', l.lat = $lat, l.lng = $lng'
  }
  if (data.address) {
    mutation += ', l.address = $address'
  }

  mutation += ' RETURN l.id'

  await session.writeTransaction((transaction) => {
    return transaction.run(mutation, data)
  })
}

// Coordinates take priority over forward-geocoding locationName's text (see
// resolveEventLocation below) — reverse-geocoded here with the same
// types the map-pin/search UI itself reverse-geocodes with (LocationPickerMap.vue's
// "types" prop), so the saved location is a concrete nearby address/POI/place
// (or, for a group's coarser pin, a place/region/country), same as what the
// user was shown when picking it — never bare coordinates with no name.
// Mapbox's reverse endpoint (a "lng,lat" query) only accepts one type per
// request and returns its single best match, so these are tried one at a
// time, most specific first, same pattern as queryLocations' own
// reverse-geocoding below.
export const EVENT_REVERSE_GEOCODE_TYPES = ['address', 'poi', 'place']

// A group's or a user's own location is deliberately coarser than an
// event's exact pin — it resolves to the general neighborhood/locality/
// place/region/country it was dropped in rather than a specific address.
// 'neighborhood'/'locality' (most specific here) keep it from always
// snapping to a city's single center point — it can still land on the
// actual district it was pinned in. Both are listed since which one Mapbox
// uses for a city's districts varies: German Stadtteile (Hamburg's
// Ottensen, Berlin's Kreuzberg) come back under 'locality', not
// 'neighborhood', verified directly against the API.
export const NEIGHBORHOOD_REVERSE_GEOCODE_TYPES = [
  'neighborhood',
  'locality',
  'place',
  'region',
  'country',
]

// Pulls lat/lng off params (so they never reach a plain `SET node += $params`
// — neither Group nor User has lat/lng fields of its own, unlike Post) and
// validates them, mirroring validateEventParams' own coordinate check.
// Returns null when neither was given; throws when only one was, or either
// is out of range. entityLabel only shapes the error messages (e.g. "Group
// location requires…" / "User location requires…").
export const extractCoordinates = (
  params,
  entityLabel: string,
): { lat: number; lng: number } | null => {
  const { lat, lng } = params
  delete params.lat
  delete params.lng
  const hasLat = typeof lat === 'number'
  const hasLng = typeof lng === 'number'
  if (hasLat !== hasLng) {
    throw new AppError(Errors.LOCATION_COORDINATES_INCOMPLETE, { entity: entityLabel })
  }
  if (!hasLat) {
    return null
  }
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new AppError(Errors.LOCATION_LATITUDE_OUT_OF_RANGE, { entity: entityLabel })
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new AppError(Errors.LOCATION_LONGITUDE_OUT_OF_RANGE, { entity: entityLabel })
  }
  return { lat, lng }
}

const reverseGeocodeCoordinates = async (
  lat: number,
  lng: number,
  context: Context,
  types: string[],
): Promise<any> => {
  for (const type of types) {
    const res = await fetchMapbox(
      `${context.config.MAPBOX_API_URL}/geocoding/v5/mapbox.places/${lng},${lat}.json` +
        `?access_token=${context.config.MAPBOX_TOKEN}&types=${type}&limit=1&language=${locales.join(',')}`,
    )
    if (res?.features?.[0]) {
      return res.features[0]
    }
  }
  return null
}

// Writes the feature and the chain of places it lies in (its `context`), and returns the id the
// node is linked to.
const storeLocation = async (session, data): Promise<string> => {
  if (data.place_type.length > 1) {
    data.id = 'region.' + data.id.split('.')[1]
  }
  await createLocation(session, data)

  let parent = data

  if (parent.address) {
    parent.id += `-${parent.address}`
  }

  if (data.context) {
    for await (const ctx of data.context) {
      await createLocation(session, ctx)
      await session.writeTransaction((transaction) => {
        return transaction.run(
          `
              MATCH (parent:Location {id: $parentId}), (child:Location {id: $childId})
              MERGE (child)<-[:IS_IN]-(parent)
              RETURN child.id, parent.id
            `,
          {
            parentId: parent.id,
            childId: ctx.id,
          },
        )
      })
      parent = ctx
    }
  }

  return data.id
}

// Deletes all current locations from the node and adds the new one — none for an id no Location
// carries, which is how a location is cleared.
const attachLocation = async (session, nodeLabel, nodeId, locationId: string) => {
  await session.writeTransaction((transaction) => {
    return transaction.run(
      `
        MATCH (node:${nodeLabel} {id: $nodeId})
        OPTIONAL MATCH (node)-[relationship:IS_IN]->(:Location)
        DELETE relationship
        WITH node
        MATCH (location:Location {id: $locationId})
        MERGE (node)-[:IS_IN]->(location)
        RETURN location.id, node.id
      `,
      { nodeId, locationId },
    )
  })
}

/**
 * The feature Mapbox names exactly as the place was picked — the name path of
 * resolveLocationInput, where no Mapbox id came with the name.
 *
 * Only a feature named exactly so will do, and none is an error. Mapbox's top-ranked result used
 * to be taken instead, which, for a name shown in one language and searched in several, was a
 * different place altogether (#7018, #7239).
 */
const geocodeLocationName = async (
  locationName: string,
  coordinates: { lat: number; lng: number } | null | undefined,
  context: Context,
  types: string[],
) => {
  // Coordinates are only a `proximity` bias here, disambiguating same-named places.
  const proximity = coordinates ? `${coordinates.lng},${coordinates.lat}` : null
  const res = await fetchMapbox(
    `${context.config.MAPBOX_API_URL}/geocoding/v5/mapbox.places/${encodeURIComponent(
      locationName,
    )}.json?access_token=${
      context.config.MAPBOX_TOKEN
    }&types=${types.join(',')}&language=${locales.join(',')}` +
      (proximity ? `&proximity=${encodeURIComponent(proximity)}` : ''),
  )

  if (!res?.features?.[0]) {
    throw new AppError(Errors.LOCATION_NAME_NOT_FOUND)
  }

  let data
  res.features.forEach((item) => {
    // place_name is what the frontend actually displays and sends back (see
    // LocationSelect.vue, and queryLocations below, which never exposes
    // matching_place_name to it in the first place). matching_place_name is
    // additionally checked for completeness — Mapbox only sets it when it had to
    // fuzzy-correct the query, so it is unset on the common, already-exact case.
    if (item.place_name === locationName || item.matching_place_name === locationName) {
      data = item
    }
  })
  if (!data) {
    throw new AppError(Errors.LOCATION_NAME_NO_EXACT_MATCH)
  }

  if (!data?.place_type?.length) {
    throw new AppError(Errors.LOCATION_NAME_NOT_FOUND)
  }
  return data
}

/**
 * An event's place, looked up BEFORE the post is written, so that a place Mapbox cannot confirm
 * — or a Mapbox that cannot be reached — leaves the post as it was instead of half saved (#11468).
 * attachEventLocation links the result once the post is written.
 *
 * Users, groups and new accounts go through resolveLocationInput instead. An event's place is
 * always picked — a search result or a dropped pin, never typed text (validateEventParams refuses
 * that) — and the pin need not correspond 1:1 to any piece of text, so its coordinates are
 * authoritative, reverse-geocoded with the precise, address-level types
 * (EVENT_REVERSE_GEOCODE_TYPES). `null` — no place, or none with a pin — removes the place.
 */
export const resolveEventLocation = async (
  locationName: string | null,
  coordinates: { lat: number; lng: number } | null | undefined,
  context: Context,
) => {
  if (locationName === null || !coordinates) {
    return null
  }
  const data = await reverseGeocodeCoordinates(
    coordinates.lat,
    coordinates.lng,
    context,
    EVENT_REVERSE_GEOCODE_TYPES,
  )
  if (!data?.place_type?.length) {
    throw new AppError(Errors.LOCATION_COORDINATES_NOT_RESOLVABLE)
  }
  // With the name and pin it was found for, which attachEventLocation keeps on the link.
  return { feature: data, name: locationName, lat: coordinates.lat, lng: coordinates.lng }
}

/**
 * Makes what resolveEventLocation found the node's only place; `null` removes its place.
 *
 * The name and pin it was checked for go onto the link itself, and only once the link is made:
 * that is what an unchanged place is recognised by (eventPlaceUnchanged in posts.ts). The post's
 * own fields are written before, so they can carry a place that was never linked — a save that
 * failed after the lookup — and must not count as checked.
 */
export const attachEventLocation = async (
  session,
  nodeLabel: string,
  nodeId: string,
  place: Awaited<ReturnType<typeof resolveEventLocation>>,
) => {
  if (!place) {
    await attachLocation(session, nodeLabel, nodeId, 'non-existent-id')
    return
  }
  await attachLocation(session, nodeLabel, nodeId, await storeLocation(session, place.feature))
  await session.writeTransaction((transaction) =>
    transaction.run(
      `
        MATCH (:${nodeLabel} {id: $nodeId})-[link:IS_IN]->(:Location)
        SET link.checkedName = $name, link.checkedLat = $lat, link.checkedLng = $lng
      `,
      { nodeId, name: place.name, lat: place.lat, lng: place.lng },
    ),
  )
}

// A Mapbox feature id: its type, a dot, an identifier — a number today (`place.23259194`), but
// opaque by contract, so only its shape is checked here; what confirms it is Mapbox naming it at
// its coordinates. Linear-time, no nesting.
const MAPBOX_FEATURE_ID = /^([a-z]+)\.[\w-]+$/

/**
 * The Mapbox feature the user picked, by its id — confirmed, not trusted.
 *
 * A place NAME is no identifier: it is what Mapbox calls the place in the language it was asked
 * in, so the text the form showed ("Friesack, Kreis Havelland, Brandenburg, Deutschland") is not
 * the text a second, multi-language search returns ("Friesack, Havelland District, …"), and
 * matching the two refused every place whose name has a translated part. The feature id is the
 * same in every language, and it is what the Location node is stored under anyway.
 *
 * The geocoding API has no lookup by id, so the id is confirmed instead: the coordinates the
 * place was picked with (its centre, as the search returned it) are reverse-geocoded with the
 * id's own type, and Mapbox has to name that very feature. That also keeps a client from
 * attaching a node to a place it made up — an id that does not lie at its coordinates is refused.
 *
 * Separate from attaching it (attachLocationFeature) so a resolver can refuse a bad location
 * BEFORE it writes anything, instead of leaving a half-saved node behind.
 */
export const resolveLocationId = async (
  locationId: string,
  coordinates: { lat: number; lng: number } | null,
  context: Context,
  // Which kinds of place the node may be in — the same granularity its search offers.
  allowedTypes: string[],
) => {
  const type = MAPBOX_FEATURE_ID.exec(locationId)?.[1]
  if (!type || !allowedTypes.includes(type)) {
    throw new AppError(Errors.LOCATION_ID_INVALID)
  }
  if (!coordinates) {
    throw new AppError(Errors.LOCATION_ID_COORDINATES_MISSING)
  }
  const data = await reverseGeocodeCoordinates(coordinates.lat, coordinates.lng, context, [type])
  if (data?.id !== locationId || !data.place_type?.length) {
    throw new AppError(Errors.LOCATION_ID_NOT_CONFIRMED)
  }
  return data
}

/**
 * Pulls `locationId` off a mutation's params (it is no property of the node) and resolves it.
 * Null when none was given — the node's location then follows `locationName` as before.
 */
export const extractLocationFeature = async (
  params,
  coordinates: { lat: number; lng: number } | null,
  context: Context,
  allowedTypes: string[],
) => {
  const { locationId } = params
  delete params.locationId
  if (locationId === undefined || locationId === null || locationId === '') {
    return null
  }
  return resolveLocationId(locationId, coordinates, context, allowedTypes)
}

/** Stores a feature resolveLocationId confirmed and makes it the node's only location. */
export const attachLocationFeature = async (session, nodeLabel: string, nodeId: string, data) => {
  await attachLocation(session, nodeLabel, nodeId, await storeLocation(session, data))
}

const ALLOWED_LOCATION_TYPES = [
  'country',
  'region',
  'postcode',
  'district',
  'place',
  'locality',
  'neighborhood',
  'address',
  'poi',
]
const DEFAULT_LOCATION_TYPES = 'country,region,place,address'

// Reverse geocoding (see queryLocations below) tries one type at a time and
// returns the first match — most specific first, so a pin dropped on a
// building returns its address rather than short-circuiting on the country
// every coordinate on Earth trivially matches. DEFAULT_LOCATION_TYPES above
// is unsuitable here (country-first): it's tuned for forward/free-text
// search, where all requested types go into a single combined request and
// order doesn't affect which results come back.
// Covers every type in ALLOWED_LOCATION_TYPES above (in the reverse of that
// array's own broad-to-specific order, i.e. Mapbox's own documented
// hierarchy — country is the broadest, poi the narrowest) — a caller-
// requested type missing from this list would otherwise get filtered out
// entirely below, always returning [] regardless of what Mapbox has.
// address before poi is the one deliberate deviation from that pure
// hierarchy: a building's address is more useful/specific for a human than
// a generic point-of-interest label, even though Mapbox itself ranks poi as
// the more granular category.
const REVERSE_GEOCODE_TYPE_PRIORITY = [
  'address',
  'poi',
  'neighborhood',
  'locality',
  'place',
  'district',
  'postcode',
  'region',
  'country',
]

// Matches a reverse-geocoding search string ("lng,lat"), as opposed to a
// free-text place name. Linear-time (two flat, non-nested quantifiers), not
// vulnerable to catastrophic backtracking despite the linter's warning.
// eslint-disable-next-line security/detect-unsafe-regex
const COORDINATE_PATTERN = /^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/

const buildMapboxUrl = (
  { MAPBOX_API_URL, MAPBOX_TOKEN }: Context['config'],
  place: string,
  lang: string,
  types: string,
  limit: number,
  proximity: string | undefined,
) => {
  let url =
    `${MAPBOX_API_URL}/geocoding/v5/mapbox.places/${encodeURIComponent(place)}.json` +
    `?access_token=${MAPBOX_TOKEN}&types=${types}&language=${encodeURIComponent(lang)}&limit=${limit}`
  if (proximity) {
    url += `&proximity=${encodeURIComponent(proximity)}`
  }
  return url
}

const fetchMapboxFeatures = async (url: string) => {
  const response = await fetchMapbox(url)
  return (
    response?.features?.map((item: any) => ({
      place_name: item.place_name,
      id: item.id,
      lng: item.center?.length ? item.center[0] : null,
      lat: item.center?.length ? item.center[1] : null,
    })) ?? []
  )
}

export const queryLocations = async ({ place, lang, types, proximity }, context: Context) => {
  const requestedTypes =
    types
      ?.split(',')
      .map((t) => t.trim())
      .filter((t) => ALLOWED_LOCATION_TYPES.includes(t)) ?? []
  const locationTypes = requestedTypes.join(',') || DEFAULT_LOCATION_TYPES

  // Mapbox's reverse-geocoding (a "lng,lat" search string) only accepts a
  // single `types` value combined with `limit=1` — passing multiple types
  // is rejected/returns no results, unlike forward (place-name) search.
  // Try each requested type in order, one request at a time, and return the
  // first match — e.g. an exact address, falling back to the nearest POI or
  // place name if there's no addressed building at that exact point.
  // Always walked in REVERSE_GEOCODE_TYPE_PRIORITY's most-specific-first
  // order regardless of what order the caller listed them in (or the
  // country-first DEFAULT_LOCATION_TYPES fallback below), restricted to
  // types actually requested — otherwise a caller-supplied "country,address"
  // would short-circuit on the country every coordinate trivially matches
  // and never reach the address.
  const trimmedPlace = place.trim()
  if (COORDINATE_PATTERN.test(trimmedPlace)) {
    const candidateTypes = requestedTypes.length
      ? requestedTypes
      : DEFAULT_LOCATION_TYPES.split(',')
    const reverseTypes = REVERSE_GEOCODE_TYPE_PRIORITY.filter((type) =>
      candidateTypes.includes(type),
    )
    for (const type of reverseTypes) {
      const features = await fetchMapboxFeatures(
        buildMapboxUrl(context.config, trimmedPlace, lang, type, 1, proximity),
      )
      if (features.length) {
        return features
      }
    }
    return []
  }

  return fetchMapboxFeatures(
    buildMapboxUrl(context.config, place, lang, locationTypes, 10, proximity),
  )
}

/**
 * A node's location as a mutation asks for it — resolved BEFORE anything is written, attached
 * after. The one path for every node whose location is a place the user picked (a user's
 * profile, a group, an account being registered), so that they cannot drift apart again.
 *
 * Takes `locationName`, `locationId`, `lat` and `lng` off the params:
 * - `locationId` (with the coordinates it was picked with) decides, confirmed at its coordinates
 *   (resolveLocationId) — the same in every language, unlike the name;
 * - otherwise `locationName` is matched exactly, the coordinates only biasing the search; a name
 *   Mapbox does not give back verbatim is refused, never swapped for its top-ranked result;
 * - `''` and `null` clear the location, `undefined` leaves it as it is.
 *
 * Refusing up front is the point: a place that cannot be resolved must not leave a user, a group
 * or a new account half-saved.
 */
export const resolveLocationInput = async (
  params,
  context: Context,
  allowedTypes: string[],
  entityLabel: string,
) => {
  if (params.locationName === '') {
    params.locationName = null
  }
  const coordinates = extractCoordinates(params, entityLabel)
  const feature = await extractLocationFeature(params, coordinates, context, allowedTypes)
  const { locationName } = params
  const data =
    feature ??
    (locationName
      ? await geocodeLocationName(locationName, coordinates, context, allowedTypes)
      : null)

  return {
    attach: async (session, nodeLabel: string, nodeId: string) => {
      if (data) {
        await attachLocationFeature(session, nodeLabel, nodeId, data)
      } else if (locationName === null) {
        await attachLocation(session, nodeLabel, nodeId, 'non-existent-id')
      }
    },
  }
}
