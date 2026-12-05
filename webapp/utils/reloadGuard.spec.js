import Vue from 'vue'
import Vuex from 'vuex'
import { createLocalVue } from '@vue/test-utils'

import * as reload from '~/store/reload'
import * as videoCall from '~/store/videoCall'
import { reloadPage } from '~/utils/reloadPage'

import {
  cancelPendingReload,
  listenBeforeUnload,
  registerCallBlocker,
  registerReloadBlocker,
  reloadBlockers,
  requestReload,
  warnIfBlocked,
} from './reloadGuard'

// See utils/reloadPage.js: the reload is asserted through its module seam.
jest.mock('~/utils/reloadPage', () => ({ reloadPage: jest.fn() }))

const localVue = createLocalVue()
localVue.use(Vuex)

const buildStore = (phase = 'idle') => {
  const store = new Vuex.Store({
    modules: {
      reload: { namespaced: true, ...reload },
      videoCall: { namespaced: true, ...videoCall },
    },
  })
  store.commit('videoCall/SET_PHASE', phase)
  return store
}

// A store with the call registered as a blocker, as plugins/reload-guard.js does it.
const buildStoreWithCall = (phase) => {
  const store = buildStore(phase)
  registerCallBlocker(store)
  return store
}

const tick = () => localVue.nextTick()

