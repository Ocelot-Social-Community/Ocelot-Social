import Vuex from 'vuex'
import { mount } from '@vue/test-utils'
import Privacy from './privacy.vue'
import { NOTHING_UNSAVED, UNSAVED, unsavedState } from '~/test/unsavedChanges'

const localVue = global.localVue

describe('privacy.vue', () => {
  let wrapper
  let mocks
  let store

  beforeEach(() => {
    mocks = {
      $t: jest.fn(),
      $apollo: {
        mutate: jest.fn(),
      },
      $toast: {
        success: jest.fn(),
        error: jest.fn(),
      },
    }
    store = new Vuex.Store({
      getters: {
        'auth/user': () => {
          return {
            id: 'u343',
            name: 'MyAccount',
            showShoutsPublicly: true,
            showPublicGroupsOnProfile: true,
            showClosedGroupsOnProfile: true,
            showHiddenGroupsOnProfile: true,
          }
        },
      },
    })
  })

  describe('mount', () => {
    const Wrapper = () => {
      return mount(Privacy, {
        store,
        mocks,
        localVue,
      })
    }

    beforeEach(() => {
      wrapper = Wrapper()
    })

    it('renders', () => {
      expect(wrapper.classes('os-card')).toBe(true)
    })

    describe('unsaved changes', () => {
      it('neither holds a reload nor asks before leaving when nothing changed', () => {
        expect(unsavedState(wrapper, store)).toEqual(NOTHING_UNSAVED)
      })

      it('holds a reload and asks before leaving once a setting is changed', async () => {
        await wrapper.find('#show-hidden-groups').setChecked(false)

        expect(unsavedState(wrapper, store)).toEqual(UNSAVED)
      })

      it('lets go again once the setting is back as saved', async () => {
        await wrapper.find('#show-hidden-groups').setChecked(false)
        await wrapper.find('#show-hidden-groups').setChecked(true)

        expect(unsavedState(wrapper, store)).toEqual(NOTHING_UNSAVED)
      })
    })

    // Public is the default users opt out of; an account that never saved the setting has none.
    it.each([
      [undefined, true],
      [null, true],
      [false, false],
    ])('shows the shouts as shared for a stored %s: %s', (stored, shared) => {
      const ownStore = new Vuex.Store({
        getters: { 'auth/user': () => ({ id: 'u343', showShoutsPublicly: stored }) },
      })
      const own = mount(Privacy, { store: ownStore, mocks, localVue })

      expect(own.vm.shoutsAllowed).toBe(shared)
      expect(own.find('#allow-shouts').element.checked).toBe(shared)
    })

    it('clicking on submit changes shoutsAllowed to false', async () => {
      await wrapper.find('#allow-shouts').setChecked(false)
      await wrapper.find('button').trigger('click')
      expect(wrapper.vm.shoutsAllowed).toBe(false)
    })

    it('successful submit calls setCurrentUser and shows success toast', async () => {
      mocks.$apollo.mutate = jest.fn().mockImplementation(({ update }) => {
        update(null, { data: { UpdateUser: { showShoutsPublicly: false } } })
        return Promise.resolve()
      })
      store.commit = jest.fn()
      await wrapper.find('#allow-shouts').setChecked(false)
      await wrapper.find('button').trigger('click')
      expect(store.commit).toHaveBeenCalledWith(
        'auth/SET_USER',
        expect.objectContaining({ showShoutsPublicly: false }),
      )
      expect(mocks.$toast.success).toHaveBeenCalled()
    })

    it('clicking on submit with a server error shows a toast and shoutsAllowed is still true', async () => {
      mocks.$apollo.mutate = jest.fn().mockRejectedValue({ message: 'Ouch!' })
      await wrapper.find('#allow-shouts').setChecked(false)
      await wrapper.find('button').trigger('click')
      expect(mocks.$toast.error).toHaveBeenCalledWith('Ouch!')
      expect(wrapper.vm.shoutsAllowed).toBe(true)
    })
  })
})
