import { mount } from '@vue/test-utils'
import Request from './Request'

const localVue = global.localVue

describe('Request', () => {
  let wrapper, Wrapper, mocks, stubs

  beforeEach(() => {
    mocks = {
      $toast: {
        success: jest.fn(),
        error: jest.fn(),
      },
      $t: jest.fn((t) => t),
      $apollo: {
        loading: false,
        mutate: jest.fn().mockResolvedValue({ data: { reqestPasswordReset: true } }),
      },
      $i18n: {
        locale: () => 'en',
      },
    }
    stubs = {
      LocaleSwitch: true,
      'sweetalert-icon': true,
      'client-only': true,
      'nuxt-link': true,
    }
  })

  describe('mount', () => {
    beforeEach(() => {
      jest.useFakeTimers()
    })

    Wrapper = () => {
      return mount(Request, {
        mocks,
        localVue,
        stubs,
      })
    }

    it('renders a password reset form', () => {
      wrapper = Wrapper()
      expect(wrapper.find('form').exists()).toBe(true)
    })

    describe('submit', () => {
      beforeEach(async () => {
        wrapper = Wrapper()
        wrapper.find('input#email').setValue('mail@example.org')
        await wrapper.find('form').trigger('submit')
      })

      it('calls requestPasswordReset graphql mutation', () => {
        expect(mocks.$apollo.mutate).toHaveBeenCalled()
      })

      it('delivers email to backend', () => {
        const expected = expect.objectContaining({
          variables: {
            email: 'mail@example.org',
            locale: 'en',
          },
        })
        expect(mocks.$apollo.mutate).toHaveBeenCalledWith(expected)
      })

      it('hides form to avoid re-submission', () => {
        expect(wrapper.find('form').exists()).not.toBeTruthy()
      })

      it('displays a message that a password email was requested', () => {
        const expected = [
          'components.password-reset.request.form.submitted',
          { email: 'mail@example.org' },
        ]
        expect(mocks.$t).toHaveBeenCalledWith(...expected)
      })

      describe('with an email address containing an HTML special character', () => {
        beforeEach(async () => {
          // Mirrors the real translation, which carries markup around the interpolated email
          mocks.$t = jest.fn((key, params) =>
            key === 'components.password-reset.request.form.submitted'
              ? `An e-mail has been sent to <b>${params.email}</b>`
              : key,
          )
          wrapper = Wrapper()
          wrapper.find('input#email').setValue('tom&jerry@example.org')
          await wrapper.find('form').trigger('submit')
        })

        it('escapes it before it lands in the message', () => {
          expect(mocks.$t).toHaveBeenCalledWith(
            'components.password-reset.request.form.submitted',
            { email: 'tom&amp;jerry@example.org' },
          )
        })

        it('renders it as text in bold', () => {
          expect(wrapper.find('p b').text()).toBe('tom&jerry@example.org')
        })
      })

      describe('after animation', () => {
        beforeEach(jest.runAllTimers)

        it('emits `handleSubmitted`', () => {
          expect(wrapper.emitted('handleSubmitted')).toEqual([[{ email: 'mail@example.org' }]])
        })
      })
    })

    describe('backend throws an error', () => {
      beforeEach(() => {
        mocks.$apollo.mutate = jest.fn().mockRejectedValue({
          message: 'Ouch!',
        })
        wrapper = Wrapper()
        wrapper.find('input#email').setValue('mail@gmail.com')
        wrapper.find('form').trigger('submit')
      })

      it('display a toast error', () => {
        expect(mocks.$toast.error).toHaveBeenCalled()
      })
    })
  })
})
