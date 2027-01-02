import { mount } from '@vue/test-utils'
import PostListMore, { MIN_RETRY_MS } from './PostListMore'
import OfflineIcon from '~/static/img/empty/offline.svg'

const localVue = global.localVue

describe('PostListMore', () => {
  let trigger, $state, wrapper

  // The infinite loader itself is the library's: a stand-in that shows every slot and hands the
  // error slot its `trigger`.
  const InfiniteLoading = {
    render(h) {
      return h('div', [this.$scopedSlots.spinner(), this.$scopedSlots.error({ trigger })])
    },
  }

  const Wrapper = (propsData = {}) =>
    mount(PostListMore, {
      localVue,
      propsData,
      mocks: { $t: (key) => key, $backendError: (error) => `backendError(${error.message})` },
      stubs: { InfiniteLoading },
    })

  const loader = () => wrapper.findComponent(InfiniteLoading).vm
  // The loader asks for the next page; what the list got to settle it.
  const ask = () => {
    loader().$emit('infinite', $state)
    const asks = wrapper.emitted('infinite')
    return asks[asks.length - 1][0]
  }
  const spinnerSlot = () => wrapper.find('.post-list-more__error:not([data-test])')
  const errorSlot = () => wrapper.find('[data-test="post-list-more-error"]')
  const clickRetry = () => errorSlot().find('button').trigger('click')
  // What the error slot says: its message, its cause, and the icon it shows.
  const shown = (slot = errorSlot()) => ({
    message: slot.find('.os-empty-state__message').text(),
    cause: slot.find('.ds-text-size-small').exists()
      ? slot.find('.ds-text-size-small').text()
      : null,
    icon: slot.findComponent(OfflineIcon).exists()
      ? 'offline'
      : slot
          .find('img')
          .attributes('src')
          .match(/([a-z]+)\.svg$/)[1],
  })
  const plain = { message: 'postList.loadMoreFailed', cause: null, icon: 'docs' }

  beforeEach(() => {
    jest.useFakeTimers()
    $state = { loaded: jest.fn(), complete: jest.fn(), error: jest.fn(), reset: jest.fn() }
    // A loader in view asks again on a try again.
    trigger = jest.fn(() => loader().$emit('infinite', $state))
  })

  // As apollo-client rejects: an error with the network's or the server's failure on it.
  const offline = Object.assign(new Error('Failed to fetch'), { networkError: new Error() })
  const forbidden = Object.assign(new Error('Not allowed'), { graphQLErrors: [{}] })

  afterEach(() => jest.useRealTimers())

  it('says what failed to load, when its list names it', async () => {
    wrapper = Wrapper({ message: 'No more entries.' })
    ask().error(offline)
    await wrapper.vm.$nextTick()
    expect(shown().message).toBe('No more entries.')
  })

  it('passes on when the next page is due, with a state that settles the loader', () => {
    wrapper = Wrapper()
    const state = ask()
    state.loaded()
    state.complete()
    state.error()
    state.reset()
    expect($state.loaded).toHaveBeenCalled()
    expect($state.complete).toHaveBeenCalled()
    expect($state.error).toHaveBeenCalled()
    expect($state.reset).toHaveBeenCalled()
  })

  it('shows a spinner, with the class it is given', () => {
    wrapper = Wrapper({ spinnerClass: 'ds-mt-large' })
    expect(wrapper.find('.os-spinner').classes()).toContain('ds-mt-large')
  })

  // #11418: instead of the library's English "Opps, something went wrong :(".
  describe('when the next page failed', () => {
    beforeEach(() => {
      wrapper = Wrapper()
    })

    it("says so in the user's language", () => {
      expect(shown()).toEqual(plain)
    })

    // The same message for every failure; the cause and the icon tell them apart.
    it.each([
      ['no connection', offline, 'Failed to fetch', 'offline'],
      ['what the server answered', forbidden, 'Not allowed', 'docs'],
    ])('names its cause: %s', async (_case, error, message, icon) => {
      ask().error(error)
      await wrapper.vm.$nextTick()
      expect(shown()).toEqual({
        message: 'postList.loadMoreFailed',
        cause: `backendError(${message})`,
        icon,
      })
    })

    it('does not show the internal text of an error that did not come from the backend', async () => {
      ask().error(new TypeError('x is undefined'))
      await wrapper.vm.$nextTick()
      expect(shown()).toEqual(plain)
    })

    it('tries again on a click', async () => {
      await clickRetry()
      expect(trigger).toHaveBeenCalled()
      expect(wrapper.emitted('infinite')).toHaveLength(1)
    })

    // Swapping the message for a smaller spinner made the page jump, and the header show and hide.
    it('keeps the message in place while trying again, with the button busy', async () => {
      await clickRetry()
      expect(shown(spinnerSlot())).toEqual(plain)
      expect(spinnerSlot().find('button').attributes('disabled')).toBeDefined()
      expect(wrapper.find('.os-spinner.ds-mt-large').exists()).toBe(false)
    })

    describe('and fails again', () => {
      let state

      beforeEach(async () => {
        await clickRetry()
        state = wrapper.emitted('infinite')[0][0]
        state.error(offline)
      })

      it('stays busy for a moment, so the try can be seen', async () => {
        jest.advanceTimersByTime(MIN_RETRY_MS - 1)
        await wrapper.vm.$nextTick()
        expect($state.error).not.toHaveBeenCalled()
        expect(spinnerSlot().exists()).toBe(true)
      })

      it('then shows the message again, with its cause', async () => {
        jest.advanceTimersByTime(MIN_RETRY_MS)
        await wrapper.vm.$nextTick()
        expect($state.error).toHaveBeenCalled()
        expect(spinnerSlot().exists()).toBe(false)
        expect(shown()).toEqual({
          message: 'postList.loadMoreFailed',
          cause: 'backendError(Failed to fetch)',
          icon: 'offline',
        })
      })

      it('does not settle a loader that is gone', () => {
        wrapper.destroy()
        jest.advanceTimersByTime(MIN_RETRY_MS)
        expect($state.error).not.toHaveBeenCalled()
      })
    })

    // The same block, busy: same height, so nothing moves.
    it('shows the same cause and icon while trying again', async () => {
      ask().error(offline)
      await wrapper.vm.$nextTick()
      const failed = shown()
      await clickRetry()
      expect(shown(spinnerSlot())).toEqual(failed)
    })

    it.each(['loaded', 'complete'])('is back to normal when the try %s', async (settle) => {
      await clickRetry()
      wrapper.emitted('infinite')[0][0].error(offline)
      jest.advanceTimersByTime(MIN_RETRY_MS)
      await clickRetry()
      wrapper.emitted('infinite')[1][0][settle]()
      await wrapper.vm.$nextTick()

      expect($state[settle]).toHaveBeenCalled()
      expect(spinnerSlot().exists()).toBe(false)
      expect(shown()).toEqual(plain)
    })

    it('is not busy when the loader, out of view, did not ask', async () => {
      trigger = jest.fn()
      wrapper = Wrapper()
      await clickRetry()
      expect(spinnerSlot().exists()).toBe(false)
    })
  })
})
