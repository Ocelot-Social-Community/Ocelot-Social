import Vuex from 'vuex'
import { mount } from '@vue/test-utils'
import Registration from './registration.vue'
import Vue from 'vue'
import { validateInviteCodeQuery, redeemInviteCodeMutation } from '~/graphql/inviteCodes'

const localVue = global.localVue

const stubs = {
  'client-only': true,
  'router-link': true,
  'nuxt-link': true,
  'infinite-loading': true,
}

const queryMock = jest.fn()
const mutationMock = jest.fn()

const app = {
  apolloProvider: {
    defaultClient: {
      query: queryMock,
      mutate: mutationMock,
    },
  },
}

describe('Registration', () => {
  let wrapper
  let Wrapper
  let mocks
  let asyncData
  let store
  let redirect
  let isLoggedIn
  let route

  beforeEach(() => {
    mocks = {
      $t: (key) => key,
      $i18n: {
        locale: () => 'de',
      },
      $route: {
        query: {},
      },
      $policy: { get: () => false },
      $toast: {
        error: jest.fn(),
        success: jest.fn(),
      },
    }
    asyncData = false
    isLoggedIn = false
    redirect = jest.fn()
    route = {
      query: {},
    }
  })

  describe('mount', () => {
    Wrapper = async () => {
      if (asyncData) {
        store = new Vuex.Store({
          getters: {
            'auth/isLoggedIn': () => isLoggedIn,
          },
        })
        const data = {
          method: mocks,
          overwriteSliderData: {
            collectedInputData: {
              inviteCode: null,
              email: null,
              emailSend: !!null,
              nonce: null,
            },
          },
          slideResponses: {},
          // publicRegistration / inviteRegistration are computeds (read from
          // $policy) on the component — do NOT inject them as data here, that
          // triggers Vue's "computed already defined in data" warning. Their
          // values come from the $policy mock (see beforeEach).
        }
        const aData = await Registration.asyncData({
          store,
          redirect,
          route,
          app,
        })
        Registration.data = function () {
          return { ...data, ...aData }
        }
      } else {
        Registration.data = Registration.backupData ? Registration.backupData : Registration.data
      }
      return mount(Registration, {
        mocks,
        localVue,
        stubs,
      })
    }

    describe('no "publicRegistration" and no "inviteRegistration"', () => {
      beforeEach(() => {
        mocks.$policy = {
          get: (key) => ({ publicRegistration: false, inviteRegistration: false })[key],
        }
      })

      it('no "method" query in URI show "RegistrationSlideNoPublic"', async () => {
        mocks.$route.query = {}
        wrapper = await Wrapper()
        expect(wrapper.find('.os-empty-state').exists()).toBe(true)
        expect(wrapper.find('.enter-invite').exists()).toBe(false)
        expect(wrapper.find('.enter-email').exists()).toBe(false)
      })

      describe('"method=invite-mail" in URI show "RegistrationSlideNonce"', () => {
        it('no "email" query in URI', async () => {
          mocks.$route.query = { method: 'invite-mail' }
          wrapper = await Wrapper()
          expect(wrapper.find('.enter-nonce').exists()).toBe(true)
        })

        describe('"email=user%40example.org" query in URI', () => {
          it('have email displayed', async () => {
            mocks.$route.query = { method: 'invite-mail', email: 'user@example.org' }
            wrapper = await Wrapper()
            expect(wrapper.find('.enter-nonce').text()).toContain('user@example.org')
          })

          it('"nonce=64835" query in URI have nonce in input', async () => {
            mocks.$route.query = {
              method: 'invite-mail',
              email: 'user@example.org',
              nonce: '64835',
            }
            wrapper = await Wrapper()
            await Vue.nextTick()
            const form = wrapper.find('.enter-nonce')
            expect(form.vm.formData.nonce).toEqual('64835')
          })
        })
      })

      describe('"method=invite-code" in URI show "RegistrationSlideNoPublic"', () => {
        it('no "inviteCode" query in URI', async () => {
          mocks.$route.query = { method: 'invite-code' }
          wrapper = await Wrapper()
          expect(wrapper.find('.os-empty-state').exists()).toBe(true)
        })

        it('"inviteCode=ABCDEF" query in URI', async () => {
          mocks.$route.query = { method: 'invite-code', inviteCode: 'ABCDEF' }
          wrapper = await Wrapper()
          expect(wrapper.find('.os-empty-state').exists()).toBe(true)
        })
      })
    })

    describe('no "publicRegistration" but "inviteRegistration"', () => {
      beforeEach(() => {
        mocks.$policy = {
          get: (key) => ({ publicRegistration: false, inviteRegistration: true })[key],
        }
      })

      it('no "method" query in URI show "RegistrationSlideInvite"', async () => {
        mocks.$route.query = {}
        wrapper = await Wrapper()
        expect(wrapper.find('.enter-invite').exists()).toBe(true)
        expect(wrapper.find('.enter-email').exists()).toBe(false)
      })

      describe('"method=invite-mail" in URI show "RegistrationSlideNonce"', () => {
        it('no "inviteCode" query in URI', async () => {
          mocks.$route.query = { method: 'invite-mail' }
          wrapper = await Wrapper()
          expect(wrapper.find('.enter-nonce').exists()).toBe(true)
        })

        describe('"email=user%40example.org" query in URI', () => {
          it('have email displayed', async () => {
            mocks.$route.query = { method: 'invite-mail', email: 'user@example.org' }
            wrapper = await Wrapper()
            expect(wrapper.find('.enter-nonce').text()).toContain('user@example.org')
          })

          it('"nonce=64835" query in URI have nonce in input', async () => {
            mocks.$route.query = {
              method: 'invite-mail',
              email: 'user@example.org',
              nonce: '64835',
            }
            wrapper = await Wrapper()
            await Vue.nextTick()
            const form = wrapper.find('.enter-nonce')
            expect(form.vm.formData.nonce).toEqual('64835')
          })
        })
      })

      describe('"method=invite-code" in URI show "RegistrationSlideInvite"', () => {
        it('no "inviteCode" query in URI', async () => {
          mocks.$route.query = { method: 'invite-code' }
          wrapper = await Wrapper()
          expect(wrapper.find('.enter-invite').exists()).toBe(true)
        })

        it('"inviteCode=ABCDEF" query in URI have invite code in input', async () => {
          mocks.$route.query = { method: 'invite-code', inviteCode: 'ABCDEF' }
          wrapper = await Wrapper()
          await Vue.nextTick()
          const form = wrapper.find('.enter-invite')
          expect(form.vm.formData.inviteCode).toEqual('ABCDEF')
        })
      })

      // A group invitation's mail link carries the code, the e-mail and the nonce
      // at once (#10889) — the recipient has no slide to walk through before the
      // nonce, so the slider must open directly on the nonce slide.
      describe('"method=invite-code" with "inviteCode" and "email" and "nonce" in URI show "RegistrationSlideNonce"', () => {
        it('shows the nonce slide', async () => {
          mocks.$route.query = {
            method: 'invite-code',
            inviteCode: 'ABCDEF',
            email: 'user@example.org',
            nonce: '64835',
          }
          wrapper = await Wrapper()
          expect(wrapper.find('.enter-nonce').exists()).toBe(true)
          expect(wrapper.find('.enter-invite').exists()).toBe(false)
        })

        it('have email displayed', async () => {
          mocks.$route.query = {
            method: 'invite-code',
            inviteCode: 'ABCDEF',
            email: 'user@example.org',
            nonce: '64835',
          }
          wrapper = await Wrapper()
          expect(wrapper.find('.enter-nonce').text()).toContain('user@example.org')
        })

        it('"nonce=64835" query in URI have nonce in input', async () => {
          mocks.$route.query = {
            method: 'invite-code',
            inviteCode: 'ABCDEF',
            email: 'user@example.org',
            nonce: '64835',
          }
          wrapper = await Wrapper()
          await Vue.nextTick()
          const form = wrapper.find('.enter-nonce')
          expect(form.vm.formData.nonce).toEqual('64835')
        })
      })
    })

    describe('"publicRegistration" but no "inviteRegistration"', () => {
      beforeEach(() => {
        mocks.$policy = {
          get: (key) => ({ publicRegistration: true, inviteRegistration: false })[key],
        }
      })

      it('no "method" query in URI show "RegistrationSlideEmail"', async () => {
        mocks.$route.query = {}
        wrapper = await Wrapper()
        expect(wrapper.find('.enter-email').exists()).toBe(true)
        expect(wrapper.find('.enter-invite').exists()).toBe(false)
      })

      describe('"method=invite-mail" in URI show "RegistrationSlideNonce"', () => {
        it('no "inviteCode" query in URI', async () => {
          mocks.$route.query = { method: 'invite-mail' }
          wrapper = await Wrapper()
          expect(wrapper.find('.enter-nonce').exists()).toBe(true)
        })

        describe('"email=user%40example.org" query in URI', () => {
          it('have email displayed', async () => {
            mocks.$route.query = { method: 'invite-mail', email: 'user@example.org' }
            wrapper = await Wrapper()
            expect(wrapper.find('.enter-nonce').text()).toContain('user@example.org')
          })

          it('"nonce=64835" query in URI have nonce in input', async () => {
            mocks.$route.query = {
              method: 'invite-mail',
              email: 'user@example.org',
              nonce: '64835',
            }
            wrapper = await Wrapper()
            await Vue.nextTick()
            const form = wrapper.find('.enter-nonce')
            expect(form.vm.formData.nonce).toEqual('64835')
          })
        })
      })

      describe('"method=invite-code" in URI show "RegistrationSlideEmail"', () => {
        it('no "inviteCode" query in URI', async () => {
          mocks.$route.query = { method: 'invite-code' }
          wrapper = await Wrapper()
          expect(wrapper.find('.enter-email').exists()).toBe(true)
          expect(wrapper.find('.enter-invite').exists()).toBe(false)
        })
      })
    })

    describe('"publicRegistration" and  "inviteRegistration"', () => {
      beforeEach(() => {
        mocks.$policy = {
          get: (key) => ({ publicRegistration: true, inviteRegistration: true })[key],
        }
      })

      it('no "method" query in URI show "RegistrationSlideEmail"', async () => {
        mocks.$route.query = {}
        wrapper = await Wrapper()
        expect(wrapper.find('.enter-email').exists()).toBe(true)
        expect(wrapper.find('.enter-invite').exists()).toBe(false)
      })

      describe('"method=invite-mail" in URI show "RegistrationSlideNonce"', () => {
        it('no "inviteCode" query in URI', async () => {
          mocks.$route.query = { method: 'invite-mail' }
          wrapper = await Wrapper()
          expect(wrapper.find('.enter-nonce').exists()).toBe(true)
        })

        describe('"email=user%40example.org" query in URI', () => {
          it('have email displayed', async () => {
            mocks.$route.query = { method: 'invite-mail', email: 'user@example.org' }
            wrapper = await Wrapper()
            expect(wrapper.find('.enter-nonce').text()).toContain('user@example.org')
          })

          it('"nonce=64835" query in URI have nonce in input', async () => {
            mocks.$route.query = {
              method: 'invite-mail',
              email: 'user@example.org',
              nonce: '64835',
            }
            wrapper = await Wrapper()
            await Vue.nextTick()
            const form = wrapper.find('.enter-nonce')
            expect(form.vm.formData.nonce).toEqual('64835')
          })
        })
      })

      describe('"method=invite-code" in URI show "RegistrationSlideInvite"', () => {
        it('no "inviteCode" query in URI', async () => {
          mocks.$route.query = { method: 'invite-code' }
          wrapper = await Wrapper()
          expect(wrapper.find('.enter-invite').exists()).toBe(true)
        })

        it('"inviteCode=ABCDEF" query in URI have invite code in input', async () => {
          mocks.$route.query = { method: 'invite-code', inviteCode: 'ABCDEF' }
          wrapper = await Wrapper()
          await Vue.nextTick()
          const form = wrapper.find('.enter-invite')
          expect(form.vm.formData.inviteCode).toEqual('ABCDEF')
        })
      })

      // A group invitation's mail link carries the code, the e-mail and the nonce
      // at once (#10889) — the recipient has no slide to walk through before the
      // nonce, so the slider must open directly on the nonce slide.
      describe('"method=invite-code" with "inviteCode" and "email" and "nonce" in URI show "RegistrationSlideNonce"', () => {
        it('shows the nonce slide', async () => {
          mocks.$route.query = {
            method: 'invite-code',
            inviteCode: 'ABCDEF',
            email: 'user@example.org',
            nonce: '64835',
          }
          wrapper = await Wrapper()
          expect(wrapper.find('.enter-nonce').exists()).toBe(true)
          expect(wrapper.find('.enter-invite').exists()).toBe(false)
        })

        it('have email displayed', async () => {
          mocks.$route.query = {
            method: 'invite-code',
            inviteCode: 'ABCDEF',
            email: 'user@example.org',
            nonce: '64835',
          }
          wrapper = await Wrapper()
          expect(wrapper.find('.enter-nonce').text()).toContain('user@example.org')
        })

        it('"nonce=64835" query in URI have nonce in input', async () => {
          mocks.$route.query = {
            method: 'invite-code',
            inviteCode: 'ABCDEF',
            email: 'user@example.org',
            nonce: '64835',
          }
          wrapper = await Wrapper()
          await Vue.nextTick()
          const form = wrapper.find('.enter-nonce')
          expect(form.vm.formData.nonce).toEqual('64835')
        })
      })
    })

    describe('live policy change (reactivity)', () => {
      it('remounts the slider to the new registration mode when the policy flips', async () => {
        // Reactive $policy so a change propagates through the registrationType
        // computed exactly like the real Vuex-backed $policy does.
        const policyState = Vue.observable({
          publicRegistration: false,
          inviteRegistration: false,
        })
        mocks.$policy = { get: (key) => policyState[key] }
        mocks.$route.query = {}
        wrapper = await Wrapper()

        // Everything off → the "no public registration" slide.
        expect(wrapper.find('.os-empty-state').exists()).toBe(true)
        expect(wrapper.find('.enter-email').exists()).toBe(false)

        // Admin enables public registration live; the slider must follow without
        // a page reload (relies on the :key remount in registration.vue).
        policyState.publicRegistration = true
        await Vue.nextTick()

        expect(wrapper.find('.enter-email').exists()).toBe(true)
        expect(wrapper.find('.os-empty-state').exists()).toBe(false)
      })
    })

    it('renders', async () => {
      wrapper = await Wrapper()
      expect(wrapper.find('.registration-slider')).toBeTruthy()
    })

    // The asyncTests must go last
    it('renders with asyncData and not loggedIn', async () => {
      asyncData = true
      wrapper = await Wrapper()
      expect(redirect).not.toHaveBeenCalled()
    })

    it('renders with asyncData and loggedIn', async () => {
      asyncData = true
      isLoggedIn = true
      wrapper = await Wrapper()
      expect(redirect).toHaveBeenCalledWith('/')
    })

    describe('already logged in', () => {
      beforeEach(async () => {
        asyncData = true
        isLoggedIn = true
      })

      describe('route contains personal invite code', () => {
        beforeEach(async () => {
          jest.clearAllMocks()
          queryMock.mockResolvedValue({
            data: {
              validateInviteCode: {
                invitedTo: null,
              },
            },
          })
          route.query.inviteCode = 'ABCDEF'
          wrapper = await Wrapper()
        })

        it('calls validate invite code', () => {
          expect(queryMock).toHaveBeenCalledWith({
            query: validateInviteCodeQuery,
            variables: {
              code: 'ABCDEF',
            },
          })
        })

        it('redirects to index', () => {
          expect(redirect).toHaveBeenCalledWith('/')
        })

        it('does not redeem the link', () => {
          expect(mutationMock).not.toHaveBeenCalled()
        })
      })

      describe('route contains group invite code to public group', () => {
        beforeEach(async () => {
          jest.clearAllMocks()
          queryMock.mockResolvedValue({
            data: {
              validateInviteCode: {
                invitedTo: {
                  id: 'public-group',
                  slug: 'public-group',
                  visibility: 'public',
                },
              },
            },
          })
          mutationMock.mockResolvedValue({
            data: {
              redeemInviteCode: true,
            },
          })
          route.query.inviteCode = 'ABCDEF'
          wrapper = await Wrapper()
        })

        it('calls validate invite code', () => {
          expect(queryMock).toHaveBeenCalledWith({
            query: validateInviteCodeQuery,
            variables: {
              code: 'ABCDEF',
            },
          })
        })

        it('redirects to group', () => {
          expect(redirect).toHaveBeenCalledWith('/groups/public-group/public-group')
        })

        it('redeems the code', () => {
          expect(mutationMock).toHaveBeenCalledWith({
            mutation: redeemInviteCodeMutation,
            variables: {
              code: 'ABCDEF',
            },
          })
        })
      })

      describe('route contains group invite code to closed group', () => {
        beforeEach(async () => {
          jest.clearAllMocks()
          queryMock.mockResolvedValue({
            data: {
              validateInviteCode: {
                invitedTo: {
                  id: 'closed-group',
                  slug: 'closed-group',
                  visibility: 'closed',
                },
              },
            },
          })
          mutationMock.mockResolvedValue({
            data: {
              redeemInviteCode: true,
            },
          })
          route.query.inviteCode = 'ABCDEF'
          wrapper = await Wrapper()
        })

        it('calls validate invite code', () => {
          expect(queryMock).toHaveBeenCalledWith({
            query: validateInviteCodeQuery,
            variables: {
              code: 'ABCDEF',
            },
          })
        })

        it('redirects to index', () => {
          expect(redirect).toHaveBeenCalledWith('/')
        })

        it('redeems the code', () => {
          expect(mutationMock).toHaveBeenCalledWith({
            mutation: redeemInviteCodeMutation,
            variables: {
              code: 'ABCDEF',
            },
          })
        })
      })

      describe('route contains group invite code to public group, but redeem throws', () => {
        beforeEach(async () => {
          jest.clearAllMocks()
          queryMock.mockResolvedValue({
            data: {
              validateInviteCode: {
                invitedTo: {
                  id: 'public-group',
                  slug: 'public-group',
                  visibility: 'public',
                },
              },
            },
          })
          mutationMock.mockRejectedValue({
            error: 'Aua!',
          })
          route.query.inviteCode = 'ABCDEF'
          wrapper = await Wrapper()
        })

        it('calls validate invite code', () => {
          expect(queryMock).toHaveBeenCalledWith({
            query: validateInviteCodeQuery,
            variables: {
              code: 'ABCDEF',
            },
          })
        })

        it('redirects to index', () => {
          expect(redirect).toHaveBeenCalledWith('/')
        })

        it('redeems the code', () => {
          expect(mutationMock).toHaveBeenCalledWith({
            mutation: redeemInviteCodeMutation,
            variables: {
              code: 'ABCDEF',
            },
          })
        })
      })
    })

    // copied from webapp/components/Registration/Signup.spec.js as testing template
    // describe('with invitation code', () => {
    //   let action
    //   beforeEach(() => {
    //     propsData.token = '12345'
    //     action = async () => {
    //       wrapper = Wrapper()
    //       wrapper.find('input#email').setValue('mail@example.org')
    //       await wrapper.find('form').trigger('submit')
    //       await wrapper.html()
    //     }
    //   })

    //   describe('submit', () => {
    //     it('delivers invitation code to backend', async () => {
    //       await action()
    //       const expected = expect.objectContaining({
    //         mutation: SignupMutation,
    //         variables: { email: 'mail@example.org', inviteCode: '12345' },
    //       })
    //       expect(mocks.$apollo.mutate).toHaveBeenCalledWith(expected)
    //     })

    //     describe('in case a user account with the email already exists', () => {
    //       beforeEach(() => {
    //         mocks.$apollo.mutate = jest
    //           .fn()
    //           .mockRejectedValue(
    //             new Error('UserInputError: A user account with this email already exists.'),
    //           )
    //       })

    //       it('explains the error', async () => {
    //         await action()
    //         expect(mocks.$t).toHaveBeenCalledWith(
    //           'components.registration.signup.form.errors.email-exists',
    //         )
    //       })
    //     })
    //   })
    // })
  })
})

