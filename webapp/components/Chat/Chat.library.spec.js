import { mount } from '@vue/test-utils'
import flushPromises from 'flush-promises'
import Vue from 'vue'
import Vuex from 'vuex'
import Chat from './Chat.vue'
import { findLibraryComponent } from './libraryComponent'
import { emojiDataUrl } from '~/utils/emojiData'

// Chat.vue reaches into the markup of vue-advanced-chat in several places, where the library
// offers no way in: it adds styles to the library's shadow DOM, hangs the hint above the
// messages into the library's message column, focuses its text field and watches its message
// list. None of that is part of the library's API, so an update of the library can break it
// without a word. Chat.spec.js cannot notice: it replaces the library with a stub.
//
// This spec renders the REAL library, in the browser emulation the other specs run in, and
// checks that everything Chat.vue looks for is still there — and that the hint does land in
// the message column. When a library update moves any of it, this fails first, naming what is
// gone. What it cannot check is how things look: the emulation applies no styles inside a
// shadow DOM.

const localVue = global.localVue

// What the library touches on load and the emulation does not have.
const browserParts = () => {
  window.AudioContext = class {
    createMediaStreamSource() {
      return { connect() {} }
    }

    createScriptProcessor() {
      return { connect() {} }
    }
  }
  global.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  global.ResizeObserver = global.IntersectionObserver
  HTMLCanvasElement.prototype.getContext = () => null
  Element.prototype.scrollTo = function () {}
  global.indexedDB = { open: () => ({}) }
}

const room = {
  id: 'room-1',
  roomId: 'room-1',
  roomName: 'Yoga',
  avatar: null,
  isGroupRoom: false,
  isCallRoom: true,
  isWritable: true,
  createdAt: '2026-01-01T00:00:00Z',
  lastMessageAt: '2026-01-01T00:00:00Z',
  unreadCount: 0,
  group: { id: 'g1', slug: 'yoga', name: 'Yoga', avatar: null },
  lastMessage: null,
  users: [
    { _id: 'me', id: 'me', slug: 'me', name: 'Me', avatar: null },
    { _id: 'anna', id: 'anna', slug: 'anna', name: 'Anna', avatar: null },
  ],
}
const message = {
  _id: 'message-1',
  id: 'message-1',
  indexId: 0,
  content: 'Hello',
  senderId: 'anna',
  username: 'Anna',
  avatar: null,
  date: '2026-01-01T00:00:00Z',
  saved: true,
  distributed: true,
  seen: true,
  files: [],
  room: { id: 'room-1' },
}

