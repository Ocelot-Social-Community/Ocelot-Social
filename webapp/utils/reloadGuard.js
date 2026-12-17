import Vue from 'vue'

import { callInProgress } from '~/utils/callInProgress'
import { reloadPage } from '~/utils/reloadPage'

/**
 * Reload guard (#10354): a full-page reload the app asks for itself — e.g. to apply a new branding —
 * is a request that anything holding state a reload would lose can postpone.
 *
 * Whatever holds such state registers a blocker: `registerReloadBlocker(store, name, { isBlocking })`.
 * `isBlocking` is read reactively (a store getter, a component's data), so the guard notices by
 * itself when it stops blocking. `requestReload(store)` reloads at once when nothing blocks;
 * otherwise it waits, `reload/pending` says so, and the page reloads as soon as the last blocker
 * lets go — be it because its state is gone or because it was unregistered.
 *
 * `beforeReload` runs right before the actual reload, not when it is deferred: whatever it records
 * (the branding switch's loop guard) must describe the reload that really happens. Several requests
 * while blocked make one reload, with the latest `beforeReload` given — a request without one (the
 * admin page's own) keeps the earlier one.
 *
 * `utils/reloadPage.js` stays the low-level primitive underneath, for specs and as an explicit
 * escape hatch.
 */

// Per store, so that tests (and anything else with a store of its own) do not share blockers or a
// waiting reload. The blockers are observable — in an object, as Vue 2 tracks an array's push and
// splice only through the property holding it — so that registering and unregistering is seen by the
// watcher of a waiting reload.
const guards = new WeakMap()

const guardOf = (store) => {
  let guard = guards.get(store)
  if (!guard) {
    guard = { state: Vue.observable({ blockers: [] }), beforeReload: null, unwatch: null }
    guards.set(store, guard)
  }
  return guard
}

/** Registers a reason not to reload now. Returns the function that unregisters it. */
export function registerReloadBlocker(store, name, { isBlocking }) {
  const { state } = guardOf(store)
  const blocker = { name, isBlocking }
  state.blockers.push(blocker)
  return () => {
    const index = state.blockers.indexOf(blocker)
    if (index >= 0) state.blockers.splice(index, 1)
  }
}

/** The names of the blockers that block a reload right now. */
export const reloadBlockers = (store) =>
  guardOf(store)
    .state.blockers.filter((blocker) => blocker.isBlocking())
    .map((blocker) => blocker.name)

const reloadNow = (beforeReload) => {
  beforeReload?.()
  reloadPage()
}

/** Asks for a reload. Returns whether it waits. */
export function requestReload(store, { beforeReload } = {}) {
  const guard = guardOf(store)
  if (reloadBlockers(store).length === 0) {
    reloadNow(beforeReload)
    return false
  }
  if (guard.unwatch) {
    if (beforeReload) guard.beforeReload = beforeReload
    return true
  }
  guard.beforeReload = beforeReload
  guard.unwatch = store.watch(
    () => reloadBlockers(store).length > 0,
    (blocked) => {
      if (blocked) return
      const waiting = guard.beforeReload
      cancelPendingReload(store)
      reloadNow(waiting)
    },
  )
  store.commit('reload/SET_PENDING', true)
  return true
}

/** Drops a waiting reload, e.g. because what it was for has been undone in the meantime. */
export function cancelPendingReload(store) {
  const guard = guardOf(store)
  if (!guard.unwatch) return
  guard.unwatch()
  guard.unwatch = null
  guard.beforeReload = null
  store.commit('reload/SET_PENDING', false)
}

/**
 * Warn before unload (#10478): a reload the user starts — or closing the tab, or typing a new
 * address — goes past the app, so only `beforeunload` sees it. Whatever blocks a reload the app
 * asks for is what such a reload would lose as well, so the browser asks first while anything
 * blocks. Its dialog and text are its own; setting `returnValue` (the legacy opt-in) is what makes
 * it appear. Mobile browsers fire `beforeunload` unreliably, iOS Safari mostly not at all.
 *
 * No conflict with `requestReload`: it reloads only when nothing blocks, so this never asks then.
 */
export function warnIfBlocked(store, event) {
  if (reloadBlockers(store).length === 0) return
  event.preventDefault()
  event.returnValue = ''
}

/** Lets the browser ask before the page is left while anything blocks. Returns the remover. */
export function listenBeforeUnload(store) {
  const listener = (event) => warnIfBlocked(store, event)
  window.addEventListener('beforeunload', listener)
  return () => window.removeEventListener('beforeunload', listener)
}

/**
 * The first blocker: a video call that is connecting or running (#10353). The call lives in the
 * layout and survives navigation, but not a reload: it would drop the LiveKit connection for this
 * participant. Registered once per store by plugins/reload-guard.js.
 */
export const CALL_BLOCKER = 'videoCall'

export const registerCallBlocker = (store) =>
  registerReloadBlocker(store, CALL_BLOCKER, { isBlocking: () => callInProgress(store) })