// #10889: the link in the mail of a registration with an invite code skips the invite slide. The
// code is asked for here instead, so the last slide can take the new account into the group.
describe('Registration asyncData, from the mail link of an invite code', () => {
  const mailLink = {
    method: 'invite-code',
    inviteCode: 'ABCDEF',
    email: 'a@example.org',
    nonce: '1',
  }
  const asyncDataFor = (query) =>
    Registration.asyncData({
      store: new Vuex.Store({ getters: { 'auth/isLoggedIn': () => false } }),
      redirect: jest.fn(),
      route: { query },
      app,
    })

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('hands the invite slide the answer to the code', async () => {
    const data = { validateInviteCode: { invitedTo: { slug: 'yoga', visibility: 'public' } } }
    queryMock.mockResolvedValue({ data })

    await expect(asyncDataFor(mailLink)).resolves.toEqual({
      slideResponses: { 'enter-invite': data },
    })
    expect(queryMock).toHaveBeenCalledWith(
      expect.objectContaining({ variables: { code: 'ABCDEF' } }),
    )
  })

  it('goes on without it when the code cannot be asked for', async () => {
    queryMock.mockRejectedValue(new Error('Network error'))
    await expect(asyncDataFor(mailLink)).resolves.toEqual({})
  })

  it.each([
    ['without a nonce', { ...mailLink, nonce: undefined }],
    ['without an e-mail address', { ...mailLink, email: undefined }],
    ['for another method', { ...mailLink, method: 'invite-mail' }],
  ])('asks nothing %s, as the invite slide is shown then', async (_case, query) => {
    await expect(asyncDataFor(query)).resolves.toBeUndefined()
    expect(queryMock).not.toHaveBeenCalled()
  })

  it('passes the answers on to the slider', () => {
    const slideResponses = { 'enter-invite': { validateInviteCode: null } }
    const wrapper = mount(Registration, {
      localVue,
      stubs: { 'registration-slider': true },
      data: () => ({ slideResponses }),
      mocks: { $route: { query: {} }, $policy: { get: () => false } },
    })
    expect(wrapper.findComponent({ name: 'RegistrationSlider' }).props('slideResponses')).toBe(
      slideResponses,
    )
  })
})

