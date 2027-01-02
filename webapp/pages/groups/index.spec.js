import { mount } from '@vue/test-utils'
import groups from './index.vue'
import PostListMore from '~/components/PostList/PostListMore'

const localVue = global.localVue

const stubs = {
  'nuxt-link': true,
  'client-only': {
    render(h) {
      return h('div', this.$slots.default)
    },
  },
  'post-list-more': true,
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

    it('has a loader below its groups, until there are no more', async () => {
      expect(wrapper.find('.group-list').exists()).toBe(true)
      expect(wrapper.findComponent(PostListMore).exists()).toBe(true)

      await wrapper.setData({ hasMore: false })
      expect(wrapper.findComponent(PostListMore).exists()).toBe(false)
    })
  })
})
