<template>
  <!-- eslint-disable-next-line ocelot/unsaved-changes-guards -- a registration step, quickly filled in again -->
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
  beforeDestroy() {
    // A mail on its way when the slide goes answers a slide shown no more (see onNextClick).
    this.gone = true
  },
  watch: {
    // Whatever the title depends on — "send again" ticked, the address, or a mail answering,
    // maybe one sent by a slide shown here before — the button follows.
    buttonTitleIdent() {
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
    buttonTitleIdent() {
      if (!this.sliderData.collectedInputData.emailSend || this.emailChanged) {
        return 'components.registration.email.buttonTitle.send'
      }
      return this.sendEmailAgain
        ? 'components.registration.email.buttonTitle.resend'
        : 'components.registration.email.buttonTitle.skipResend'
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
          buttonTitleIdent: this.buttonTitleIdent,
          buttonIcon: null,
        },
      }
    },
    setButtonValues() {
      this.sliderData.setSliderValuesCallback(this.validInput, this.buttonValues())
    },
    async onNextClick() {
      // The slider's button can still carry the slide before's "valid" when it is pressed: the
      // invite slide moves on by itself, and a click a moment after lands here before mounted()
      // has told the slider about the empty address. Nothing to send then.
      if (!this.validInput) return false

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

      // The slider writes to the slide shown. Left while the mail was on its way (back to the
      // invite code, say, and maybe here again, as a new slide), what belongs to this slide is not
      // written to the one shown then, and the slider does not move on from it; the address the
      // mail went to is the slider's. And of mails sent one after another, only the last one
      // counts: an earlier one answering late changes nothing.
      const index = this.sliderIndex
      const shown = () => !this.gone && this.sliderIndex === index
      const send = (this.sliderData.collectedInputData.emailSendCount || 0) + 1
      const latest = () => this.sliderData.collectedInputData.emailSendCount === send

      try {
        this.sliderData.setSliderValuesCallback(null, {
          collectedInputData: { emailSendCount: send },
          sliderSettings: { buttonLoading: true },
        })
        const response = await this.$apollo.mutate({ mutation: SignupMutation, variables }) // e-mail is send in loginMiddleware of backend
        if (!latest()) return false
        if (shown()) {
          this.sliderData.setSliderValuesCallback(null, {
            sliderData: { request: { variables }, response: response.data },
          })
        }

        if (response.data) {
          this.sliderData.setSliderValuesCallback(shown() ? this.validInput : null, {
            collectedInputData: { emailSend: true, emailSentTo: email },
          })
          if (shown()) this.setButtonValues()

          this.$toast.success(
            this.$t('components.registration.email.form.success', {
              email: response.data.Signup.email,
            }),
          )
        }
        if (!shown()) return false
        this.sliderData.setSliderValuesCallback(null, {
          sliderSettings: { buttonLoading: false },
        })
        // Changed while the mail was on its way: its code is for the address it went to, not
        // for the one entered now, so the slide stays, and the next click sends to that one.
        return this.formData.email === email
      } catch (err) {
        if (!latest()) return false
        if (shown()) {
          this.sliderData.setSliderValuesCallback(this.validInput, {
            sliderData: { request: null, response: null },
            collectedInputData: { emailSend: false, emailSentTo: null },
            sliderSettings: { buttonLoading: false },
          })
          this.setButtonValues()
        } else {
          this.sliderData.setSliderValuesCallback(null, {
            collectedInputData: { emailSend: false, emailSentTo: null },
          })
        }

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
