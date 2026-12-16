import VueRouter from 'vue-router'

import { registerReloadBlocker } from '~/utils/reloadGuard'

const { isNavigationFailure, NavigationFailureType } = VueRouter

// A form with unsaved changes is state a reload would lose (#10354). While it has some, this mixin
// keeps a reload the app asks for (a branding switch) waiting, and has the browser ask before the
// user reloads, closes the tab or types a new address (#10478) — both through the blocker list of
// utils/reloadGuard.js. confirmLeaveIfUnsavedChanges is the other half: in-app navigation.
//
// The host implements `hasUnsavedChanges`, as a computed or as a method. It must read reactive state
// only — the guard watches it to reload as soon as the changes are saved or undone. That is why the
// blocker belongs in the form component itself, not on a page that asks the form through `$refs`:
// those are not reactive.
//
// The blocker's name is `unsavedChanges`; a host sets `reloadBlockerName` in its options to tell its
// own apart (the comment form does, so the post page can ask for comments only).
export const UNSAVED_CHANGES = 'unsavedChanges'

const hasUnsavedChanges = (vm) =>
  typeof vm.hasUnsavedChanges === 'function' ? !!vm.hasUnsavedChanges() : !!vm.hasUnsavedChanges

export default {
  data() {
    return { reloadHeldUntilGone: false }
  },
  mounted() {
    // Without a store (a component mounted on its own, as in some specs) there is no reload to block.
    if (!this.$store) return
    this.unregisterReloadBlocker = registerReloadBlocker(
      this.$store,
      this.$options.reloadBlockerName || UNSAVED_CHANGES,
      { isBlocking: () => this.reloadHeldUntilGone || hasUnsavedChanges(this) },
    )
  },
  beforeDestroy() {
    this.unregisterReloadBlocker?.()
    this.unregisterReloadBlocker = null
  },
  methods: {
    // For a form that navigates away once it has saved: it clears its changes first (or the leave
    // guard would ask), and the waiting reload would then happen at once — before the navigation,
    // on the form's own page, instead of on the page saved to. Held until the form is gone.
    holdReloadUntilGone() {
      this.reloadHeldUntilGone = true
    },
    // The navigation after saving failed: the form stays, with nothing unsaved, and must not go on
    // holding a reload back (nor have the browser ask before one).
    releaseReloadHold() {
      this.reloadHeldUntilGone = false
    },
  },
}

/**
 * Calls `onFailure` when the navigation after a save (`$router.push(...)`) fails or is aborted, so
 * the form can release its hold (releaseReloadHold). Not for a redirect: the form goes all the
 * same. The navigation's rejection is handled here — it is no error of the save.
 */
export const whenNavigationFails = (navigation, onFailure) =>
  Promise.resolve(navigation).catch((error) => {
    if (!isNavigationFailure(error, NavigationFailureType.redirected)) onFailure()
  })
