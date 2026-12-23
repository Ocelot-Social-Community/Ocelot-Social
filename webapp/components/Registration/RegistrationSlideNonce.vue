<template>
  <!-- eslint-disable-next-line ocelot/unsaved-changes-guards -- a registration step, quickly filled in again -->
  <form class="enter-nonce" @submit.prevent="onSubmit" novalidate>
    <email-display-and-verify :email="sliderData.collectedInputData.email" />
    <ocelot-input
      :placeholder="$t('components.registration.email-nonce.form.nonce')"
      model="nonce"
      name="nonce"
      id="nonce"
    />
    <p class="ds-text">
      {{ $t('components.registration.email-nonce.form.description') }}
    </p>
    <slot></slot>
    <div class="ds-my-xxx-small"></div>
  </form>
</template>

<script>
import gql from 'graphql-tag'
import { isEmail } from 'validator'
import { branding } from '@ocelot-social/branding'
import formValidation from '~/mixins/formValidation'

import EmailDisplayAndVerify from './EmailDisplayAndVerify'
import OcelotInput from '~/components/OcelotInput/OcelotInput.vue'

export const verifyNonceQuery = gql`
  query ($email: String!, $nonce: String!) {
    VerifyNonce(email: $email, nonce: $nonce)
  }
`
export default {
  name: 'RegistrationSlideNonce',
  mixins: [formValidation],
  components: {
    EmailDisplayAndVerify,
    OcelotInput,
  },
  props: {
    sliderData: { type: Object, required: true },
  },
  data() {
    return {
      formData: {
        nonce: '',
      },
      formSchema: {
        nonce: {
          type: 'string',
          min: branding.registration.nonceLength,
          max: branding.registration.nonceLength,
          required: true,
          message: this.$t('components.registration.email-nonce.form.validations.length', {
            nonceLength: branding.registration.nonceLength,
          }),
        },
      },
      dbRequestInProgress: false,
    }
  },
  mounted: function () {
    this.formData.nonce = this.sliderData.collectedInputData.nonce
      ? this.sliderData.collectedInputData.nonce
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
      return this.formData.nonce.length === branding.registration.nonceLength
    },
    isEmailFormat() {
      return isEmail(this.sliderData.collectedInputData.email)
    },
  },
  methods: {
    async sendValidation() {
      const { nonce } = this.formData

      this.sliderData.setSliderValuesCallback(null, { collectedInputData: { nonce } })

      let dbValidated = false
      if (this.validInput) {
        await this.handleSubmitVerify()
        dbValidated = this.sliderData.sliders[this.sliderIndex].data.response?.VerifyNonce
      }
      this.sliderData.setSliderValuesCallback(dbValidated)
    },
    async handleInput() {
      this.sendValidation()
    },
    async handleInputValid() {
      this.sendValidation()
    },
    onSubmit() {
      this.formSubmit(this.handleSubmitVerify)
    },
    async handleSubmitVerify() {
      const { email, nonce } = this.sliderData.collectedInputData
      const variables = { email, nonce }

      if (!this.dbRequestInProgress) {
        try {
          this.dbRequestInProgress = true

          const response = await this.$apollo.query({ query: verifyNonceQuery, variables })
          this.sliderData.setSliderValuesCallback(null, {
            sliderData: { request: { variables }, response: response.data },
          })

          if (this.sliderData.sliders[this.sliderIndex].data.response) {
            if (this.sliderData.sliders[this.sliderIndex].data.response.VerifyNonce) {
              // Auto-advance to next slide
              const currentIndex = this.sliderData.sliderIndex
              const nextIndex = currentIndex + 1

              if (
                this.sliderData.sliderSelectorCallback &&
                nextIndex < this.sliderData.sliders.length
              ) {
                this.sliderData.sliderSelectorCallback(nextIndex)
              }
            } else {
              this.$toast.error(
                this.$t('components.registration.email-nonce.form.validations.error', {
                  email,
                  nonce,
                }),
              )
            }
          }
        } catch (err) {
          this.sliderData.setSliderValuesCallback(false, {
            sliderData: { response: { VerifyNonce: false } },
          })

          this.$toastBackendError(err)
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

<style>
.enter-nonce {
  display: flex;
  flex-direction: column;
  margin: var(--space-large) 0 var(--space-xxx-small) 0;
}
</style>
