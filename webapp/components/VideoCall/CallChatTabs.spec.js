import { mount } from '@vue/test-utils'
import Vuex from 'vuex'
import CallChatTabs, { titleFits } from './CallChatTabs.vue'

const localVue = global.localVue

describe('CallChatTabs', () => {
  let openChat
  let setParticipantsOpen

  const Wrapper = (state = {}, propsData = {}) => {
    openChat = jest.fn()
    setParticipantsOpen = jest.fn((_state, open) => {
      state.participantsOpen = open
    })
    const store = new Vuex.Store({
      getters: {
        'videoCall/groupId': () => 'g1',
        'videoCall/chatRoomId': () => ('chatRoomId' in state ? state.chatRoomId : 'room-1'),
        'videoCall/conferenceUnread': () => state.unread ?? 0,
        'videoCall/groupChatUnread': () => state.groupUnread ?? 0,
        'videoCall/groupChatReadable': () => state.groupChatReadable ?? true,
        'chat/showChat': () =>
          state.chat ?? { showChat: true, chatUserId: null, groupId: null, roomId: 'room-1' },
        'videoCall/participantsOpen': () => state.participantsOpen ?? false,
      },
      mutations: {
        'chat/SET_OPEN_CHAT': openChat,
        'videoCall/SET_PARTICIPANTS_OPEN': setParticipantsOpen,
      },
    })
    return mount(CallChatTabs, {
      localVue,
      store,
      propsData,
      mocks: { $t: (key) => key },
      attachTo: document.body,
    })
  }

  const groupChat = { showChat: true, chatUserId: null, groupId: 'g1', roomId: null }
  const tab = (wrapper, name) => wrapper.find(`[data-test="call-chat-tab-${name}"]`)
  const opened = () => openChat.mock.calls.map(([, payload]) => payload)

  let wrapper
  afterEach(() => {
    wrapper.destroy()
  })

  it('offers the conference chat and the chat of the group as tabs, each with its hint', () => {
    wrapper = Wrapper()
    expect(wrapper.attributes('role')).toBe('tablist')
    expect(wrapper.attributes('aria-label')).toBe('videoCall.chatTabs.label')
    const tabs = wrapper.findAll('[role="tab"]')
    expect(tabs.wrappers.map((t) => t.text())).toEqual([
      'videoCall.chatTabs.call',
      'videoCall.chatTabs.group',
    ])
    // Shown as the app's tooltip, and read out to assistive technology.
    expect(tabs.wrappers.map((t) => t.attributes('aria-description'))).toEqual([
      'videoCall.chatTabs.callHint',
      'videoCall.chatTabs.groupHint',
    ])
    // Not as the browser's own tooltip as well.
    expect(tabs.wrappers.map((t) => t.attributes('title'))).toEqual([undefined, undefined])
  })

  it('marks the chat that is open, and keeps only that tab in the tab order', () => {
    wrapper = Wrapper()
    expect(tab(wrapper, 'call').attributes('aria-selected')).toBe('true')
    expect(tab(wrapper, 'call').element.parentElement.classList).toContain(
      'call-chat-tabs__cell--active',
    )
    expect(tab(wrapper, 'call').attributes('tabindex')).toBe('0')
    expect(tab(wrapper, 'group').attributes('aria-selected')).toBe('false')
    expect(tab(wrapper, 'group').element.parentElement.classList).not.toContain(
      'call-chat-tabs__cell--active',
    )
    expect(tab(wrapper, 'group').attributes('tabindex')).toBe('-1')
  })

  it('marks the chat of the group when that is the one open', () => {
    wrapper = Wrapper({ chat: groupChat })
    expect(tab(wrapper, 'group').attributes('aria-selected')).toBe('true')
    expect(tab(wrapper, 'call').attributes('aria-selected')).toBe('false')
  })

  it('keeps the first tab reachable while neither chat is open', () => {
    wrapper = Wrapper({ chat: { showChat: false, chatUserId: null, groupId: null, roomId: null } })
    expect(tab(wrapper, 'call').attributes('tabindex')).toBe('0')
    expect(tab(wrapper, 'call').attributes('aria-selected')).toBe('false')
  })

  const count = (wrapper, name) => wrapper.find(`[data-test="call-chat-tab-count-${name}"]`)

  it('shows the unread messages of the conference chat as a count beside its label', () => {
    wrapper = Wrapper({ unread: 3 })
    expect(tab(wrapper, 'call').find('.call-chat-tabs__label').text()).toBe(
      'videoCall.chatTabs.call',
    )
    expect(count(wrapper, 'call').text()).toBe('3')
    expect(count(wrapper, 'group').exists()).toBe(false)
  })

  it('shows the unread messages of the chat of the group on the other tab', () => {
    wrapper = Wrapper({ unread: 3, groupUnread: 7 })
    expect(count(wrapper, 'call').text()).toBe('3')
    expect(count(wrapper, 'group').text()).toBe('7')
  })

  it('shows no count while there is nothing unread', () => {
    wrapper = Wrapper()
    expect(count(wrapper, 'call').exists()).toBe(false)
    expect(count(wrapper, 'group').exists()).toBe(false)
  })

  it('caps the count where it would no longer fit', () => {
    wrapper = Wrapper({ unread: 120 })
    expect(count(wrapper, 'call').text()).toBe('99+')
  })

  it('marks the tabs with a count, which keep room for it when they give way', () => {
    wrapper = Wrapper({ unread: 3 })
    const cell = (name) => tab(wrapper, name).element.parentElement.classList
    expect(cell('call')).toContain('call-chat-tabs__cell--counted')
    expect(cell('group')).not.toContain('call-chat-tabs__cell--counted')
  })

  it('leaves the open tab all the room the others do not need at their least', () => {
    wrapper = Wrapper({ unread: 3, groupUnread: 2, chat: groupChat })
    // Open: the group chat. Beside it the conference chat, with a count.
    expect(wrapper.attributes('style')).toContain(
      '--call-chat-tabs-others: calc(var(--call-chat-tab-least) * 0 + var(--call-chat-tab-least-counted) * 1)',
    )
  })

  it('gives each cell its width by an unseen copy of what the tab holds, not read out', () => {
    wrapper = Wrapper()
    const cell = tab(wrapper, 'call').element.parentElement
    const sizer = cell.querySelector('.call-chat-tabs__sizer')
    expect(sizer.getAttribute('aria-hidden')).toBe('true')
    expect(sizer.textContent.trim()).toBe('videoCall.chatTabs.call')
    // Not within the tab: the tab's own text is its title once.
    expect(tab(wrapper, 'call').text()).toBe('videoCall.chatTabs.call')
  })

  describe('whether a tab shows its title', () => {
    // A tab of 30px without its title; a long title of 100px, a short one of 40px; at the least
    // 64px of a title (4em).
    const fits = (room, title) => titleFits({ room, whole: 30 + title, title, least: 64 })

    it('shows a long one cut while at least its least is left', () => {
      expect(fits(130, 100)).toBe(true)
      expect(fits(94, 100)).toBe(true)
      expect(fits(93, 100)).toBe(false)
    })

    it('shows a short one only whole', () => {
      expect(fits(70, 40)).toBe(true)
      expect(fits(69, 40)).toBe(false)
    })
  })

  it('measures each tab by its own copy, whatever the order of the copies', () => {
    wrapper = Wrapper({}, { withParticipants: true })
    const sizers = [...wrapper.vm.$refs.sizers].reverse()
    // Room for the group chat's title only; each copy says which tab it is.
    sizers.forEach((sizer) => {
      const room = sizer.dataset.tab === 'group' ? 200 : 10
      Object.defineProperty(sizer.parentElement, 'clientWidth', { value: room, configurable: true })
      Object.defineProperty(sizer, 'offsetWidth', { value: 100, configurable: true })
      const label = sizer.querySelector('.call-chat-tabs__label')
      Object.defineProperty(label, 'offsetWidth', { value: 70, configurable: true })
    })
    wrapper.vm.$refs.sizers = sizers
    wrapper.vm.fitTitles()
    expect(wrapper.vm.compact.sort()).toEqual(['call', 'participants'])
  })

  it('shows the symbol alone in a tab marked too narrow for its title', async () => {
    wrapper = Wrapper()
    wrapper.setData({ compact: ['group'] })
    await wrapper.vm.$nextTick()
    const cell = (name) => tab(wrapper, name).element.parentElement.classList
    expect(cell('group')).toContain('call-chat-tabs__cell--compact')
    expect(cell('call')).not.toContain('call-chat-tabs__cell--compact')
  })

  it('gives the conference chat a symbol of its own, not the one of the group chat', () => {
    wrapper = Wrapper()
    const symbols = wrapper.findAll('[role="tab"] .os-icon').wrappers.map((icon) => icon.html())
    expect(symbols[0]).not.toBe(symbols[1])
  })

  it('holds only tabs: what can be done with a chat is in its toolbar below', () => {
    wrapper = Wrapper()
    expect(wrapper.find('[data-test="call-chat-tab-menu"]').exists()).toBe(false)
    expect(wrapper.findAll('button').wrappers.every((b) => b.attributes('role') === 'tab')).toBe(
      true,
    )
  })

  it('opens the chat of the group when its tab is clicked', async () => {
    wrapper = Wrapper()
    await tab(wrapper, 'group').trigger('click')
    expect(opened()).toEqual([{ showChat: true, chatUserId: null, groupId: 'g1' }])
  })

  it('opens the conference chat when its tab is clicked', async () => {
    wrapper = Wrapper({ chat: groupChat })
    await tab(wrapper, 'call').trigger('click')
    expect(opened()).toEqual([
      { showChat: true, chatUserId: null, groupId: null, roomId: 'room-1' },
    ])
  })

  it('moves to the neighbouring tab with the arrow keys, opens it and takes the focus along', async () => {
    wrapper = Wrapper()
    await tab(wrapper, 'call').trigger('keydown.right')
    expect(opened()).toEqual([{ showChat: true, chatUserId: null, groupId: 'g1' }])
    expect(document.activeElement).toBe(tab(wrapper, 'group').element)
  })

  it('finds the tabs without the attributes the production build strips', async () => {
    wrapper = Wrapper()
    wrapper.findAll('[data-test]').wrappers.forEach((w) => w.element.removeAttribute('data-test'))
    const [call, group] = wrapper.findAll('[role="tab"]').wrappers
    call.element.focus()

    await call.trigger('keydown.right')

    expect(opened()).toEqual([{ showChat: true, chatUserId: null, groupId: 'g1' }])
    expect(document.activeElement).toBe(group.element)
  })

  it('wraps around at the ends', async () => {
    wrapper = Wrapper()
    await tab(wrapper, 'call').trigger('keydown.left')
    expect(opened()).toEqual([{ showChat: true, chatUserId: null, groupId: 'g1' }])

    wrapper.destroy()
    wrapper = Wrapper({ chat: groupChat })
    await tab(wrapper, 'group').trigger('keydown.right')
    expect(opened()).toEqual([
      { showChat: true, chatUserId: null, groupId: null, roomId: 'room-1' },
    ])
  })

  describe('without the right to read the chat of the group', () => {
    beforeEach(() => {
      wrapper = Wrapper({ groupChatReadable: false, groupUnread: 3 })
    })

    it('offers its tab greyed, saying why', () => {
      const group = tab(wrapper, 'group')
      expect(group.attributes('aria-disabled')).toBe('true')
      expect(group.element.parentElement.classList).toContain('call-chat-tabs__cell--disabled')
      expect(group.attributes('aria-description')).toBe('videoCall.chatTabs.groupNoRight')
      expect(wrapper.vm.tabs.find(({ value }) => value === 'group').tooltip).toBe(
        'videoCall.chatTabs.groupTitle – videoCall.chatTabs.groupNoRight',
      )
      expect(tab(wrapper, 'call').attributes('aria-disabled')).toBeUndefined()
    })

    it('counts nothing unread on it', () => {
      expect(wrapper.find('[data-test="call-chat-tab-count-group"]').exists()).toBe(false)
    })

    it('does not open it on a click', async () => {
      await tab(wrapper, 'group').trigger('click')
      expect(openChat).not.toHaveBeenCalled()
    })

    it('lets the arrow keys reach it, and go on past it', async () => {
      await tab(wrapper, 'call').trigger('keydown.right')
      expect(openChat).not.toHaveBeenCalled()
      expect(document.activeElement).toBe(tab(wrapper, 'group').element)

      await tab(wrapper, 'group').trigger('keydown.right')
      expect(opened()).toEqual([
        { showChat: true, chatUserId: null, groupId: null, roomId: 'room-1' },
      ])
      expect(document.activeElement).toBe(tab(wrapper, 'call').element)
    })
  })

  describe('the participants beside the chats', () => {
    it('are the first tab in the call, with how many are in it', () => {
      wrapper = Wrapper({}, { withParticipants: true, participantCount: 4 })
      expect(wrapper.vm.tabs.map(({ value }) => value)).toEqual(['participants', 'call', 'group'])
      expect(tab(wrapper, 'participants').exists()).toBe(true)
      expect(wrapper.find('[data-test="call-chat-tab-count-participants"]').exists()).toBe(true)
    })

    it('are no tab beside the parked call', () => {
      wrapper = Wrapper()
      expect(tab(wrapper, 'participants').exists()).toBe(false)
    })

    it('open on their tab, and give way to a chat chosen after them', async () => {
      const state = {}
      wrapper = Wrapper(state, { withParticipants: true })
      await tab(wrapper, 'participants').trigger('click')
      expect(setParticipantsOpen).toHaveBeenLastCalledWith(expect.anything(), true)
      expect(openChat).not.toHaveBeenCalled()
      await tab(wrapper, 'group').trigger('click')
      expect(setParticipantsOpen).toHaveBeenLastCalledWith(expect.anything(), false)
      expect(opened()).toEqual([{ showChat: true, chatUserId: null, groupId: 'g1' }])
    })

    it('are the active tab while open', () => {
      wrapper = Wrapper({ participantsOpen: true }, { withParticipants: true })
      expect(tab(wrapper, 'participants').attributes('aria-selected')).toBe('true')
    })

    it('say their full name first in the tooltip, and to a screen reader', () => {
      wrapper = Wrapper({}, { withParticipants: true })
      expect(wrapper.vm.tabs.map(({ title, tooltip }) => [title, tooltip])).toEqual([
        [
          'videoCall.chatTabs.participants',
          'videoCall.chatTabs.participants – videoCall.chatTabs.participantsHint',
        ],
        [
          'videoCall.chatTabs.callTitle',
          'videoCall.chatTabs.callTitle – videoCall.chatTabs.callHint',
        ],
        [
          'videoCall.chatTabs.groupTitle',
          'videoCall.chatTabs.groupTitle – videoCall.chatTabs.groupHint',
        ],
      ])
      expect(tab(wrapper, 'group').attributes('aria-label')).toBe('videoCall.chatTabs.groupTitle')
    })

    it('hold the conference chat back until the server has confirmed it', () => {
      wrapper = Wrapper({ chatRoomId: null }, { withParticipants: true })
      expect(tab(wrapper, 'call').exists()).toBe(false)
      expect(tab(wrapper, 'group').exists()).toBe(true)
    })
  })
})
