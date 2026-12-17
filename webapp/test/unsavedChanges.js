import { reloadBlockers } from '~/utils/reloadGuard'
import { UNSAVED_CHANGES } from '~/mixins/blockReloadWhileUnsaved'

// Whether leaving the page in the app asks first (confirmLeaveIfUnsavedChanges). Answers "stay"
// afterwards, so the page is as before.
const leavingAsks = (wrapper) => {
  const next = jest.fn()
  wrapper.vm.$options.beforeRouteLeave.call(wrapper.vm, {}, {}, next)
  const asks = next.mock.calls.length === 0
  if (asks) wrapper.vm.resolvePendingNavigation(false)
  return asks
}

// Both halves of the guard on a page: whether a reload is held back (and the browser asks before
// one, through the same blocker list), and whether leaving in the app asks.
export const unsavedState = (wrapper, store) => ({
  holdsReload: reloadBlockers(store).includes(UNSAVED_CHANGES),
  asksBeforeLeaving: leavingAsks(wrapper),
})

export const UNSAVED = { holdsReload: true, asksBeforeLeaving: true }
export const NOTHING_UNSAVED = { holdsReload: false, asksBeforeLeaving: false }
