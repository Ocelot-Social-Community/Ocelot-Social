<template>
  <confirm-modal
    v-if="modalData"
    :key="questionCount"
    :modalData="modalData"
    @close="questionClosed"
  />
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
      // Counts the questions: each one is a dialog of its own, also when one follows another.
      questionCount: 0,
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
      this.logout()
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
      // The call is being left for an earlier logout already, and the logout follows it. Asking
      // again would get a second answer the first one cannot take back: changing one's mind is
      // closing the question who moderates next.
      if (this.logoutAfterCall) {
        next(false)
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
      if (!(await this.ask(this.callModal))) return
      // The call ended while the question was open: there is nothing left to leave.
      if (!this.callRunning) {
        this.logout()
        return
      }
      this.logoutAfterCall = true
      this.$emit('leave-call')
    },
    // Callbacks, not a promise: Nuxt's push hands its own callbacks to the router and returns
    // nothing, so a `.catch()` on it would throw.
    logout() {
      this.$router.push(
        { name: 'logout', params: { [LEAVE_CONFIRMED]: true } },
        () => {},
        () => {},
      )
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
    // Shows one question; resolves true for its confirm button, false for staying. Only once the
    // dialog has closed: ConfirmModal runs a button's callback first and closes after it, so a
    // question that followed right in the callback would be closed along with this one.
    ask(build) {
      return new Promise((resolve) => {
        let answer = false
        // A question still open from an earlier navigation counts as staying: that navigation
        // ends, instead of waiting for an answer that never comes.
        this.answerQuestion?.()
        this.answerQuestion = () => resolve(answer)
        this.questionCount += 1
        this.modalData = build((value) => {
          answer = value
        })
      })
    },
    questionClosed() {
      const answerQuestion = this.answerQuestion
      this.answerQuestion = null
      this.modalData = null
      answerQuestion?.()
    },
    unsavedChangesModal(choose) {
      return {
        titleIdent: 'actions.unsavedChanges.title',
        messageIdent: 'actions.unsavedChanges.message',
        buttons: {
          confirm: {
            danger: true,
            textIdent: 'actions.unsavedChanges.discard',
            callback: () => choose(true),
          },
          cancel: { textIdent: 'actions.unsavedChanges.stay', callback: () => choose(false) },
        },
      }
    },
    callModal(choose) {
      return {
        titleIdent: 'videoCall.logout.title',
        messageIdent: 'videoCall.logout.message',
        buttons: {
          confirm: {
            danger: true,
            textIdent: 'videoCall.logout.confirm',
            callback: () => choose(true),
          },
          cancel: { textIdent: 'videoCall.logout.stay', callback: () => choose(false) },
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
