import { registerCallBlocker } from '~/utils/reloadGuard'

// A reload the app asks for (utils/reloadGuard.js) waits for a running video call to end. The call's
// phase lives in the store, so the blocker is there from the start, whether the call window is open
// or not.
export default ({ store }) => {
  registerCallBlocker(store)
}
