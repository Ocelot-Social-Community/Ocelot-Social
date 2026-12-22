<template>
  <confirm-modal v-if="modalData" :modalData="modalData" @close="modalData = null" />
</template>

<script>
import ConfirmModal from '~/components/Modal/ConfirmModal'
import { LEAVE_CONFIRMED } from '~/mixins/confirmLeaveIfUnsavedChanges'
import { callInProgress } from '~/utils/callInProgress'
import { CALL_BLOCKER, reloadBlockers } from '~/utils/reloadGuard'

/**
 * Logging out asks first what it would lose, one question after the other:
 *
 * 1. Unsaved changes. A page with confirmLeaveIfUnsavedChanges has asked already, in its own
 *    beforeRouteLeave, which runs before this guard. Any other unsaved changes the reload guard
 *    knows of (blockReloadWhileUnsaved) are asked about here, with the same question.
 * 2. A running video call. Leaving it goes the usual way — the last moderator is asked who
 *    moderates next — and the logout follows once the call is left. Staying keeps everything,
 *    the unsaved changes too: nothing was left yet.
 *
 * Lives in the default layout beside the call: it is there while somebody is logged in.
 */
export default {
  name: 'LogoutGuard',
  components: { ConfirmModal },
  emits: ['leave-call'],
  data() {
    return {
      modalData: null,
      // The call is being left so that the logout can follow.
      logoutAfterCall: false,
    }
  },
  computed: {
    callRunning() {
      return callInProgress(this.$store)
    },
  },
  watch: {
    callRunning(running) {
      if (running || !this.logoutAfterCall) return
      this.logoutAfterCall = false
      this.$router.push({ name: 'logout', params: { [LEAVE_CONFIRMED]: true } }).catch(() => {})
    },
  },
  mounted() {
    this.removeGuard = this.$router.beforeEach((to, from, next) => this.guard(to, from, next))
  },
  beforeDestroy() {
    this.removeGuard?.()
  },
  methods: {
    async guard(to, from, next) {
      if (to.name !== 'logout' || to.params[LEAVE_CONFIRMED]) {
        next()
        return
      }
      if (!this.pageAsked(from) && this.unsavedElsewhere()) {
        if (!(await this.ask(this.unsavedChangesModal))) {
          next(false)
          return
        }
      }
      if (!this.callRunning) {
        next()
        return
      }
      // The navigation ends here either way: leaving the call takes a while, and may navigate on
      // its own (from the call's page to the group's). The logout follows when it is left.
      next(false)
      if (await this.ask(this.callModal)) {
        this.logoutAfterCall = true
        this.$emit('leave-call')
      }
    },
    // The leaving page asks about its own unsaved changes (confirmLeaveIfUnsavedChanges).
    pageAsked(from) {
      return from.matched.some(
        (record) => typeof record.instances?.default?.confirmLeave === 'function',
      )
    },
    unsavedElsewhere() {
      return reloadBlockers(this.$store).some((name) => name !== CALL_BLOCKER)
    },
    // Shows one question; resolves true for its confirm button, false for staying.
    ask(build) {
      return new Promise((resolve) => {
        this.modalData = build(resolve)
      })
    },
    unsavedChangesModal(resolve) {
      return {
        titleIdent: 'actions.unsavedChanges.title',
        messageIdent: 'actions.unsavedChanges.message',
        buttons: {
          confirm: {
            danger: true,
            textIdent: 'actions.unsavedChanges.discard',
            callback: () => resolve(true),
          },
          cancel: { textIdent: 'actions.unsavedChanges.stay', callback: () => resolve(false) },
        },
      }
    },
    callModal(resolve) {
      return {
        titleIdent: 'videoCall.logout.title',
        messageIdent: 'videoCall.logout.message',
        buttons: {
          confirm: {
            danger: true,
            textIdent: 'videoCall.logout.confirm',
            callback: () => resolve(true),
          },
          cancel: { textIdent: 'videoCall.logout.stay', callback: () => resolve(false) },
        },
      }
    },
    // The last moderator closed the question who moderates next: the call goes on, and so does
    // the session.
    handoverCancelled() {
      this.logoutAfterCall = false
    },
  },
}
</script>
