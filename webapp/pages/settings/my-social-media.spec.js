import { mount } from '@vue/test-utils'
import flushPromises from 'flush-promises'
import MySocialMedia from './my-social-media.vue'
import Vuex from 'vuex'
import Vue from 'vue'
import MySomethingList from '~/components/_new/features/MySomethingList/MySomethingList'
import { NOTHING_UNSAVED, UNSAVED, unsavedState } from '~/test/unsavedChanges'

const localVue = global.localVue

describe('my-social-media.vue', () => {
  let wrapper
  let mocks
  let getters
  const socialMediaUrl = 'https://freeradical.zone/@mattwr18'
  const newSocialMediaUrl = 'https://twitter.com/mattwr18'
  const faviconUrl = 'https://freeradical.zone/favicon.ico'

  beforeEach(() => {
    mocks = {
      $t: jest.fn(),
      $apollo: {
        mutate: jest.fn(),
      },
      $toast: {
        error: jest.fn(),
        success: jest.fn(),
      },
    }
    getters = {
      'auth/user': () => {
        return { socialMedia: [] }
      },
    }
  })

  describe('unsaved changes', () => {
    let store
    let page

    beforeEach(() => {
      getters['auth/user'] = () => ({ socialMedia: [{ id: 's1', url: socialMediaUrl }] })
      store = new Vuex.Store({ getters, mutations: { 'auth/SET_USER': jest.fn() } })
      page = mount(MySocialMedia, { store, mocks, localVue })
    })

    it('neither holds a reload nor asks before leaving while nothing is being added or edited', () => {
      expect(unsavedState(page, store)).toEqual(NOTHING_UNSAVED)
    })

    it('neither holds nor asks for an add or edit opened but not changed', async () => {
      await page.find('[data-test="edit-button"]').trigger('click')

      expect(unsavedState(page, store)).toEqual(NOTHING_UNSAVED)
    })

    it('holds a reload and asks before leaving once a link being edited is changed', async () => {
      await page.find('[data-test="edit-button"]').trigger('click')
      await page.find('input#editSocialMedia').setValue(newSocialMediaUrl)

      expect(unsavedState(page, store)).toEqual(UNSAVED)
    })

    it('holds a reload and asks before leaving once a new link is typed in', async () => {
      await page.find('form').trigger('submit')
      await page.find('input#editSocialMedia').setValue(newSocialMediaUrl)

      expect(unsavedState(page, store)).toEqual(UNSAVED)
    })

    it('lets go once the edit is cancelled', async () => {
      await page.find('[data-test="edit-button"]').trigger('click')
      await page.find('input#editSocialMedia').setValue(newSocialMediaUrl)
      await page.find('#cancel').trigger('click')

      expect(unsavedState(page, store)).toEqual(NOTHING_UNSAVED)
    })

    it('lets go once the changed link is saved', async () => {
      mocks.$apollo.mutate.mockResolvedValue({ data: {} })
      await page.find('[data-test="edit-button"]').trigger('click')
      await page.find('input#editSocialMedia').setValue(newSocialMediaUrl)
      await page.find('form').trigger('submit')
      await flushPromises()

      expect(unsavedState(page, store)).toEqual(NOTHING_UNSAVED)
    })
  })

  describe('mount', () => {
    let form, input
    const Wrapper = () => {
      const store = new Vuex.Store({
        getters,
        mutations: { 'auth/SET_USER': jest.fn() },
      })
      return mount(MySocialMedia, {
        store,
        mocks,
        localVue,
        stubs: {
          'confirm-modal': { template: '<div class="confirm-modal-stub" />' },
        },
      })
    }

    describe('adding social media link', () => {
      beforeEach(async () => {
        wrapper = Wrapper()
        form = wrapper.find('form')
        form.trigger('submit')
        await Vue.nextTick()
        input = wrapper.find('input#editSocialMedia')
      })

      it.each([
        ['a mail address', 'mailto:someone@example.org'],
        ['a web address', 'https://example.org/profile'],
        ['a plain http address', 'http://example.org/profile'],
      ])('accepts %s, the same values the profile card renders', async (_case, url) => {
        // The form used async-validator's `type: 'url'`, whose pattern requires a `//`
        // authority — so a mailto the backend stores and the card displays could not be saved
        // here. Both sides ask ~/utils/followableUrl now.
        input.setValue(url)
        form.trigger('submit')
        await Vue.nextTick()
        await flushPromises()
        // The value itself, not just "a mutation happened": the field trims on the way out,
        // and anything that reshapes the string further — a `new URL().toString()` appending a
        // slash, a trim that takes more than whitespace — would still fire the mutation and
        // leave a bare toHaveBeenCalled() green while storing something the owner never typed.
        expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
          expect.objectContaining({ variables: { url } }),
        )
      })

      it.each([
        ['a scheme a browser must not follow', 'javascript:alert(1)'],
        ['a mailto carrying a bcc', 'mailto:someone@example.org?bcc=evil@example.tld'],
        // Right scheme, nothing to go to. Both allowed schemes and the host check reach the
        // mutation through this path; which values the rule itself accepts is settled once in
        // utils/followableUrl.spec.js, against the same corpus the backend is held to.
        ['a scheme with no host', 'https://'],
      ])('still refuses %s', async (_case, url) => {
        input.setValue(url)
        form.trigger('submit')
        await Vue.nextTick()
        expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
      })

      it('says that a link added here is published, to a screen reader as well', () => {
        // The field accepts `mailto:` now, and a mail address typed into it goes on a page
        // other people can read — the address on the account is protected, this one is not,
        // and nothing on the way in said so.
        expect(wrapper.find('#socialMediaPrivacyHint').exists()).toBe(true)
        expect(mocks.$t).toHaveBeenCalledWith('settings.social-media.privacy-hint')
        // On the control, not on the `ds-form-item` wrapper OcelotInput renders as its root:
        // an aria-describedby the input does not carry describes nothing.
        expect(input.attributes('aria-describedby')).toBe('socialMediaPrivacyHint')
      })

      it('accepts a pasted url with surrounding whitespace and stores it trimmed', async () => {
        // `new URL` strips whitespace from both ends, so this form called the value valid while
        // the backend — which matches the string as stored — refused it on save, with the space
        // invisible in the field. Trimmed before validating AND before sending, so the string
        // judged here is the string that arrives there.
        input.setValue(`  ${newSocialMediaUrl}  `)
        form.trigger('submit')
        await Vue.nextTick()
        await flushPromises()
        expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
          expect.objectContaining({ variables: { url: newSocialMediaUrl } }),
        )
      })

      it('still refuses whitespace in the middle, which no trim can fix', async () => {
        // Here `new URL` does not drop the character, it encodes it — `/a b` became `/a%20b`
        // and looked clean. The backend sees the space and rejects the row.
        input.setValue('https://example.org/a b')
        form.trigger('submit')
        await Vue.nextTick()
        expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
      })

      it('requires the link to be a valid url', async () => {
        input.setValue('some value')
        form.trigger('submit')
        await Vue.nextTick()
        expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
      })

      it('displays an error message when not saved successfully', async () => {
        mocks.$apollo.mutate.mockRejectedValue({ message: 'Ouch!' })
        input.setValue(newSocialMediaUrl)
        form.trigger('submit')
        await Vue.nextTick()
        await flushPromises()
        expect(mocks.$toast.error).toHaveBeenCalledTimes(1)
      })

      describe('success', () => {
        beforeEach(async () => {
          mocks.$apollo.mutate.mockImplementation(({ update }) => {
            if (update)
              update(null, { data: { CreateSocialMedia: { id: 's2', url: newSocialMediaUrl } } })
            return Promise.resolve({
              data: { CreateSocialMedia: { id: 's2', url: newSocialMediaUrl } },
            })
          })
          input.setValue(newSocialMediaUrl)
          form.trigger('submit')
          await Vue.nextTick()
        })

        it('sends the new url to the backend', () => {
          const expected = expect.objectContaining({
            variables: { url: newSocialMediaUrl },
          })
          expect(mocks.$apollo.mutate).toHaveBeenCalledWith(expected)
        })

        it('displays a success message', async () => {
          await flushPromises()
          expect(mocks.$toast.success).toHaveBeenCalledTimes(1)
        })

        it('switches back to list', async () => {
          await flushPromises()
          const submitButton = wrapper.find('button[data-test="add-save-button"]')
          expect(submitButton.text()).not.toContain('settings.social-media.submit')
        })
      })
    })

    describe('adding a link without the socialMedia.create permission', () => {
      beforeEach(async () => {
        mocks.$can = () => false
        // Identity $t locally so the denied-hint assertion can match the i18n key
        // without affecting the .text()-based tests elsewhere in this spec.
        mocks.$t = (key) => key
        wrapper = Wrapper()
        form = wrapper.find('form')
        form.trigger('submit') // enter add mode
        await Vue.nextTick()
        input = wrapper.find('input#editSocialMedia')
      })

      it('does not mutate and shows a denied-hint toast instead of a silent/failed submit', async () => {
        input.setValue(newSocialMediaUrl)
        form.trigger('submit')
        await Vue.nextTick()
        await flushPromises()
        expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
        expect(mocks.$toast.error).toHaveBeenCalledTimes(1)
        expect(mocks.$toast.error).toHaveBeenCalledWith('permissions.deniedHint')
      })
    })

    describe('handleInputValid', () => {
      beforeEach(() => {
        wrapper = Wrapper()
      })

      it('disables list when socialMediaUrl is empty', () => {
        const thisList = { disabled: false }
        wrapper.vm.handleInputValid(thisList, { socialMediaUrl: '' })
        expect(thisList.disabled).toBe(true)
      })

      it('enables list when socialMediaUrl has value', () => {
        const thisList = { disabled: true }
        wrapper.vm.handleInputValid(thisList, { socialMediaUrl: 'https://example.com' })
        expect(thisList.disabled).toBe(false)
      })
    })

    describe('given existing social media links', () => {
      beforeEach(() => {
        getters = {
          'auth/user': () => ({
            socialMedia: [{ id: 's1', url: socialMediaUrl, favicon: faviconUrl }],
          }),
        }
        wrapper = Wrapper()
        form = wrapper.find('form')
      })

      describe('for each link it', () => {
        it('displays the favicon', () => {
          expect(wrapper.find(`img[src="${faviconUrl}"]`).exists()).toBe(true)
        })

        it('displays the url', () => {
          expect(wrapper.find(`a[href="${socialMediaUrl}"]`).exists()).toBe(true)
        })
      })

      it('does not accept a duplicate url', async () => {
        form.trigger('submit')
        await Vue.nextTick()
        wrapper.find('input#editSocialMedia').setValue(socialMediaUrl)
        form.trigger('submit')
        await Vue.nextTick()
        expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
      })

      describe('editing social media link', () => {
        beforeEach(async () => {
          const editButton = wrapper.find('button[data-test="edit-button"]')
          editButton.trigger('click')
          await Vue.nextTick()
          input = wrapper.find('input#editSocialMedia')
        })

        it('sends the new url to the backend', async () => {
          const expected = expect.objectContaining({
            variables: { id: 's1', url: newSocialMediaUrl },
          })
          input.setValue(newSocialMediaUrl)
          form.trigger('submit')
          await Vue.nextTick()
          expect(mocks.$apollo.mutate).toHaveBeenCalledWith(expected)
        })
      })

      describe('deleting social media link', () => {
        beforeEach(async () => {
          const deleteButton = wrapper.find('button[data-test="delete-button"]')
          deleteButton.trigger('click')
          await Vue.nextTick()
        })

        it('opens the confirmation modal', () => {
          expect(wrapper.find('.confirm-modal-stub').exists()).toBe(true)
        })

        describe('when user confirms deletion', () => {
          beforeEach(async () => {
            mocks.$apollo.mutate.mockImplementation(({ update }) => {
              if (update) update(null, { data: { DeleteSocialMedia: { id: 's1' } } })
              return Promise.resolve({ data: { DeleteSocialMedia: { id: 's1' } } })
            })
            const mySomethingList = wrapper.findComponent(MySomethingList)
            mySomethingList.vm.currentModalData.buttons.confirm.callback()
            await flushPromises()
          })

          it('sends the link id to the backend', () => {
            const expected = expect.objectContaining({
              variables: { id: 's1' },
            })
            expect(mocks.$apollo.mutate).toHaveBeenCalledTimes(1)
            expect(mocks.$apollo.mutate).toHaveBeenCalledWith(expected)
          })

          it('displays a success message', () => {
            expect(mocks.$toast.success).toHaveBeenCalledTimes(1)
          })
        })

        describe('when deletion fails', () => {
          beforeEach(async () => {
            mocks.$apollo.mutate.mockRejectedValue(new Error('Network error'))
            const mySomethingList = wrapper.findComponent(MySomethingList)
            mySomethingList.vm.currentModalData.buttons.confirm.callback()
            await flushPromises()
          })

          it('displays an error message', () => {
            expect(mocks.$toast.error).toHaveBeenCalledTimes(1)
            expect(mocks.$toast.error).toHaveBeenCalledWith('Network error')
          })
        })
      })
    })
  })
})