// template from deleted webapp/components/Registration/CreateUserAccount.spec.js
// import { config, mount } from '@vue/test-utils'
// import Vue from 'vue'
// import { VERSION } from '~/constants/terms-and-conditions-version.js'
// import CreateUserAccount from './CreateUserAccount'
// import { SignupVerificationMutation } from '~/graphql/Registration.js'
// const localVue = global.localVue

// config.stubs['sweetalert-icon'] = '<span><slot /></span>'
// config.stubs['client-only'] = '<span><slot /></span>'
// config.stubs['nuxt-link'] = '<span><slot /></span>'

// describe('CreateUserAccount', () => {
//   let wrapper, Wrapper, mocks, propsData, stubs

//   beforeEach(() => {
//     mocks = {
//       $toast: {
//         success: jest.fn(),
//         error: jest.fn(),
//       },
//       $t: jest.fn(),
//       $apollo: {
//         loading: false,
//         mutate: jest.fn(),
//       },
//       $i18n: {
//         locale: () => 'en',
//       },
//     }
//     propsData = {}
//     stubs = {
//       LocaleSwitch: "<div class='stub'></div>",
//     }
//   })

//   describe('mount', () => {
//     Wrapper = () => {
//       return mount(CreateUserAccount, {
//         mocks,
//         propsData,
//         localVue,
//         stubs,
//       })
//     }

