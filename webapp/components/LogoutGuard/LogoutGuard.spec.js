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
      push: jest.fn(() => Promise.resolve()),
    }
    wrapper = mount(LogoutGuard, {
      localVue,
      store,
      mocks: { $router: router, $t: (key) => key },
      stubs: { ConfirmModal: true },
    })
  }

  // Starts a navigation; returns its `next`.
  const navigate = async (to, from = FROM_PLAIN_PAGE) => {
    const next = jest.fn()
    guard(to, from, next)
    await flushPromises()
    return next
  }

  const answer = async (button) => {
    wrapper.vm.modalData.buttons[button].callback()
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
      expect(router.push).toHaveBeenCalledWith({
        name: 'logout',
        params: { [LEAVE_CONFIRMED]: true },
      })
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
