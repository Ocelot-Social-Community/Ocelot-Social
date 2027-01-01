import { mount } from '@vue/test-utils'
import groups from './index.vue'

const localVue = global.localVue

const stubs = {
  'nuxt-link': true,
  'client-only': true,
}

describe('groups', () => {
  let wrapper
  let mocks

  beforeEach(() => {
    mocks = {
      $t: jest.fn((key) => key),
    }
  })

  describe('mount', () => {
    const Wrapper = () => {
      return mount(groups, {
        mocks,
        localVue,
        stubs,
      })
    }

    beforeEach(() => {
      wrapper = Wrapper()
    })

    it('renders', () => {
      expect(wrapper.element.tagName).toBe('DIV')
    })

    // Not there yet: a spinner, not an empty list.
    it('shows a spinner until its groups are there, then them', async () => {
      expect(wrapper.find('.os-spinner').exists()).toBe(true)
      expect(wrapper.find('.group-list').exists()).toBe(false)

      await wrapper.setData({ Group: [] })
      expect(wrapper.find('.os-spinner').exists()).toBe(false)
      expect(wrapper.find('.group-list').exists()).toBe(true)
    })
  })
})
