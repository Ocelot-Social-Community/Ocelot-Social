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

    it('shows what the open tab shows in a panel it names, the create button included', () => {
      const panel = wrapper.find('[role="tabpanel"]')
      expect(panel.attributes('id')).toBe('groups-panel')
      const tab = wrapper.find(`#${panel.attributes('aria-labelledby')}`)
      expect(tab.attributes('aria-selected')).toBe('true')
      expect(tab.attributes('aria-controls')).toBe('groups-panel')
      expect(panel.find('.group-add-button').exists()).toBe(true)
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