describe('reloadGuard', () => {
  beforeEach(() => {
    reloadPage.mockClear()
  })

  describe('with any blocker', () => {
    // A blocker of its own, reactive like a component's data.
    const blockerOn = (store, name = 'draft') => {
      const state = Vue.observable({ blocking: true })
      const unregister = registerReloadBlocker(store, name, { isBlocking: () => state.blocking })
      return { state, unregister }
    }

    it('reloads at once when nothing is registered', () => {
      const store = buildStore()

      expect(requestReload(store)).toBe(false)
      expect(reloadPage).toHaveBeenCalledTimes(1)
    })

    it('reloads at once when the registered blockers do not block', () => {
      const store = buildStore()
      const { state } = blockerOn(store)
      state.blocking = false

      expect(requestReload(store)).toBe(false)
      expect(reloadPage).toHaveBeenCalledTimes(1)
    })

    it('waits while one blocks, says so, and reloads once it lets go', async () => {
      const store = buildStore()
      const { state } = blockerOn(store)

      expect(requestReload(store)).toBe(true)
      expect(reloadPage).not.toHaveBeenCalled()
      expect(store.getters['reload/pending']).toBe(true)

      state.blocking = false
      await tick()

      expect(reloadPage).toHaveBeenCalledTimes(1)
      expect(store.getters['reload/pending']).toBe(false)
    })

    it('reloads once a blocking blocker is unregistered, e.g. with its component', async () => {
      const store = buildStore()
      const { unregister } = blockerOn(store)
      requestReload(store)

      unregister()
      await tick()

      expect(reloadPage).toHaveBeenCalledTimes(1)
    })

    it('waits for the last of several blockers', async () => {
      const store = buildStore()
      const first = blockerOn(store, 'first')
      const second = blockerOn(store, 'second')
      requestReload(store)

      first.state.blocking = false
      await tick()
      expect(reloadPage).not.toHaveBeenCalled()

      second.state.blocking = false
      await tick()
      expect(reloadPage).toHaveBeenCalledTimes(1)
    })

    it('names the blockers that block right now', () => {
      const store = buildStore()
      blockerOn(store, 'first')
      const second = blockerOn(store, 'second')
      second.state.blocking = false

      expect(reloadBlockers(store)).toEqual(['first'])
    })

    it('unregisters only once', () => {
      const store = buildStore()
      const { unregister } = blockerOn(store, 'first')
      blockerOn(store, 'second')

      unregister()
      unregister()

      expect(reloadBlockers(store)).toEqual(['second'])
    })

    it('keeps the blockers of one store away from another', () => {
      blockerOn(buildStore())

      expect(requestReload(buildStore())).toBe(false)
    })
  })

  describe('with the video call as blocker (#10353)', () => {
    it('reloads at once when no call runs, after the hook', () => {
      const store = buildStoreWithCall('idle')
      const order = []
      reloadPage.mockImplementationOnce(() => order.push('reload'))

      const deferred = requestReload(store, { beforeReload: () => order.push('hook') })

      expect(deferred).toBe(false)
      expect(order).toEqual(['hook', 'reload'])
      expect(store.getters['reload/pending']).toBe(false)
    })

    it.each(['connecting', 'in-call'])('waits while the call is %s, and says so', (phase) => {
      const store = buildStoreWithCall(phase)
      const beforeReload = jest.fn()

      const deferred = requestReload(store, { beforeReload })

      expect(deferred).toBe(true)
      expect(reloadPage).not.toHaveBeenCalled()
      // The hook records the reload that happens; nothing has happened yet.
      expect(beforeReload).not.toHaveBeenCalled()
      expect(store.getters['reload/pending']).toBe(true)
      expect(reloadBlockers(store)).toEqual(['videoCall'])
    })

    it.each(['prejoin', 'error'])('does not wait for a call that is only %s', (phase) => {
      const store = buildStoreWithCall(phase)

      expect(requestReload(store)).toBe(false)
      expect(reloadPage).toHaveBeenCalledTimes(1)
    })

    it('reloads once the call has ended, running the hook then', async () => {
      const store = buildStoreWithCall('in-call')
      const beforeReload = jest.fn()
      requestReload(store, { beforeReload })

      store.commit('videoCall/CLOSE')
      await tick()

      expect(beforeReload).toHaveBeenCalledTimes(1)
      expect(reloadPage).toHaveBeenCalledTimes(1)
      expect(store.getters['reload/pending']).toBe(false)
    })

    it('keeps waiting while the call only moves between its phases', async () => {
      const store = buildStoreWithCall('connecting')
      requestReload(store)

      store.commit('videoCall/SET_PHASE', 'in-call')
      await tick()

      expect(reloadPage).not.toHaveBeenCalled()
    })

    it('reloads once for several requests during one call, with the latest hook', async () => {
      const store = buildStoreWithCall('in-call')
      const first = jest.fn()
      const latest = jest.fn()
      requestReload(store, { beforeReload: first })
      requestReload(store, { beforeReload: latest })
      // A request without a hook (the admin page's own) keeps the hook that was there.
      requestReload(store)

      store.commit('videoCall/SET_PHASE', 'idle')
      await tick()

      expect(first).not.toHaveBeenCalled()
      expect(latest).toHaveBeenCalledTimes(1)
      expect(reloadPage).toHaveBeenCalledTimes(1)
    })

    it('drops a waiting reload when it is cancelled', async () => {
      const store = buildStoreWithCall('in-call')
      requestReload(store)

      cancelPendingReload(store)
      store.commit('videoCall/SET_PHASE', 'idle')
      await tick()

      expect(reloadPage).not.toHaveBeenCalled()
      expect(store.getters['reload/pending']).toBe(false)
    })

    it('waits anew after a cancelled reload, with the new hook only', async () => {
      const store = buildStoreWithCall('in-call')
      const cancelled = jest.fn()
      requestReload(store, { beforeReload: cancelled })
      cancelPendingReload(store)

      expect(requestReload(store)).toBe(true)
      store.commit('videoCall/CLOSE')
      await tick()

      expect(cancelled).not.toHaveBeenCalled()
      expect(reloadPage).toHaveBeenCalledTimes(1)
    })

    it('cancels nothing when nothing waits', () => {
      const store = buildStoreWithCall('in-call')

      cancelPendingReload(store)

      expect(store.getters['reload/pending']).toBe(false)
    })
  })

  describe('before unload (#10478)', () => {
    // What the browser hands the listener. jsdom keeps returnValue as the legacy boolean twin of
    // defaultPrevented, so whether the browser would ask is read from the latter, as in
    // mixins/warnBeforeUnload.spec.js.
    const beforeUnload = () => new Event('beforeunload', { cancelable: true })
    const asks = (event) => event.defaultPrevented

    it('lets the page go when nothing is registered', () => {
      const event = beforeUnload()
      warnIfBlocked(buildStore(), event)
      expect(asks(event)).toBe(false)
    })

    it('asks while any blocker blocks, and no more once it lets go or is unregistered', () => {
      const store = buildStore()
      const state = Vue.observable({ blocking: true })
      const unregister = registerReloadBlocker(store, 'draft', { isBlocking: () => state.blocking })

      const whileBlocking = beforeUnload()
      warnIfBlocked(store, whileBlocking)
      expect(asks(whileBlocking)).toBe(true)

      state.blocking = false
      const afterLettingGo = beforeUnload()
      warnIfBlocked(store, afterLettingGo)
      expect(asks(afterLettingGo)).toBe(false)

      state.blocking = true
      unregister()
      const afterUnregistering = beforeUnload()
      warnIfBlocked(store, afterUnregistering)
      expect(asks(afterUnregistering)).toBe(false)
    })

    it.each(['connecting', 'in-call'])('asks while the call is %s', (phase) => {
      const event = beforeUnload()
      warnIfBlocked(buildStoreWithCall(phase), event)
      expect(asks(event)).toBe(true)
    })

    it.each(['idle', 'prejoin', 'error'])('lets the page go while the call is %s', (phase) => {
      const event = beforeUnload()
      warnIfBlocked(buildStoreWithCall(phase), event)
      expect(asks(event)).toBe(false)
    })

    it('stops asking once the call has ended', () => {
      const store = buildStoreWithCall('in-call')
      store.commit('videoCall/SET_PHASE', 'idle')
      const event = beforeUnload()
      warnIfBlocked(store, event)
      expect(asks(event)).toBe(false)
    })

    it('listens on the window until it is removed', () => {
      const store = buildStoreWithCall('in-call')
      const remove = listenBeforeUnload(store)

      const listened = beforeUnload()
      window.dispatchEvent(listened)
      expect(asks(listened)).toBe(true)

      remove()
      const afterRemoving = beforeUnload()
      window.dispatchEvent(afterRemoving)
      expect(asks(afterRemoving)).toBe(false)
    })
  })
})
