import Vue from 'vue'
import { shallowMount } from '@vue/test-utils'
import { getBranding, setBranding } from '@ocelot-social/branding'
import Schema from 'async-validator'
import flushPromises from 'flush-promises'
import RegistrationSlideCreate from './RegistrationSlideCreate.vue'

const localVue = global.localVue

describe('RegistrationSlideCreate', () => {
  let mocks
  let propsData
  let policyValues

  const baseCollected = () => ({
    email: 'test@example.org',
    name: '',
    password: '',
    passwordConfirmation: '',
    termsAndConditionsConfirmed: false,
    receiveCommunicationAsEmailsEtcConfirmed: false,
    locationName: '',
    inviteCode: 'INVITE',
    nonce: '1234',
  })

  const stubs = { 'nuxt-link': true }
  const Wrapper = () => shallowMount(RegistrationSlideCreate, { mocks, localVue, propsData, stubs })

  beforeEach(() => {
    policyValues = { askForRealName: false, requireLocation: false }
    mocks = {
      $t: jest.fn((key) => key),
      $env: { SUPPORT_EMAIL: 'support@example.org' },
      $policy: { get: (key) => policyValues[key] },
      $i18n: { locale: () => 'en' },
      $apollo: { mutate: jest.fn().mockResolvedValue({}) },
      $store: { dispatch: jest.fn().mockResolvedValue() },
      $toast: { success: jest.fn(), error: jest.fn() },
      $toastBackendError: jest.fn(),
      $router: { push: jest.fn() },
    }
    propsData = {
      sliderData: Vue.observable({
        collectedInputData: baseCollected(),
        // Merges the collected input like RegistrationSlider, into a new object, for the slide to
        // read it back.
        setSliderValuesCallback: jest.fn((_valid, { collectedInputData } = {}) => {
          if (!collectedInputData) return
          const { sliderData } = propsData
          sliderData.collectedInputData = {
            ...sliderData.collectedInputData,
            ...collectedInputData,
          }
        }),
        sliders: [{ data: { response: {} } }],
      }),
    }
  })

  describe('render states', () => {
    it('renders the form by default', () => {
      const wrapper = Wrapper()
      expect(wrapper.find('.create-account-card').exists()).toBe(true)
    })

    it('renders the success state', async () => {
      const wrapper = Wrapper()
      await wrapper.setData({ response: 'success' })
      expect(wrapper.find('.ds-text-success').exists()).toBe(true)
    })

    it('renders the error state', async () => {
      const wrapper = Wrapper()
      await wrapper.setData({ response: 'error' })
      expect(wrapper.find('.ds-text-danger').exists()).toBe(true)
    })
  })

  describe('mounted: hydrating from collected input', () => {
    it('fills the single name field when real names are not asked for', () => {
      propsData.sliderData.collectedInputData.name = 'Peter'
      const wrapper = Wrapper()
      expect(wrapper.vm.formData.name).toBe('Peter')
    })

    it('splits given/sur name when real names are asked for', () => {
      policyValues.askForRealName = true
      propsData.sliderData.collectedInputData.name = 'Peter\u2004Lustig'
      const wrapper = Wrapper()
      expect(wrapper.vm.formData.givenName).toBe('Peter')
      expect(wrapper.vm.formData.surName).toBe('Lustig')
    })

    it('falls back to an empty surname when the collected name has no second part', () => {
      policyValues.askForRealName = true
      propsData.sliderData.collectedInputData.name = 'Solo'
      const wrapper = Wrapper()
      expect(wrapper.vm.formData.givenName).toBe('Solo')
      expect(wrapper.vm.formData.surName).toBe('')
    })

    it('leaves the name parts empty when real names are asked for but no name was collected', () => {
      policyValues.askForRealName = true
      propsData.sliderData.collectedInputData.name = ''
      const wrapper = Wrapper()
      expect(wrapper.vm.formData.givenName).toBe('')
      expect(wrapper.vm.formData.surName).toBe('')
    })

    it('registers the slider value callback', () => {
      Wrapper()
      expect(propsData.sliderData.setSliderValuesCallback).toHaveBeenCalled()
    })
  })

  describe('computed', () => {
    it('formLocationName resolves an object value', async () => {
      const wrapper = Wrapper()
      await wrapper.setData({ locationName: { value: 'Berlin' } })
      expect(wrapper.vm.formLocationName).toBe('Berlin')
    })

    it('formLocationName resolves a direct string', async () => {
      const wrapper = Wrapper()
      await wrapper.setData({ locationName: 'Hamburg' })
      expect(wrapper.vm.formLocationName).toBe('Hamburg')
    })

    it('formLocationName falls back to empty string', async () => {
      const wrapper = Wrapper()
      await wrapper.setData({ locationName: 42 })
      expect(wrapper.vm.formLocationName).toBe('')
    })

    it('validInput is false when requirements are unmet', () => {
      const wrapper = Wrapper()
      expect(wrapper.vm.validInput).toBe(false)
    })

    it('validInput is true once all requirements (incl. required location) are met', async () => {
      policyValues.requireLocation = true
      const wrapper = Wrapper()
      await wrapper.setData({
        formData: {
          ...wrapper.vm.formData,
          name: 'Peter',
          password: 'pw',
          passwordConfirmation: 'pw',
        },
        termsAndConditionsConfirmed: true,
        receiveCommunicationAsEmailsEtcConfirmed: true,
        locationName: 'Berlin',
      })
      expect(wrapper.vm.validInput).toBeTruthy()
    })

    it('validInput checks given/sur name length when real names are required', async () => {
      policyValues.askForRealName = true
      const wrapper = Wrapper()
      await wrapper.setData({
        formData: {
          ...wrapper.vm.formData,
          givenName: 'Pe',
          surName: 'Lu',
          password: 'pw',
          passwordConfirmation: 'pw',
        },
        termsAndConditionsConfirmed: true,
        receiveCommunicationAsEmailsEtcConfirmed: true,
      })
      expect(wrapper.vm.validInput).toBeTruthy()
    })

    describe('name length (branding.user.nameLength*)', () => {
      const completeForm = (wrapper, names) =>
        wrapper.setData({
          formData: {
            ...wrapper.vm.formData,
            ...names,
            password: 'pw',
            passwordConfirmation: 'pw',
          },
          termsAndConditionsConfirmed: true,
          receiveCommunicationAsEmailsEtcConfirmed: true,
        })

      it('refuses a name shorter than the minimum, not counting surrounding spaces', async () => {
        const wrapper = Wrapper()
        await completeForm(wrapper, { name: '  Pe  ' })
        expect(wrapper.vm.validInput).toBe(false)
      })

      it('refuses a name longer than the maximum', async () => {
        const wrapper = Wrapper()
        await completeForm(wrapper, { name: 'a'.repeat(51) })
        expect(wrapper.vm.validInput).toBe(false)
        await completeForm(wrapper, { name: 'a'.repeat(50) })
        expect(wrapper.vm.validInput).toBe(true)
      })

      describe('form schema', () => {
        const validateName = (wrapper, name) =>
          new Schema({ name: wrapper.vm.formSchema.name }).validate(
            { name },
            { suppressWarning: true },
          )

        it('measures the name without surrounding spaces, like the counter', async () => {
          const wrapper = Wrapper()
          await expect(validateName(wrapper, ` ${'a'.repeat(50)} `)).resolves.toBeDefined()
          await expect(validateName(wrapper, '  ab  ')).rejects.toMatchObject({
            errors: [expect.objectContaining({ field: 'name' })],
          })
        })

        // With real names asked for, the single name field is not used and may be missing.
        it('lets a missing name through when real names are asked for', async () => {
          policyValues.askForRealName = true
          const wrapper = Wrapper()
          await expect(validateName(wrapper, undefined)).resolves.toBeDefined()
        })

        it('leaves the name in the form as it was typed', async () => {
          const wrapper = Wrapper()
          await completeForm(wrapper, { name: ` ${'a'.repeat(50)} ` })
          await new Promise((resolve) => wrapper.vm.$validateForm(resolve))

          expect(wrapper.vm.formErrors).toBeNull()
          expect(wrapper.vm.formData.name).toBe(` ${'a'.repeat(50)} `)
        })
      })

      it('counts given and surname together, as they are submitted', async () => {
        policyValues.askForRealName = true
        const wrapper = Wrapper()
        // 25 + 1 + 25 = 51
        await completeForm(wrapper, { givenName: 'a'.repeat(25), surName: 'b'.repeat(25) })
        expect(wrapper.vm.nameLength).toBe(51)
        expect(wrapper.vm.validInput).toBe(false)
      })

      // A valid form keeps its layout: the counter only appears with the error it explains.
      it('shows no counter while the name is within bounds or not yet left', async () => {
        const wrapper = Wrapper()
        await completeForm(wrapper, { name: 'Pe' })
        expect(wrapper.findComponent({ name: 'OsValidationHint' }).exists()).toBe(false)

        await completeForm(wrapper, { name: 'Peter' })
        wrapper.vm.touchField('name')
        await wrapper.vm.$nextTick()
        expect(wrapper.findComponent({ name: 'OsValidationHint' }).exists()).toBe(false)
      })

      it('shows the counter with the bounds of the brand once the name is out of them', async () => {
        const wrapper = Wrapper()
        await completeForm(wrapper, { name: 'Pe' })
        wrapper.vm.touchField('name')
        await wrapper.vm.$nextTick()

        const hint = wrapper.findComponent({ name: 'OsValidationHint' })
        expect(hint.props()).toMatchObject({
          count: 2,
          min: 3,
          max: 50,
          variant: 'danger',
          label: 'common.validations.nameLength',
        })
      })

      it('explains the bounds once the field was left out of them', async () => {
        const wrapper = Wrapper()
        await completeForm(wrapper, { name: 'Pe' })
        expect(wrapper.vm.nameErrorText).toBeNull()

        wrapper.vm.touchField('name')
        expect(wrapper.vm.nameErrorText).toBe('common.validations.nameLength')
        expect(mocks.$t).toHaveBeenCalledWith('common.validations.nameLength', { min: 3, max: 50 })

        await completeForm(wrapper, { name: 'Peter' })
        expect(wrapper.vm.nameErrorText).toBeNull()
      })

      it('explains them under the surname when real names are asked for', async () => {
        policyValues.askForRealName = true
        const wrapper = Wrapper()
        await completeForm(wrapper, { givenName: 'a'.repeat(30), surName: 'b'.repeat(30) })

        wrapper.vm.touchField('surName')
        expect(wrapper.vm.nameErrorText).toBe('common.validations.nameLength')
      })

      describe('with the bounds of a brand', () => {
        let original

        beforeEach(() => {
          original = getBranding()
          setBranding({ ...original, user: { ...original.user, nameLengthMin: 2 } })
        })

        afterEach(() => {
          setBranding(original)
        })

        it('accepts a name the default minimum would refuse', async () => {
          const wrapper = Wrapper()
          await completeForm(wrapper, { name: 'Jo' })
          expect(wrapper.vm.validInput).toBe(true)
        })
      })
    })

    it('toggles the password reveal icons', async () => {
      const wrapper = Wrapper()
      const closed = wrapper.vm.passwordIcon
      await wrapper.setData({ showPassword: true, showPasswordConfirm: true })
      expect(wrapper.vm.passwordIcon).not.toBe(closed)
      expect(wrapper.vm.passwordConfirmIcon).toBe(wrapper.vm.icons.eyeSlash)
    })
  })

  describe('watchers trigger validation', () => {
    it('re-validates on terms / communication / location changes', () => {
      const wrapper = Wrapper()
      const spy = jest.spyOn(wrapper.vm, 'sendValidation')
      const { watch } = wrapper.vm.$options
      // Watchers may be merged into arrays by Vue's option merge; normalise to a fn.
      const invoke = (key) => [].concat(watch[key]).forEach((h) => h.call(wrapper.vm))
      invoke('termsAndConditionsConfirmed')
      invoke('receiveCommunicationAsEmailsEtcConfirmed')
      invoke('locationName')
      expect(spy).toHaveBeenCalledTimes(3)
    })
  })

  describe('methods', () => {
    it('buildName joins given/sur name with the em-space when real names are asked for', () => {
      policyValues.askForRealName = true
      const wrapper = Wrapper()
      expect(wrapper.vm.buildName({ givenName: 'Peter', surName: 'Lustig' })).toBe(
        'Peter\u2004Lustig',
      )
    })

    it('buildName returns the plain name otherwise', () => {
      const wrapper = Wrapper()
      expect(wrapper.vm.buildName({ name: 'Peter' })).toBe('Peter')
    })

    it('sendValidation forwards the collected data to the slider callback', () => {
      const wrapper = Wrapper()
      propsData.sliderData.setSliderValuesCallback.mockClear()
      wrapper.vm.sendValidation()
      expect(propsData.sliderData.setSliderValuesCallback).toHaveBeenCalledWith(
        wrapper.vm.validInput,
        expect.objectContaining({ collectedInputData: expect.any(Object) }),
      )
    })

    it('handleInput and handleInputValid both re-validate', async () => {
      const wrapper = Wrapper()
      const spy = jest.spyOn(wrapper.vm, 'sendValidation')
      await wrapper.vm.handleInput()
      await wrapper.vm.handleInputValid()
      expect(spy).toHaveBeenCalledTimes(2)
    })

    it('onNextClick submits and returns true', () => {
      const wrapper = Wrapper()
      const spy = jest.spyOn(wrapper.vm, 'submit').mockImplementation(() => {})
      expect(wrapper.vm.onNextClick()).toBe(true)
      expect(spy).toHaveBeenCalled()
    })
  })

  describe('submit', () => {
    beforeEach(() => {
      jest.spyOn(global, 'setTimeout').mockImplementation((fn) => {
        fn()
        return 0
      })
    })

    afterEach(() => {
      global.setTimeout.mockRestore()
    })

    it('on success: mutates, logs in and redirects to the home page', async () => {
      const wrapper = Wrapper()
      await wrapper.vm.submit()
      await flushPromises()
      expect(mocks.$apollo.mutate).toHaveBeenCalled()
      expect(wrapper.vm.response).toBe('success')
      expect(mocks.$store.dispatch).toHaveBeenCalledWith('auth/login', {
        email: 'test@example.org',
        password: '',
      })
      expect(mocks.$router.push).toHaveBeenCalledWith('/')
    })

    // #7018, #7239: the name alone was searched in another language than it was shown in, and the
    // network got Mapbox's top result instead — "Schweiz" became Schweizer-Reneke.
    it('sends a picked place by its Mapbox id and the coordinates it was picked with', async () => {
      const wrapper = Wrapper()
      await wrapper.setData({
        locationName: { value: 'Schweiz', id: 'country.8738', lat: 46.8, lng: 8.2 },
      })
      await wrapper.vm.submit()
      await flushPromises()
      expect(mocks.$apollo.mutate.mock.calls[0][0].variables).toEqual(
        expect.objectContaining({
          locationName: 'Schweiz',
          locationId: 'country.8738',
          lat: 46.8,
          lng: 8.2,
        }),
      )
    })

    // Going back a slide and returning remounts this one from the collected input: a bare name
    // there would be searched again, and the top result taken instead of the place picked.
    it('keeps a picked place, id and coordinates, across going back and returning', async () => {
      const picked = { value: 'Schweiz', id: 'country.8738', lat: 46.8, lng: 8.2 }
      const wrapper = Wrapper()
      await wrapper.setData({ locationName: picked })
      const [, { collectedInputData }] =
        propsData.sliderData.setSliderValuesCallback.mock.calls.at(-1)
      expect(collectedInputData.locationName).toEqual(picked)

      propsData.sliderData.collectedInputData = { ...baseCollected(), ...collectedInputData }
      await Wrapper().vm.submit()
      await flushPromises()
      expect(mocks.$apollo.mutate.mock.calls[0][0].variables).toEqual(
        expect.objectContaining({ locationName: 'Schweiz', locationId: 'country.8738' }),
      )
    })

    it('on success with a public-group invite: redirects to the group', async () => {
      propsData.sliderData.sliders[0].data.response = {
        validateInviteCode: { invitedTo: { visibility: 'public', slug: 'my-group' } },
      }
      const wrapper = Wrapper()
      await wrapper.vm.submit()
      await flushPromises()
      expect(mocks.$router.push).toHaveBeenCalledWith('/groups/my-group')
    })

    it('on success: stops loading after it was taken on', async () => {
      const wrapper = Wrapper()
      await wrapper.vm.submit()
      await flushPromises()
      expect(propsData.sliderData.setSliderValuesCallback).toHaveBeenLastCalledWith(null, {
        sliderSettings: { buttonLoading: false },
      })
    })

    // #11416: the account exists at this point, only logging it in failed. That was an unhandled
    // rejection in a timeout: the button spun for good, without a word.
    describe('when logging the new account in fails', () => {
      const loginFails = (error) => mocks.$store.dispatch.mockRejectedValueOnce(error)

      const submitted = async () => {
        const wrapper = Wrapper()
        await wrapper.vm.submit()
        await flushPromises()
        return wrapper
      }

      it('says that cookies are blocked, when they are', async () => {
        // As the auth store throws it.
        loginFails(new Error(String(new Error('no-cookie'))))
        await submitted()
        expect(mocks.$toast.error).toHaveBeenCalledWith('login.no-cookie')
        expect(mocks.$toastBackendError).not.toHaveBeenCalled()
      })

      it('says what went wrong otherwise', async () => {
        const error = new Error('Network error')
        loginFails(error)
        await submitted()
        expect(mocks.$toastBackendError).toHaveBeenCalledWith(error)
        expect(mocks.$toast.error).not.toHaveBeenCalled()
      })

      it.each([
        ['blocked cookies', new Error('Error: no-cookie')],
        ['another error', new Error('Network error')],
      ])('with %s: keeps the success, stops loading, and offers to log in', async (_c, error) => {
        loginFails(error)
        const wrapper = await submitted()
        expect(wrapper.vm.response).toBe('success')
        expect(propsData.sliderData.setSliderValuesCallback).toHaveBeenLastCalledWith(null, {
          sliderSettings: { buttonLoading: false },
        })
        expect(mocks.$router.push).not.toHaveBeenCalled()
        expect(mocks.$toast.success).not.toHaveBeenCalled()
        const hint = wrapper.find('[data-test="login-failed"]')
        expect(hint.text()).toContain('components.registration.create-user-account.login-failed')
        expect(hint.find('nuxt-link-stub').attributes('to')).toBe('/login')
      })

      // A second Create would be refused, the e-mail taken, and replace the success with a
      // failed signup.
      describe('Create', () => {
        beforeEach(() => {
          loginFails(new Error('Network error'))
        })

        it('is disabled once the account is created', async () => {
          await submitted()
          expect(propsData.sliderData.setSliderValuesCallback).toHaveBeenCalledWith(false, {
            collectedInputData: { accountCreated: true },
          })
        })

        it('does not create the account again', async () => {
          const wrapper = await submitted()
          await wrapper.vm.submit()
          expect(mocks.$apollo.mutate).toHaveBeenCalledTimes(1)
          expect(wrapper.vm.response).toBe('success')
        })

        it('stays disabled, with the way to log in, when the slide is shown again', async () => {
          ;(await submitted()).destroy()
          propsData.sliderData.setSliderValuesCallback.mockClear()

          const wrapper = Wrapper()
          await wrapper.vm.$nextTick()

          expect(propsData.sliderData.setSliderValuesCallback).toHaveBeenLastCalledWith(false)
          expect(wrapper.vm.response).toBe('success')
          expect(wrapper.find('[data-test="login-failed"]').exists()).toBe(true)
          await wrapper.vm.onNextClick()
          expect(mocks.$apollo.mutate).toHaveBeenCalledTimes(1)
        })
      })
    })

    // Back on the slide while the new account is still being logged in: created, but nothing
    // failed yet.
    describe('when the slide is shown again while logging in is under way', () => {
      let login
      let first

      beforeEach(async () => {
        mocks.$store.dispatch.mockImplementationOnce(
          () =>
            new Promise((resolve, reject) => {
              login = { succeed: resolve, fail: reject }
            }),
        )
        first = Wrapper()
        first.vm.submit()
        await flushPromises()
        first.destroy()
      })

      it('shows the success, without the way to log in by hand', async () => {
        const wrapper = Wrapper()
        await wrapper.vm.$nextTick()
        expect(wrapper.vm.response).toBe('success')
        expect(wrapper.find('[data-test="login-failed"]').exists()).toBe(false)
      })

      it('offers to log in by hand once logging in failed', async () => {
        const wrapper = Wrapper()
        login.fail(new Error('Network error'))
        await flushPromises()
        expect(wrapper.find('[data-test="login-failed"]').exists()).toBe(true)
      })
    })

    it('shows no way to log in by hand when logging in worked', async () => {
      const wrapper = Wrapper()
      await wrapper.vm.submit()
      await flushPromises()
      expect(wrapper.find('[data-test="login-failed"]').exists()).toBe(false)
    })

    it('on failure: sets the error response and stops loading', async () => {
      mocks.$apollo.mutate.mockRejectedValueOnce(new Error('boom'))
      const wrapper = Wrapper()
      await wrapper.vm.submit()
      await flushPromises()
      expect(wrapper.vm.response).toBe('error')
      expect(propsData.sliderData.setSliderValuesCallback).toHaveBeenCalledWith(null, {
        sliderSettings: { buttonLoading: false },
      })
    })
  })

  describe('toggleShowPassword', () => {
    it('toggles the password field and focuses it', async () => {
      const wrapper = Wrapper()
      const focus = jest.fn()
      wrapper.vm.$refs.password = { $el: { children: [null, { children: [{ focus }] }] } }
      wrapper.vm.toggleShowPassword('password')
      expect(wrapper.vm.showPassword).toBe(true)
      await wrapper.vm.$nextTick()
      expect(focus).toHaveBeenCalled()
      expect(wrapper.emitted('focus')).toBeTruthy()
    })

    it('toggles the confirm-password field and focuses it', async () => {
      const wrapper = Wrapper()
      const focus = jest.fn()
      wrapper.vm.$refs.confirmPassword = { $el: { children: [null, { children: [{ focus }] }] } }
      wrapper.vm.toggleShowPassword('confirmPassword')
      expect(wrapper.vm.showPasswordConfirm).toBe(true)
      await wrapper.vm.$nextTick()
      expect(focus).toHaveBeenCalled()
      expect(wrapper.emitted('focus')).toBeTruthy()
    })
  })
})
