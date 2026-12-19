<template>
  <form class="enter-email" @submit.prevent novalidate>
    <p class="ds-text">
      {{ $t('components.registration.signup.form.description') }}
    </p>
    <ocelot-input
      :placeholder="$t('login.email')"
      type="email"
      id="email"
      model="email"
      name="email"
    />
    <slot></slot>
    <p class="ds-text" v-if="sliderData.collectedInputData.emailSend && !emailChanged">
      <input
        id="sendEmailAgain"
        type="checkbox"
        v-model="sendEmailAgain"
        :checked="sendEmailAgain"
      />
      <label for="sendEmailAgain">
        {{ $t('components.registration.email.form.sendEmailAgain') }}
      </label>
    </p>
    <div class="ds-my-xxx-small"></div>
  </form>
</template>

<script>
import gql from 'graphql-tag'
import metadata from '~/constants/metadata'
import { isEmail } from 'validator'
import formValidation from '~/mixins/formValidation'
import OcelotInput from '~/components/OcelotInput/OcelotInput.vue'

export const SignupMutation = gql`
  mutation ($email: String!, $locale: String!, $inviteCode: String) {
    Signup(email: $email, locale: $locale, inviteCode: $inviteCode) {
      email
    }
  }
`
export default {
  name: 'RegistrationSlideEmail',
  mixins: [formValidation],
  components: {
    OcelotInput,
  },
  props: {
    sliderData: { type: Object, required: true },
  },
  data() {
    return {
      metadata,
      formData: {
        email: '',
      },
      formSchema: {
        email: {
          type: 'email',
          required: true,
          message: this.$t('common.validations.email'),
        },
      },
      sendEmailAgain: false,
    }
  },
  mounted: function () {
    this.formData.email = this.sliderData.collectedInputData.email
      ? this.sliderData.collectedInputData.email
      : ''
    this.sendValidation()

    this.sliderData.setSliderValuesCallback(this.validInput, {
      sliderSettings: {
        ...this.buttonValues().sliderSettings,
        buttonSliderCallback: this.onNextClick,
      },
    })
  },
  watch: {
    sendEmailAgain() {
      this.setButtonValues()
    },
    emailChanged() {
      this.setButtonValues()
    },
  },
  computed: {
    sliderIndex() {
      return this.sliderData.sliderIndex // to have a shorter notation
    },
    validInput() {
      return isEmail(this.formData.email)
    },
    // The address the verification mail went to last. Kept by the slider apart from the input,
    // which holds whatever is typed and outlives this slide: from the mail's link, or from the
    // last send of this slide.
    sentTo() {
      return this.sliderData.collectedInputData.emailSentTo
    },
    // A mail was sent, but to another address than the one entered now (#10888): its code is no
    // good for this one, so the next click sends one to it — "send again" or not.
    emailChanged() {
      return (
        !!this.sliderData.collectedInputData.emailSend &&
        !!this.sentTo &&
        this.sentTo !== this.formData.email
      )
    },
  },
  methods: {
    async sendValidation() {
      const { email } = this.formData

      this.sliderData.setSliderValuesCallback(this.validInput, { collectedInputData: { email } })
    },
    async handleInput() {
      this.sendValidation()
    },
    async handleInputValid() {
      this.sendValidation()
    },
    buttonValues() {
      return {
        sliderSettings: {
          buttonTitleIdent:
            this.sliderData.collectedInputData.emailSend && !this.emailChanged
              ? this.sendEmailAgain
                ? 'components.registration.email.buttonTitle.resend'
                : 'components.registration.email.buttonTitle.skipResend'
              : 'components.registration.email.buttonTitle.send',
          buttonIcon: null,
        },
      }
    },
    setButtonValues() {
      this.sliderData.setSliderValuesCallback(this.validInput, this.buttonValues())
    },
    async onNextClick() {
      const { email } = this.formData
      const { inviteCode = null } = this.sliderData.collectedInputData
      const variables = { email, inviteCode, locale: this.$i18n.locale() }

      // Sent already, to this very address, and not asked to send again: on to the code.
      if (
        this.sliderData.collectedInputData.emailSend &&
        !this.sendEmailAgain &&
        !this.emailChanged
      ) {
        return true
      }

      try {
        this.sliderData.setSliderValuesCallback(null, {
          sliderSettings: { buttonLoading: true },
        })
        const response = await this.$apollo.mutate({ mutation: SignupMutation, variables }) // e-mail is send in loginMiddleware of backend
        this.sliderData.setSliderValuesCallback(null, {
          sliderData: { request: { variables }, response: response.data },
        })

        if (this.sliderData.sliders[this.sliderIndex].data.response) {
          this.sliderData.setSliderValuesCallback(this.validInput, {
            collectedInputData: { emailSend: true, emailSentTo: email },
          })
          this.setButtonValues()

          const { email: responseEmail } =
            this.sliderData.sliders[this.sliderIndex].data.response.Signup
          this.$toast.success(
            this.$t('components.registration.email.form.success', { email: responseEmail }),
          )
        }
        this.sliderData.setSliderValuesCallback(null, {
          sliderSettings: { buttonLoading: false },
        })
        // Changed while the mail was on its way: its code is for the address it went to, not
        // for the one entered now, so the slide stays, and the next click sends to that one.
        return this.formData.email === email
      } catch (err) {
        this.sliderData.setSliderValuesCallback(this.validInput, {
          sliderData: { request: null, response: null },
          collectedInputData: { emailSend: false, emailSentTo: null },
          sliderSettings: { buttonLoading: false },
        })
        this.setButtonValues()

        this.$toastBackendError(err)
        return false
      }
    },
  },
}
</script>
<style>
.space-top {
  margin-top: 6ex;
}
</style>
