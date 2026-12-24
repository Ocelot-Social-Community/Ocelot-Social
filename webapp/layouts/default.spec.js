import Vuex from 'vuex'
import { UNSAVED_CHANGES } from '~/mixins/blockReloadWhileUnsaved'
import { CALL_BLOCKER, registerReloadBlocker } from '~/utils/reloadGuard'
import { shallowMount } from '@vue/test-utils'
import Default from './default.vue'
import LogoutGuard from '~/components/LogoutGuard/LogoutGuard.vue'

const localVue = global.localVue
localVue.directive('scrollTo', jest.fn())

const stubs = {
  nuxt: {
    template: '<span><slot /></span>',
  },
  'client-only': {
    template: '<span><slot /></span>',
  },
  'nuxt-link': {
    template: '<span><slot /></span>',
  },
}

describe('default.vue', () => {
  let wrapper
  let mocks
  let store

  beforeEach(() => {
    mocks = {
      $route: {
        matched: [{ name: 'index' }],
      },
      $scrollTo: jest.fn(),
      $t: jest.fn(),
      $policy: {
        get: (key) => key === 'inviteRegistration',
      },
    }
    store = new Vuex.Store({
      // What the call tells the page about its header and footer; set by the tests below.
      state: { pageBars: 'normal' },
      getters: {
        'auth/isLoggedIn': () => true,
        'chat/showChat': () => {
          return { showChat: false, chatUserId: null, groupId: null }
        },
        'videoCall/showVideoCall': () => false,
        'videoCall/minimized': () => false,
        'videoCall/groupId': () => null,
        'videoCall/groupName': () => null,
        'videoCall/groupSlug': () => null,
        'videoCall/groupAvatar': () => null,
        'videoCall/phase': () => 'idle',
        'videoCall/chatRoomId': () => null,
        'videoCall/pageBars': (state) => state.pageBars,
        'videoCall/participantsOpen': () => false,
        'videoCall/participantsView': () => null,
      },
      mutations: {
        'chat/SET_OPEN_CHAT': jest.fn(),
        'videoCall/SET_ENABLED': jest.fn(),
        'videoCall/SET_PARTICIPANTS_OPEN': jest.fn(),
      },
    })
  })

  describe('shallow mount', () => {
    const Wrapper = () => {
      return shallowMount(Default, {
        store,
        mocks,
        localVue,
        stubs,
      })
    }

    beforeEach(() => {
      wrapper = Wrapper()
    })

    it('renders', () => {
      expect(wrapper.classes('layout-default')).toBe(true)
    })

    // The layout is where somebody logged in always is.
    it('has the guard that asks before logging out', () => {
      expect(wrapper.findComponent(LogoutGuard).exists()).toBe(true)
    })

    describe('when logging out during a call was confirmed', () => {
      it('leaves the call the usual way', () => {
        const requestLeave = jest.fn()
        wrapper.vm.$refs.videoCall = { requestLeave }
        wrapper.vm.leaveCallForLogout()

        expect(requestLeave).toHaveBeenCalled()
      })

      // The guard's own event reaches the call: the binding in the template, not only the method.
      it('leaves the call when the guard asks for it', () => {
        const requestLeave = jest.fn()
        wrapper.vm.$refs.videoCall = { requestLeave }
        wrapper.findComponent(LogoutGuard).vm.$emit('leave-call')

        expect(requestLeave).toHaveBeenCalled()
      })

      // No call window: nothing to leave, and nobody waits for the call to end.
      it('calls it off without a call window', () => {
        const handoverCancelled = jest.fn()
        wrapper.vm.$refs.videoCall = undefined
        wrapper.vm.$refs.logoutGuard = { handoverCancelled }
        wrapper.vm.leaveCallForLogout()

        expect(handoverCancelled).toHaveBeenCalled()
      })
    })

    it('hands the own microphone and camera, switched on or off in the parked list, to the call', () => {
      const parked = shallowMount(Default, {
        store,
        mocks,
        localVue,
        stubs,
        computed: {
          participantsInWindow: () => true,
          participantsView: () => ({ people: [], moderation: {}, locallyMuted: {} }),
        },
      })
      const call = { switchOn: jest.fn(), switchOff: jest.fn() }
      parked.vm.$refs.videoCall = call
      const list = parked.findComponent({ name: 'CallParticipants' })
      list.vm.$emit('switch-on', 'mic')
      list.vm.$emit('switch-off', 'camera')
      expect(call.switchOn).toHaveBeenCalledWith('mic')
      expect(call.switchOff).toHaveBeenCalledWith('camera')
    })

    describe('header and footer beside a maximized video call', () => {
      const classes = () =>
        ['movable', 'glass', 'away'].filter((name) =>
          wrapper.classes().includes(`layout-default--call-bars-${name}`),
        )
      const showing = async (pageBars) => {
        store.state.pageBars = pageBars
        await wrapper.vm.$nextTick()
        return classes()
      }

      it('stay as they are without one', () => {
        expect(classes()).toEqual([])
      })

      it('lie on the call, see-through, while it fills a phone', async () => {
        expect(await showing('overlay')).toEqual(['movable', 'glass'])
      })

      it('move out of the way with the bars of the call', async () => {
        expect(await showing('hidden')).toEqual(['movable', 'glass', 'away'])
      })

      it('stand solid around the maximized call on a desktop, and move away when asked', async () => {
        expect(await showing('manual')).toEqual(['movable'])
        expect(await showing('collapsed')).toEqual(['movable', 'away'])
      })

      it('stay as they are beside the bar of the minimized call on a phone, which gets room', async () => {
        expect(await showing('docked')).toEqual([])
        expect(wrapper.classes()).toContain('layout-default--call-docked')
        expect(await showing('normal')).toEqual([])
        expect(wrapper.classes()).not.toContain('layout-default--call-docked')
      })
    })
  })

  describe('chat of the running video call', () => {
    const lives = (overrides = {}) =>
      Default.computed.chatLivesInVideoSidebar.call({
        showVideoCall: true,
        videoCallMinimized: false,
        videoCallPhase: 'in-call',
        videoCallGroupId: 'g1',
        videoCallChatRoomId: 'room-1',
        isMobile: false,
        getShowChat: { showChat: true, chatUserId: null, groupId: null, roomId: null },
        ...overrides,
      })

    it('is shown by the call for the chat of its group', () => {
      expect(lives({ getShowChat: { showChat: true, groupId: 'g1', roomId: null } })).toBe(true)
    })

    it('is shown by the call for its conference chat', () => {
      expect(lives({ getShowChat: { showChat: true, groupId: null, roomId: 'room-1' } })).toBe(true)
    })

    it('is not shown by the call for any other chat', () => {
      expect(lives({ getShowChat: { showChat: true, groupId: 'g2', roomId: null } })).toBe(false)
      expect(lives({ getShowChat: { showChat: true, groupId: null, roomId: 'room-2' } })).toBe(
        false,
      )
    })

    it('moves to the floating window while the call is parked', () => {
      expect(
        lives({
          videoCallMinimized: true,
          getShowChat: { showChat: true, groupId: null, roomId: 'room-1' },
        }),
      ).toBe(false)
    })

    it('stays with the call on a phone, which has no parked window', () => {
      expect(
        lives({
          videoCallMinimized: true,
          isMobile: true,
          getShowChat: { showChat: true, groupId: null, roomId: 'room-1' },
        }),
      ).toBe(true)
    })

    describe('tabs in the floating chat window', () => {
      const shows = (overrides = {}) => {
        const ctx = {
          showVideoCall: true,
          videoCallPhase: 'in-call',
          videoCallGroupId: 'g1',
          videoCallChatRoomId: 'room-1',
          getShowChat: { showChat: true, chatUserId: null, groupId: null, roomId: 'room-1' },
          ...overrides,
        }
        return Default.computed.showCallChatTabs.call({
          ...ctx,
          callChatTab: Default.computed.callChatTab.call(ctx),
        })
      }

      it('are offered for the conference chat and for the chat of the group', () => {
        expect(shows()).toBe(true)
        expect(shows({ getShowChat: { showChat: true, groupId: 'g1', roomId: null } })).toBe(true)
      })

      it('are not offered for a chat that is not one of the call', () => {
        expect(shows({ getShowChat: { showChat: true, groupId: 'g2', roomId: null } })).toBe(false)
        expect(shows({ getShowChat: { showChat: true, chatUserId: 'u1' } })).toBe(false)
      })

      it('are not offered while the call has no conference chat, or there is no call', () => {
        expect(
          shows({
            videoCallChatRoomId: null,
            getShowChat: { showChat: true, groupId: 'g1', roomId: null },
          }),
        ).toBe(false)
        expect(shows({ showVideoCall: false })).toBe(false)
        expect(shows({ videoCallPhase: 'prejoin' })).toBe(false)
      })
    })

    describe('participants of the parked call in the floating window', () => {
      const view = {
        people: [{ userId: 'u1' }],
        moderation: {},
        mayTakeOver: false,
        locallyMuted: {},
      }
      const inWindow = (overrides = {}) =>
        Default.computed.participantsInWindow.call({
          showVideoCall: true,
          videoCallMinimized: true,
          isMobile: false,
          videoCallPhase: 'in-call',
          participantsOpen: true,
          participantsView: view,
          ...overrides,
        })

      it('are shown beside the parked call while the list is open', () => {
        expect(inWindow()).toBe(true)
      })

      it('are not shown in the maximized call, on a phone, outside a call or with the list closed', () => {
        expect(inWindow({ videoCallMinimized: false })).toBe(false)
        expect(inWindow({ isMobile: true })).toBe(false)
        expect(inWindow({ videoCallPhase: 'connecting' })).toBe(false)
        expect(inWindow({ participantsOpen: false })).toBe(false)
        expect(inWindow({ participantsView: null })).toBe(false)
      })

      it('keep the tabs offered without a chat of the call open', () => {
        expect(
          Default.computed.showCallChatTabs.call({
            showVideoCall: true,
            videoCallPhase: 'in-call',
            videoCallChatRoomId: null,
            callChatTab: null,
            participantsInWindow: true,
          }),
        ).toBe(true)
      })

      it('are as high as the chat they stand for', () => {
        expect(Default.computed.participantsHeight.call({})).toBe('calc(100dvh - 500px)')
      })

      it('give way to a chat opened from anywhere, but not to the call chat following its room', () => {
        const watcher = Default.watch.openChatTarget
        const setParticipantsOpen = jest.fn()
        const vm = (roomId, participantsOpen = true) => ({
          participantsOpen,
          getShowChat: { roomId },
          videoCallChatRoomId: 'call-room',
          setParticipantsOpen,
        })
        watcher.call(vm(null, false), 'u2||')
        watcher.call(vm('call-room'), '||call-room')
        watcher.call(vm(null), null)
        expect(setParticipantsOpen).not.toHaveBeenCalled()
        watcher.call(vm(null), 'u2||')
        expect(setParticipantsOpen).toHaveBeenCalledWith(false)
        expect(
          Default.computed.openChatTarget.call({
            getShowChat: {
              showChat: true,
              chatUserId: 'u2',
              groupId: null,
              roomId: null,
              openings: 3,
            },
          }),
        ).toBe('u2|||3')
        expect(
          Default.computed.openChatTarget.call({ getShowChat: { showChat: false } }),
        ).toBeNull()
      })

      it('hand what is done for oneself to the call, and close with the window', () => {
        const spotlightPerson = jest.fn()
        Default.methods.callAction.call(
          { $refs: { videoCall: { spotlightPerson } } },
          'spotlightPerson',
          'u1',
        )
        expect(spotlightPerson).toHaveBeenCalledWith('u1')
        expect(() =>
          Default.methods.callAction.call({ $refs: {} }, 'spotlightPerson'),
        ).not.toThrow()
        const setParticipantsOpen = jest.fn()
        const showChat = jest.fn()
        Default.methods.closeSingleRoom.call({ setParticipantsOpen, showChat })
        expect(setParticipantsOpen).toHaveBeenCalledWith(false)
        expect(showChat).toHaveBeenCalled()
      })
    })

    describe('hint above the floating chat', () => {
      const hintFor = (showCallChatTabs, callChatTab) =>
        Default.computed.callChatHint.call({ showCallChatTabs, callChatTab, $t: (key) => key })

      it('is the hint of the call chat on screen', () => {
        expect(hintFor(true, 'call')).toBe('videoCall.chatTabs.callHint')
        expect(hintFor(true, 'group')).toBe('videoCall.chatTabs.groupHint')
      })

      it('is not there for a chat outside a call', () => {
        expect(hintFor(false, null)).toBeNull()
      })
    })

    describe('header above the tabs', () => {
      const group = {
        videoCallGroupId: 'g1',
        videoCallGroupName: 'Yoga',
        videoCallGroupSlug: 'yoga',
        videoCallGroupAvatar: { url: 'yoga.png' },
      }

      it('names the group both chats belong to, and leads there', () => {
        expect(Default.computed.callGroupProfile.call(group)).toEqual({
          id: 'g1',
          name: 'Yoga',
          avatar: { url: 'yoga.png' },
        })
        expect(Default.computed.callGroupRoute.call(group)).toEqual({
          name: 'groups-id-slug',
          params: { id: 'g1', slug: 'yoga' },
        })
      })

      it('makes do with the slug for a name, and without a link while the slug is missing', () => {
        expect(
          Default.computed.callGroupProfile.call({ ...group, videoCallGroupName: null }).name,
        ).toBe('yoga')
        expect(
          Default.computed.callGroupRoute.call({ ...group, videoCallGroupSlug: null }),
        ).toBeNull()
      })

      describe('export button', () => {
        it('has the chat export its room, and shows it is busy meanwhile', async () => {
          let finish
          const exportRoom = jest.fn(() => new Promise((resolve) => (finish = resolve)))
          const ctx = { chatExporting: false, $refs: { chat: { exportRoom } } }
          const exporting = Default.methods.exportChat.call(ctx)
          expect(exportRoom).toHaveBeenCalledTimes(1)
          expect(ctx.chatExporting).toBe(true)
          finish()
          await exporting
          expect(ctx.chatExporting).toBe(false)
        })

        it('does nothing without a chat, or on top of a running export', async () => {
          const exportRoom = jest.fn()
          await Default.methods.exportChat.call({ chatExporting: false, $refs: {} })
          await Default.methods.exportChat.call({
            chatExporting: true,
            $refs: { chat: { exportRoom } },
          })
          expect(exportRoom).not.toHaveBeenCalled()
        })
      })
    })

    describe('opening a chat on a phone', () => {
      const open = (chatLivesInVideoSidebar) => {
        const ctx = {
          isMobile: true,
          chatLivesInVideoSidebar,
          getShowChat: { showChat: true, chatUserId: null, groupId: 'g1', roomId: null },
          showChat: jest.fn(),
          $route: { path: '/groups/g1/yoga' },
          $router: { push: jest.fn(), replace: jest.fn() },
        }
        Default.watch['getShowChat.showChat'].call(ctx, true)
        return ctx
      }

      it('leaves the chats of the call to the call', () => {
        const ctx = open(true)
        expect(ctx.$router.push).not.toHaveBeenCalled()
        expect(ctx.showChat).not.toHaveBeenCalled()
      })

      it('takes every other chat to the chat page', () => {
        const ctx = open(false)
        expect(ctx.$router.push).toHaveBeenCalledWith({ path: '/chat', query: { groupId: 'g1' } })
      })
    })
  })

  describe('the toolbar of the conference chat', () => {
    const toolbar = (overrides) =>
      Default.computed.callChatToolbar.call({
        showCallChatTabs: true,
        participantsInWindow: false,
        callChatTab: 'call',
        ...overrides,
      })

    it('stands below the tabs while the conference chat is open', () => {
      expect(toolbar()).toBe(true)
    })

    it('is not there for the chat of the group, the participants, or without the tabs', () => {
      expect(toolbar({ callChatTab: 'group' })).toBe(false)
      expect(toolbar({ participantsInWindow: true })).toBe(false)
      expect(toolbar({ showCallChatTabs: false })).toBe(false)
    })
  })

  // #10354: a branding switch that waits for unsaved changes says so, once.
  describe('a reload waiting for unsaved changes', () => {
    const blocker = (store, name) => registerReloadBlocker(store, name, { isBlocking: () => true })
    const waits = (store) => Default.computed.reloadWaitsForUnsavedChanges.call({ $store: store })
    const fakeStore = (pending) => ({ getters: { 'reload/pending': pending } })

    it('is not while no reload is pending', () => {
      const store = fakeStore(false)
      blocker(store, UNSAVED_CHANGES)
      expect(waits(store)).toBe(false)
    })

    // The call tells its participants itself (VideoCall.vue).
    it('is not while only the call holds it back', () => {
      const store = fakeStore(true)
      blocker(store, CALL_BLOCKER)
      expect(waits(store)).toBe(false)
    })

    it('is while a form holds it back, with or without a call', () => {
      const store = fakeStore(true)
      blocker(store, CALL_BLOCKER)
      blocker(store, UNSAVED_CHANGES)
      expect(waits(store)).toBe(true)
    })

    it('shows a notice when it starts waiting, and none when it stops', () => {
      const vm = { $t: (key) => key, $toast: { info: jest.fn() } }
      const notice = Default.watch.reloadWaitsForUnsavedChanges

      notice.call(vm, true)
      notice.call(vm, false)

      expect(vm.$toast.info).toHaveBeenCalledTimes(1)
      expect(vm.$toast.info).toHaveBeenCalledWith('actions.unsavedChanges.reloadPending')
    })
  })
})
