import Vuex from 'vuex'
import { mount } from '@vue/test-utils'

import * as reload from '~/store/reload'
import { reloadPage } from '~/utils/reloadPage'
import { reloadBlockers, requestReload, warnIfBlocked } from '~/utils/reloadGuard'

import blockReloadWhileUnsaved, { UNSAVED_CHANGES } from './blockReloadWhileUnsaved'

// See utils/reloadPage.js: the reload is asserted through its module seam.
jest.mock('~/utils/reloadPage', () => ({ reloadPage: jest.fn() }))

const localVue = global.localVue

const buildStore = () => new Vuex.Store({ modules: { reload: { namespaced: true, ...reload } } })

// A form whose unsaved changes are its own reactive data — as a computed, as the forms have it.
const Form = (store, options = {}) =>
  mount(
    {
      mixins: [blockReloadWhileUnsaved],
      data: () => ({ dirty: false }),
      computed: {
        hasUnsavedChanges() {
          return this.dirty
        },
      },
      render: (h) => h('div'),
      ...options,
    },
    { localVue, store },
  )

const unload = (store) => {
  const event = new Event('beforeunload', { cancelable: true })
  warnIfBlocked(store, event)
  return event
}

describe('blockReloadWhileUnsaved', () => {
  let store

  beforeEach(() => {
    reloadPage.mockClear()
    store = buildStore()
  })

  it('does not block while nothing is changed', () => {
    const wrapper = Form(store)

    expect(reloadBlockers(store)).toEqual([])
    expect(unload(store).defaultPrevented).toBe(false)
    wrapper.destroy()
  })

  it('blocks as long as there are unsaved changes', () => {
    const wrapper = Form(store)
    wrapper.setData({ dirty: true })

    expect(reloadBlockers(store)).toEqual([UNSAVED_CHANGES])
    expect(unload(store).defaultPrevented).toBe(true)
    wrapper.destroy()
  })

  it('asks a method as well', () => {
    const wrapper = Form(store, {
      computed: {},
      methods: {
        hasUnsavedChanges() {
          return this.dirty
        },
      },
    })
    wrapper.setData({ dirty: true })

    expect(reloadBlockers(store)).toEqual([UNSAVED_CHANGES])
    wrapper.destroy()
  })

  it('does not block when the host never implemented hasUnsavedChanges', () => {
    const wrapper = Form(store, { computed: {} })

    expect(reloadBlockers(store)).toEqual([])
    wrapper.destroy()
  })

  it('names the blocker after the host when it says so', () => {
    const wrapper = Form(store, { reloadBlockerName: 'comment' })
    wrapper.setData({ dirty: true })

    expect(reloadBlockers(store)).toEqual(['comment'])
    wrapper.destroy()
  })

  // A form that is gone must not keep blocking.
  it('stops blocking once the form is destroyed', () => {
    const wrapper = Form(store)
    wrapper.setData({ dirty: true })
    wrapper.destroy()

    expect(reloadBlockers(store)).toEqual([])
    expect(unload(store).defaultPrevented).toBe(false)
  })

  it('lets a waiting reload happen as soon as the changes are saved or undone', async () => {
    const wrapper = Form(store)
    wrapper.setData({ dirty: true })

    expect(requestReload(store)).toBe(true)
    expect(reloadPage).not.toHaveBeenCalled()

    wrapper.setData({ dirty: false })
    await localVue.nextTick()

    expect(reloadPage).toHaveBeenCalledTimes(1)
    wrapper.destroy()
  })

  // A form that navigates away after saving: the reload belongs on the page saved to.
  it('holds a reload after saving until the form is gone', async () => {
    const wrapper = Form(store)
    wrapper.setData({ dirty: true })
    requestReload(store)

    wrapper.vm.holdReloadUntilGone()
    wrapper.setData({ dirty: false })
    await localVue.nextTick()

    expect(reloadPage).not.toHaveBeenCalled()

    wrapper.destroy()
    await localVue.nextTick()

    expect(reloadPage).toHaveBeenCalledTimes(1)
  })

  it('does not fail without a store', () => {
    const wrapper = mount(
      { mixins: [blockReloadWhileUnsaved], render: (h) => h('div') },
      { localVue },
    )

    expect(() => wrapper.destroy()).not.toThrow()
  })
})
