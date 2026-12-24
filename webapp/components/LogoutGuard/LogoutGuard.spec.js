import Vuex from 'vuex'
import { mount } from '@vue/test-utils'
import flushPromises from 'flush-promises'

import { LEAVE_CONFIRMED } from '~/mixins/confirmLeaveIfUnsavedChanges'
import { registerReloadBlocker, registerCallBlocker } from '~/utils/reloadGuard'

import LogoutGuard from './LogoutGuard.vue'

const localVue = global.localVue

const buildStore = (phase = 'idle') =>
  new Vuex.Store({
    modules: {
      videoCall: {
        namespaced: true,
        state: () => ({ phase }),
        getters: { phase: (state) => state.phase },
        mutations: {
          SET_PHASE(state, value) {
            state.phase = value
          },
        },
      },
    },
  })

const CONFIRM = '[data-testid="os-confirm-dialog-confirm"]'
const CANCEL = '[data-testid="os-confirm-dialog-cancel"]'

const LOGOUT = { name: 'logout', params: {} }
// A page that does not ask itself, and one with confirmLeaveIfUnsavedChanges.
const FROM_PLAIN_PAGE = { matched: [{ instances: { default: {} } }] }
const FROM_ASKING_PAGE = { matched: [{ instances: { default: { confirmLeave: () => {} } } }] }

