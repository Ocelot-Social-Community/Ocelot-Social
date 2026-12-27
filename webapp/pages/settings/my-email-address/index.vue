<template>
  <os-card v-if="data">
    <transition name="ds-transition-fade">
      <sweetalert-icon icon="info" />
    </transition>
    <p class="ds-text" v-html="submitMessage" />
  </os-card>
  <form v-else @submit.prevent="onSubmit" novalidate>
    <os-card>
      <h2 class="title">{{ $t('settings.email.name') }}</h2>
      <ocelot-input
        id="email"
        model="email"
        type="email"
        icon="envelope"
        :label="$t('settings.email.labelEmail')"
      />
      <div class="ds-mb-large backendErrors" v-if="backendErrors">
        <p class="ds-text ds-text-center ds-text-bold ds-text-danger">
          {{ backendErrors.message }}
        </p>
      </div>
      <os-button
        :disabled="!!formErrors"
        :loading="loadingData"
        type="submit"
        variant="primary"
        appearance="filled"
        :class="{ 'permission-denied': !hasUnsavedChanges() }"
        v-os-tooltip="{ content: hasUnsavedChanges() ? '' : $t('common.noChangesHint') }"
      >
        <template #icon><os-icon :icon="icons.check" /></template>
        {{ $t('actions.save') }}
      </os-button>
    </os-card>
    <confirm-modal
      v-if="showLeaveConfirmModal"
      :modalData="leaveConfirmModalData"
      @close="showLeaveConfirmModal = false"
    />
  </form>
</template>

<script>
import { mapGetters } from 'vuex'
import { escape } from 'lodash'
import { OsButton, OsCard, OsIcon } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'
import { AddEmailAddressMutation } from '~/graphql/EmailAddress.js'
import { SweetalertIcon } from 'vue-sweetalert-icons'
import scrollToContent from '../scroll-to-content.js'
import formValidation from '~/mixins/formValidation'
import blockReloadWhileUnsaved from '~/mixins/blockReloadWhileUnsaved'
import confirmLeaveIfUnsavedChanges from '~/mixins/confirmLeaveIfUnsavedChanges'
import ConfirmModal from '~/components/Modal/ConfirmModal'
import OcelotInput from '~/components/OcelotInput/OcelotInput.vue'
import { backendErrorCode } from '~/plugins/backend-error'

export default {
  mixins: [scrollToContent, formValidation, confirmLeaveIfUnsavedChanges, blockReloadWhileUnsaved],
  components: {
    ConfirmModal,
    OsButton,
    OsCard,
    OsIcon,
    SweetalertIcon,
    OcelotInput,
  },
  created() {
    this.icons = iconRegistry
  },
  data() {
    return {
      backendErrors: null,
      data: null,
      loadingData: false,
      formData: {
        email: '',
      },
    }
  },
  mounted() {
    this.formData.email = this.currentUser.email || ''
  },
  computed: {
    submitMessage() {
      const { email } = this.data.AddEmailAddress
      return this.$t('settings.email.submitted', { email: escape(email) })
    },
    ...mapGetters({
      currentUser: 'auth/user',
    }),
    formSchema() {
      const currentEmail = this.currentUser.email
      const sameEmailValidationError = this.$t('settings.email.validation.same-email')
      return {
        email: [
          { type: 'email', required: true },
          {
            validator(rule, value, callback, source, options) {
              const errors = []
              if (currentEmail === value) {
                errors.push(sameEmailValidationError)
              }
              return errors
            },
          },
        ],
      }
    },
  },
  methods: {
    // Asked by confirmLeaveIfUnsavedChanges and blockReloadWhileUnsaved. Once the new address is
    // sent (`data`), nothing is left unsaved: the page goes on to entering the code on its own.
    hasUnsavedChanges() {
      if (this.data) return false
      return this.formData.email.trim() !== (this.currentUser.email || '')
    },
    onSubmit() {
      this.formSubmit(this.submit)
    },
    async submit() {
      this.loadingData = true
      const { email } = this.formData
      try {
        const response = await this.$apollo.mutate({
          mutation: AddEmailAddressMutation,
          variables: { email },
        })
        this.data = response.data
        this.$toast.success(this.$t('settings.email.success'))

        setTimeout(() => {
          this.$router.push({
            path: 'my-email-address/enter-nonce',
            query: { email: this.data.AddEmailAddress.email },
          })
        }, 3000)
      } catch (err) {
        if (backendErrorCode(err) === 'EMAIL_CHANGE_ADDRESS_ALREADY_IN_USE') {
          // We cannot use form validation errors here, the backend does not
          // have a query to filter for email addresses. This is a privacy
          // consideration. We could implement a dedicated query to check that
          // but I think it's too much effort for this feature.
          this.backendErrors = {
            message: this.$t('components.registration.signup.form.errors.email-exists'),
          }
          return
        }
        this.$toastBackendError(err)
      } finally {
        this.loadingData = false
      }
    },
  },
}
</script>
