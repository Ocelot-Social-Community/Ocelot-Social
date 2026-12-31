<template>
  <div v-if="response === 'success'">
    <transition name="ds-transition-fade">
      <sweetalert-icon icon="success" />
    </transition>
    <p class="ds-text ds-text-center ds-text-bold ds-text-success">
      {{ $t('components.registration.create-user-account.success') }}
    </p>
    <!-- The account exists, only logging in failed (#11416): the way to log in by hand. -->
    <div v-if="loginFailed" class="ds-mb-large ds-space-centered" data-test="login-failed">
      <p class="ds-text ds-text-center">
        {{ $t('components.registration.create-user-account.login-failed') }}
      </p>
      <nuxt-link to="/login">{{ $t('site.back-to-login') }}</nuxt-link>
    </div>
    <div class="ds-my-xxx-small"></div>
  </div>
  <div v-else-if="response === 'error'">
    <transition name="ds-transition-fade">
      <sweetalert-icon icon="error" />
    </transition>
    <p class="ds-text ds-text-center ds-text-bold ds-text-danger">
      {{ $t('components.registration.create-user-account.error') }}
    </p>
    <p class="ds-text ds-text-center">
      {{ $t('components.registration.create-user-account.help') }}
      <a :href="'mailto:' + supportEmail">{{ supportEmail }}</a>
    </p>
    <div class="ds-mb-large ds-space-centered">
      <nuxt-link to="/login">{{ $t('site.back-to-login') }}</nuxt-link>
    </div>
    <div class="ds-my-xxx-small"></div>
  </div>
  <div v-else class="create-account-card">
    <!-- eslint-disable-next-line ocelot/unsaved-changes-guards -- a registration step, quickly filled in again -->
    <form class="create-user-account" novalidate>
      <template>
        <email-display-and-verify :email="sliderData.collectedInputData.email" />

        <div v-if="askForRealName" class="full-name">
          <!-- <p>{{ $t('settings.data.realNamePlease') }}</p>-->
          <ocelot-input
            id="givenName"
            model="givenName"
            :label="$t('settings.data.givenName')"
            :placeholder="$t('settings.data.givenNamePlaceholder')"
          />
          <ocelot-input
            id="surName"
            model="surName"
            :label="$t('settings.data.surName')"
            :placeholder="$t('settings.data.surNamePlaceholder')"
            @blur="touchField('surName')"
          />
        </div>
        <ocelot-input
          v-else
          id="name"
          model="name"
          hide-error
          :label="$t('settings.data.labelName')"
          :placeholder="$t('settings.data.namePlaceholder')"
          @blur="touchField('name')"
        />
        <!-- Counts the name as it is submitted: given and surname joined by one space. Only once
             the name is out of bounds, so a valid form keeps its layout. -->
        <os-validation-hint
          v-if="nameErrorText"
          :count="nameLength"
          :min="branding.user.nameLengthMin"
          :max="branding.user.nameLengthMax"
          variant="danger"
          :label="nameErrorText"
        />
        <div class="password-wrapper">
          <ocelot-input
            id="password"
            model="password"
            :type="showPassword ? 'text' : 'password'"
            :label="$t('settings.security.change-password.label-new-password')"
            autocomplete="off"
            class="password-field"
            ref="password"
          />
          <show-password
            class="show-password-toggle with-label"
            @show-password="toggleShowPassword('password')"
            :icon="passwordIcon"
          />
        </div>
        <div class="password-wrapper">
          <ocelot-input
            id="passwordConfirmation"
            model="passwordConfirmation"
            :type="showPasswordConfirm ? 'text' : 'password'"
            :label="$t('settings.security.change-password.label-new-password-confirm')"
            autocomplete="off"
            class="password-field"
            ref="confirmPassword"
          />
          <show-password
            class="show-password-toggle with-label"
            @show-password="toggleShowPassword('confirmPassword')"
            :icon="passwordConfirmIcon"
          />
        </div>
        <password-strength
          class="password-strength"
          :password="formData.password"
          style="margin: 30px 0 20px 0"
        />

        <!-- location -->
        <location-select v-if="locationRequired" v-model="locationName" :canBeCleared="false" />

        <div class="checkbox-group">
          <div class="checkbox-item">
            <input
              id="checkbox0"
              type="checkbox"
              v-model="termsAndConditionsConfirmed"
              :checked="termsAndConditionsConfirmed"
              class="checkbox-input"
            />
            <label for="checkbox0" class="checkbox-label">
              <span class="checkbox-text">
                {{ $t('components.registration.create-user-account.termsAndCondsEtcConfirmed') }}
              </span>
              <div class="checkbox-links">
                <page-params-link :pageParams="links.TERMS_AND_CONDITIONS" forceTargetBlank>
                  {{ $t('site.termsAndConditions') }}
                </page-params-link>
                <span class="separator">•</span>
                <page-params-link :pageParams="links.DATA_PRIVACY" forceTargetBlank>
                  {{ $t('site.data-privacy') }}
                </page-params-link>
              </div>
            </label>
          </div>

          <div class="checkbox-item">
            <input
              id="checkbox1"
              type="checkbox"
              v-model="receiveCommunicationAsEmailsEtcConfirmed"
              :checked="receiveCommunicationAsEmailsEtcConfirmed"
              class="checkbox-input"
            />
            <label for="checkbox1" class="checkbox-label">
              <span class="checkbox-text">
                {{
                  $t(
                    'components.registration.create-user-account.receiveCommunicationAsEmailsEtcConfirmed',
                  )
                }}
              </span>
            </label>
          </div>
        </div>
      </template>
      <div class="ds-my-xxx-small"></div>
    </form>
  </div>
</template>

<script>
import { branding } from '@ocelot-social/branding'
import { OsValidationHint } from '@ocelot-social/ui'
import links from '~/constants/links'
import { SignupVerificationMutation } from '~/graphql/Registration.js'
import { locationName, locationPayload } from '~/utils/locationPayload'
import { isNoCookieError } from '~/utils/loginError'
import { SweetalertIcon } from 'vue-sweetalert-icons'
import PasswordStrength from '~/components/Password/Strength'
import EmailDisplayAndVerify from './EmailDisplayAndVerify'
import PageParamsLink from '~/components/_new/features/PageParamsLink/PageParamsLink'
import PasswordForm from '~/components/utils/PasswordFormHelper'
import { iconRegistry } from '~/utils/iconRegistry'
import ShowPassword from '../ShowPassword/ShowPassword.vue'
import LocationSelect from '~/components/Select/LocationSelect'
import formValidation from '~/mixins/formValidation'
import OcelotInput from '~/components/OcelotInput/OcelotInput.vue'

const threePerEmSpace = ' ' // unicode u+2004;

export default {
  name: 'RegistrationSlideCreate',
  mixins: [formValidation],
  components: {
    EmailDisplayAndVerify,
    PageParamsLink,
    PasswordStrength,
    ShowPassword,
    SweetalertIcon,
    LocationSelect,
    OcelotInput,
    OsValidationHint,
  },
  props: {
    sliderData: { type: Object, required: true },
  },
  data() {
    const passwordForm = PasswordForm({ translate: this.$t })
    return {
      branding,
      links,
      supportEmail: this.$env.SUPPORT_EMAIL,
      formData: {
        givenName: '',
        surName: '',
        name: '',
        ...passwordForm.formData,
      },
      formSchema: {
        givenName: {
          type: 'string',
          required: this.$policy.get('askForRealName') === true,
          min: 2,
        },
        surName: {
          type: 'string',
          required: this.$policy.get('askForRealName') === true,
          min: 2,
        },
        name: {
          type: 'string',
          required: this.$policy.get('askForRealName') !== true,
          // Measured trimmed, like the counter, validInput and the backend: otherwise surrounding
          // spaces mark a valid name invalid (OcelotInput's red frame), or an invalid one valid.
          // async-validator transforms a copy, so the input keeps what the user typed.
          transform: (value) => (typeof value === 'string' ? value.trim() : value),
          min: branding.user.nameLengthMin,
          max: branding.user.nameLengthMax,
        },
        ...passwordForm.formSchema,
      },
      response: null,
      // TODO: Our styleguide does not support checkmarks.
      // Integrate termsAndConditionsConfirmed into `this.formData` once we
      // have checkmarks available.
      locationName: '',
      termsAndConditionsConfirmed: false,
      receiveCommunicationAsEmailsEtcConfirmed: false,
      showPassword: false,
      showPasswordConfirm: false,
    }
  },
  mounted: function () {
    if (this.askForRealName) {
      if (this.sliderData.collectedInputData.name) {
        const split = this.sliderData.collectedInputData.name.split(threePerEmSpace)
        this.formData.givenName = split[0]
        this.formData.surName = split[1] || ''
      } else {
        this.formData.surName = ''
        this.formData.givenName = ''
      }
    } else {
      this.formData.name = this.sliderData.collectedInputData.name || ''
    }
    this.formData.password = this.sliderData.collectedInputData.password || ''
    this.formData.passwordConfirmation =
      this.sliderData.collectedInputData.passwordConfirmation || ''
    this.termsAndConditionsConfirmed =
      this.sliderData.collectedInputData.termsAndConditionsConfirmed || false
    this.receiveCommunicationAsEmailsEtcConfirmed =
      this.sliderData.collectedInputData.receiveCommunicationAsEmailsEtcConfirmed || false
    this.locationName = this.sliderData.collectedInputData.locationName || ''
    this.sendValidation()

    this.sliderData.setSliderValuesCallback(this.validInput, {
      sliderSettings: { buttonSliderCallback: this.onNextClick },
    })
    // Back here after the account was created: the success again, not the form, and the way to
    // log in by hand once logging in failed.
    if (this.sliderData.collectedInputData.accountCreated) this.showCreated()
  },
  computed: {
    // Kept by the slider, not the slide: a slide shown again while the login was under way learns
    // of it failing, too.
    loginFailed() {
      return !!this.sliderData.collectedInputData.loginFailed
    },
    formLocationName() {
      return locationName(this.locationName)
    },
    locationRequired() {
      return this.$policy.get('requireLocation') === true
    },
    askForRealName() {
      return this.$policy.get('askForRealName') === true
    },
    // The length the backend checks: the submitted name, trimmed.
    nameLength() {
      return this.buildName(this.formData).trim().length
    },
    nameInBounds() {
      const { nameLengthMin, nameLengthMax } = branding.user
      return this.nameLength >= nameLengthMin && this.nameLength <= nameLengthMax
    },
    nameErrorText() {
      const field = this.askForRealName ? 'surName' : 'name'
      if (!this.touchedFields[field] || this.nameInBounds) return null
      return this.$t('common.validations.nameLength', {
        min: branding.user.nameLengthMin,
        max: branding.user.nameLengthMax,
      })
    },
    validInput() {
      return (
        (this.askForRealName
          ? this.formData.givenName.length >= 2 && this.formData.surName.length >= 2
          : true) &&
        this.nameInBounds &&
        this.formData.password.length >= 1 &&
        this.formData.password === this.formData.passwordConfirmation &&
        this.termsAndConditionsConfirmed &&
        this.receiveCommunicationAsEmailsEtcConfirmed &&
        (this.locationRequired ? this.formLocationName : true)
      )
    },
    passwordIcon() {
      return this.showPassword ? this.icons.eyeSlash : this.icons.eye
    },
    passwordConfirmIcon() {
      return this.showPasswordConfirm ? this.icons.eyeSlash : this.icons.eye
    },
  },
  watch: {
    termsAndConditionsConfirmed() {
      this.sendValidation()
    },
    receiveCommunicationAsEmailsEtcConfirmed() {
      this.sendValidation()
    },
    locationName() {
      this.sendValidation()
    },
  },
  created() {
    this.icons = iconRegistry
  },
  methods: {
    buildName(data) {
      if (this.askForRealName) return `${data.givenName}${threePerEmSpace}${data.surName}`
      return data.name
    },
    sendValidation() {
      const { password, passwordConfirmation } = this.formData
      const name = this.buildName(this.formData)
      const { termsAndConditionsConfirmed, receiveCommunicationAsEmailsEtcConfirmed } = this
      // The field's value as it is, not just its name: coming back to this slide restores it, and a
      // bare name would make LocationSelect search it again and take Mapbox's top result (#7018).
      const { locationName } = this

      this.sliderData.setSliderValuesCallback(this.validInput, {
        collectedInputData: {
          name,
          password,
          passwordConfirmation,
          termsAndConditionsConfirmed,
          receiveCommunicationAsEmailsEtcConfirmed,
          locationName,
        },
      })
    },
    async handleInput() {
      this.sendValidation()
    },
    async handleInputValid() {
      this.sendValidation()
    },
    // The account exists: nothing to create any more (a second try would be refused, the email
    // taken, and show as a failed signup). Whether logging in failed is the slider's to say: it
    // may still be under way.
    showCreated() {
      this.response = 'success'
      this.sliderData.setSliderValuesCallback(false)
    },
    async submit() {
      if (this.sliderData.collectedInputData.accountCreated) return
      const { password } = this.formData
      const name = this.buildName(this.formData).replace(threePerEmSpace, ' ')
      const { email, inviteCode = null, nonce } = this.sliderData.collectedInputData
      const termsAndConditionsAgreedVersion = branding.termsAndConditions.version
      const locale = this.$i18n.locale()

      try {
        this.sliderData.setSliderValuesCallback(null, {
          sliderSettings: { buttonLoading: true },
        })
        await this.$apollo.mutate({
          mutation: SignupVerificationMutation,
          variables: {
            name,
            password,
            email,
            inviteCode,
            nonce,
            termsAndConditionsAgreedVersion,
            locale,
            // By its Mapbox id where one was picked, like a profile's location — the name alone
            // is what the network searched by, in another language than it was shown in (#7239).
            ...locationPayload(this.locationName),
          },
        })
      } catch (err) {
        this.sliderData.setSliderValuesCallback(null, {
          sliderSettings: { buttonLoading: false },
        })
        this.response = 'error'
        return
      }
      this.response = 'success'
      // Created: Create is no more to be pressed, here or when the slide is shown again.
      this.sliderData.setSliderValuesCallback(false, {
        collectedInputData: { accountCreated: true },
      })
      // The success is shown for a moment before the user is logged in and taken on.
      await new Promise((resolve) => setTimeout(resolve, 3000))
      await this.logIn({ email, password })
      this.sliderData.setSliderValuesCallback(null, {
        sliderSettings: { buttonLoading: false },
      })
    },
    // Logs the new account in and takes it on. The account exists whatever happens here, so a
    // failure is not a failed signup (#11416): it says why, and offers to log in by hand — it was
    // an unhandled rejection before, the button spinning for good.
    async logIn({ email, password }) {
      try {
        await this.$store.dispatch('auth/login', { email, password })
      } catch (err) {
        this.sliderData.setSliderValuesCallback(null, { collectedInputData: { loginFailed: true } })
        if (isNoCookieError(err)) {
          this.$toast.error(this.$t('login.no-cookie'))
        } else {
          this.$toastBackendError(err)
        }
        return
      }
      this.$toast.success(this.$t('login.success'))
      const { validateInviteCode } = this.sliderData.sliders[0].data.response
      if (
        validateInviteCode &&
        validateInviteCode.invitedTo &&
        validateInviteCode.invitedTo.visibility === 'public'
      ) {
        const { invitedTo } = validateInviteCode
        this.$router.push(`/groups/${invitedTo.slug}`)
      } else {
        this.$router.push('/')
      }
    },
    onNextClick() {
      this.submit()
      return true
    },
    toggleShowPassword(e) {
      if (e === 'password') {
        this.showPassword = !this.showPassword
        this.$nextTick(() => {
          this.$refs.password.$el.children[1].children[0].focus()
          this.$emit('focus')
        })
      } else {
        this.showPasswordConfirm = !this.showPasswordConfirm
        this.$nextTick(() => {
          this.$refs.confirmPassword.$el.children[1].children[0].focus()
          this.$emit('focus')
        })
      }
    },
  },
}
</script>

<style scoped>
.password-strength {
  margin-bottom: 14px;
}

.password-wrapper {
  display: flex;
  width: 100%;
  align-items: center;
  padding: 0;
  height: var(--input-height);
  margin-top: 40px;
  margin-bottom: 16px;

  .password-field {
    width: 100%;
    padding: 0;
  }

  ::v-deep .ds-input-wrap {
    bottom: 4px;
    left: -1px;
  }
}

.full-name {
  padding-bottom: var(--space-small);
}

.checkbox-group {
  margin: 20px 0;
}

.checkbox-item {
  display: flex;
  align-items: flex-start;
  margin-bottom: 16px;
  padding: 16px;
  background-color: var(--background-color-soft);
  border-radius: 8px;
  transition: background-color 0.2s ease;

  &:hover {
    background-color: var(--background-color-softer);
  }

  &:last-child {
    margin-bottom: 0;
  }
}

.checkbox-input {
  flex-shrink: 0;
  width: 18px;
  height: 18px;
  margin-right: 12px;
  margin-top: 2px; /*  Align with first line of text */
  cursor: pointer;
}

.checkbox-label {
  flex: 1;
  cursor: pointer;
  line-height: 1.5;
  color: var(--text-color-base);
}

.checkbox-text {
  display: block;
  margin-bottom: 8px;
  font-weight: 500;
}

.checkbox-links {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 0.875rem; /*  Slightly smaller text for links */

  .separator {
    color: var(--text-color-softer);
    font-size: 0.75rem;
  }
}
</style>