describe('LogoutGuard', () => {
  let store
  let wrapper
  let guard
  let router

  const mountGuard = () => {
    router = {
      beforeEach: jest.fn((hook) => {
        guard = hook
        return jest.fn()
      }),
      // Like Nuxt's push: it takes callbacks and returns nothing.
      push: jest.fn(() => undefined),
    }
    wrapper = mount(LogoutGuard, {
      localVue,
      store,
      mocks: { $router: router, $t: (key) => key },
      attachTo: document.body,
    })
  }

  // Starts a navigation; returns its `next`.
  const navigate = async (to, from = FROM_PLAIN_PAGE) => {
    const next = jest.fn()
    guard(to, from, next)
    await flushPromises()
    return next
  }

  // Clicks a button of the open dialog, the real ConfirmModal.
  const answer = async (button) => {
    await wrapper.find(button === 'confirm' ? CONFIRM : CANCEL).trigger('click')
    await flushPromises()
  }

  const unsavedChanges = () =>
    registerReloadBlocker(store, 'unsavedChanges', { isBlocking: () => true })

  beforeEach(() => {
    store = buildStore()
  })

  afterEach(() => {
    wrapper.destroy()
  })

  it('lets every other navigation through', async () => {
    mountGuard()
    unsavedChanges()
    const next = await navigate({ name: 'settings', params: {} })

    expect(next).toHaveBeenCalledWith()
    expect(wrapper.vm.modalData).toBeNull()
  })

  it('logs out without asking when nothing would be lost', async () => {
    mountGuard()
    const next = await navigate(LOGOUT)

    expect(next).toHaveBeenCalledWith()
    expect(wrapper.vm.modalData).toBeNull()
  })

  it('logs out without asking once the questions were answered, or nothing is left to keep', async () => {
    store = buildStore('in-call')
    registerCallBlocker(store)
    mountGuard()
    unsavedChanges()
    const next = await navigate({ name: 'logout', params: { [LEAVE_CONFIRMED]: true } })

    expect(next).toHaveBeenCalledWith()
  })

  describe('with unsaved changes', () => {
    it('asks whether to discard them, and stays when told to', async () => {
      mountGuard()
      unsavedChanges()
      const next = await navigate(LOGOUT)

      expect(wrapper.vm.modalData.titleIdent).toBe('actions.unsavedChanges.title')
      await answer('cancel')
      expect(next).toHaveBeenCalledWith(false)
    })

    it('logs out once they are discarded', async () => {
      mountGuard()
      unsavedChanges()
      const next = await navigate(LOGOUT)
      await answer('confirm')

      expect(next).toHaveBeenCalledWith()
    })

    // A second logout while the first one's question is open: the first one ends as stayed, the
    // second one asks and is answered.
    it('ends an earlier logout as stayed when a later one asks', async () => {
      mountGuard()
      unsavedChanges()
      const first = await navigate(LOGOUT)
      const second = await navigate(LOGOUT)

      expect(first).toHaveBeenCalledWith(false)
      expect(second).not.toHaveBeenCalled()
      await answer('confirm')
      expect(second).toHaveBeenCalledWith()
    })

    // The page's own beforeRouteLeave asked already: the same question is not asked twice.
    it('does not ask again when the page asked already', async () => {
      mountGuard()
      unsavedChanges()
      const next = await navigate(LOGOUT, FROM_ASKING_PAGE)

      expect(next).toHaveBeenCalledWith()
      expect(wrapper.vm.modalData).toBeNull()
    })
  })

  describe('during a call', () => {
    beforeEach(() => {
      store = buildStore('in-call')
      registerCallBlocker(store)
    })

    it('asks whether to leave it, and stays in it when told to', async () => {
      mountGuard()
      const next = await navigate(LOGOUT)

      expect(next).toHaveBeenCalledWith(false)
      expect(wrapper.vm.modalData.titleIdent).toBe('videoCall.logout.title')
      await answer('cancel')
      expect(wrapper.emitted('leave-call')).toBeFalsy()
      expect(router.push).not.toHaveBeenCalled()
    })

    it('leaves the call, then logs out', async () => {
      mountGuard()
      await navigate(LOGOUT)
      await answer('confirm')

      expect(wrapper.emitted('leave-call')).toHaveLength(1)
      expect(router.push).not.toHaveBeenCalled()

      store.commit('videoCall/SET_PHASE', 'idle')
      await flushPromises()
      expect(router.push).toHaveBeenCalledWith(
        { name: 'logout', params: { [LEAVE_CONFIRMED]: true } },
        expect.any(Function),
        expect.any(Function),
      )
    })

    // Logging out again while the call is being left for the first logout: no second question,
    // whose answer could not take the first one back. The logout still follows the call.
    it('does not ask again while the call is being left for a logout', async () => {
      mountGuard()
      await navigate(LOGOUT)
      await answer('confirm')
      const again = await navigate(LOGOUT)

      expect(again).toHaveBeenCalledWith(false)
      expect(wrapper.vm.modalData).toBeNull()
      expect(wrapper.emitted('leave-call')).toHaveLength(1)

      store.commit('videoCall/SET_PHASE', 'idle')
      await flushPromises()
      expect(router.push).toHaveBeenCalledTimes(1)
    })

    // Once leaving was called off, a later logout asks again.
    it('asks again after leaving the call was called off', async () => {
      mountGuard()
      await navigate(LOGOUT)
      await answer('confirm')
      wrapper.vm.handoverCancelled()
      await navigate(LOGOUT)

      expect(wrapper.vm.modalData.titleIdent).toBe('videoCall.logout.title')
    })

    // The last moderator closed the question who moderates next: still in the call, still logged in.
    it('does not log out when leaving the call was called off', async () => {
      mountGuard()
      await navigate(LOGOUT)
      await answer('confirm')
      wrapper.vm.handoverCancelled()

      store.commit('videoCall/SET_PHASE', 'idle')
      await flushPromises()
      expect(router.push).not.toHaveBeenCalled()
    })

    it('asks about unsaved changes first, then about the call', async () => {
      mountGuard()
      unsavedChanges()
      await navigate(LOGOUT)

      expect(wrapper.vm.modalData.titleIdent).toBe('actions.unsavedChanges.title')
      await answer('confirm')
      expect(wrapper.vm.modalData.titleIdent).toBe('videoCall.logout.title')
      // Shown, not only set: closing the first dialog does not take the second one with it.
      expect(wrapper.find(CONFIRM).text()).toBe('videoCall.logout.confirm')

      await answer('confirm')
      expect(wrapper.emitted('leave-call')).toHaveLength(1)
    })

    // Nothing left to leave: logging out follows right away, and no later call end does it.
    it('logs out right away when the call ended while the question was open', async () => {
      mountGuard()
      await navigate(LOGOUT)
      store.commit('videoCall/SET_PHASE', 'idle')
      await flushPromises()
      await answer('confirm')

      expect(wrapper.emitted('leave-call')).toBeFalsy()
      expect(router.push).toHaveBeenCalledTimes(1)
      expect(router.push).toHaveBeenCalledWith(
        { name: 'logout', params: { [LEAVE_CONFIRMED]: true } },
        expect.any(Function),
        expect.any(Function),
      )

      store.commit('videoCall/SET_PHASE', 'in-call')
      await flushPromises()
      store.commit('videoCall/SET_PHASE', 'idle')
      await flushPromises()
      expect(router.push).toHaveBeenCalledTimes(1)
    })
  })

  it('takes its hook off the router when it goes', () => {
    mountGuard()
    const remove = router.beforeEach.mock.results[0].value
    wrapper.destroy()

    expect(remove).toHaveBeenCalled()
    wrapper = mount({ render: (h) => h('div') }, { localVue })
  })
})
