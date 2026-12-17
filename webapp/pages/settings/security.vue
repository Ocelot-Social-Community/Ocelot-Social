<template>
  <os-card>
    <h2 class="title">{{ $t('settings.security.name') }}</h2>
    <password-form ref="form" require-old-password guard-unsaved @submit="handleSubmit" />
    <confirm-modal
      v-if="showLeaveConfirmModal"
      :modalData="leaveConfirmModalData"
      @close="showLeaveConfirmModal = false"
    />
  </os-card>
</template>

<script>
import { OsCard } from '@ocelot-social/ui'
import { useChangePassword } from '~/composables/useChangePassword'
import PasswordForm from '~/components/Password/PasswordForm'
import ConfirmModal from '~/components/Modal/ConfirmModal'
import confirmLeaveIfUnsavedChanges from '~/mixins/confirmLeaveIfUnsavedChanges'
import scrollToContent from './scroll-to-content.js'

export default {
  // blockReloadWhileUnsaved sits in PasswordForm itself: a reload guard needs reactive state, which
  // a page reading its form through $refs does not have.
  mixins: [scrollToContent, confirmLeaveIfUnsavedChanges],
  components: {
    ConfirmModal,
    OsCard,
    PasswordForm,
  },
  created() {
    const { changePassword } = useChangePassword({
      apollo: this.$apollo,
      store: this.$store,
      toast: this.$toast,
      t: (key, ...args) => this.$t(key, ...args),
      backendError: (error) => this.$backendError(error),
    })
    this._changePassword = changePassword
  },
  methods: {
    hasUnsavedChanges() {
      return !!this.$refs.form?.hasUnsavedChanges
    },
    async handleSubmit(formData) {
      const { success } = await this._changePassword(formData)
      if (success) {
        this.$refs.form.done()
      } else {
        this.$refs.form.fail()
      }
    },
  },
}
</script>
