<template>
  <!-- eslint-disable-next-line ocelot/unsaved-changes-guards -- a registration step, quickly filled in again -->
  <form class="enter-invite" @submit.prevent novalidate>
    <ocelot-input
      :placeholder="formSchema.inviteCode.placeholder"
      :minlength="formSchema.inviteCode.minLength"
      :maxlength="formSchema.inviteCode.maxLength"
      model="inviteCode"
      name="inviteCode"
      id="inviteCode"
    />
    <p class="ds-text" v-if="!validInput">
      {{ $t('components.registration.invite-code.form.description') }}
    </p>
    <div class="invitation-info" v-if="invitedBy">
      <os-avatar v-bind="avatarProps(invitedBy)" size="sm" />
      <span v-if="invitedTo && invitedTo.visibility === 'hidden'">
        {{
          $t('components.registration.invite-code.invited-to-hidden-group', {
            invitedBy: invitedBy.name,
          })
        }}
      </span>
      <span v-else-if="invitedTo">
        {{
          $t('components.registration.invite-code.invited-by-and-to', {
            invitedBy: invitedBy.name,
            invitedTo: invitedTo.name,
          })
        }}
      </span>
      <span v-else>
        {{ $t('components.registration.invite-code.invited-by', { invitedBy: invitedBy.name }) }}
      </span>
    </div>
    <slot></slot>
    <div class="ds-my-xxx-small"></div>
  </form>
</template>

<script>
import { OsAvatar } from '@ocelot-social/ui'
import { branding } from '@ocelot-social/branding'
import { validateInviteCode } from '~/graphql/InviteCode'
import { avatarProps } from '~/utils/avatarProps'
import formValidation from '~/mixins/formValidation'
import OcelotInput from '~/components/OcelotInput/OcelotInput.vue'

export default {
  name: 'RegistrationSlideInvite',
  mixins: [formValidation],
  props: {
    sliderData: { type: Object, required: true },
  },
  components: {
    OsAvatar,
    OcelotInput,
  },
  data() {
    return {
      formData: {
        inviteCode: '',
      },
      formSchema: {
        inviteCode: {
          type: 'string',
          min: branding.registration.inviteCodeLength,
          max: branding.registration.inviteCodeLength,
          required: true,
          message: this.$t('components.registration.invite-code.form.validations.length', {
            inviteCodeLength: branding.registration.inviteCodeLength,
          }),
          placeholder: this.$t('components.registration.invite-code.form.invite-code'),
        },
      },
      dbRequestInProgress: false,
    }
  },
  mounted: function () {
    this.formData.inviteCode = this.sliderData.collectedInputData.inviteCode
      ? this.sliderData.collectedInputData.inviteCode
      : ''
    this.sendValidation()

    this.sliderData.setSliderValuesCallback(this.validInput, {
      sliderSettings: { buttonSliderCallback: this.onNextClick },
    })
  },
  computed: {
    sliderIndex() {
      return this.sliderData.sliderIndex // to have a shorter notation
    },
    validInput() {
      return this.formData.inviteCode.length === branding.registration.inviteCodeLength
    },
    invitedBy() {
      return this.validInput &&
        this.sliderData.sliders[this.sliderIndex].data.response.validateInviteCode
        ? this.sliderData.sliders[this.sliderIndex].data.response.validateInviteCode.generatedBy
        : null
    },
    invitedTo() {
      return this.validInput &&
        this.sliderData.sliders[this.sliderIndex].data.response.validateInviteCode
        ? this.sliderData.sliders[this.sliderIndex].data.response.validateInviteCode.invitedTo
        : null
    },
  },
  methods: {
    avatarProps,
    async sendValidation() {
      const { inviteCode } = this.formData

      this.sliderData.setSliderValuesCallback(null, { collectedInputData: { inviteCode } })

      let dbValidated = false
      if (this.validInput) {
        dbValidated = await this.handleSubmitVerify()
      }
      this.sliderData.setSliderValuesCallback(dbValidated)
    },
    async handleInput() {
      this.sendValidation()
    },
    async handleInputValid() {
      this.sendValidation()
    },
    async handleSubmitVerify() {
      const { inviteCode } = this.sliderData.collectedInputData
      const variables = { code: inviteCode }

      if (!this.dbRequestInProgress) {
        try {
          this.dbRequestInProgress = true

          const response = await this.$apollo.query({ query: validateInviteCode(), variables })
          this.sliderData.setSliderValuesCallback(null, {
            sliderData: {
              request: { variables },
              response: response.data,
            },
          })

          const validationResult = response.data.validateInviteCode

          // `allowsRegistration`, not `isValid`: a group invite that only brings existing
          // accounts into a group is a valid code — it just cannot open an account here, and
          // the shield would refuse the signup behind this screen.
          if (validationResult && validationResult.allowsRegistration) {
            // Auto-advance to next slide
            const currentIndex = this.sliderData.sliderIndex
            const nextIndex = currentIndex + 1

            if (
              this.sliderData.sliderSelectorCallback &&
              nextIndex < this.sliderData.sliders.length
            ) {
              this.sliderData.sliderSelectorCallback(nextIndex)
            }
            return true
          } else {
            this.$toast.error(
              this.$t('components.registration.invite-code.form.validations.error', {
                inviteCode,
              }),
            )
            return false
          }
        } catch (err) {
          this.sliderData.setSliderValuesCallback(false, {
            sliderData: { response: { isValidInviteCode: false } },
          })

          this.$toastBackendError(err)
          return false
        } finally {
          this.dbRequestInProgress = false
        }
      }
    },
    onNextClick() {
      return true
    },
  },
}
</script>

<style scoped>
.enter-invite {
  display: flex;
  flex-direction: column;
  margin: var(--space-large) 0 var(--space-xxx-small) 0;
}

.invitation-info {
  display: flex;
  align-items: center;
  margin-bottom: var(--space-x-small);
  gap: var(--space-small);

  > * {
    flex-shrink: 0;
  }

  > span {
    flex: auto;
  }
}
</style>
