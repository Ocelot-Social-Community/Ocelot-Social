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

    it('has a loader below its groups, until there are no more', async () => {
      expect(wrapper.find('.group-list').exists()).toBe(true)
      expect(wrapper.findComponent(PostListMore).exists()).toBe(true)

      await wrapper.setData({ hasMore: false })
      expect(wrapper.findComponent(PostListMore).exists()).toBe(false)
    })
  })
})
