// Warns before an in-app navigation away from a page whose form has
// unsaved changes. Only covers Vue Router navigation (clicking another
// link/menu item) — closing the tab, reloading, or typing a new address
// doesn't go through the router at all, and is instead covered by
// blockReloadWhileUnsaved, through the reload guard's "beforeunload"
// listener (browsers always show their own fixed dialog there, not this one).
//
// beforeRouteLeave is a route-component guard: it only fires on the
// component Vue Router actually matched to the route (a page, for Nuxt),
// never on a plain child component nested inside it — so this mixin belongs
// on the *page*, which must implement its own `hasUnsavedChanges()` method
// (typically delegating to a form ref, e.g. `this.$refs.groupForm &&
// this.$refs.groupForm.hasUnsavedChanges`) and render a
// `<confirm-modal v-if="showLeaveConfirmModal" :modalData="leaveConfirmModalData"
// @close="showLeaveConfirmModal = false" />` somewhere in its template.
//
// A page whose changes can sit where the user no longer looks (e.g. a role tab they switched
// away from) can also implement `unsavedChangesIn()`, the names of those places, which the
// dialog then lists, and `revealUnsavedChanges()`, which "Stay" calls to show one of them.
// A route param that lets a navigation leave without asking: set where the question was answered
// already, or where nothing is left to keep — logging out (components/LogoutGuard/LogoutGuard.vue).
export const LEAVE_CONFIRMED = 'leaveConfirmed'

export default {
  data() {
    return {
      showLeaveConfirmModal: false,
      pendingNavigation: null,
    }
  },
  computed: {
    leaveConfirmModalData() {
      const places = typeof this.unsavedChangesIn === 'function' ? this.unsavedChangesIn() : []
      return {
        titleIdent: 'actions.unsavedChanges.title',
        messageIdent: places.length
          ? 'actions.unsavedChanges.messageIn'
          : 'actions.unsavedChanges.message',
        messageParams: places.length ? { places: places.join(', ') } : undefined,
        buttons: {
          confirm: {
            danger: true,
            textIdent: 'actions.unsavedChanges.discard',
            callback: () => this.resolvePendingNavigation(true),
          },
          cancel: {
            textIdent: 'actions.unsavedChanges.stay',
            callback: () => {
              this.resolvePendingNavigation(false)
              if (typeof this.revealUnsavedChanges === 'function') this.revealUnsavedChanges()
            },
          },
        },
      }
    },
  },
  methods: {
    // Lets the navigation `next` belongs to go on, or holds it until the user has answered. Also
    // for a page's own beforeRouteUpdate, where leaving it does not leave the route.
    confirmLeave(next) {
      if (typeof this.hasUnsavedChanges !== 'function' || !this.hasUnsavedChanges()) {
        next()
        return
      }
      this.pendingNavigation = next
      this.showLeaveConfirmModal = true
    },
    resolvePendingNavigation(leave) {
      const next = this.pendingNavigation
      this.pendingNavigation = null
      this.showLeaveConfirmModal = false
      next?.(leave ? undefined : false)
    },
  },
  beforeRouteLeave(to, _from, next) {
    if (to.params?.[LEAVE_CONFIRMED]) {
      next()
      return
    }
    this.confirmLeave(next)
  },
}