//     describe('given email and nonce', () => {
//       beforeEach(() => {
//         propsData.nonce = '666777'
//         propsData.email = 'sixseven@example.org'
//       })

//       it('renders a form to create a new user', () => {
//         wrapper = Wrapper()
//         expect(wrapper.find('.create-user-account').exists()).toBe(true)
//       })

//       describe('submit', () => {
//         let action
//         beforeEach(() => {
//           action = async () => {
//             wrapper = Wrapper()
//             wrapper.find('input#name').setValue('John Doe')
//             wrapper.find('input#password').setValue('hellopassword')
//             wrapper.find('textarea#about').setValue('Hello I am the `about` attribute')
//             wrapper.find('input#passwordConfirmation').setValue('hellopassword')
//             wrapper.find('input#checkbox0').setChecked()
//             wrapper.find('input#checkbox1').setChecked()
//             wrapper.find('input#checkbox2').setChecked()
//             wrapper.find('input#checkbox3').setChecked()
//             wrapper.find('input#checkbox4').setChecked()
//             await wrapper.find('form').trigger('submit')
//             await wrapper.html()
//           }
//         })

//         it('delivers data to backend', async () => {
//           await action()
//           const expected = expect.objectContaining({
//             variables: {
//               about: 'Hello I am the `about` attribute',
//               name: 'John Doe',
//               email: 'sixseven@example.org',
//               nonce: '666777',
//               password: 'hellopassword',
//               termsAndConditionsAgreedVersion: VERSION,
//               locale: 'en',
//             },
//           })
//           expect(mocks.$apollo.mutate).toHaveBeenCalledWith(expected)
//         })

