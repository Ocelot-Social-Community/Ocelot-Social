import { mount } from '@vue/test-utils'

import LocaleSwitch from './LocaleSwitch.vue'
import Vuex from 'vuex'

const localVue = global.localVue

const stubs = {
  'client-only': { template: '<div><slot /></div>' },
}

describe('LocaleSwitch.vue', () => {
  let wrapper, mocks, computed, getters

  beforeEach(() => {
    mocks = {
      $i18n: {
        locale: () => 'en',
        set: jest.fn((locale) => locale),
      },
      $t: jest.fn(),
      $toast: {
        success: jest.fn((a) => a),
        error: jest.fn((a) => a),
      },
      setPlaceholderText: jest.fn(),
      $apollo: {
        mutate: jest
          .fn()
          .mockResolvedValueOnce({
            data: {
              UpdateUser: {
                locale: 'de',
              },
            },
          })
          .mockRejectedValueOnce({
            message: 'Please log in!',
          }),
      },
    }
    computed = {
      current: () => {
        return { code: 'en' }
      },
    }
    getters = {
      'auth/user': () => {
        return { id: 'u35' }
      },
    }
  })

  const Wrapper = () => {
    const store = new Vuex.Store({
      getters,
    })
    return mount(LocaleSwitch, { mocks, localVue, computed, store, stubs })
  }

  describe('with current user', () => {
    beforeEach(async () => {
      wrapper = Wrapper()
      await wrapper.vm.changeLanguage({ code: 'de' })
    })

    it("sets a user's locale", () => {
      expect(mocks.$i18n.set).toHaveBeenCalledWith('de')
    })

    it("updates the user's locale in the database", () => {
      expect(mocks.$apollo.mutate).toHaveBeenCalledTimes(1)
    })
  })

  describe('when apollo mutation fails', () => {
    beforeEach(async () => {
      wrapper = Wrapper()
      // First call succeeds (consumes mockResolvedValueOnce)
      await wrapper.vm.changeLanguage({ code: 'de' })
      // Second call fails (consumes mockRejectedValueOnce)
      await wrapper.vm.changeLanguage({ code: 'en' })
    })

    it('shows an error toast', () => {
      expect(mocks.$toast.error).toHaveBeenCalledWith('Please log in!')
    })
  })

  describe('no current user', () => {
    beforeEach(async () => {
      getters = {
        'auth/user': () => {
          return null
        },
      }
      wrapper = Wrapper()
      await wrapper.vm.changeLanguage({ code: 'de' })
    })

    it('does not send a UpdateUser mutation', () => {
      expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
    })
  })

  describe('the menu', () => {
    const entry = (name) =>
      wrapper.findAll('.os-menu-item-link').wrappers.find((link) => link.text() === name)

    beforeEach(async () => {
      wrapper = Wrapper()
      await wrapper.find('button.locale-menu').trigger('click')
    })

    it('marks the current language', () => {
      expect(entry('English').attributes('aria-current')).toBeTruthy()
      expect(entry('Deutsch').attributes('aria-current')).toBeUndefined()
    })

    it('sets the chosen language and closes', async () => {
      await entry('Deutsch').trigger('click')
      expect(mocks.$i18n.set).toHaveBeenCalledWith('de')
      expect(wrapper.find('button.locale-menu').attributes('aria-expanded')).toBe('false')
    })
  })
})
