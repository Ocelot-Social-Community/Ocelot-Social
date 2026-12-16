import { mount } from '@vue/test-utils'
import PostListMore from './PostListMore'

const localVue = global.localVue

describe('PostListMore', () => {
  let trigger

  // The infinite loader itself is the library's: a stand-in that shows every slot, hands the
  // error slot its `trigger` and can say "load the next page".
  const InfiniteLoading = {
    render(h) {
      return h('div', [this.$scopedSlots.spinner(), this.$scopedSlots.error({ trigger })])
    },
  }

  const Wrapper = (propsData = {}) =>
    mount(PostListMore, {
      localVue,
      propsData,
      mocks: { $t: (key) => key },
      stubs: { InfiniteLoading },
    })

  beforeEach(() => {
    trigger = jest.fn()
  })

  it('passes on when the next page is due, with the state to settle', () => {
    const wrapper = Wrapper()
    const $state = { loaded: jest.fn() }
    wrapper.findComponent(InfiniteLoading).vm.$emit('infinite', $state)
    expect(wrapper.emitted('infinite')).toEqual([[$state]])
  })

  it('shows a spinner, with the class it is given', () => {
    const wrapper = Wrapper({ spinnerClass: 'ds-mt-large' })
    expect(wrapper.find('.os-spinner').classes()).toContain('ds-mt-large')
  })

  // #11418: instead of the library's English "Opps, something went wrong :(".
  describe('when the next page failed', () => {
    it("says so in the user's language", () => {
      const wrapper = Wrapper()
      expect(wrapper.find('[data-test="post-list-more-error"]').text()).toContain(
        'postList.loadMoreFailed',
      )
    })

    it('tries again on a click', async () => {
      const wrapper = Wrapper()
      await wrapper.find('[data-test="post-list-more-error"] button').trigger('click')
      expect(trigger).toHaveBeenCalled()
    })
  })
})