//         it('calls CreateUserAccount graphql mutation', async () => {
//           await action()
//           const expected = expect.objectContaining({ mutation: SignupVerificationMutation })
//           expect(mocks.$apollo.mutate).toHaveBeenCalledWith(expected)
//         })

//         describe('in case mutation resolves', () => {
//           beforeEach(() => {
//             mocks.$apollo.mutate = jest.fn().mockResolvedValue({
//               data: {
//                 SignupVerification: {
//                   id: 'u1',
//                   name: 'John Doe',
//                   slug: 'john-doe',
//                 },
//               },
//             })
//           })

//           it('displays success', async () => {
//             await action()
//             await Vue.nextTick()
//             expect(mocks.$t).toHaveBeenCalledWith(
//               'components.registration.create-user-account.success',
//             )
//           })

//           describe('after timeout', () => {
//             beforeEach(jest.useFakeTimers)

//             it('emits `userCreated` with { password, email }', async () => {
//               await action()
//               jest.runAllTimers()
//               expect(wrapper.emitted('userCreated')).toEqual([
//                 [
//                   {
//                     email: 'sixseven@example.org',
//                     password: 'hellopassword',
//                   },
//                 ],
//               ])
//             })
//           })
//         })

//         describe('in case mutation rejects', () => {
//           beforeEach(() => {
//             mocks.$apollo.mutate = jest.fn().mockRejectedValue(new Error('Invalid nonce'))
//           })

//           it('displays form errors', async () => {
//             await action()
//             await Vue.nextTick()
//             expect(mocks.$t).toHaveBeenCalledWith(
//               'components.registration.create-user-account.error',
//             )
//           })
//         })
//       })
//     })
//   })
// })