describe('Chat.vue on the real vue-advanced-chat', () => {
  let ignoredElements
  let wrapper
  const language = Vue.observable({ code: 'en' })

  beforeAll(() => {
    browserParts()
    require('vue-advanced-chat').register()
    // Left to the browser as a custom element, as nuxt.config.js has it.
    ignoredElements = Vue.config.ignoredElements
    Vue.config.ignoredElements = ['vue-advanced-chat', 'emoji-picker']
  })

  afterAll(() => {
    Vue.config.ignoredElements = ignoredElements
  })

  afterEach(() => {
    if (wrapper && !wrapper.vm._isDestroyed) wrapper.destroy()
    wrapper = null
    language.code = 'en'
    document.body.innerHTML = ''
  })

  const mountChat = async (propsData = {}) => {
    const store = new Vuex.Store({
      modules: {
        auth: { namespaced: true, getters: { user: () => ({ id: 'me', name: 'Me' }) } },
        chat: {
          namespaced: true,
          state: { dismissedHints: [] },
          getters: { dismissedHints: (state) => state.dismissedHints },
          mutations: {
            UPDATE_ROOM_COUNT() {},
            DISMISS_HINT(state, key) {
              state.dismissedHints = [...state.dismissedHints, key]
            },
          },
        },
        videoCall: {
          namespaced: true,
          getters: { showVideoCall: () => false, minimized: () => false },
        },
      },
    })
    const query = jest.fn(({ variables }) =>
      Promise.resolve({ data: variables.roomId ? { Message: [message] } : { Room: [room] } }),
    )
    wrapper = mount(Chat, {
      localVue,
      store,
      attachTo: document.body,
      // Only the app's own pieces are stubbed; the library is not.
      stubs: {
        'nuxt-link': { template: '<a><slot /></a>' },
        'avatar-image': { template: '<span />' },
      },
      propsData: { singleRoom: true, roomId: 'room-1', ...propsData },
      mocks: {
        $t: (key) => key,
        $i18n: { locale: () => language.code },
        $toast: { error: jest.fn() },
        $apollo: {
          query,
          mutate: jest.fn().mockResolvedValue({ data: {} }),
          subscribe: () => ({ subscribe: () => ({ unsubscribe() {} }) }),
        },
      },
    })
    // The library renders, asks for the room's messages, and renders them.
    for (let round = 0; round < 3; round++) {
      await flushPromises()
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    return wrapper.vm.$el.shadowRoot
  }

  it('is the library element itself, with a shadow DOM to reach into', async () => {
    const shadowRoot = await mountChat()
    expect(wrapper.vm.$el.tagName.toLowerCase()).toBe('vue-advanced-chat')
    expect(shadowRoot).not.toBeNull()
  })

  describe('finds what it relies on', () => {
    it.each([
      ['the message column the hint is hung into', '.vac-col-messages'],
      ['the room header that hideHeader takes out', '.vac-room-header'],
      [
        'the scroll container hideHeader moves up and seen-tracking watches',
        '.vac-container-scroll',
      ],
      ['the text field it puts the cursor into', 'textarea#roomTextarea'],
      ['a message by the id unseen messages are found by', '[id="message-1"]'],
    ])('%s (%s)', async (_what, selector) => {
      const shadowRoot = await mountChat()
      expect(shadowRoot.querySelector(selector)).not.toBeNull()
    })
  })

  // Without it the library loads them from cdn.jsdelivr.net, also for the `:smile` search of the
  // message field, which asks as soon as a room is open.
  it('takes the emojis from our own origin, in every part that loads them', async () => {
    await mountChat()
    const sources = []
    const collect = (vnode) => {
      if (!vnode) return
      const source = vnode.component && vnode.component.props.emojiDataSource
      if (source !== undefined && source !== null) sources.push(source)
      if (vnode.component) collect(vnode.component.subTree)
      if (Array.isArray(vnode.children)) vnode.children.forEach(collect)
    }
    collect(wrapper.vm.$el._instance.subTree)
    expect(sources.length).toBeGreaterThan(1)
    expect(new Set(sources)).toEqual(new Set([emojiDataUrl('en')]))
  })

  describe('once the language is switched', () => {
    let footer, emojisDB, calls, updates

    const switchTo = async (code) => {
      language.code = code
      await flushPromises()
    }
    // What the library does while somebody types an emoji's name.
    const search = (query) => {
      footer.message = `:${query}`
      return emojisDB.getEmojiBySearchQuery(query)
    }
    const searched = () => calls.filter((call) => call.startsWith('search'))
    const found = [{ unicode: '🐶' }]

    beforeEach(async () => {
      await mountChat()
      footer = findLibraryComponent(wrapper.vm.$el, 'RoomFooter').proxy
      emojisDB = footer.emojisDB
      calls = []
      updates = []
      // Spies, not plain assignments: they throw when the library no longer has the method.
      // As in the library, closing waits for an update under way, and being ready does not.
      jest.spyOn(emojisDB, 'close').mockImplementation(async () => {
        await updates[updates.length - 1]?.promise.catch(() => {})
        calls.push(`close for ${emojisDB.dataSource}`)
      })
      jest.spyOn(emojisDB, 'ready').mockImplementation(async () => {
        calls.push(`load ${emojisDB.dataSource}`)
        const update = {}
        update.promise = new Promise((resolve, reject) =>
          Object.assign(update, { resolve, reject }),
        )
        updates.push(update)
        emojisDB._lazyUpdate = update.promise
      })
      jest
        .spyOn(Object.getPrototypeOf(emojisDB), 'getEmojiBySearchQuery')
        .mockImplementation(async (query) => {
          calls.push(`search ${query}`)
          return found
        })
    })

    afterEach(() => {
      jest.useRealTimers()
      jest.restoreAllMocks()
    })

    it('loads the emojis of the new language', async () => {
      await switchTo('de')
      expect(calls).toEqual([`close for ${emojiDataUrl('de')}`, `load ${emojiDataUrl('de')}`])
      expect(wrapper.vm.$el.getAttribute('emoji-data-source')).toBe(emojiDataUrl('de'))
    })

    it('searches only when they are there', async () => {
      await switchTo('de')
      const result = search('Hund')
      await flushPromises()
      expect(searched()).toEqual([])

      updates[0].resolve()
      expect(await result).toEqual(found)
      expect(searched()).toEqual(['search Hund'])
    })

    it('waits for the last language when it is switched again meanwhile', async () => {
      await switchTo('de')
      await switchTo('fr')
      const result = search('chien')

      updates[0].resolve()
      await flushPromises()
      expect(calls[calls.length - 1]).toBe(`load ${emojiDataUrl('fr')}`)
      expect(searched()).toEqual([])

      updates[1].resolve()
      expect(await result).toEqual(found)
    })

    it('waits for the last language also when the search began before it was switched to', async () => {
      await switchTo('de')
      const result = search('chien')
      await switchTo('fr')

      updates[0].resolve()
      await flushPromises()
      expect(searched()).toEqual([])

      updates[1].resolve()
      expect(await result).toEqual(found)
    })

    it('goes on searching the stored ones when they cannot be loaded', async () => {
      await switchTo('de')
      const result = search('dog')
      updates[0].reject(new Error('offline'))
      expect(await result).toEqual(found)
    })

    it('goes on searching the stored ones when the answer never comes', async () => {
      jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
      await switchTo('de')
      const result = search('dog')
      jest.advanceTimersByTime(4999)
      await flushPromises()
      expect(searched()).toEqual([])

      jest.advanceTimersByTime(1)
      expect(await result).toEqual(found)
    })

    it('suggests nothing for a message field emptied while it waited', async () => {
      await switchTo('de')
      const result = search('Hund')
      footer.message = ''
      updates[0].resolve()
      expect(await result).toEqual([])
    })

    it('suggests nothing for a message field emptied while the emojis were searched', async () => {
      let answer
      Object.getPrototypeOf(emojisDB).getEmojiBySearchQuery.mockImplementation((query) => {
        calls.push(`search ${query}`)
        return new Promise((resolve) => {
          answer = resolve
        })
      })
      await switchTo('de')
      updates[0].resolve()
      const result = search('Hund')
      await flushPromises()
      expect(searched()).toEqual(['search Hund'])

      footer.message = ''
      answer(found)
      expect(await result).toEqual([])
    })

    it('loads them anew when the very first download had failed', async () => {
      emojisDB.close.mockRejectedValue(new Error('offline'))
      const ready = jest.spyOn(Object.getPrototypeOf(emojisDB), 'ready').mockResolvedValue()
      await switchTo('de')

      expect(footer.emojisDB).not.toBe(emojisDB)
      expect(footer.emojisDB.dataSource).toBe(emojiDataUrl('de'))
      expect(ready).toHaveBeenCalledTimes(1)
      footer.message = ':Hund'
      expect(await footer.emojisDB.getEmojiBySearchQuery('Hund')).toEqual(found)
    })
  })

  // The end of an update has no public name in the library, see renewEmojiSearch in Chat.vue.
  it('finds the update of the stored emojis the search waits for', async () => {
    await mountChat()
    const { emojisDB } = findLibraryComponent(wrapper.vm.$el, 'RoomFooter').proxy
    expect('_lazyUpdate' in emojisDB).toBe(true)
  })

  describe('hint above the messages', () => {
    const hint = 'Visible only to the participants\n(without notifications)'

    it('lands in the library message column', async () => {
      const shadowRoot = await mountChat({ hint, hintKey: 'call' })
      wrapper.vm.renderHint()
      const bubble = shadowRoot.querySelector('[data-test="chat-hint"]')
      expect(bubble).not.toBeNull()
      expect(bubble.parentElement.classList).toContain('vac-col-messages')
      expect(bubble.querySelector('.chat-hint__text').textContent).toBe(hint)
    })

    it('is placed by the styles added to the library', async () => {
      const shadowRoot = await mountChat({ hint, hintKey: 'call' })
      const styles = [...shadowRoot.querySelectorAll('style')].map((s) => s.textContent).join('')
      expect(styles).toContain('.chat-hint {')
    })

    it('goes away with its X', async () => {
      const shadowRoot = await mountChat({ hint, hintKey: 'call' })
      wrapper.vm.renderHint()
      shadowRoot.querySelector('[data-test="chat-hint-close"]').click()
      await wrapper.vm.$nextTick()
      expect(shadowRoot.querySelector('[data-test="chat-hint"]')).toBeNull()
    })
  })
})
