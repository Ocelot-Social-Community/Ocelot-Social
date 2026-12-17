import { mount } from '@vue/test-utils'
import EmailSettingsIndexPage from './index.vue'
import Vuex from 'vuex'
import { NOTHING_UNSAVED, UNSAVED, unsavedState } from '~/test/unsavedChanges'

const localVue = global.localVue

const stubs = {
  'sweetalert-icon': true,
}

describe('EmailSettingsIndexPage', () => {
  let store
  let mocks
  let wrapper

  beforeEach(() => {
    wrapper = null
    store = new Vuex.Store({
      getters: {
        'auth/user': () => {
          return { id: 'u23', email: 'some-mail@example.org' }
        },
      },
    })
    mocks = {
      $t: jest.fn((t) => t),
      $toast: {
        success: jest.fn(),
        error: jest.fn(),
      },
      $apollo: {
        mutate: jest.fn().mockResolvedValue({
          data: { AddEmailAddress: { email: 'yet-another-email@example.org' } },
        }),
      },
      $router: {
        push: jest.fn(),
      },
    }
  })

  describe('mount', () => {
    const Wrapper = () => {
      return mount(EmailSettingsIndexPage, {
        store,
        mocks,
        localVue,
        stubs,
      })
    }

    describe('unsaved changes', () => {
      beforeEach(() => {
        wrapper = Wrapper()
      })

      it('neither holds a reload nor asks before leaving while the address is the current one', () => {
        expect(unsavedState(wrapper, store)).toEqual(NOTHING_UNSAVED)
      })

      it('holds a reload and asks before leaving once another address is typed in', async () => {
        await wrapper.find('#email').setValue('yet-another-email@example.org')

        expect(unsavedState(wrapper, store)).toEqual(UNSAVED)
      })

      it('lets go again once the current address is back', async () => {
        await wrapper.find('#email').setValue('yet-another-email@example.org')
        await wrapper.find('#email').setValue('some-mail@example.org')

        expect(unsavedState(wrapper, store)).toEqual(NOTHING_UNSAVED)
      })

      it('lets go once the new address is sent', async () => {
        await wrapper.find('#email').setValue('yet-another-email@example.org')
        await wrapper.find('form').trigger('submit')
        await wrapper.vm.$nextTick()

        expect(unsavedState(wrapper, store)).toEqual(NOTHING_UNSAVED)
      })

      it('shows the save button inactive, with a hint, as long as nothing changed', async () => {
        const save = () => wrapper.find('button[type="submit"]')
        expect(save().classes()).toContain('permission-denied')

        await wrapper.find('#email').setValue('yet-another-email@example.org')

        expect(save().classes()).not.toContain('permission-denied')
      })
    })

    describe('form', () => {
      describe('submit', () => {
        beforeEach(() => {
          jest.useFakeTimers()
        })

        describe('email unchanged', () => {
          beforeEach(() => {
            wrapper = Wrapper()
            wrapper.find('form').trigger('submit')
          })

          it('displays form errors', () => {
            expect(wrapper.text()).not.toContain('settings.email.submitted')
            expect(wrapper.text()).toContain('settings.email.validation.same-email')
          })

          it('does not call $apollo.mutate', () => {
            expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
          })
        })

        describe('enter another email', () => {
          beforeEach(() => {
            wrapper = Wrapper()
            wrapper.find('#email').setValue('yet-ANOTHER-email@example.org')
            wrapper.find('form').trigger('submit')
          })

          it('delivers email to backend', () => {
            const expected = expect.objectContaining({
              variables: { email: 'yet-ANOTHER-email@example.org' },
            })
            expect(mocks.$apollo.mutate).toHaveBeenCalledWith(expected)
          })

          it('no form errors', () => {
            expect(wrapper.text()).not.toContain('settings.email.validation.same-email')
            expect(wrapper.text()).toContain('settings.email.submitted')
          })

          describe('after timeout', () => {
            beforeEach(jest.runAllTimers)

            it('redirects with response from backend', () => {
              expect(mocks.$router.push).toHaveBeenCalledWith({
                path: 'my-email-address/enter-nonce',
                query: { email: 'yet-another-email@example.org' },
              })
            })
          })
        })

        describe('backend returns an email address with markup', () => {
          const email = '<i class="injected">tom</i>&jerry@example.org'

          beforeEach(async () => {
            // Mirrors the real translation, which carries markup around the interpolated email
            mocks.$t = jest.fn((key, params) =>
              key === 'settings.email.submitted'
                ? `An e-mail has been sent to <b>${params.email}</b>.`
                : key,
            )
            mocks.$apollo.mutate = jest
              .fn()
              .mockResolvedValue({ data: { AddEmailAddress: { email } } })
            wrapper = Wrapper()
            wrapper.find('#email').setValue('yet-another-email@example.org')
            await wrapper.find('form').trigger('submit')
          })

          it('renders it as text in bold, never as HTML', () => {
            expect(wrapper.find('.injected').exists()).toBe(false)
            expect(wrapper.find('p b').text()).toBe(email)
          })
        })

        describe('if backend responds with unique constraint violation', () => {
          beforeEach(() => {
            mocks.$apollo.mutate = jest.fn().mockRejectedValue({
              message: 'GraphQL error: A user account with this email already exists.',
              graphQLErrors: [{ extensions: { errorCode: 'EMAIL_CHANGE_ADDRESS_ALREADY_IN_USE' } }],
            })
            wrapper = Wrapper()
            wrapper.find('#email').setValue('already-taken@example.org')
            wrapper.find('form').trigger('submit')
          })

          it('translates error message', () => {
            expect(wrapper.text()).toContain('registration.signup.form.errors.email-exists')
          })
        })

        describe('if backend sends any other error', () => {
          beforeEach(() => {
            mocks.$apollo.mutate = jest.fn().mockRejectedValue({
              message: 'Ouch!',
            })
            wrapper = Wrapper()
            wrapper.find('#email').setValue('already-taken@example.org')
            wrapper.find('form').trigger('submit')
          })

          it('display a toast error', () => {
            expect(mocks.$toast.error).toHaveBeenCalled()
          })
        })
      })
    })
  })
})
