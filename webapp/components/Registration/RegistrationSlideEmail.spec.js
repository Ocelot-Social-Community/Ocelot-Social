import Vue from 'vue'
import { shallowMount } from '@vue/test-utils'
import RegistrationSlideEmail, { SignupMutation } from './RegistrationSlideEmail.vue'

const localVue = global.localVue

describe('RegistrationSlideEmail', () => {
  let mocks
  let sliderData

  // Merges what the slide hands over the way RegistrationSlider does, into the slide shown, so
  // the slide reads back what it wrote: the request it sent, the collected input, the button.
  // This slide is the first; the second stands for another one the user may go to.
  const slide = () => ({ validated: false, data: { request: null, response: null }, button: {} })
  const slider = (collectedInputData = {}) => {
    const data = Vue.observable({
      sliderIndex: 0,
      collectedInputData: { inviteCode: null, ...collectedInputData },
      sliders: [slide(), slide()],
      setSliderValuesCallback: jest.fn(
        (isValid, { collectedInputData, sliderData, sliderSettings } = {}) => {
          const slide = data.sliders[data.sliderIndex]
          if (isValid !== null) slide.validated = isValid
          if (collectedInputData) {
            data.collectedInputData = { ...data.collectedInputData, ...collectedInputData }
          }
          if (sliderData) {
            slide.data = {
              request: sliderData.request || slide.data.request,
              response: sliderData.response || slide.data.response,
            }
          }
          if (sliderSettings) {
            const { buttonTitleIdent, buttonLoading } = sliderSettings
            if (buttonTitleIdent !== undefined) slide.button.titleIdent = buttonTitleIdent
            if (buttonLoading !== undefined) slide.button.loading = buttonLoading
          }
        },
      ),
    })
    return data
  }

  const Wrapper = () =>
    shallowMount(RegistrationSlideEmail, { mocks, localVue, propsData: { sliderData } })

  const enter = async (wrapper, email) => {
    wrapper.vm.formData.email = email
    await wrapper.vm.handleInput()
    await wrapper.vm.$nextTick()
  }

  const sentTo = () => mocks.$apollo.mutate.mock.calls.map(([{ variables }]) => variables.email)

  const buttonTitle = () => sliderData.sliders[0].button.titleIdent

  beforeEach(() => {
    mocks = {
      $t: jest.fn((key) => key),
      $i18n: { locale: () => 'en' },
      $apollo: {
        mutate: jest.fn(async ({ variables }) => ({
          data: { Signup: { email: variables.email } },
        })),
      },
      $toast: { success: jest.fn() },
      $toastBackendError: jest.fn(),
    }
    sliderData = slider()
  })

  describe('mounted', () => {
    it('takes the collected address and asks for it to be sent', () => {
      sliderData = slider({ email: 'anna@example.org' })
      const wrapper = Wrapper()
      expect(wrapper.vm.formData.email).toBe('anna@example.org')
      expect(sliderData.sliders[0].validated).toBe(true)
      expect(buttonTitle()).toBe('components.registration.email.buttonTitle.send')
    })

    it('starts empty and invalid without one', () => {
      const wrapper = Wrapper()
      expect(wrapper.vm.formData.email).toBe('')
      expect(sliderData.sliders[0].validated).toBe(false)
    })
  })

  it('tells the slider whether the address is valid, also once the form calls it valid', async () => {
    const wrapper = Wrapper()
    wrapper.vm.formData.email = 'anna@example.org'
    await wrapper.vm.handleInputValid()
    expect(sliderData.sliders[0].validated).toBe(true)
    expect(sliderData.collectedInputData.email).toBe('anna@example.org')
  })

  describe('sending', () => {
    it('sends the mail with the address, the invite code and the locale', async () => {
      sliderData = slider({ inviteCode: 'INVITE' })
      const wrapper = Wrapper()
      await enter(wrapper, 'anna@example.org')

      await expect(wrapper.vm.onNextClick()).resolves.toBe(true)

      expect(mocks.$apollo.mutate).toHaveBeenCalledWith({
        mutation: SignupMutation,
        variables: { email: 'anna@example.org', inviteCode: 'INVITE', locale: 'en' },
      })
      expect(sliderData.collectedInputData.emailSend).toBe(true)
      expect(sliderData.collectedInputData.emailSentTo).toBe('anna@example.org')
      expect(mocks.$toast.success).toHaveBeenCalledWith(
        'components.registration.email.form.success',
      )
      expect(sliderData.sliders[0].button.loading).toBe(false)
    })

    it('sends nothing without a valid address, and stays', async () => {
      const wrapper = Wrapper()
      for (const email of ['', 'anna@']) {
        await enter(wrapper, email)
        await expect(wrapper.vm.onNextClick()).resolves.toBe(false)
      }
      expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
      expect(mocks.$toastBackendError).not.toHaveBeenCalled()
    })

    it('offers to skip sending it again, or to send it again', async () => {
      const wrapper = Wrapper()
      await enter(wrapper, 'anna@example.org')
      await wrapper.vm.onNextClick()
      await wrapper.vm.$nextTick()

      expect(buttonTitle()).toBe('components.registration.email.buttonTitle.skipResend')
      expect(wrapper.find('#sendEmailAgain').exists()).toBe(true)

      await wrapper.find('#sendEmailAgain').setChecked(true)
      expect(buttonTitle()).toBe('components.registration.email.buttonTitle.resend')
    })

    it('skips sending to the same address again', async () => {
      const wrapper = Wrapper()
      await enter(wrapper, 'anna@example.org')
      await wrapper.vm.onNextClick()

      await expect(wrapper.vm.onNextClick()).resolves.toBe(true)
      expect(sentTo()).toEqual(['anna@example.org'])
    })

    it('sends to the same address again when asked to', async () => {
      const wrapper = Wrapper()
      await enter(wrapper, 'anna@example.org')
      await wrapper.vm.onNextClick()
      await wrapper.find('#sendEmailAgain').setChecked(true)

      await wrapper.vm.onNextClick()
      expect(sentTo()).toEqual(['anna@example.org', 'anna@example.org'])
    })

    it('says what went wrong, and lets it be sent once more', async () => {
      const error = new Error('Network error')
      mocks.$apollo.mutate.mockRejectedValueOnce(error)
      const wrapper = Wrapper()
      await enter(wrapper, 'anna@example.org')

      await expect(wrapper.vm.onNextClick()).resolves.toBe(false)

      expect(mocks.$toastBackendError).toHaveBeenCalledWith(error)
      expect(sliderData.collectedInputData.emailSend).toBe(false)
      expect(sliderData.collectedInputData.emailSentTo).toBe(null)
      expect(sliderData.sliders[0].button.loading).toBe(false)
      expect(buttonTitle()).toBe('components.registration.email.buttonTitle.send')
    })

    // The input stays open while the mail is on its way: an address changed meanwhile is not
    // the one the code is for.
    describe('when the address is changed while the mail is on its way', () => {
      let wrapper
      let sending

      beforeEach(async () => {
        let deliver
        mocks.$apollo.mutate.mockImplementationOnce(
          ({ variables }) =>
            new Promise((resolve) => {
              deliver = () => resolve({ data: { Signup: { email: variables.email } } })
            }),
        )
        wrapper = Wrapper()
        await enter(wrapper, 'anna@example.org')
        sending = wrapper.vm.onNextClick()
        await enter(wrapper, 'berta@example.org')
        deliver()
      })

      it('stays on the slide', async () => {
        await expect(sending).resolves.toBe(false)
        expect(sliderData.collectedInputData.emailSentTo).toBe('anna@example.org')
      })

      it('sends to the address entered now with the next click', async () => {
        await sending
        await wrapper.vm.$nextTick()
        expect(buttonTitle()).toBe('components.registration.email.buttonTitle.send')

        await expect(wrapper.vm.onNextClick()).resolves.toBe(true)
        expect(sentTo()).toEqual(['anna@example.org', 'berta@example.org'])
      })
    })
  })

  // Back to another slide while the mail is on its way: what is this slide's is not written to
  // that one, and it is not left by the answer.
  describe('when another slide is chosen while the mail is on its way', () => {
    let wrapper
    let sending
    let answer
    const other = () => sliderData.sliders[1]

    beforeEach(async () => {
      mocks.$apollo.mutate.mockImplementationOnce(
        ({ variables }) =>
          new Promise((resolve, reject) => {
            answer = {
              deliver: () => resolve({ data: { Signup: { email: variables.email } } }),
              fail: () => reject(new Error('Network error')),
            }
          }),
      )
      wrapper = Wrapper()
      await enter(wrapper, 'anna@example.org')
      sending = wrapper.vm.onNextClick()
      // The slider shows the other slide's slot only: this one goes.
      sliderData.sliderIndex = 1
      wrapper.destroy()
    })

    it('keeps where the mail went, and leaves the other slide as it is', async () => {
      answer.deliver()
      await expect(sending).resolves.toBe(false)

      expect(sliderData.collectedInputData).toMatchObject({
        emailSend: true,
        emailSentTo: 'anna@example.org',
      })
      expect(mocks.$toast.success).toHaveBeenCalled()
      expect(other()).toEqual(slide())
    })

    it('says what went wrong, and leaves the other slide as it is', async () => {
      answer.fail()
      await expect(sending).resolves.toBe(false)

      expect(mocks.$toastBackendError).toHaveBeenCalled()
      expect(sliderData.collectedInputData).toMatchObject({ emailSend: false, emailSentTo: null })
      expect(other()).toEqual(slide())
    })
  })

  // A mail held on its way, to answer when the test says so.
  const holdMail = () => {
    const answer = {}
    mocks.$apollo.mutate.mockImplementationOnce(
      ({ variables }) =>
        new Promise((resolve, reject) => {
          answer.deliver = () => resolve({ data: { Signup: { email: variables.email } } })
          answer.fail = () => reject(new Error('Network error'))
        }),
    )
    return answer
  }

  // Away and back while the mail was on its way: the slide shown now is a new one, with an
  // address of its own; the old one's answer does not speak for it.
  describe('when the slide is shown anew while the mail is on its way', () => {
    let answer
    let sending
    let wrapper

    beforeEach(async () => {
      answer = holdMail()
      const first = Wrapper()
      await enter(first, 'anna@example.org')
      sending = first.vm.onNextClick()
      sliderData.sliderIndex = 1
      first.destroy()
      sliderData.sliderIndex = 0
      wrapper = Wrapper()
      await enter(wrapper, 'berta@')
    })

    it('neither validates nor leaves the new slide', async () => {
      answer.deliver()
      await expect(sending).resolves.toBe(false)
      expect(sliderData.sliders[0].validated).toBe(false)
    })

    it('offers to skip, once the mail went to the address entered here', async () => {
      await enter(wrapper, 'anna@example.org')
      expect(buttonTitle()).toBe('components.registration.email.buttonTitle.send')

      answer.deliver()
      await sending
      await wrapper.vm.$nextTick()

      expect(buttonTitle()).toBe('components.registration.email.buttonTitle.skipResend')
      await expect(wrapper.vm.onNextClick()).resolves.toBe(true)
      expect(sentTo()).toEqual(['anna@example.org'])
    })

    it('keeps where the mail went, so the new address is sent to', async () => {
      answer.deliver()
      await sending
      await enter(wrapper, 'berta@example.org')

      expect(sliderData.collectedInputData.emailSentTo).toBe('anna@example.org')
      expect(buttonTitle()).toBe('components.registration.email.buttonTitle.send')
    })
  })

  // Of mails sent one after another, the last one counts: an earlier one answering late does
  // not change where the mail went.
  describe('when an earlier mail answers after a later one', () => {
    let answer
    let earlier
    let wrapper

    beforeEach(async () => {
      answer = holdMail()
      wrapper = Wrapper()
      await enter(wrapper, 'anna@example.org')
      earlier = wrapper.vm.onNextClick()
      await enter(wrapper, 'berta@example.org')
      await wrapper.vm.onNextClick()
    })

    it('goes on with the later one', () => {
      expect(sentTo()).toEqual(['anna@example.org', 'berta@example.org'])
    })

    it('keeps the later address, when it arrives', async () => {
      answer.deliver()
      await expect(earlier).resolves.toBe(false)
      expect(sliderData.collectedInputData).toMatchObject({
        emailSend: true,
        emailSentTo: 'berta@example.org',
      })
      expect(mocks.$toast.success).toHaveBeenCalledTimes(1)
    })

    it('keeps the later address, when it fails', async () => {
      answer.fail()
      await expect(earlier).resolves.toBe(false)
      expect(sliderData.collectedInputData).toMatchObject({
        emailSend: true,
        emailSentTo: 'berta@example.org',
      })
      expect(mocks.$toastBackendError).not.toHaveBeenCalled()
    })
  })

  // #10888: the code of the first mail does not fit the new address, so a changed address is
  // sent to, without "send again" being ticked.
  describe('when the address is changed after the mail was sent', () => {
    let wrapper

    beforeEach(async () => {
      wrapper = Wrapper()
      await enter(wrapper, 'anna@example.org')
      await wrapper.vm.onNextClick()
      await enter(wrapper, 'berta@example.org')
    })

    it('sends a mail to the new address', async () => {
      await expect(wrapper.vm.onNextClick()).resolves.toBe(true)
      expect(sentTo()).toEqual(['anna@example.org', 'berta@example.org'])
      expect(sliderData.sliders[0].data.request.variables.email).toBe('berta@example.org')
    })

    it('says it will send, and hides "send again", which does not apply', () => {
      expect(buttonTitle()).toBe('components.registration.email.buttonTitle.send')
      expect(wrapper.find('#sendEmailAgain').exists()).toBe(false)
    })

    it('skips sending again once the new address has its mail', async () => {
      await wrapper.vm.onNextClick()
      await wrapper.vm.$nextTick()

      expect(buttonTitle()).toBe('components.registration.email.buttonTitle.skipResend')
      await wrapper.vm.onNextClick()
      expect(sentTo()).toEqual(['anna@example.org', 'berta@example.org'])
    })

    it('skips sending when the address is changed back', async () => {
      await enter(wrapper, 'anna@example.org')

      expect(buttonTitle()).toBe('components.registration.email.buttonTitle.skipResend')
      await wrapper.vm.onNextClick()
      expect(sentTo()).toEqual(['anna@example.org'])
    })
  })

  // Opened from the link in the mail: sent already, but by no request of this slider.
  describe('when the mail was sent before the slider was opened', () => {
    beforeEach(() => {
      sliderData = slider({
        email: 'anna@example.org',
        emailSend: true,
        emailSentTo: 'anna@example.org',
      })
    })

    it('skips sending to that address', async () => {
      const wrapper = Wrapper()
      expect(buttonTitle()).toBe('components.registration.email.buttonTitle.skipResend')
      await wrapper.vm.onNextClick()
      expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
    })

    it('sends to another address', async () => {
      const wrapper = Wrapper()
      await enter(wrapper, 'berta@example.org')
      await wrapper.vm.onNextClick()
      expect(sentTo()).toEqual(['berta@example.org'])
    })

    // Back to the invite slide and here again: the input kept the new address, the mail still
    // went to the old one.
    it('still sends to another address after the slide was left and shown again', async () => {
      const first = Wrapper()
      await enter(first, 'berta@example.org')
      first.destroy()

      const wrapper = Wrapper()
      expect(wrapper.vm.formData.email).toBe('berta@example.org')
      expect(buttonTitle()).toBe('components.registration.email.buttonTitle.send')
      await wrapper.vm.onNextClick()
      expect(sentTo()).toEqual(['berta@example.org'])
    })
  })
})
