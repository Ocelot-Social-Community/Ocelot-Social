import Vue from 'vue'
import Vuex from 'vuex'
import VueRouter from 'vue-router'
import { vOsTooltip } from '@ocelot-social/ui'
import { mount, createLocalVue } from '@vue/test-utils'
import flushPromises from 'flush-promises'
import VideoCall, { LEAVE_REQUEST_DEADLINE_MS } from './VideoCall.vue'
import CallNotice from './CallNotice.vue'
import { createAudioWatchdog } from './audioWatchdog'
import { TextDecoder, TextEncoder } from 'util'

// LiveKit hands data messages over as bytes; jsdom knows no codec for them.
global.TextEncoder = global.TextEncoder || TextEncoder
global.TextDecoder = global.TextDecoder || TextDecoder

// connect() does `await import('livekit-client')` — mock it with a fake Room that
// records its event handlers (so tests can fire them) and resolves connect/disconnect.
jest.mock('livekit-client', () => {
  const RoomEvent = {
    ParticipantConnected: 'ParticipantConnected',
    ParticipantDisconnected: 'ParticipantDisconnected',
    TrackSubscribed: 'TrackSubscribed',
    TrackUnsubscribed: 'TrackUnsubscribed',
    TrackUnpublished: 'TrackUnpublished',
    TrackMuted: 'TrackMuted',
    TrackUnmuted: 'TrackUnmuted',
    ParticipantMetadataChanged: 'ParticipantMetadataChanged',
    ActiveSpeakersChanged: 'ActiveSpeakersChanged',
    LocalTrackPublished: 'LocalTrackPublished',
    LocalTrackUnpublished: 'LocalTrackUnpublished',
    Disconnected: 'Disconnected',
    AudioPlaybackStatusChanged: 'AudioPlaybackStatusChanged',
    Reconnecting: 'Reconnecting',
    Reconnected: 'Reconnected',
    MediaDevicesChanged: 'MediaDevicesChanged',
    ActiveDeviceChanged: 'ActiveDeviceChanged',
    TrackPublished: 'TrackPublished',
    ConnectionQualityChanged: 'ConnectionQualityChanged',
    RoomMetadataChanged: 'RoomMetadataChanged',
    DataReceived: 'DataReceived',
  }
  const TrackEvent = {
    UpstreamPaused: 'upstreamPaused',
    UpstreamResumed: 'upstreamResumed',
    AudioSilenceDetected: 'audioSilenceDetected',
  }
  const Track = {
    Source: { Microphone: 'microphone', Camera: 'camera', ScreenShare: 'screen_share' },
  }
  const ParticipantEvent = { LocalTrackCpuConstrained: 'localTrackCpuConstrained' }
  const VideoQuality = { LOW: 0, MEDIUM: 1, HIGH: 2 }
  const DisconnectReason = {
    CLIENT_INITIATED: 'CLIENT_INITIATED',
    PARTICIPANT_REMOVED: 'PARTICIPANT_REMOVED',
  }
  class Room {
    constructor(opts) {
      Room.instances.push(this)
      this.opts = opts
      this.options = opts
      this.handlers = {}
      this.localParticipant = {
        isScreenShareEnabled: false,
        isMicrophoneEnabled: true,
        isCameraEnabled: false,
        audioTrackPublications: new Map(),
        videoTrackPublications: new Map(),
        // Tests set Room.deviceErrors to start a room whose device fails.
        setMicrophoneEnabled: jest.fn(() =>
          Room.deviceErrors.mic ? Promise.reject(Room.deviceErrors.mic) : Promise.resolve(),
        ),
        setCameraEnabled: jest.fn(() =>
          Room.deviceErrors.camera ? Promise.reject(Room.deviceErrors.camera) : Promise.resolve(),
        ),
        setScreenShareEnabled: jest.fn().mockResolvedValue(),
        getTrackPublication: jest.fn(),
        unpublishTrack: jest.fn().mockResolvedValue(),
        publishTrack: jest.fn().mockResolvedValue(),
        handlers: {},
        on(evt, cb) {
          this.handlers[evt] = cb
          return this
        },
      }
      // Tests flip the static to start a room whose audio is already blocked.
      this.canPlaybackAudio = Room.initialCanPlaybackAudio
      // As LiveKit: the room's metadata arrives with the join, not before.
      this.metadata = ''
      this.startAudio = jest.fn().mockResolvedValue()
      this.remoteParticipants = new Map()
      this.connect = jest.fn(() => {
        this.metadata = Room.initialMetadata
        return Promise.resolve()
      })
      this.disconnect = jest.fn().mockResolvedValue()
      this.switchActiveDevice = jest.fn().mockResolvedValue(true)
      // Lets a test reach the room connect() builds before it is connected.
      if (Room.created) Room.created(this)
    }

    on(evt, cb) {
      this.handlers[evt] = cb
      return this
    }
  }
  Room.initialCanPlaybackAudio = true
  Room.deviceErrors = {}
  // Every room made, so a test can tell whether one was left behind.
  Room.instances = []
  Room.initialMetadata = ''
  return {
    __esModule: true,
    Room,
    RoomEvent,
    ParticipantEvent,
    Track,
    TrackEvent,
    VideoQuality,
    DisconnectReason,
  }
})

// The watchdog has its own spec; here it only matters when it runs.
jest.mock('./audioWatchdog', () => ({
  createAudioWatchdog: jest.fn((opts) => ({
    opts,
    start: jest.fn(),
    stop: jest.fn(),
  })),
}))

// So has the playout guard; here only whether it hears of the switches.
jest.mock('./audioPlayoutGuard', () => ({
  createAudioPlayoutGuard: jest.fn((opts) => ({
    opts,
    onMuteChanged: jest.fn(),
    stop: jest.fn(),
  })),
}))

const localVue = createLocalVue()
localVue.use(Vuex)
localVue.directive('os-tooltip', vOsTooltip)

const Stub = (name, opts = {}) => ({
  name,
  props: opts.props || [],
  template: opts.template || `<div class="stub-${name.toLowerCase()}"><slot /></div>`,
})

const stubs = {
  OsButton: Stub('OsButton', {
    template: '<button class="stub-button" @click="$emit(\'click\')"><slot /></button>',
  }),
  OsIcon: Stub('OsIcon'),
  OsCounterIcon: Stub('OsCounterIcon', { props: ['count'] }),
  CallChatTabs: Stub('CallChatTabs'),
  RoomHeader: Stub('RoomHeader'),
  PreJoin: Stub('PreJoin'),
  DeviceSettings: Stub('DeviceSettings', {
    props: [
      'cameraStarting',
      'micStarting',
      'dtx',
      'dtxApplying',
      'sendQuality',
      'receiveQuality',
      'cameraRenewing',
      'cameraIssue',
      'micIssue',
    ],
  }),
  VideoTile: Stub('VideoTile', {
    props: [
      'tile',
      'cameraStarting',
      'micStarting',
      'qualityLimit',
      'controls',
      'canEnlarge',
      'canShrink',
      'videoHidden',
      'canMirror',
      'mirrored',
      'canSwitchOff',
    ],
  }),
  Chat: Stub('Chat'),
  ClientOnly: Stub('ClientOnly'),
}

const buildStore = (state = {}) => {
  // Kept in the store's own state too: minimizing and restoring change what the getter says.
  const setMinimized = jest.fn((vuexState, minimized) => {
    vuexState.minimized = minimized
    state.minimized = minimized
  })
  const close = jest.fn()
  const setStorePhase = jest.fn()
  const showChat = jest.fn()
  const setChatRoomId = jest.fn()
  const setConferenceUnread = jest.fn()
  const setLastChatTab = jest.fn()
  // Kept in the store's own state, so that its getter follows what is committed.
  const setParticipantsOpen = jest.fn((vuexState, open) => {
    vuexState.participantsOpen = open
    state.participantsOpen = open
  })
  const setPageBars = jest.fn()
  return {
    store: new Vuex.Store({
      state: {
        participantsOpen: state.participantsOpen ?? false,
        minimized: state.minimized ?? false,
      },
      getters: {
        'videoCall/showVideoCall': () => state.show ?? false,
        'videoCall/minimized': (vuexState) => vuexState.minimized,
        'videoCall/groupId': () => state.groupId ?? null,
        'videoCall/groupName': () => state.groupName ?? null,
        'videoCall/groupSlug': () => state.groupSlug ?? null,
        'videoCall/groupAvatar': () => state.groupAvatar ?? null,
        'videoCall/chatRoomId': () => state.chatRoomId ?? null,
        'videoCall/conferenceUnread': () => state.conferenceUnread ?? 0,
        'videoCall/groupChatUnread': () => state.groupChatUnread ?? 0,
        'videoCall/groupChatReadable': () => state.groupChatReadable ?? true,
        'videoCall/lastChatTab': () => state.lastChatTab ?? 'call',
        'videoCall/participantsOpen': (vuexState) => vuexState.participantsOpen,
        'reload/pending': () => state.reloadPending ?? false,
        'chat/showChat': () => state.chat ?? { showChat: false, chatUserId: null, groupId: null },
        'auth/user': () => state.user ?? { id: 'u1', name: 'Alice', avatar: { url: 'a.png' } },
      },
      mutations: {
        'videoCall/SET_MINIMIZED': setMinimized,
        'videoCall/CLOSE': close,
        'videoCall/SET_PHASE': setStorePhase,
        'videoCall/SET_PARTICIPANT_COUNT': jest.fn(),
        'videoCall/SET_CHAT_ROOM_ID': setChatRoomId,
        'videoCall/SET_CONFERENCE_UNREAD': setConferenceUnread,
        'videoCall/SET_GROUP_CHAT_UNREAD': jest.fn(),
        'videoCall/SET_GROUP_CHAT_READABLE': jest.fn(),
        'videoCall/SET_LAST_CHAT_TAB': setLastChatTab,
        'videoCall/SET_PARTICIPANTS_OPEN': setParticipantsOpen,
        'videoCall/SET_PARTICIPANTS_VIEW': jest.fn(),
        'videoCall/SET_PAGE_BARS': setPageBars,
        'chat/SET_OPEN_CHAT': showChat,
      },
    }),
    setMinimized,
    close,
    setStorePhase,
    showChat,
    setChatRoomId,
    setLastChatTab,
    setParticipantsOpen,
    setPageBars,
  }
}

const factory = (state = {}) => {
  const built = buildStore(state)
  const $route = { name: state.routeName || 'groups-id-slug', params: state.routeParams || {} }
  // As Nuxt's push: it hands callbacks to the router and returns nothing — no promise to chain on.
  const $router = {
    push: jest.fn((location, onComplete) => {
      if (onComplete) onComplete()
    }),
    replace: jest.fn(),
  }
  const wrapper = mount(VideoCall, {
    localVue,
    store: built.store,
    mocks: {
      $route,
      $router,
      $t: (k, vars) => (vars ? `${k}:${JSON.stringify(vars)}` : k),
      ...(state.apollo ? { $apollo: state.apollo } : {}),
      ...(state.policy ? { $policy: { get: (key) => state.policy[key] } } : {}),
    },
    stubs,
  })
  return { wrapper, ...built }
}

// Starts hanging up and keeps the room's disconnect from finishing: the window in which
// cleanup() is under way and this.room still is the room going away.
const hangUpPending = (wrapper, room) => {
  room.disconnect.mockReturnValue(new Promise(() => {}))
  wrapper.vm.cleanup()
}

const capture = () => {
  const mediaStreamTrack = { stop: jest.fn() }
  return { stop: jest.fn(), mediaStreamTrack }
}

describe('VideoCall', () => {
  describe('groupProfile', () => {
    it('reflects the active group from the store', () => {
      const { wrapper } = factory({
        show: true,
        groupId: 'g1',
        groupName: 'Yoga',
        groupSlug: 'yoga',
        groupAvatar: { url: 'a.png' },
      })
      expect(wrapper.vm.groupProfile).toEqual({
        id: 'g1',
        name: 'Yoga',
        avatar: { url: 'a.png' },
      })
    })

    it('falls back to slug when no name is set', () => {
      const { wrapper } = factory({ show: true, groupId: 'g1', groupSlug: 'yoga' })
      expect(wrapper.vm.groupProfile.name).toBe('yoga')
    })
  })

  describe('titleLabel', () => {
    it('uses prejoin headerTitle during prejoin', () => {
      const { wrapper } = factory({ show: true, groupName: 'Yoga' })
      wrapper.setData({ phase: 'prejoin' })
      expect(wrapper.vm.titleLabel).toContain('videoCall.prejoin.headerTitle')
    })

    it('returns just the group name otherwise', () => {
      const { wrapper } = factory({ show: true, groupName: 'Yoga' })
      wrapper.setData({ phase: 'in-call' })
      expect(wrapper.vm.titleLabel).toBe('Yoga')
    })

    it('falls back to videoCall.title when name is empty', () => {
      const { wrapper } = factory({ show: true })
      wrapper.setData({ phase: 'in-call' })
      expect(wrapper.vm.titleLabel).toBe('videoCall.title')
    })
  })

  describe('groupRoute', () => {
    it('returns null when id or slug missing', () => {
      const { wrapper } = factory({ show: true })
      expect(wrapper.vm.groupRoute).toBeNull()
    })

    it('returns the groups route when both are set', () => {
      const { wrapper } = factory({ show: true, groupId: 'g1', groupSlug: 'yoga' })
      expect(wrapper.vm.groupRoute).toEqual({
        name: 'groups-id-slug',
        params: { id: 'g1', slug: 'yoga' },
      })
    })
  })

  describe('modeClass / isMaximized / isPreJoinModal', () => {
    it('reports modal during prejoin', () => {
      const { wrapper } = factory({ show: true })
      wrapper.setData({ phase: 'prejoin' })
      expect(wrapper.vm.isPreJoinModal).toBe(true)
      expect(wrapper.vm.modeClass).toBe('video-call--modal')
      expect(wrapper.vm.isMaximized).toBe(false)
    })

    it('reports maximized when in-call and not minimized', () => {
      const { wrapper } = factory({ show: true, minimized: false })
      wrapper.setData({ phase: 'in-call' })
      expect(wrapper.vm.modeClass).toBe('video-call--maximized')
    })

    it('reports minimized when in-call and minimized', () => {
      const { wrapper } = factory({ show: true, minimized: true })
      wrapper.setData({ phase: 'in-call' })
      expect(wrapper.vm.modeClass).toBe('video-call--minimized')
    })
  })

  describe('uniqueParticipantCount + activeSpeakers + activeSpeakerSet', () => {
    it('counts people, not their tiles or devices, and says so where they differ', () => {
      const { wrapper } = factory({ show: true })
      wrapper.setData({
        tiles: [
          { identity: 'bob#1', name: 'Bob', key: 'a', profile: { id: 'bob' } },
          { identity: 'bob#2', name: 'Bob', key: 'b', profile: { id: 'bob' } },
          { identity: 'u2', name: 'Ann', key: 'c' },
        ],
      })
      expect(wrapper.vm.uniqueParticipantCount).toBe(2)
      expect(wrapper.vm.connectionCount).toBe(3)
      expect(wrapper.vm.countTooltip).toBe(
        'videoCall.participants.countWithDevices:{"people":2,"devices":3}',
      )
      wrapper.setData({ tiles: [{ identity: 'u2', name: 'Ann', key: 'c' }] })
      expect(wrapper.vm.countTooltip).toBe('videoCall.participants.open')
    })

    it('counts distinct identities, not tiles', () => {
      const { wrapper } = factory({ show: true })
      wrapper.setData({
        tiles: [
          { identity: 'u1', name: 'Alice', key: 'a' },
          { identity: 'u1', name: 'Alice', key: 'b' },
          { identity: 'u2', name: 'Bob', key: 'c' },
        ],
      })
      expect(wrapper.vm.uniqueParticipantCount).toBe(2)
    })

    it('dedupes active speakers and resolves names from tiles', () => {
      const { wrapper } = factory({ show: true })
      wrapper.setData({
        tiles: [
          { identity: 'u1', name: 'Alice', key: 'a', isLocal: false },
          { identity: 'u2', name: 'Bob', key: 'b', isLocal: true },
        ],
        activeSpeakerIds: ['u1', 'u2', 'u1'],
      })
      const speakers = wrapper.vm.activeSpeakers
      expect(speakers.map((s) => s.identity)).toEqual(['u1', 'u2'])
      expect(wrapper.vm.activeSpeakerSet.has('u1')).toBe(true)
    })
  })

  describe('backToPrejoin', () => {
    it('clears the error and resets phase to prejoin', () => {
      const { wrapper } = factory({ show: true })
      wrapper.setData({ error: 'boom', phase: 'error' })
      wrapper.vm.backToPrejoin()
      expect(wrapper.vm.error).toBeNull()
      expect(wrapper.vm.phase).toBe('prejoin')
    })
  })

  describe('showDeviceErrorToast', () => {
    it('maps NotAllowedError to denied', () => {
      const $toast = { error: jest.fn() }
      const ctx = {
        $t: (k) => k,
        $toast,
      }
      VideoCall.methods.showDeviceErrorToast.call(ctx, 'mic', { name: 'NotAllowedError' })
      expect($toast.error).toHaveBeenCalledWith(
        'videoCall.errors.mic.unavailable videoCall.errors.reason.denied',
      )
    })

    it.each([
      ['SecurityError', 'denied'],
      ['NotFoundError', 'noDevice'],
      ['OverconstrainedError', 'noDevice'],
      ['NotReadableError', 'busy'],
      ['SomethingWeird', 'generic'],
    ])('maps %s to the matching toast key', (name, key) => {
      const $toast = { error: jest.fn() }
      const ctx = { $t: (k) => k, $toast }
      VideoCall.methods.showDeviceErrorToast.call(ctx, 'camera', { name })
      expect($toast.error).toHaveBeenCalledWith(
        `videoCall.errors.camera.unavailable videoCall.errors.reason.${key}`,
      )
    })

    it('is a no-op when $toast.error is not a function', () => {
      const ctx = { $t: (k) => k, $toast: {} }
      expect(() =>
        VideoCall.methods.showDeviceErrorToast.call(ctx, 'mic', { name: 'NotAllowedError' }),
      ).not.toThrow()
    })
  })

  describe('toggleChat', () => {
    const { selectChatTab } = VideoCall.methods

    it('opens the conference chat of the call when not yet open', () => {
      const setShowChat = jest.fn()
      const ctx = {
        chatOpenForThisCall: false,
        groupId: 'g1',
        chatRoomId: 'room-1',
        lastChatTab: 'call',
        setShowChat,
        selectChatTab,
      }
      VideoCall.methods.toggleChat.call(ctx)
      expect(setShowChat).toHaveBeenCalledWith({
        showChat: true,
        chatUserId: null,
        groupId: null,
        roomId: 'room-1',
      })
    })

    it('opens the chat that was looked at last', () => {
      const setShowChat = jest.fn()
      const ctx = {
        chatOpenForThisCall: false,
        groupId: 'g1',
        chatRoomId: 'room-1',
        lastChatTab: 'group',
        setShowChat,
        selectChatTab,
      }
      VideoCall.methods.toggleChat.call(ctx)
      expect(setShowChat).toHaveBeenCalledWith({
        showChat: true,
        chatUserId: null,
        groupId: 'g1',
      })
    })

    it('opens the chat of the group while the call has no conference chat', () => {
      const setShowChat = jest.fn()
      const ctx = {
        chatOpenForThisCall: false,
        groupId: 'g1',
        chatRoomId: null,
        lastChatTab: 'call',
        setShowChat,
        selectChatTab,
      }
      VideoCall.methods.toggleChat.call(ctx)
      expect(setShowChat).toHaveBeenCalledWith({
        showChat: true,
        chatUserId: null,
        groupId: 'g1',
      })
    })

    it('closes chat when already open for this call', () => {
      const setShowChat = jest.fn()
      const ctx = { chatOpenForThisCall: true, groupId: 'g1', setShowChat }
      VideoCall.methods.toggleChat.call(ctx)
      expect(setShowChat).toHaveBeenCalledWith({
        showChat: false,
        chatUserId: null,
        groupId: null,
      })
    })

    it('closeInCallChat clears the open chat and the participants', () => {
      const setShowChat = jest.fn()
      const setParticipantsOpen = jest.fn()
      VideoCall.methods.closeInCallChat.call({ setShowChat, setParticipantsOpen })
      expect(setParticipantsOpen).toHaveBeenCalledWith(false)
      expect(setShowChat).toHaveBeenCalledWith({
        showChat: false,
        chatUserId: null,
        groupId: null,
      })
    })
  })

  describe('tileAvatarSize', () => {
    // A cell with room to spare for the 114px avatar plus its caption.
    const roomy = { width: 640, height: 360 }

    it('returns small for non-spotlight tiles when a spotlight exists', () => {
      const ctx = { spotlightTile: { key: 'a' }, cellSize: roomy }
      expect(VideoCall.methods.tileAvatarSize.call(ctx, { key: 'b' })).toBe('small')
    })

    it('returns large for the spotlight tile itself', () => {
      const ctx = { spotlightTile: { key: 'a' }, cellSize: roomy }
      expect(VideoCall.methods.tileAvatarSize.call(ctx, { key: 'a' })).toBe('large')
    })

    it('returns large when no spotlight tile exists', () => {
      const ctx = { spotlightTile: null, cellSize: roomy }
      expect(VideoCall.methods.tileAvatarSize.call(ctx, { key: 'b' })).toBe('large')
    })

    it('returns small in a cell too short for the large avatar', () => {
      const ctx = { spotlightTile: null, cellSize: { width: 640, height: 150 } }
      expect(VideoCall.methods.tileAvatarSize.call(ctx, { key: 'b' })).toBe('small')
    })

    it('returns small in a cell too narrow for the large avatar', () => {
      const ctx = { spotlightTile: null, cellSize: { width: 120, height: 360 } }
      expect(VideoCall.methods.tileAvatarSize.call(ctx, { key: 'b' })).toBe('small')
    })

    it('returns large while the stage is still unmeasured', () => {
      // No ResizeObserver / pre-paint: zero sizes must not be read as "tiny".
      const ctx = { spotlightTile: null, cellSize: { width: 0, height: 0 } }
      expect(VideoCall.methods.tileAvatarSize.call(ctx, { key: 'b' })).toBe('large')
    })
  })

  describe('gridDimensions', () => {
    const dimensions = (tileCount, stageWidth, stageHeight) =>
      VideoCall.computed.gridDimensions.call({
        tiles: Array.from({ length: tileCount }, (_, i) => ({ key: `t${i}` })),
        stageWidth,
        stageHeight,
      })

    it('falls back to a square-ish grid while the stage is unmeasured', () => {
      expect(dimensions(4, 0, 0)).toEqual({ columns: 2, rows: 2 })
      expect(dimensions(3, 0, 0)).toEqual({ columns: 2, rows: 2 })
    })

    it('puts two participants side by side on a wide stage', () => {
      expect(dimensions(2, 1600, 900)).toEqual({ columns: 2, rows: 1 })
    })

    it('stacks two participants on a tall, narrow stage', () => {
      // Phone in portrait: side by side would leave two slivers, and cover
      // would crop each face down to a vertical strip.
      expect(dimensions(2, 400, 700)).toEqual({ columns: 1, rows: 2 })
    })

    it('arranges four participants two by two on a wide stage', () => {
      expect(dimensions(4, 1600, 900)).toEqual({ columns: 2, rows: 2 })
    })

    it('gives three participants a 2x2 grid rather than one long row', () => {
      expect(dimensions(3, 1600, 900)).toEqual({ columns: 2, rows: 2 })
    })

    it('treats an empty tile list as a single cell', () => {
      expect(dimensions(0, 1600, 900)).toEqual({ columns: 1, rows: 1 })
    })
  })

  describe('cellSize / gridStyle', () => {
    it('reports nothing while the stage is unmeasured', () => {
      const ctx = { stageWidth: 0, stageHeight: 0 }
      expect(VideoCall.computed.cellSize.call(ctx)).toEqual({ width: 0, height: 0 })
    })

    it('gives the whole stage to the single tile of the parked window', () => {
      const ctx = { stageWidth: 355, stageHeight: 200, isMaximized: false, spotlightTile: null }
      expect(VideoCall.computed.cellSize.call(ctx)).toEqual({ width: 355, height: 200 })
    })

    it('gives the whole stage to a spotlighted tile', () => {
      const ctx = {
        stageWidth: 1600,
        stageHeight: 900,
        isMaximized: true,
        spotlightTile: { key: 'a' },
      }
      expect(VideoCall.computed.cellSize.call(ctx)).toEqual({ width: 1600, height: 900 })
    })

    it('divides the stage by the grid in the regular view', () => {
      const ctx = {
        stageWidth: 1600,
        stageHeight: 900,
        isMaximized: true,
        spotlightTile: null,
        gridDimensions: { columns: 2, rows: 2 },
      }
      expect(VideoCall.computed.cellSize.call(ctx)).toEqual({ width: 800, height: 450 })
    })

    it('spells out rows as well as columns', () => {
      const style = VideoCall.computed.gridStyle.call({
        gridDimensions: { columns: 3, rows: 2 },
      })
      expect(style).toEqual({
        'grid-template-columns': 'repeat(3, 1fr)',
        // Without explicit rows the implicit ones size to content and the
        // tiles never share the stage height evenly.
        'grid-template-rows': 'repeat(2, 1fr)',
      })
    })
  })

  describe('stage measurement', () => {
    const withResizeObserver = () => {
      const observe = jest.fn()
      const disconnect = jest.fn()
      let trigger = null
      global.ResizeObserver = class {
        constructor(cb) {
          trigger = cb
          this.observe = observe
          this.disconnect = disconnect
        }
      }
      return { observe, disconnect, fire: () => trigger && trigger() }
    }

    afterEach(() => {
      delete global.ResizeObserver
    })

    it('measures the stage and re-measures on resize', () => {
      const { observe, fire } = withResizeObserver()
      const { wrapper } = factory({ show: true })
      const el = { clientWidth: 1600, clientHeight: 900 }
      wrapper.vm.$refs.stageEl = el
      wrapper.vm.observeStage()
      expect(observe).toHaveBeenCalledWith(el)
      expect(wrapper.vm.stageWidth).toBe(1600)

      // The chat sidebar opening narrows the stage without a window resize.
      el.clientWidth = 1200
      fire()
      expect(wrapper.vm.stageWidth).toBe(1200)
    })

    it('re-observes only when the element actually changed', () => {
      const { observe } = withResizeObserver()
      const { wrapper } = factory({ show: true })
      wrapper.vm.$refs.stageEl = { clientWidth: 800, clientHeight: 600 }
      wrapper.vm.observeStage()
      wrapper.vm.observeStage()
      // Guards against the observer's own updates re-entering through updated().
      expect(observe).toHaveBeenCalledTimes(1)
    })

    it('clears the measurements when the stage goes away', () => {
      const { disconnect } = withResizeObserver()
      const { wrapper } = factory({ show: true })
      wrapper.vm.$refs.stageEl = { clientWidth: 800, clientHeight: 600 }
      wrapper.vm.observeStage()
      wrapper.vm.$refs.stageEl = null
      wrapper.vm.observeStage()
      expect(disconnect).toHaveBeenCalled()
      expect(wrapper.vm.stageWidth).toBe(0)
      expect(wrapper.vm.stageHeight).toBe(0)
    })

    it('still measures once without ResizeObserver support', () => {
      const { wrapper } = factory({ show: true })
      wrapper.vm.$refs.stageEl = { clientWidth: 640, clientHeight: 480 }
      wrapper.vm.observeStage()
      expect(wrapper.vm.stageWidth).toBe(640)
      expect(wrapper.vm.stageHeight).toBe(480)
    })

    it('measureStage is a no-op without an observed element', () => {
      const { wrapper } = factory({ show: true })
      wrapper.vm.measureStage()
      expect(wrapper.vm.stageWidth).toBe(0)
    })

    it('treats missing client dimensions as zero', () => {
      const { wrapper } = factory({ show: true })
      wrapper.vm.$refs.stageEl = {}
      wrapper.vm.observeStage()
      expect(wrapper.vm.stageWidth).toBe(0)
    })
  })

  describe('button labels and tooltips', () => {
    it('names on each control what it is about, whatever its state', () => {
      const { wrapper } = factory({ show: true, groupId: 'g1' })
      const labels = () => [
        wrapper.vm.micLabel,
        wrapper.vm.cameraLabel,
        wrapper.vm.screenShareLabel,
        wrapper.vm.chatLabel,
        wrapper.vm.leaveLabel,
      ]
      const expected = [
        'videoCall.controls.microphone',
        'videoCall.controls.camera',
        'videoCall.controls.screen',
        'videoCall.controls.chat',
        'videoCall.controls.leave',
      ]
      wrapper.setData({ micEnabled: true, cameraEnabled: true, screenShareEnabled: false })
      expect(labels()).toEqual(expected)
      wrapper.setData({ micEnabled: false, cameraEnabled: false, screenShareEnabled: true })
      expect(labels()).toEqual(expected)
    })

    it('says what a click does, for which device', async () => {
      const { wrapper } = factory({ show: true, groupId: 'g1' })
      await wrapper.setData({
        knownDevices: [
          { kind: 'audioinput', deviceId: 'mic-1', label: 'Headset' },
          { kind: 'videoinput', deviceId: 'cam-1', label: 'Webcam' },
        ],
        micEnabled: true,
        cameraEnabled: false,
      })
      expect(wrapper.vm.micAction).toBe('videoCall.controls.turnOff:{"device":"Headset"}')
      expect(wrapper.vm.cameraAction).toBe('videoCall.controls.turnOn:{"device":"Webcam"}')
    })

    it('names the kind of device where the browser has not named it', () => {
      const { wrapper } = factory({ show: true, groupId: 'g1' })
      wrapper.setData({ micEnabled: false })
      expect(wrapper.vm.micAction).toBe(
        'videoCall.controls.turnOn:{"device":"videoCall.controls.microphone"}',
      )
    })

    it('says what is shared when offering to stop', async () => {
      const { wrapper } = factory({ show: true, groupId: 'g1' })
      expect(wrapper.vm.screenShareAction).toBe('videoCall.controls.startSharing')
      await wrapper.setData({ screenShareEnabled: true, screenShareSurface: 'window' })
      expect(wrapper.vm.screenShareAction).toBe(
        'videoCall.controls.stopSharing:{"surface":"videoCall.controls.surface.window"}',
      )
      // The browser did not tell: the screen.
      await wrapper.setData({ screenShareSurface: null })
      expect(wrapper.vm.screenShareAction).toBe(
        'videoCall.controls.stopSharing:{"surface":"videoCall.controls.surface.monitor"}',
      )
    })

    it('labels the header buttons by call state', () => {
      const parked = factory({ show: true, minimized: true })
      expect(parked.wrapper.vm.minimizeLabel).toBe('videoCall.maximize')
      const open = factory({ show: true, minimized: false })
      expect(open.wrapper.vm.minimizeLabel).toBe('videoCall.minimize')

      open.wrapper.setData({ phase: 'in-call' })
      expect(open.wrapper.vm.closeLabel).toBe('videoCall.leave')
      open.wrapper.setData({ phase: 'prejoin' })
      expect(open.wrapper.vm.closeLabel).toBe('videoCall.prejoin.cancel')
    })

    it('offers to close the chat while that chat is open', () => {
      const { wrapper } = factory({
        show: true,
        groupId: 'g1',
        chat: { showChat: true, chatUserId: null, groupId: 'g1' },
      })
      expect(wrapper.vm.chatAction).toBe('videoCall.closeChat')
      expect(wrapper.vm.leaveAction).toBe('videoCall.leave')
    })

    it('tooltips every control with what a click does, as plain text', () => {
      const { wrapper } = factory({ show: true, minimized: false })
      wrapper.setData({ phase: 'in-call' })
      expect(wrapper.vm.controlTooltip('<b>Headset</b>: turn off')).toBe('<b>Headset</b>: turn off')
    })

    it("tooltips only the device settings button's caption once it is gone", () => {
      const { wrapper } = factory({ show: true, minimized: true })
      wrapper.setData({ phase: 'in-call' })
      expect(wrapper.vm.iconOnly).toBe(true)
      expect(wrapper.vm.iconOnlyTooltip('Devices')).toBe('Devices')

      const open = factory({ show: true, minimized: false })
      open.wrapper.setData({ phase: 'in-call' })
      // Caption is right there next to the icon — a tooltip would just repeat it.
      expect(open.wrapper.vm.iconOnlyTooltip('Devices')).toBe('')
    })
  })

  describe('device names on the buttons', () => {
    const DEVICES = [
      { kind: 'videoinput', deviceId: 'cam-1', label: 'Built-in camera' },
      { kind: 'videoinput', deviceId: 'cam-2', label: 'Webcam' },
      { kind: 'audioinput', deviceId: 'mic-1', label: 'Built-in microphone' },
      { kind: 'audioinput', deviceId: 'mic-2', label: 'Headset' },
      { kind: 'audiooutput', deviceId: 'spk-1', label: 'Built-in speaker' },
    ]
    const originalMediaDevices = Object.getOwnPropertyDescriptor(global.navigator, 'mediaDevices')
    const setMediaDevices = (value) =>
      Object.defineProperty(global.navigator, 'mediaDevices', { value, configurable: true })

    afterEach(() => {
      if (originalMediaDevices) {
        Object.defineProperty(global.navigator, 'mediaDevices', originalMediaDevices)
      } else {
        delete global.navigator.mediaDevices
      }
    })

    const inCall = (state = {}) => {
      const built = factory({ show: true, groupId: 'g1', ...state })
      built.wrapper.setData({ phase: 'in-call', knownDevices: DEVICES })
      return built
    }

    it('names the devices in use', () => {
      const { wrapper } = inCall()
      wrapper.setData({ cameraDeviceId: 'cam-2', micDeviceId: 'mic-2', speakerDeviceId: 'spk-1' })
      expect(wrapper.vm.deviceNames).toEqual({
        camera: 'Webcam',
        mic: 'Headset',
        speaker: 'Built-in speaker',
      })
    })

    it('reads an unknown device as the first of its kind, like the device settings do', () => {
      const { wrapper } = inCall()
      wrapper.setData({ cameraDeviceId: 'unplugged', micDeviceId: null })
      expect(wrapper.vm.deviceNames).toMatchObject({
        camera: 'Built-in camera',
        mic: 'Built-in microphone',
      })
    })

    it('has no names before the browser listed any device', () => {
      const { wrapper } = factory({ show: true })
      expect(wrapper.vm.deviceNames).toEqual({ camera: '', mic: '', speaker: '' })
      wrapper.setData({ knownDevices: [{ kind: 'videoinput', deviceId: 'cam-1', label: '' }] })
      expect(wrapper.vm.deviceNames.camera).toBe('')
    })

    it('shows the device alone next to a captioned button', () => {
      const { wrapper } = inCall()
      expect(wrapper.vm.deviceTooltip('Mute', ['Headset'])).toEqual({
        content: 'Headset',
        multiline: true,
      })
    })

    it('shows the caption and the device on a button that lost its caption', () => {
      const { wrapper } = inCall({ minimized: true })
      expect(wrapper.vm.deviceTooltip('Mute', ['Headset']).content).toBe('Mute\nHeadset')
      // Still the plain caption when there is no device to name.
      expect(wrapper.vm.deviceTooltip('Mute', ['']).content).toBe('Mute')
    })

    it('shows nothing when there is neither a caption to repeat nor a device to name', () => {
      const { wrapper } = inCall()
      expect(wrapper.vm.deviceTooltip('Mute', [''])).toBe('')
    })

    it('lists all devices in use on the device settings button', () => {
      const { wrapper } = inCall()
      wrapper.setData({ cameraDeviceId: 'cam-2', micDeviceId: 'mic-2' })
      expect(wrapper.vm.deviceSettingsTooltip.content).toBe(
        [
          'videoCall.prejoin.camera: Webcam',
          'videoCall.prejoin.microphone: Headset',
          'videoCall.prejoin.speaker: Built-in speaker',
        ].join('\n'),
      )
    })

    it('leaves out what has no name, and steps aside for the open panel', () => {
      const { wrapper } = inCall()
      wrapper.setData({ knownDevices: DEVICES.filter((d) => d.kind !== 'audiooutput') })
      expect(wrapper.vm.deviceSettingsTooltip.content).not.toContain('videoCall.prejoin.speaker')

      wrapper.setData({ showDeviceSettings: true })
      expect(wrapper.vm.deviceSettingsTooltip).toBe('')
    })

    describe('refreshKnownDevices', () => {
      it('takes over what the browser lists', async () => {
        setMediaDevices({ enumerateDevices: jest.fn().mockResolvedValue(DEVICES) })
        const { wrapper } = factory({ show: true })
        await wrapper.vm.refreshKnownDevices()
        expect(wrapper.vm.knownDevices).toEqual(DEVICES)
      })

      it('goes without names in a browser that cannot list devices, or fails to', async () => {
        const { wrapper } = factory({ show: true })
        setMediaDevices(undefined)
        await expect(wrapper.vm.refreshKnownDevices()).resolves.toBeUndefined()
        setMediaDevices({})
        await expect(wrapper.vm.refreshKnownDevices()).resolves.toBeUndefined()
        setMediaDevices({ enumerateDevices: jest.fn().mockRejectedValue(new Error('boom')) })
        await expect(wrapper.vm.refreshKnownDevices()).resolves.toBeUndefined()
        expect(wrapper.vm.knownDevices).toEqual([])
      })

      it('drops a list that arrives after the call ended', async () => {
        const { wrapper } = factory({ show: true })
        wrapper.setData({ room: { name: 'the call' } })
        setMediaDevices({
          enumerateDevices: jest.fn(async () => {
            wrapper.setData({ room: null })
            return DEVICES
          }),
        })
        await wrapper.vm.refreshKnownDevices()
        expect(wrapper.vm.knownDevices).toEqual([])
      })

      it('runs once the call is connected, and again when devices come or go', async () => {
        const enumerateDevices = jest.fn().mockResolvedValue(DEVICES)
        setMediaDevices({ enumerateDevices })
        const { wrapper } = factory({ show: true, groupId: 'g1', groupSlug: 'yoga' })
        wrapper.vm.$apollo = {
          mutate: jest.fn().mockResolvedValue({
            data: { joinGroupVideoCall: { url: 'ws://lk', token: 'tok' } },
          }),
        }
        await wrapper.vm.connect()
        await flushPromises()
        expect(wrapper.vm.knownDevices).toEqual(DEVICES)

        wrapper.vm.room.handlers.MediaDevicesChanged()
        expect(enumerateDevices).toHaveBeenCalledTimes(2)

        await wrapper.vm.cleanup()
        expect(wrapper.vm.knownDevices).toEqual([])
      })

      it('runs when a device is switched on during the call, not when it is switched off', async () => {
        const enumerateDevices = jest.fn().mockResolvedValue(DEVICES)
        setMediaDevices({ enumerateDevices })
        const { wrapper } = factory({ show: true })
        const room = {
          localParticipant: {
            isMicrophoneEnabled: true,
            isCameraEnabled: true,
            setMicrophoneEnabled: jest.fn().mockResolvedValue(),
            setCameraEnabled: jest.fn().mockResolvedValue(),
          },
        }
        wrapper.vm.refreshTiles = jest.fn()
        wrapper.setData({ room, micEnabled: true, cameraEnabled: true })
        await wrapper.vm.toggleMic()
        await wrapper.vm.toggleCamera()
        expect(enumerateDevices).not.toHaveBeenCalled()

        await wrapper.vm.toggleMic()
        await wrapper.vm.toggleCamera()
        expect(enumerateDevices).toHaveBeenCalledTimes(2)
      })
    })
  })

  describe('onTileSelect', () => {
    it('toggles the spotlight on the same tile', () => {
      const { wrapper } = factory({ show: true })
      wrapper.setData({ phase: 'in-call', spotlightKey: 'a' })
      const ctx = wrapper.vm
      ctx.onTileSelect({ key: 'a' })
      // Re-run via direct method to check toggle behavior off
      // (calling onTileSelect mutates spotlightKey)
      expect(ctx.spotlightKey).toBeNull()
    })

    it('sets a new spotlight when clicking a different tile', () => {
      const { wrapper } = factory({ show: true })
      wrapper.setData({ phase: 'in-call', spotlightKey: 'a' })
      wrapper.vm.onTileSelect({ key: 'b' })
      expect(wrapper.vm.spotlightKey).toBe('b')
    })

    it('is a no-op for falsy tile', () => {
      const { wrapper } = factory({ show: true })
      wrapper.setData({ phase: 'in-call', spotlightKey: 'a' })
      wrapper.vm.onTileSelect(null)
      expect(wrapper.vm.spotlightKey).toBe('a')
    })

    it('is a no-op when not maximized', () => {
      const { wrapper } = factory({ show: true, minimized: true })
      wrapper.setData({ phase: 'in-call', spotlightKey: 'a' })
      wrapper.vm.onTileSelect({ key: 'b' })
      expect(wrapper.vm.spotlightKey).toBe('a')
    })
  })

  describe('toggleMinimize', () => {
    const inCall = (routeName, routeParams, minimized = false) =>
      factory({ show: true, groupId: 'g1', groupSlug: 'yoga', routeName, routeParams, minimized })

    it('brings the call up over any other page and leaves that page as it is', () => {
      // An editor with unsaved text under the call: navigating took it down without its warning.
      const { wrapper, setMinimized } = inCall('post-edit-id', { id: 'p1' }, true)

      wrapper.vm.toggleMinimize()

      expect(setMinimized).toHaveBeenCalledWith(expect.anything(), false)
      expect(wrapper.vm.$router.push).not.toHaveBeenCalled()
    })

    it('parks the call over any other page without leaving it', () => {
      const { wrapper, setMinimized } = inCall('post-edit-id', { id: 'p1' })

      wrapper.vm.toggleMinimize()

      expect(setMinimized).toHaveBeenCalledWith(expect.anything(), true)
      expect(wrapper.vm.$router.push).not.toHaveBeenCalled()
    })

    it("parks the call from its own page on its group's page, as that page shows only the call", () => {
      const { wrapper } = inCall('call-id-slug', { id: 'g1', slug: 'yoga' })

      wrapper.vm.toggleMinimize()

      expect(wrapper.vm.$router.push).toHaveBeenCalledWith(
        { name: 'groups-id-slug', params: { id: 'g1', slug: 'yoga' } },
        expect.any(Function),
        expect.any(Function),
      )
    })

    it("brings the call up from its group's page on the call's own URL", () => {
      const { wrapper } = inCall('groups-id-slug', { id: 'g1', slug: 'yoga' }, true)

      wrapper.vm.toggleMinimize()

      expect(wrapper.vm.$router.push).toHaveBeenCalledWith(
        { name: 'call-id-slug', params: { id: 'g1', slug: 'yoga' } },
        expect.any(Function),
        expect.any(Function),
      )
    })

    it("stays on another group's page when bringing the call up", () => {
      const { wrapper } = inCall('groups-id-slug', { id: 'g2', slug: 'other' }, true)

      wrapper.vm.toggleMinimize()

      expect(wrapper.vm.$router.push).not.toHaveBeenCalled()
    })

    it("does not throw on Nuxt's push, which returns no promise", () => {
      // A `.catch()` on its result threw, and Nuxt showed its error page in place of the page.
      const { wrapper } = inCall('call-id-slug', { id: 'g1', slug: 'yoga' })
      wrapper.vm.$router.push = jest.fn(() => undefined)

      expect(() => wrapper.vm.toggleMinimize()).not.toThrow()
    })

    it('does not navigate without the group to go to', () => {
      const { wrapper } = factory({ show: true, routeName: 'call-id-slug' })

      wrapper.vm.toggleMinimize()

      expect(wrapper.vm.$router.push).not.toHaveBeenCalled()
    })
  })

  describe('onGroupLinkClick', () => {
    it('is a callable no-op', () => {
      expect(() => VideoCall.methods.onGroupLinkClick()).not.toThrow()
    })
  })

  describe('onPreJoinReady', () => {
    it('captures the device payload and triggers connect', async () => {
      const { wrapper } = factory({
        show: true,
        groupId: 'g1',
        groupSlug: 'yoga',
        routeParams: { id: 'g1', slug: 'yoga' },
      })
      wrapper.setData({ phase: 'prejoin' })
      wrapper.vm.connect = jest.fn().mockResolvedValue()
      await wrapper.vm.onPreJoinReady({
        cameraDeviceId: 'cam-1',
        micDeviceId: 'mic-1',
        speakerDeviceId: 'spk-1',
        micEnabled: true,
        cameraEnabled: true,
      })
      expect(wrapper.vm.cameraDeviceId).toBe('cam-1')
      expect(wrapper.vm.micDeviceId).toBe('mic-1')
      expect(wrapper.vm.speakerDeviceId).toBe('spk-1')
      expect(wrapper.vm.phase).toBe('connecting')
      expect(wrapper.vm.connect).toHaveBeenCalled()
      // Joined from the group's page: on to the call's own URL.
      expect(wrapper.vm.$router.push).toHaveBeenCalledWith(
        { name: 'call-id-slug', params: { id: 'g1', slug: 'yoga' } },
        expect.any(Function),
        expect.any(Function),
      )
    })

    it('stays on any other page when joined from there, so that page is not taken down', async () => {
      // A post being edited under the call: leaving it took its unsaved text with it.
      const { wrapper } = factory({
        show: true,
        groupId: 'g1',
        groupSlug: 'yoga',
        routeName: 'post-edit-id',
        routeParams: { id: 'p1' },
      })
      wrapper.setData({ phase: 'prejoin' })
      wrapper.vm.connect = jest.fn().mockResolvedValue()

      await wrapper.vm.onPreJoinReady({ micEnabled: true, cameraEnabled: true })

      expect(wrapper.vm.$router.push).not.toHaveBeenCalled()
      expect(wrapper.vm.connect).toHaveBeenCalled()
    })

    it('keeps what did not start in the prejoin for the device settings, through the join', async () => {
      const { wrapper } = factory({ show: true, groupId: 'g1', groupSlug: 'yoga' })
      wrapper.setData({ phase: 'prejoin' })
      wrapper.vm.$apollo = {
        mutate: jest
          .fn()
          .mockResolvedValue({ data: { joinGroupVideoCall: { url: 'ws://lk', token: 'tok' } } }),
      }
      await wrapper.vm.onPreJoinReady({
        cameraDeviceId: 'cam-1',
        micDeviceId: 'mic-1',
        speakerDeviceId: null,
        micEnabled: true,
        cameraEnabled: false,
        cameraIssue: 'busy',
        micIssue: null,
      })
      await flushPromises()
      expect(wrapper.vm.phase).toBe('in-call')
      expect(wrapper.vm.deviceIssues).toEqual({ camera: 'busy', mic: null })
    })

    it('still joins when the navigation to the call URL is refused', async () => {
      const { wrapper } = factory({
        show: true,
        groupId: 'g1',
        groupSlug: 'yoga',
        routeParams: { id: 'g1', slug: 'yoga' },
      })
      wrapper.setData({ phase: 'prejoin' })
      wrapper.vm.connect = jest.fn().mockResolvedValue()
      // Refused, as by a guard: Nuxt's push calls onAbort and returns nothing.
      wrapper.vm.$router.push = jest.fn((location, onComplete, onAbort) => onAbort())
      await expect(
        wrapper.vm.onPreJoinReady({
          cameraDeviceId: null,
          micDeviceId: null,
          speakerDeviceId: null,
          micEnabled: false,
          cameraEnabled: false,
        }),
      ).resolves.toBeUndefined()
      expect(wrapper.vm.connect).toHaveBeenCalled()
    })

    describe('while the navigation to the call URL is under way', () => {
      // Nuxt's push returns nothing; the join goes on from the router's callbacks.
      const pending = () => {
        const { wrapper } = factory({
          show: true,
          groupId: 'g1',
          groupSlug: 'yoga',
          routeParams: { id: 'g1', slug: 'yoga' },
        })
        wrapper.setData({ phase: 'prejoin' })
        wrapper.vm.connect = jest.fn().mockResolvedValue()
        const callbacks = {}
        wrapper.vm.$router.push = jest.fn((location, onComplete, onAbort) => {
          Object.assign(callbacks, { onComplete, onAbort })
        })
        const join = wrapper.vm.onPreJoinReady({ micEnabled: true, cameraEnabled: true })
        return { wrapper, callbacks, join }
      }

      it.each(['onComplete', 'onAbort'])(
        'connects only once the router reports back (%s)',
        async (callback) => {
          const { wrapper, callbacks, join } = pending()
          await flushPromises()
          expect(wrapper.vm.connect).not.toHaveBeenCalled()

          callbacks[callback]()
          await join

          expect(wrapper.vm.connect).toHaveBeenCalledTimes(1)
        },
      )

      it('does not connect once the join was given up meanwhile', async () => {
        const { wrapper, callbacks, join } = pending()
        // Cancelled: cleanup() counts the attempt on.
        wrapper.vm.connectAttempt++

        callbacks.onComplete()
        await join

        expect(wrapper.vm.connect).not.toHaveBeenCalled()
      })

      it("does not connect to another group's call opened meanwhile", async () => {
        const { wrapper, callbacks, join } = pending()
        Object.defineProperty(wrapper.vm, 'groupId', { value: 'g2', configurable: true })

        callbacks.onComplete()
        await join

        expect(wrapper.vm.connect).not.toHaveBeenCalled()
      })

      it('does not connect once a new prejoin was opened meanwhile', async () => {
        const { wrapper, callbacks, join } = pending()
        wrapper.setData({ phase: 'prejoin' })

        callbacks.onComplete()
        await join

        expect(wrapper.vm.connect).not.toHaveBeenCalled()
      })
    })

    it('skips router push if already on the call route', async () => {
      const { wrapper } = factory({
        show: true,
        groupId: 'g1',
        groupSlug: 'yoga',
        routeName: 'call-id-slug',
      })
      wrapper.setData({ phase: 'prejoin' })
      wrapper.vm.connect = jest.fn().mockResolvedValue()
      await wrapper.vm.onPreJoinReady({
        cameraDeviceId: null,
        micDeviceId: null,
        speakerDeviceId: null,
        micEnabled: true,
        cameraEnabled: true,
      })
      expect(wrapper.vm.$router.push).not.toHaveBeenCalled()
    })
  })

  describe('cleanup', () => {
    it('disconnects an active room and resets state', async () => {
      const { wrapper } = factory({ show: true })
      const room = { disconnect: jest.fn().mockResolvedValue() }
      wrapper.setData({
        room,
        tiles: [{}],
        activeSpeakerIds: ['x'],
        spotlightKey: 'a',
        micEnabled: false,
        cameraEnabled: false,
        screenShareEnabled: true,
      })
      wrapper.setData({ error: 'old error' })
      await wrapper.vm.cleanup()
      expect(room.disconnect).toHaveBeenCalled()
      expect(wrapper.vm.room).toBeNull()
      expect(wrapper.vm.tiles).toEqual([])
      expect(wrapper.vm.activeSpeakerIds).toEqual([])
      expect(wrapper.vm.spotlightKey).toBeNull()
      expect(wrapper.vm.micEnabled).toBe(true)
      expect(wrapper.vm.cameraEnabled).toBe(true)
      expect(wrapper.vm.screenShareEnabled).toBe(false)
      // cleanup() now parks the dialog in 'idle' instead of 'prejoin' so the
      // template can't briefly re-mount <pre-join> (which would re-acquire
      // camera/mic via initDevices() right after we just stopped them).
      // The show watcher sets phase back to 'prejoin' on the next open.
      expect(wrapper.vm.phase).toBe('idle')
      expect(wrapper.vm.error).toBeNull()
    })

    it('is safe when no room exists', async () => {
      const { wrapper } = factory({ show: true })
      await expect(wrapper.vm.cleanup()).resolves.toBeUndefined()
    })

    it('swallows disconnect errors', async () => {
      const { wrapper } = factory({ show: true })
      wrapper.setData({ room: { disconnect: jest.fn().mockRejectedValue(new Error('boom')) } })
      await expect(wrapper.vm.cleanup()).resolves.toBeUndefined()
    })
  })

  describe('the minimized call on a phone', () => {
    const { computed } = VideoCall
    const PHONE = 400
    const onPhone = async (state = {}) => {
      const built = factory({
        show: true,
        groupId: 'g1',
        groupName: 'Yoga',
        groupSlug: 'yoga',
        routeName: 'groups-id-slug',
        routeParams: { id: 'g2', slug: 'other' },
        ...state,
      })
      await built.wrapper.setData({ phase: 'in-call', windowWidth: PHONE })
      return built
    }
    const dock = (wrapper) => wrapper.find('[data-test="video-call-dock"]')
    const audioTile = (key) => ({
      key,
      identity: key,
      userId: key,
      isLocal: false,
      isScreen: false,
      videoTrack: null,
      audioTrack: {},
    })

    it('offers to minimize the maximized call', async () => {
      const { wrapper, setMinimized } = await onPhone()
      expect(wrapper.vm.isMaximized).toBe(true)
      expect(dock(wrapper).exists()).toBe(false)
      await wrapper.find('[data-test="video-call-minimize"]').trigger('click')
      expect(setMinimized).toHaveBeenCalledWith(expect.anything(), true)
    })

    it('shrinks to a bar below the page header, which leaves the page usable', async () => {
      const { wrapper, setPageBars } = await onPhone({ minimized: true })
      expect(wrapper.vm.docked).toBe(true)
      expect(wrapper.vm.parked).toBe(false)
      expect(wrapper.vm.isMaximized).toBe(false)
      const call = wrapper.find('.video-call').classes()
      expect(call).toContain('video-call--docked')
      expect(call).not.toContain('video-call--maximized')
      expect(call).not.toContain('video-call--minimized')
      expect(dock(wrapper).text()).toContain('Yoga')
      // Neither on the call nor away: the page's header and footer are as on any page, and
      // the page makes room for the bar.
      expect(wrapper.vm.pageBars).toBe('docked')
      expect(setPageBars).toHaveBeenLastCalledWith(expect.anything(), 'docked')
    })

    it('keeps every tile mounted, so the call stays audible', async () => {
      const { wrapper } = await onPhone({ minimized: true })
      await wrapper.setData({ tiles: [audioTile('bob'), audioTile('anna')] })
      expect(wrapper.findAllComponents({ name: 'VideoTile' })).toHaveLength(2)
    })

    it('keeps the very same tiles through minimizing and restoring, and with them their audio', async () => {
      const { wrapper } = await onPhone()
      await wrapper.setData({ tiles: [audioTile('bob'), audioTile('anna')] })
      const before = wrapper.findAllComponents({ name: 'VideoTile' }).wrappers.map((t) => t.vm)
      expect(before).toHaveLength(2)
      const same = () => {
        const now = wrapper.findAllComponents({ name: 'VideoTile' }).wrappers.map((t) => t.vm)
        expect(now).toHaveLength(2)
        now.forEach((tile, i) => expect(tile).toBe(before[i]))
      }
      await wrapper.find('[data-test="video-call-minimize"]').trigger('click')
      expect(wrapper.vm.docked).toBe(true)
      same()
      await wrapper.find('[data-test="video-call-dock-back"]').trigger('click')
      expect(wrapper.vm.docked).toBe(false)
      expect(wrapper.vm.isMaximized).toBe(true)
      same()
    })

    it('shows how many take part, once anybody does', async () => {
      const { wrapper } = await onPhone({ minimized: true })
      expect(wrapper.find('.video-call__dock-count').exists()).toBe(false)
      await wrapper.setData({ tiles: [audioTile('bob'), audioTile('anna')] })
      expect(wrapper.find('.video-call__dock-count').text()).toBe('2')
    })

    it.each([['video-call-dock-info'], ['video-call-dock-back']])(
      'comes back maximized with one tap on %s',
      async (target) => {
        const { wrapper, setMinimized } = await onPhone({ minimized: true })
        await wrapper.find(`[data-test="${target}"]`).trigger('click')
        expect(setMinimized).toHaveBeenCalledWith(expect.anything(), false)
        // Over the page it was minimized on, which stays as it is.
        expect(wrapper.vm.$router.push).not.toHaveBeenCalled()
      },
    )

    it("comes back on the call's own URL from its group's page", async () => {
      const { wrapper } = await onPhone({
        minimized: true,
        routeParams: { id: 'g1', slug: 'yoga' },
      })
      await wrapper.find('[data-test="video-call-dock-back"]').trigger('click')
      expect(wrapper.vm.$router.push).toHaveBeenCalledWith(
        { name: 'call-id-slug', params: { id: 'g1', slug: 'yoga' } },
        expect.any(Function),
        expect.any(Function),
      )
    })

    it('names the call it brings back', async () => {
      const { wrapper } = await onPhone({ minimized: true })
      expect(wrapper.vm.dockRestoreLabel).toBe('videoCall.dock.restore:{"name":"Yoga"}')
      const { wrapper: unnamed } = await onPhone({ minimized: true, groupName: null })
      expect(unnamed.vm.dockRestoreLabel).toBe('videoCall.dock.restore:{"name":"videoCall.title"}')
    })

    it('switches the microphone from the bar', async () => {
      const { wrapper } = await onPhone({ minimized: true })
      const room = {
        localParticipant: {
          isMicrophoneEnabled: true,
          setMicrophoneEnabled: jest.fn().mockResolvedValue(),
        },
      }
      wrapper.vm.refreshTiles = jest.fn()
      await wrapper.setData({ room, micEnabled: true })
      await wrapper.find('[data-test="video-call-dock-mic"]').trigger('click')
      await flushPromises()
      expect(room.localParticipant.setMicrophoneEnabled).toHaveBeenCalledWith(false)
      expect(wrapper.vm.micEnabled).toBe(false)
    })

    it('flags notices waiting in the call', async () => {
      const { wrapper } = await onPhone({ minimized: true })
      expect(wrapper.find('[data-test="video-call-dock-notices"]').exists()).toBe(false)
      await wrapper.setData({ audioBlocked: true })
      expect(wrapper.find('[data-test="video-call-dock-notices"]').exists()).toBe(true)
    })

    it('tells a screen reader of a notice that comes on top of another', async () => {
      const { wrapper } = await onPhone({ minimized: true })
      const status = wrapper.find('[data-test="video-call-dock-status"]')
      await wrapper.setData({ audioOnly: true })
      const before = status.text()
      expect(before).toContain('videoCall.audioOnly')
      await wrapper.setData({ micProblem: true })
      // The same region, with something new in it: that is what gets said.
      expect(wrapper.find('[data-test="video-call-dock-status"]').element).toBe(status.element)
      expect(status.text()).not.toBe(before)
      expect(status.text()).toContain('videoCall.micNoSignal')
      expect(status.text()).toContain('videoCall.audioOnly')
    })

    it('says the notices in the order the call shows them', () => {
      const vm = {
        $t: (key) => key,
        audioBlocked: true,
        micProblem: true,
        reloadPending: true,
        reconnecting: true,
        audioOnly: true,
        cpuConstrained: false,
        cpuStrained: true,
      }
      expect(computed.dockNotices.call(vm)).toEqual([
        'videoCall.audioBlocked',
        'videoCall.micNoSignal',
        'videoCall.reloadPending',
        'videoCall.reconnecting',
        'videoCall.audioOnly',
        'videoCall.cpuStrained',
      ])
      // Relief already taken: that, not the strain behind it.
      expect(computed.dockNotices.call({ ...vm, cpuConstrained: true }).pop()).toBe(
        'videoCall.cpuRelief',
      )
      expect(computed.dockNotices.call({ $t: (key) => key })).toEqual([])
    })

    it('tells a screen reader that a notice waits, the notices themselves being out of sight', async () => {
      const { wrapper } = await onPhone({ minimized: true })
      const status = wrapper.find('[data-test="video-call-dock-status"]')
      // There with the bar before anything is said in it: a live region announces changes only.
      expect(status.attributes('role')).toBe('status')
      expect(status.text()).toBe('')
      const back = wrapper.find('[data-test="video-call-dock-back"]')
      expect(back.attributes('aria-label')).toContain('videoCall.dock.restore:')
      await wrapper.setData({ audioBlocked: true })
      expect(status.text()).toContain('videoCall.dock.notices')
      expect(status.text()).toContain('videoCall.audioBlocked')
      // The way back says it too, for whoever comes to the bar later.
      expect(back.attributes('aria-label')).toContain('videoCall.dock.restoreNotices:')
      expect(wrapper.find('[data-test="video-call-dock-info"]').attributes('aria-label')).toContain(
        'videoCall.dock.restoreNotices:',
      )
    })

    it('shrinks to the bar, not ending the call, when the system back leaves its URL', async () => {
      const { wrapper, setMinimized, close } = await onPhone({
        routeName: 'call-id-slug',
        routeParams: { id: 'g1', slug: 'yoga' },
      })
      await wrapper.vm.$options.watch.$route.call(wrapper.vm, { name: 'groups-id-slug' })
      expect(setMinimized).toHaveBeenCalledWith(expect.anything(), true)
      expect(close).not.toHaveBeenCalled()
      expect(wrapper.vm.phase).toBe('in-call')
    })

    it('keeps the chat open beneath, for when the call comes back', () => {
      const docked = { phase: 'in-call', chatOpenForThisCall: true, parked: false }
      expect(computed.showChatSidebar.call(docked)).toBe(true)
      expect(computed.mobileChatOpen.call({ isMobile: true, showChatSidebar: true })).toBe(true)
    })

    describe("when the group's chat is opened", () => {
      // Reactive, so that opening a chat reaches the store's getter, as SET_OPEN_CHAT does.
      const chatState = (open = false) =>
        Vue.observable({
          showChat: open,
          chatUserId: null,
          groupId: open ? 'g1' : null,
          roomId: null,
          openings: open ? 1 : 0,
        })
      const open = (chat, groupId) => {
        Object.assign(chat, { showChat: true, groupId, openings: chat.openings + 1 })
      }

      it('comes back to show it, over the page it was opened on', async () => {
        const chat = chatState()
        const { wrapper, setMinimized } = await onPhone({ minimized: true, chat })
        open(chat, 'g1')
        await wrapper.vm.$nextTick()
        expect(setMinimized).toHaveBeenCalledWith(expect.anything(), false)
        expect(wrapper.vm.docked).toBe(false)
        expect(wrapper.vm.mobileChatOpen).toBe(true)
        expect(wrapper.vm.$router.push).not.toHaveBeenCalled()
      })

      it('keeps a chat that was open as it was docked out of sight, until it is opened again', async () => {
        const chat = chatState(true)
        const { wrapper, setMinimized } = await onPhone({ minimized: true, chat })
        await wrapper.vm.$nextTick()
        expect(wrapper.vm.docked).toBe(true)
        expect(setMinimized).not.toHaveBeenCalled()
        open(chat, 'g1')
        await wrapper.vm.$nextTick()
        expect(setMinimized).toHaveBeenCalledWith(expect.anything(), false)
      })

      it("stays the bar for another group's chat, which opens on its own page", async () => {
        const chat = chatState()
        const { wrapper, setMinimized } = await onPhone({ minimized: true, chat })
        open(chat, 'g2')
        await wrapper.vm.$nextTick()
        expect(setMinimized).not.toHaveBeenCalled()
        expect(wrapper.vm.docked).toBe(true)
      })

      it('leaves a maximized call as it is', async () => {
        const chat = chatState()
        const { wrapper, setMinimized } = await onPhone({ chat })
        open(chat, 'g1')
        await wrapper.vm.$nextTick()
        expect(setMinimized).not.toHaveBeenCalled()
        expect(wrapper.vm.isMaximized).toBe(true)
      })
    })

    it('comes back for the list of participants', async () => {
      const { wrapper, setMinimized } = await onPhone({ minimized: true })
      wrapper.vm.openParticipants()
      expect(setMinimized).toHaveBeenCalledWith(expect.anything(), false)
    })

    it('is no bar before the call is on, nor on a desktop', () => {
      expect(computed.docked.call({ phase: 'connecting', minimized: true, isMobile: true })).toBe(
        false,
      )
      expect(computed.docked.call({ phase: 'in-call', minimized: true, isMobile: false })).toBe(
        false,
      )
      expect(computed.docked.call({ phase: 'in-call', minimized: false, isMobile: true })).toBe(
        false,
      )
    })
  })

  describe('leave', () => {
    it('navigates away from the call route, cleans up and closes', async () => {
      const { wrapper, close } = factory({
        show: true,
        groupId: 'g1',
        groupSlug: 'yoga',
        routeName: 'call-id-slug',
      })
      wrapper.vm.$router.replace = jest.fn().mockResolvedValue()
      wrapper.vm.cleanup = jest.fn().mockResolvedValue()
      await wrapper.vm.leave()
      expect(wrapper.vm.$router.replace).toHaveBeenCalled()
      expect(wrapper.vm.cleanup).toHaveBeenCalled()
      expect(close).toHaveBeenCalled()
    })

    it('skips navigation when not on the call route', async () => {
      const { wrapper } = factory({ show: true, routeName: 'groups-id-slug' })
      wrapper.vm.$router.replace = jest.fn().mockResolvedValue()
      wrapper.vm.cleanup = jest.fn().mockResolvedValue()
      await wrapper.vm.leave()
      expect(wrapper.vm.$router.replace).not.toHaveBeenCalled()
    })

    it('swallows navigation rejection', async () => {
      const { wrapper } = factory({
        show: true,
        groupId: 'g1',
        groupSlug: 'yoga',
        routeName: 'call-id-slug',
      })
      wrapper.vm.$router.replace = jest.fn().mockRejectedValue(new Error('aborted'))
      wrapper.vm.cleanup = jest.fn().mockResolvedValue()
      await expect(wrapper.vm.leave()).resolves.toBeUndefined()
    })

    it('does not park the window on its way out', async () => {
      const { wrapper, setMinimized } = factory({
        show: true,
        groupId: 'g1',
        groupSlug: 'yoga',
        routeName: 'call-id-slug',
      })
      wrapper.setData({ phase: 'in-call' })
      const navigatedTo = () =>
        wrapper.vm.$options.watch.$route.call(wrapper.vm, { name: 'groups-id-slug' })
      // The navigation of leave() reaches the route watcher while the call
      // is still up.
      wrapper.vm.$router.replace = jest.fn(async () => {
        await navigatedTo()
      })
      wrapper.vm.cleanup = jest.fn().mockResolvedValue()
      await wrapper.vm.leave()
      expect(setMinimized).not.toHaveBeenCalled()

      // Any other navigation away from the call parks it as before.
      await navigatedTo()
      expect(setMinimized).toHaveBeenCalled()
    })
  })

  describe('retryConnect', () => {
    it('clears the error and joins anew', async () => {
      const { wrapper } = factory({ show: true })
      wrapper.setData({ error: 'boom' })
      wrapper.vm.connect = jest.fn().mockResolvedValue()
      await wrapper.vm.retryConnect()
      expect(wrapper.vm.error).toBeNull()
      expect(wrapper.vm.connect).toHaveBeenCalled()
    })
  })

  describe('toggle mic/camera/screen', () => {
    const buildRoom = (overrides = {}) => ({
      localParticipant: {
        isMicrophoneEnabled: overrides.isMicrophoneEnabled ?? true,
        isCameraEnabled: overrides.isCameraEnabled ?? true,
        isScreenShareEnabled: overrides.isScreenShareEnabled ?? false,
        setMicrophoneEnabled: jest.fn().mockResolvedValue(),
        setCameraEnabled: jest.fn().mockResolvedValue(),
        setScreenShareEnabled: jest.fn().mockResolvedValue(),
      },
    })

    describe('hung up while a device comes on', () => {
      beforeEach(() => {
        Object.defineProperty(global.navigator, 'mediaDevices', {
          value: { getDisplayMedia: jest.fn() },
          configurable: true,
        })
      })
      afterEach(() => {
        delete global.navigator.mediaDevices
      })

      const cases = [
        ['toggleMic', 'setMicrophoneEnabled', 'micEnabled', 'mic'],
        ['toggleCamera', 'setCameraEnabled', 'cameraEnabled', 'camera'],
        ['toggleScreenShare', 'setScreenShareEnabled', 'screenShareEnabled', 'screen'],
      ]

      it.each(cases)('%s leaves the state to the next call', async (toggle, set, field) => {
        const { wrapper } = factory({ show: true })
        const room = buildRoom()
        wrapper.setData({ room, micEnabled: false, cameraEnabled: false })
        room.localParticipant[set] = jest.fn(async () => {
          wrapper.vm.closingRoom = room
        })
        const before = wrapper.vm[field]
        await wrapper.vm[toggle]()
        expect(wrapper.vm[field]).toBe(before)
      })

      it.each(cases)('%s says nothing of a failure', async (toggle, set, field) => {
        const { wrapper } = factory({ show: true })
        const room = buildRoom()
        wrapper.setData({ room, micEnabled: false, cameraEnabled: false })
        room.localParticipant[set] = jest.fn(async () => {
          // cleanup() is through: the room is gone.
          wrapper.vm.room = null
          throw new Error('cannot publish track when not connected')
        })
        const toast = jest.spyOn(wrapper.vm, 'showDeviceErrorToast').mockImplementation(() => {})
        await expect(wrapper.vm[toggle]()).resolves.toBeUndefined()
        expect(toast).not.toHaveBeenCalled()
      })
    })

    it('toggleMic is a no-op when no room', async () => {
      const { wrapper } = factory({ show: true })
      await expect(wrapper.vm.toggleMic()).resolves.toBeUndefined()
    })

    it('toggleMic flips micEnabled on success', async () => {
      const { wrapper } = factory({ show: true })
      const room = buildRoom({ isMicrophoneEnabled: false })
      wrapper.setData({ room, micEnabled: true })
      await wrapper.vm.toggleMic()
      expect(wrapper.vm.micEnabled).toBe(false)
    })

    it('toggleMic re-syncs micEnabled from the participant on failure', async () => {
      const { wrapper } = factory({ show: true })
      const room = buildRoom({ isMicrophoneEnabled: true })
      room.localParticipant.setMicrophoneEnabled = jest
        .fn()
        .mockRejectedValue(Object.assign(new Error(), { name: 'NotAllowedError' }))
      wrapper.setData({ room, micEnabled: true })
      await wrapper.vm.toggleMic()
      expect(wrapper.vm.micEnabled).toBe(true)
    })

    it('toggleCamera flips cameraEnabled on success', async () => {
      const { wrapper } = factory({ show: true })
      const room = buildRoom({ isCameraEnabled: false })
      wrapper.setData({ room, cameraEnabled: true })
      wrapper.vm.refreshTiles = jest.fn()
      await wrapper.vm.toggleCamera()
      expect(wrapper.vm.cameraEnabled).toBe(false)
    })

    it('toggleCamera re-syncs cameraEnabled from the participant on failure', async () => {
      const { wrapper } = factory({ show: true })
      const room = buildRoom({ isCameraEnabled: true })
      room.localParticipant.setCameraEnabled = jest
        .fn()
        .mockRejectedValue(Object.assign(new Error(), { name: 'NotReadableError' }))
      wrapper.setData({ room, cameraEnabled: true })
      wrapper.vm.refreshTiles = jest.fn()
      await wrapper.vm.toggleCamera()
      expect(wrapper.vm.cameraEnabled).toBe(true)
    })

    it('toggleScreenShare is a no-op without screenShareSupported', async () => {
      const { wrapper } = factory({ show: true })
      const room = buildRoom()
      wrapper.setData({ room })
      // screenShareSupported is computed; force its falsy state by leaving
      // navigator.mediaDevices.getDisplayMedia unset.
      const originalDD = Object.getOwnPropertyDescriptor(global.navigator, 'mediaDevices')
      Object.defineProperty(global.navigator, 'mediaDevices', {
        value: {},
        configurable: true,
      })
      await wrapper.vm.toggleScreenShare()
      expect(room.localParticipant.setScreenShareEnabled).not.toHaveBeenCalled()
      if (originalDD) Object.defineProperty(global.navigator, 'mediaDevices', originalDD)
    })

    it('toggleScreenShare swallows NotAllowedError silently and re-syncs state', async () => {
      const { wrapper } = factory({ show: true })
      const room = buildRoom({ isScreenShareEnabled: false })
      const setScreenShareEnabled = jest
        .fn()
        .mockRejectedValue(Object.assign(new Error(), { name: 'NotAllowedError' }))
      room.localParticipant.setScreenShareEnabled = setScreenShareEnabled
      const $toast = { error: jest.fn() }
      // Pin a $toast on the instance so we can assert it was *not* called
      // for the user-dismissed-picker case. The factory's default mocks
      // don't include $toast.
      wrapper.vm.$toast = $toast
      // Force the `screenShareSupported` computed to truthy via the env probe.
      const originalDD = Object.getOwnPropertyDescriptor(global.navigator, 'mediaDevices')
      Object.defineProperty(global.navigator, 'mediaDevices', {
        value: { getDisplayMedia: jest.fn() },
        configurable: true,
      })
      wrapper.setData({ room, screenShareEnabled: false })
      const refreshTiles = jest.fn()
      wrapper.vm.refreshTiles = refreshTiles
      try {
        await wrapper.vm.toggleScreenShare()
        // 1. The toggle attempt was actually issued against LiveKit.
        expect(setScreenShareEnabled).toHaveBeenCalledWith(true, { audio: true })
        // 2. NotAllowedError means the user dismissed the OS picker —
        //    no toast should fire.
        expect($toast.error).not.toHaveBeenCalled()
        // 3. State is re-synced from the participant (still false) instead
        //    of the optimistic `next=true`.
        expect(wrapper.vm.screenShareEnabled).toBe(false)
        // 4. Tiles are refreshed so the avatar fallback can re-render.
        expect(refreshTiles).toHaveBeenCalled()
      } finally {
        if (originalDD) Object.defineProperty(global.navigator, 'mediaDevices', originalDD)
      }
    })
  })

  describe('refreshTiles minimal', () => {
    it('returns early when no room is set', () => {
      const { wrapper } = factory({ show: true })
      wrapper.setData({ tiles: [{ key: 'x' }] })
      wrapper.vm.refreshTiles()
      // Early return — tiles remain untouched.
      expect(wrapper.vm.tiles).toEqual([{ key: 'x' }])
    })
  })

  describe('store-driven phase mirror', () => {
    it('syncs the local phase to the store via SET_PHASE', () => {
      const { wrapper, setStorePhase } = factory({ show: true })
      setStorePhase.mockClear()
      wrapper.setData({ phase: 'connecting' })
      return wrapper.vm.$nextTick().then(() => {
        expect(setStorePhase).toHaveBeenCalled()
        const arg = setStorePhase.mock.calls[setStorePhase.mock.calls.length - 1][1]
        expect(arg).toBe('connecting')
      })
    })
  })

  describe('connect (livekit handshake)', () => {
    const withApollo = (wrapper, payload = { url: 'ws://lk', token: 'tok' }) => {
      wrapper.vm.$apollo = {
        mutate: jest.fn().mockResolvedValue({ data: { joinGroupVideoCall: payload } }),
      }
    }

    it('joins the room, enables devices and wires event handlers', async () => {
      const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
      withApollo(wrapper)
      await wrapper.vm.connect()
      expect(wrapper.vm.phase).toBe('in-call')
      const room = wrapper.vm.room
      expect(room.connect).toHaveBeenCalled()
      expect(room.localParticipant.setMicrophoneEnabled).toHaveBeenCalledWith(true)
      expect(room.localParticipant.setCameraEnabled).toHaveBeenCalledWith(true)
      expect(() => room.handlers.ParticipantConnected()).not.toThrow()
      room.localParticipant.isScreenShareEnabled = true
      room.handlers.LocalTrackPublished()
      expect(wrapper.vm.screenShareEnabled).toBe(true)
      room.localParticipant.isScreenShareEnabled = false
      room.handlers.LocalTrackUnpublished()
      expect(wrapper.vm.screenShareEnabled).toBe(false)
    })

    it('rebuilds the tiles when a remote participant withdraws a track', async () => {
      const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
      withApollo(wrapper)
      await wrapper.vm.connect()
      const room = wrapper.vm.room
      const refreshTiles = jest.spyOn(wrapper.vm, 'refreshTiles')
      // Ending a screen share is the visible case: without this the tile can
      // outlive its track and keep showing the last decoded frame.
      room.handlers.TrackUnpublished()
      expect(refreshTiles).toHaveBeenCalled()
    })

    it('follows the server muting our own microphone, also without its notice', async () => {
      const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
      withApollo(wrapper)
      await wrapper.vm.connect()
      const room = wrapper.vm.room
      const sync = jest.spyOn(wrapper.vm, 'syncSwitchedOff')
      const { Track } = jest.requireMock('livekit-client')
      const mic = { source: Track.Source.Microphone }
      // Somebody else's microphone, or our own camera: not ours to follow.
      room.handlers.TrackMuted(mic, { identity: 'bob#1' })
      room.handlers.TrackMuted({ source: Track.Source.Camera }, room.localParticipant)
      expect(sync).not.toHaveBeenCalled()
      wrapper.vm.micEnabled = true
      room.handlers.TrackMuted(mic, room.localParticipant)
      expect(sync).toHaveBeenCalledWith('mic')
      // Muted by ourselves, it is off already: nothing to follow.
      sync.mockClear()
      wrapper.vm.micEnabled = false
      room.handlers.TrackMuted(mic, room.localParticipant)
      expect(sync).not.toHaveBeenCalled()
    })

    it('stays off and switches on again when our own mute reports itself before it is done', async () => {
      const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
      withApollo(wrapper)
      await wrapper.vm.connect()
      const room = wrapper.vm.room
      const { Track } = jest.requireMock('livekit-client')
      const local = room.localParticipant
      // As LiveKit does: the track reports itself muted while setMicrophoneEnabled is still on
      // its way, before the button has changed.
      local.setMicrophoneEnabled.mockImplementation(async (enabled) => {
        local.isMicrophoneEnabled = enabled
        if (!enabled) room.handlers.TrackMuted({ source: Track.Source.Microphone }, local)
      })
      wrapper.vm.micEnabled = true
      await wrapper.vm.toggleMic()
      await flushPromises()
      // The device and the button agree, each time.
      expect(local.isMicrophoneEnabled).toBe(false)
      expect(wrapper.vm.micEnabled).toBe(false)
      expect(wrapper.vm.micProblem).toBe(false)
      await wrapper.vm.toggleMic()
      await flushPromises()
      expect(local.isMicrophoneEnabled).toBe(true)
      expect(wrapper.vm.micEnabled).toBe(true)
      expect(local.setMicrophoneEnabled).toHaveBeenLastCalledWith(true)
    })

    it('holds the speaking highlight across the pauses between words', () => {
      jest.useFakeTimers()
      const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
      withApollo(wrapper)
      return (
        wrapper.vm
          .connect()
          .then(() => {
            const room = wrapper.vm.room
            room.handlers.ActiveSpeakersChanged([{ identity: 'a' }, { identity: 'b' }])
            // Picking someone up is immediate — only letting go is delayed.
            expect(wrapper.vm.activeSpeakerIds).toEqual(['a', 'b'])

            // LiveKit drops 'b' mid-sentence. Reflecting that straight away is
            // what made the chip row strobe, so the hold keeps them listed.
            room.handlers.ActiveSpeakersChanged([{ identity: 'a' }])
            jest.advanceTimersByTime(1000)
            room.handlers.ActiveSpeakersChanged([{ identity: 'a' }])
            expect(wrapper.vm.activeSpeakerIds).toEqual(['a', 'b'])

            // Only real silence past the hold window drops them.
            jest.advanceTimersByTime(600)
            expect(wrapper.vm.activeSpeakerIds).toEqual(['a'])
          })
          // Restore real timers even if an assertion above throws, so leaked fake
          // timers can't make later tests flaky.
          .finally(() => {
            jest.useRealTimers()
          })
      )
    })

    it('leaves the speaker array untouched when nothing changed', () => {
      jest.useFakeTimers()
      const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
      withApollo(wrapper)
      return wrapper.vm
        .connect()
        .then(() => {
          const room = wrapper.vm.room
          room.handlers.ActiveSpeakersChanged([{ identity: 'a' }])
          const first = wrapper.vm.activeSpeakerIds
          room.handlers.ActiveSpeakersChanged([{ identity: 'a' }])
          // Same identity, same order — reassigning would re-render every
          // tile several times a second for nothing.
          expect(wrapper.vm.activeSpeakerIds).toBe(first)
        })
        .finally(() => {
          jest.useRealTimers()
        })
    })

    it('routes a server-side disconnect through leave(), ignoring our own disconnect', async () => {
      const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
      withApollo(wrapper)
      await wrapper.vm.connect()
      const room = wrapper.vm.room
      const leave = jest.spyOn(wrapper.vm, 'leave').mockResolvedValue()
      room.handlers.Disconnected('CLIENT_INITIATED')
      expect(leave).not.toHaveBeenCalled()
      room.handlers.Disconnected('SERVER_SHUTDOWN')
      expect(leave).toHaveBeenCalled()
    })

    describe('hung up while the devices come up', () => {
      let Room
      beforeEach(async () => {
        ;({ Room } = await import('livekit-client'))
      })
      afterEach(() => {
        Room.created = null
      })

      it('does not go into the call', async () => {
        const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
        withApollo(wrapper)
        Room.created = (room) =>
          room.localParticipant.setMicrophoneEnabled.mockImplementation(async () =>
            hangUpPending(wrapper, room),
          )
        createAudioWatchdog.mockClear()
        await wrapper.vm.connect()
        expect(wrapper.vm.phase).not.toBe('in-call')
        expect(createAudioWatchdog).not.toHaveBeenCalled()
      })

      it('starts neither microphone nor camera once hung up while connecting', async () => {
        const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
        withApollo(wrapper)
        wrapper.setData({ micEnabled: true, cameraEnabled: true })
        let created
        Room.created = (room) => {
          created = room
          room.connect.mockImplementation(async () => hangUpPending(wrapper, room))
        }
        await wrapper.vm.connect()
        expect(created.localParticipant.setMicrophoneEnabled).not.toHaveBeenCalled()
        expect(created.localParticipant.setCameraEnabled).not.toHaveBeenCalled()
        expect(wrapper.vm.phase).not.toBe('in-call')
      })

      it('does not start the camera once hung up while the microphone came on', async () => {
        const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
        withApollo(wrapper)
        wrapper.setData({ micEnabled: true, cameraEnabled: true })
        let created
        Room.created = (room) => {
          created = room
          room.localParticipant.setMicrophoneEnabled.mockImplementation(async () =>
            hangUpPending(wrapper, room),
          )
        }
        await wrapper.vm.connect()
        expect(created.localParticipant.setCameraEnabled).not.toHaveBeenCalled()
      })

      it('reports no failure for the call it no longer is', async () => {
        const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
        withApollo(wrapper)
        Room.created = (room) =>
          room.localParticipant.setMicrophoneEnabled.mockImplementation(async () => {
            hangUpPending(wrapper, room)
            throw new Error('cannot publish track when not connected')
          })
        await wrapper.vm.connect()
        expect(wrapper.vm.phase).not.toBe('error')
        expect(wrapper.vm.error).toBe(null)
      })
    })

    describe('closed while the token is on its way', () => {
      let Room
      beforeEach(async () => {
        ;({ Room } = await import('livekit-client'))
      })
      afterEach(() => {
        Room.created = null
      })

      const pendingToken = (wrapper) => {
        let answer, refuse
        wrapper.vm.$apollo = {
          mutate: jest.fn(
            () =>
              new Promise((resolve, reject) => {
                answer = () =>
                  resolve({ data: { joinGroupVideoCall: { url: 'ws://lk', token: 't' } } })
                refuse = () => reject(new Error('network'))
              }),
          ),
        }
        return { answer: () => answer(), refuse: () => refuse() }
      }

      it('joins no room, so no one gets to see or hear us without a call window', async () => {
        const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
        const token = pendingToken(wrapper)
        Room.created = jest.fn()
        const connecting = wrapper.vm.connect()
        await flushPromises()
        // There is no room yet for cleanup() to take down.
        await wrapper.vm.cleanup()
        token.answer()
        await connecting
        expect(Room.created).not.toHaveBeenCalled()
        expect(wrapper.vm.room).toBe(null)
        expect(wrapper.vm.phase).toBe('idle')
      })

      it('shows no failure of a token while hanging up still navigates away', async () => {
        const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
        const token = pendingToken(wrapper)
        wrapper.vm.$route.name = 'call-id-slug'
        wrapper.vm.$router.replace.mockReturnValue(new Promise(() => {}))
        const connecting = wrapper.vm.connect()
        await flushPromises()
        wrapper.vm.leave()
        token.refuse()
        await connecting
        expect(wrapper.vm.phase).not.toBe('error')
        expect(wrapper.vm.error).toBe(null)
      })

      it('joins no room either while hanging up still navigates away', async () => {
        const { wrapper } = factory({ show: true, groupId: 'g1', groupSlug: 'yoga' })
        const token = pendingToken(wrapper)
        Room.created = jest.fn()
        wrapper.vm.$route.name = 'call-id-slug'
        // leave() hangs up only once the navigation is through — it is not, yet.
        wrapper.vm.$router.replace.mockReturnValue(new Promise(() => {}))
        const connecting = wrapper.vm.connect()
        await flushPromises()
        wrapper.vm.leave()
        token.answer()
        await connecting
        expect(Room.created).not.toHaveBeenCalled()
      })

      it('reports no failure of the token once closed', async () => {
        const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
        const token = pendingToken(wrapper)
        const connecting = wrapper.vm.connect()
        await flushPromises()
        await wrapper.vm.cleanup()
        token.refuse()
        await connecting
        expect(wrapper.vm.phase).toBe('idle')
        expect(wrapper.vm.error).toBe(null)
      })

      it('lets a retry that came after it go ahead', async () => {
        const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
        const token = pendingToken(wrapper)
        const first = wrapper.vm.connect()
        await flushPromises()
        withApollo(wrapper)
        await wrapper.vm.connect()
        const room = wrapper.vm.room
        token.answer()
        await first
        // The first, overtaken attempt neither replaced the room nor reported anything.
        expect(wrapper.vm.room).toBe(room)
        expect(wrapper.vm.phase).toBe('in-call')
      })
    })

    it('enters the error phase without a group id', async () => {
      const { wrapper } = factory({ show: false, groupId: null })
      withApollo(wrapper)
      await wrapper.vm.connect()
      expect(wrapper.vm.phase).toBe('error')
      expect(wrapper.vm.error).toBe('Missing group id')
    })

    it('enters the error phase when no token is returned', async () => {
      const { wrapper } = factory({ show: false, groupId: 'g1' })
      wrapper.vm.$apollo = { mutate: jest.fn().mockResolvedValue({ data: {} }) }
      await wrapper.vm.connect()
      expect(wrapper.vm.phase).toBe('error')
    })

    it('stringifies a rejection that carries no message', async () => {
      const { wrapper } = factory({ show: false, groupId: 'g1' })
      wrapper.vm.$apollo = { mutate: jest.fn().mockRejectedValue('websocket closed') }
      await wrapper.vm.connect()
      expect(wrapper.vm.error).toBe('websocket closed')
      expect(wrapper.vm.phase).toBe('error')
    })

    it('toasts and closes instead of erroring maximized when parked mid-handshake', async () => {
      // The user navigated away while the handshake was still running, so the
      // window is minimized. The error phase would blow it back up to full
      // screen over the page they moved to.
      const { wrapper, close } = factory({ show: true, minimized: true, groupId: null })
      const $toast = { error: jest.fn() }
      wrapper.vm.$toast = $toast
      await wrapper.vm.connect()
      expect($toast.error).toHaveBeenCalledWith('Missing group id')
      expect(wrapper.vm.phase).toBe('idle')
      expect(close).toHaveBeenCalled()
    })

    it('still closes when parked mid-handshake without a $toast plugin', async () => {
      const { wrapper, close } = factory({ show: true, minimized: true, groupId: null })
      await wrapper.vm.connect()
      expect(wrapper.vm.phase).toBe('idle')
      expect(close).toHaveBeenCalled()
    })
  })

  describe('audio that silently goes missing', () => {
    const connected = async (state = {}) => {
      const built = factory({ show: true, groupId: 'g1', groupSlug: 'yoga', ...state })
      built.wrapper.vm.$apollo = {
        mutate: jest
          .fn()
          .mockResolvedValue({ data: { joinGroupVideoCall: { url: 'ws://lk', token: 'tok' } } }),
      }
      await built.wrapper.vm.connect()
      // No real waiting between the checks of a silent microphone.
      jest.spyOn(built.wrapper.vm, 'micSilencePause').mockResolvedValue()
      return { ...built, room: built.wrapper.vm.room }
    }

    const fakeMicTrack = (overrides = {}) => {
      const handlers = {}
      return {
        handlers,
        on: jest.fn((evt, cb) => {
          handlers[evt] = cb
        }),
        restartTrack: jest.fn().mockResolvedValue(),
        checkForSilence: jest.fn().mockResolvedValue(false),
        ...overrides,
      }
    }

    describe('blocked playback', () => {
      it('offers to enable the sound once the browser refuses to play it', async () => {
        const { wrapper, room } = await connected()
        expect(wrapper.find('[data-test="video-call-audio-blocked"]').exists()).toBe(false)

        room.canPlaybackAudio = false
        room.handlers.AudioPlaybackStatusChanged(false)
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-test="video-call-audio-blocked"]').exists()).toBe(true)

        // The gesture: startAudio() replays the elements and LiveKit flips back.
        room.startAudio.mockImplementation(async () => {
          room.canPlaybackAudio = true
        })
        await wrapper.find('[data-test="video-call-enable-audio"]').trigger('click')
        await flushPromises()
        expect(room.startAudio).toHaveBeenCalled()
        expect(wrapper.find('[data-test="video-call-audio-blocked"]').exists()).toBe(false)
      })

      it('picks up a block that happened during the handshake', async () => {
        const { Room } = await import('livekit-client')
        Room.initialCanPlaybackAudio = false
        try {
          const { wrapper } = await connected()
          expect(wrapper.vm.audioBlocked).toBe(true)
        } finally {
          Room.initialCanPlaybackAudio = true
        }
      })

      it('keeps the notice when the browser still refuses', async () => {
        const { wrapper, room } = await connected()
        room.canPlaybackAudio = false
        room.handlers.AudioPlaybackStatusChanged(false)
        room.startAudio.mockRejectedValue(new Error('NotAllowedError'))
        await wrapper.vm.enableAudio()
        expect(wrapper.vm.audioBlocked).toBe(true)
      })

      it('enableAudio is a no-op without a room', async () => {
        const { wrapper } = factory({ show: true })
        await expect(wrapper.vm.enableAudio()).resolves.toBeUndefined()
      })
    })

    describe('one speaker missing for one listener', () => {
      it('is watched for as soon as the call runs', async () => {
        const { wrapper, room } = await connected()
        const watchdog = wrapper.vm.audioWatchdog
        expect(watchdog.opts.room).toBe(room)
        expect(watchdog.start).toHaveBeenCalled()
      })

      it('is not watched for while reconnecting', async () => {
        const { wrapper, room } = await connected()
        const { isPaused } = wrapper.vm.audioWatchdog.opts
        expect(isPaused()).toBe(false)
        room.handlers.Reconnecting()
        expect(isPaused()).toBe(true)
      })

      it('is no longer watched for once the call is over', async () => {
        const { wrapper } = await connected()
        const watchdog = wrapper.vm.audioWatchdog
        await wrapper.vm.cleanup()
        expect(watchdog.stop).toHaveBeenCalled()
        expect(wrapper.vm.audioWatchdog).toBeNull()
      })

      it('is watched for by the new room only after a retry', async () => {
        const { wrapper } = await connected()
        const first = wrapper.vm.audioWatchdog
        await wrapper.vm.retryConnect()
        expect(first.stop).toHaveBeenCalled()
        expect(wrapper.vm.audioWatchdog).not.toBe(first)
        expect(wrapper.vm.audioWatchdog.opts.room).toBe(wrapper.vm.room)
      })
    })

    describe('somebody else switching their microphone (#11083)', () => {
      it('is told to the playout guard of the call, muted and unmuted', async () => {
        const { wrapper, room } = await connected()
        const guard = wrapper.vm.audioPlayoutGuard
        expect(guard.opts.room).toBe(room)
        const { Track } = jest.requireMock('livekit-client')
        const mic = { source: Track.Source.Microphone }
        const bob = { identity: 'bob#1' }
        room.handlers.TrackMuted(mic, bob)
        expect(guard.onMuteChanged).toHaveBeenCalledWith(mic, bob, true)
        room.handlers.TrackUnmuted(mic, bob)
        expect(guard.onMuteChanged).toHaveBeenCalledWith(mic, bob, false)
      })

      it('offers to unblock the sound when the browser refuses its replay', async () => {
        const { wrapper, room } = await connected()
        const { onPlaybackBlocked } = wrapper.vm.audioPlayoutGuard.opts
        expect(wrapper.vm.audioBlocked).toBe(false)
        onPlaybackBlocked(true)
        expect(wrapper.vm.audioBlocked).toBe(true)
        // The gesture plays every element again, and the notice goes.
        room.startAudio = jest.fn(() => Promise.resolve())
        await wrapper.vm.enableAudio()
        expect(room.startAudio).toHaveBeenCalled()
        expect(wrapper.vm.audioBlocked).toBe(false)
      })

      it('offers nothing for a refusal from a call that is over', async () => {
        const { wrapper } = await connected()
        const { onPlaybackBlocked } = wrapper.vm.audioPlayoutGuard.opts
        await wrapper.vm.cleanup()
        onPlaybackBlocked(true)
        expect(wrapper.vm.audioBlocked).toBe(false)
      })

      it('takes the notice back when a later replay plays, unless LiveKit still blocks', async () => {
        const { wrapper, room } = await connected()
        const { onPlaybackBlocked } = wrapper.vm.audioPlayoutGuard.opts
        onPlaybackBlocked(true)
        onPlaybackBlocked(false)
        expect(wrapper.vm.audioBlocked).toBe(false)
        onPlaybackBlocked(true)
        room.canPlaybackAudio = false
        onPlaybackBlocked(false)
        expect(wrapper.vm.audioBlocked).toBe(true)
      })

      it('is not looked at while reconnecting', async () => {
        const { wrapper, room } = await connected()
        const { isPaused } = wrapper.vm.audioPlayoutGuard.opts
        expect(isPaused()).toBe(false)
        room.handlers.Reconnecting()
        expect(isPaused()).toBe(true)
      })

      it('goes unheeded before the call runs and once it is over', async () => {
        const { wrapper, room } = await connected()
        const guard = wrapper.vm.audioPlayoutGuard
        await wrapper.vm.cleanup()
        expect(guard.stop).toHaveBeenCalled()
        expect(wrapper.vm.audioPlayoutGuard).toBeNull()
        const { Track } = jest.requireMock('livekit-client')
        expect(() => {
          room.handlers.TrackMuted({ source: Track.Source.Microphone }, { identity: 'bob#1' })
          room.handlers.TrackUnmuted({ source: Track.Source.Microphone }, { identity: 'bob#1' })
        }).not.toThrow()
        expect(guard.onMuteChanged).not.toHaveBeenCalled()
      })
    })

    // #10353: a branding switch waits for the call; the call says so.
    describe('a reload waiting for the call to end', () => {
      it('is shown as a notice for as long as it waits', async () => {
        const { wrapper } = await connected({ reloadPending: true })
        await wrapper.vm.$nextTick()

        expect(wrapper.find('[data-test="video-call-reload-pending"]').text()).toBe(
          'videoCall.reloadPending',
        )
      })

      it('is not shown when no reload waits', async () => {
        const { wrapper } = await connected()
        await wrapper.vm.$nextTick()

        expect(wrapper.find('[data-test="video-call-reload-pending"]').exists()).toBe(false)
      })

      it('is announced once by a toast when it arrives', async () => {
        const { wrapper } = await connected()
        wrapper.vm.$toast = { info: jest.fn() }
        const { reloadPending } = wrapper.vm.$options.watch

        reloadPending.call(wrapper.vm, true)
        reloadPending.call(wrapper.vm, false)

        expect(wrapper.vm.$toast.info).toHaveBeenCalledTimes(1)
        expect(wrapper.vm.$toast.info).toHaveBeenCalledWith('videoCall.reloadPending')
      })
    })

    describe('reconnects', () => {
      it('shows the reconnect, then rebuilds the tiles and re-reads the playback state', async () => {
        const { wrapper, room } = await connected()
        room.handlers.Reconnecting()
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-test="video-call-reconnecting"]').exists()).toBe(true)

        const refreshTiles = jest.spyOn(wrapper.vm, 'refreshTiles')
        // Re-attaching the re-subscribed tracks ran play() outside a gesture.
        room.canPlaybackAudio = false
        room.handlers.Reconnected()
        await wrapper.vm.$nextTick()
        expect(refreshTiles).toHaveBeenCalled()
        expect(wrapper.find('[data-test="video-call-reconnecting"]').exists()).toBe(false)
        expect(wrapper.vm.audioBlocked).toBe(true)
      })
    })

    describe('a microphone that delivers nothing', () => {
      it('warns when the published microphone only yields silence', async () => {
        const { wrapper, room } = await connected()
        const track = fakeMicTrack({ checkForSilence: jest.fn().mockResolvedValue(true) })
        room.localParticipant.getTrackPublication.mockReturnValue({ track })
        room.handlers.LocalTrackPublished({ source: 'microphone', track })
        track.handlers.audioSilenceDetected()
        await flushPromises()
        expect(wrapper.find('[data-test="video-call-mic-problem"]').exists()).toBe(true)
      })

      it('does not warn about a capture that is merely slow to start', async () => {
        // Firefox: silent at LiveKit's check right after a switch, sound a moment later.
        const { wrapper, room } = await connected()
        const track = fakeMicTrack({
          checkForSilence: jest
            .fn()
            .mockResolvedValueOnce(true)
            .mockResolvedValueOnce(true)
            .mockResolvedValue(false),
        })
        room.localParticipant.getTrackPublication.mockReturnValue({ track })
        room.handlers.LocalTrackPublished({ source: 'microphone', track })
        track.handlers.audioSilenceDetected()
        await flushPromises()
        expect(track.checkForSilence).toHaveBeenCalledTimes(3)
        expect(wrapper.vm.micProblem).toBe(false)
      })

      it('takes the silence its own checks report as part of the same look', async () => {
        const { wrapper, room } = await connected()
        const track = fakeMicTrack()
        // LiveKit emits the event from within checkForSilence().
        track.checkForSilence = jest.fn(async () => {
          track.handlers.audioSilenceDetected()
          return true
        })
        room.localParticipant.getTrackPublication.mockReturnValue({ track })
        room.handlers.LocalTrackPublished({ source: 'microphone', track })
        track.handlers.audioSilenceDetected()
        await flushPromises()
        // The first check and the five after it — no check started by a check.
        expect(track.checkForSilence).toHaveBeenCalledTimes(6)
        expect(wrapper.vm.micProblem).toBe(true)
      })

      it('drops the warning once the server hears us speak', async () => {
        // Firefox can read silence off a microphone that works.
        const { wrapper, room } = await connected()
        wrapper.setData({ micProblem: true })
        room.handlers.ActiveSpeakersChanged([{ identity: 'someone-else' }])
        expect(wrapper.vm.micProblem).toBe(true)
        room.handlers.ActiveSpeakersChanged([room.localParticipant])
        expect(wrapper.vm.micProblem).toBe(false)
      })

      it('does not warn after a look during which the server heard us', async () => {
        const { wrapper, room } = await connected()
        const track = fakeMicTrack({ checkForSilence: jest.fn().mockResolvedValue(true) })
        room.localParticipant.getTrackPublication.mockReturnValue({ track })
        room.handlers.LocalTrackPublished({ source: 'microphone', track })
        track.handlers.audioSilenceDetected()
        room.handlers.ActiveSpeakersChanged([room.localParticipant])
        await flushPromises()
        expect(wrapper.vm.micProblem).toBe(false)
      })

      it('reports no silence when the capture cannot be checked', async () => {
        const { wrapper, room } = await connected()
        const track = fakeMicTrack({
          checkForSilence: jest
            .fn()
            .mockResolvedValueOnce(true)
            .mockRejectedValue(new Error('no audio context')),
        })
        room.localParticipant.getTrackPublication.mockReturnValue({ track })
        room.handlers.LocalTrackPublished({ source: 'microphone', track })
        track.handlers.audioSilenceDetected()
        await flushPromises()
        expect(wrapper.vm.micProblem).toBe(false)
        // Free for the next look: the failed one did not get stuck.
        expect(wrapper.vm.micSilenceProbe).toBeNull()
      })

      it('gives up on the silence once the microphone is muted or gone', async () => {
        const { wrapper, room } = await connected()
        const track = fakeMicTrack({ checkForSilence: jest.fn().mockResolvedValue(true) })
        room.localParticipant.getTrackPublication.mockReturnValue({ track })
        room.handlers.LocalTrackPublished({ source: 'microphone', track })
        track.handlers.audioSilenceDetected()
        wrapper.setData({ micEnabled: false })
        await flushPromises()
        expect(wrapper.vm.micProblem).toBe(false)

        wrapper.setData({ micEnabled: true })
        track.handlers.audioSilenceDetected()
        room.localParticipant.getTrackPublication.mockReturnValue(null)
        await flushPromises()
        expect(wrapper.vm.micProblem).toBe(false)
      })

      it('ignores silence while the microphone is muted on purpose', async () => {
        const { wrapper, room } = await connected()
        const track = fakeMicTrack()
        room.handlers.LocalTrackPublished({ source: 'microphone', track })
        wrapper.setData({ micEnabled: false })
        track.handlers.audioSilenceDetected()
        expect(wrapper.vm.micProblem).toBe(false)
      })

      it('follows LiveKit pausing and resuming the microphone upstream', async () => {
        const { wrapper, room } = await connected()
        const track = fakeMicTrack()
        room.handlers.LocalTrackPublished({ source: 'microphone', track })

        track.handlers.upstreamPaused()
        expect(wrapper.vm.micProblem).toBe(true)
        track.handlers.upstreamResumed()
        expect(wrapper.vm.micProblem).toBe(false)

        // A deliberately muted mic has no problem to report.
        wrapper.setData({ micEnabled: false })
        track.handlers.upstreamPaused()
        expect(wrapper.vm.micProblem).toBe(false)
      })

      it('does not watch tracks other than the microphone', async () => {
        const { room } = await connected()
        const track = fakeMicTrack()
        room.handlers.LocalTrackPublished({ source: 'camera', track })
        room.handlers.LocalTrackPublished({ source: 'microphone', track: null })
        expect(track.on).not.toHaveBeenCalled()
      })

      it('restarts the capture on request and drops the warning once it carries sound', async () => {
        const { wrapper, room } = await connected()
        const track = fakeMicTrack()
        room.localParticipant.getTrackPublication.mockReturnValue({ track })
        wrapper.setData({ micProblem: true })
        await wrapper.vm.$nextTick()

        await wrapper.find('[data-test="video-call-restart-mic"]').trigger('click')
        await flushPromises()
        expect(room.localParticipant.getTrackPublication).toHaveBeenCalledWith('microphone')
        expect(track.restartTrack).toHaveBeenCalled()
        expect(track.checkForSilence).toHaveBeenCalled()
        expect(wrapper.vm.micProblem).toBe(false)
      })

      it('keeps the warning when the new capture is just as silent', async () => {
        const { wrapper, room } = await connected()
        const track = fakeMicTrack({ checkForSilence: jest.fn().mockResolvedValue(true) })
        room.localParticipant.getTrackPublication.mockReturnValue({ track })
        wrapper.setData({ micProblem: true })
        await wrapper.vm.restartMic()
        expect(wrapper.vm.micProblem).toBe(true)
      })

      it('keeps a failure of the microphone that comes while the restart checks for silence', async () => {
        const { wrapper, room } = await connected()
        const track = fakeMicTrack({
          checkForSilence: jest.fn(async () => {
            wrapper.vm.deviceIssues.mic = 'busy'
            return false
          }),
        })
        room.localParticipant.getTrackPublication.mockReturnValue({ track })
        wrapper.setData({ deviceIssues: { camera: null, mic: 'generic' } })
        await wrapper.vm.restartMic()
        expect(wrapper.vm.deviceIssues.mic).toBe('busy')
      })

      it('forgets what the microphone had to say about not starting once it runs again', async () => {
        const { wrapper, room } = await connected()
        const track = fakeMicTrack()
        room.localParticipant.getTrackPublication.mockReturnValue({ track })
        wrapper.setData({ deviceIssues: { camera: 'busy', mic: 'generic' } })
        await wrapper.vm.restartMic()
        expect(wrapper.vm.deviceIssues).toEqual({ camera: 'busy', mic: null })
      })

      it('reports no problem when the user muted while the capture restarted', async () => {
        const { wrapper, room } = await connected()
        const track = fakeMicTrack({ checkForSilence: jest.fn().mockResolvedValue(true) })
        room.localParticipant.getTrackPublication.mockReturnValue({ track })
        wrapper.setData({ micProblem: true, micEnabled: false })
        await wrapper.vm.restartMic()
        expect(wrapper.vm.micProblem).toBe(false)
      })

      it('stops a fresh capture of a call hung up while it restarted', async () => {
        const { wrapper, room } = await connected()
        const fresh = capture()
        const track = fakeMicTrack({
          ...fresh,
          // LiveKit opens a new capture even on a track already stopped.
          restartTrack: jest.fn(async () => hangUpPending(wrapper, room)),
        })
        room.localParticipant.getTrackPublication.mockReturnValue({ track })
        wrapper.setData({ micProblem: true })
        await wrapper.vm.restartMic()
        expect(track.stop).toHaveBeenCalled()
        expect(fresh.mediaStreamTrack.stop).toHaveBeenCalled()
        expect(track.checkForSilence).not.toHaveBeenCalled()
      })

      it('runs one restart at a time, sharing it with callers who ask meanwhile', async () => {
        const { wrapper, room } = await connected()
        let finish
        const track = fakeMicTrack({
          restartTrack: jest.fn(
            () =>
              new Promise((resolve) => {
                finish = resolve
              }),
          ),
        })
        room.localParticipant.getTrackPublication.mockReturnValue({ track })
        const first = wrapper.vm.restartMic()
        const second = wrapper.vm.restartMic()
        expect(second).toBe(first)
        finish()
        await first
        expect(track.restartTrack).toHaveBeenCalledTimes(1)
        // Once settled, the next request starts a fresh attempt.
        const third = wrapper.vm.restartMic()
        finish()
        await third
        expect(track.restartTrack).toHaveBeenCalledTimes(2)
      })

      it('keeps the warning and toasts when the capture cannot be restarted', async () => {
        const { wrapper, room } = await connected()
        const $toast = { error: jest.fn() }
        wrapper.vm.$toast = $toast
        const track = fakeMicTrack({
          restartTrack: jest
            .fn()
            .mockRejectedValue(Object.assign(new Error(), { name: 'NotReadableError' })),
        })
        room.localParticipant.getTrackPublication.mockReturnValue({ track })
        wrapper.setData({ micProblem: true })
        await wrapper.vm.restartMic()
        expect($toast.error).toHaveBeenCalledWith(
          'videoCall.errors.mic.unavailable videoCall.errors.reason.busy',
        )
        expect(wrapper.vm.micProblem).toBe(true)
      })

      it('lets a restart outlived by its call change nothing', async () => {
        const { wrapper, room } = await connected()
        const $toast = { error: jest.fn() }
        wrapper.vm.$toast = $toast
        let finish
        const track = fakeMicTrack({
          restartTrack: jest.fn(
            () =>
              new Promise((resolve, reject) => {
                finish = { resolve, reject }
              }),
          ),
          checkForSilence: jest.fn().mockResolvedValue(true),
        })
        room.localParticipant.getTrackPublication.mockReturnValue({ track })
        const pending = wrapper.vm.restartMic()
        await wrapper.vm.cleanup()
        finish.resolve()
        await pending
        // cleanup() reset micEnabled to true — a stale result would read as
        // "silent mic" and warn in the next call.
        expect(wrapper.vm.micProblem).toBe(false)

        // Same for a failure: no toast about a call that is gone.
        wrapper.setData({ room })
        const failing = wrapper.vm.restartMic()
        await wrapper.vm.cleanup()
        finish.reject(Object.assign(new Error(), { name: 'NotReadableError' }))
        await failing
        expect($toast.error).not.toHaveBeenCalled()
      })

      it('starts a fresh restart after a retry while the old one still runs', async () => {
        // retryConnect() disconnects the failed room without going through cleanup().
        const { wrapper, room } = await connected()
        const oldTrack = fakeMicTrack({ restartTrack: jest.fn(() => new Promise(() => {})) })
        room.localParticipant.getTrackPublication.mockReturnValue({ track: oldTrack })
        const stale = wrapper.vm.restartMic()

        await wrapper.vm.retryConnect()
        const newTrack = fakeMicTrack()
        wrapper.vm.room.localParticipant.getTrackPublication.mockReturnValue({ track: newTrack })
        const fresh = wrapper.vm.restartMic()
        expect(fresh).not.toBe(stale)
        await fresh
        expect(newTrack.restartTrack).toHaveBeenCalled()
      })

      it('starts a fresh restart in a new call while the old one still runs', async () => {
        const { wrapper, room } = await connected()
        let finishOld
        const oldTrack = fakeMicTrack({
          restartTrack: jest.fn(
            () =>
              new Promise((resolve) => {
                finishOld = resolve
              }),
          ),
        })
        room.localParticipant.getTrackPublication.mockReturnValue({ track: oldTrack })
        const stale = wrapper.vm.restartMic()
        await wrapper.vm.cleanup()

        await wrapper.vm.connect()
        const newTrack = fakeMicTrack()
        wrapper.vm.room.localParticipant.getTrackPublication.mockReturnValue({ track: newTrack })
        let finishNew
        newTrack.restartTrack.mockImplementation(
          () =>
            new Promise((resolve) => {
              finishNew = resolve
            }),
        )
        const fresh = wrapper.vm.restartMic()
        expect(fresh).not.toBe(stale)
        expect(newTrack.restartTrack).toHaveBeenCalled()

        // The old attempt settling must not release the new one's lock.
        finishOld()
        await stale
        expect(wrapper.vm.restartMic()).toBe(fresh)
        finishNew()
        await fresh
      })

      it('restartMic is a no-op without a room or a published microphone', async () => {
        const { wrapper, room } = await connected()
        room.localParticipant.getTrackPublication.mockReturnValue(undefined)
        await expect(wrapper.vm.restartMic()).resolves.toBeUndefined()
        wrapper.setData({ room: null })
        await expect(wrapper.vm.restartMic()).resolves.toBeUndefined()
      })

      it('retries a dead microphone when the devices change', async () => {
        const { wrapper, room } = await connected()
        const restartMic = jest.spyOn(wrapper.vm, 'restartMic').mockResolvedValue()
        room.handlers.MediaDevicesChanged()
        expect(restartMic).not.toHaveBeenCalled()
        wrapper.setData({ micProblem: true })
        room.handlers.MediaDevicesChanged()
        expect(restartMic).toHaveBeenCalled()
      })

      it('drops the warning when the user mutes the microphone', async () => {
        const { wrapper } = await connected()
        wrapper.setData({ micProblem: true })
        await wrapper.vm.toggleMic()
        expect(wrapper.vm.micEnabled).toBe(false)
        expect(wrapper.vm.micProblem).toBe(false)
        // Unmuting again does not invent a problem.
        await wrapper.vm.toggleMic()
        expect(wrapper.vm.micProblem).toBe(false)
      })
    })

    it('starts every call without leftover warnings', async () => {
      const { wrapper } = await connected()
      wrapper.setData({ audioBlocked: true, micProblem: true, reconnecting: true })
      await wrapper.vm.cleanup()
      expect(wrapper.vm.audioBlocked).toBe(false)
      expect(wrapper.vm.micProblem).toBe(false)
      expect(wrapper.vm.reconnecting).toBe(false)

      wrapper.setData({ audioBlocked: true, micProblem: true, reconnecting: true })
      await wrapper.vm.connect()
      expect(wrapper.vm.audioBlocked).toBe(false)
      expect(wrapper.vm.micProblem).toBe(false)
      expect(wrapper.vm.reconnecting).toBe(false)
    })
  })

  describe('device settings during the call', () => {
    const STORAGE_KEY = 'ocelot-video-call-devices'
    const TOGGLE = '[data-test="video-call-device-settings-toggle"]'
    const PANEL = '.stub-devicesettings'

    const connected = async (state = {}) => {
      const built = factory({ show: true, groupId: 'g1', groupSlug: 'yoga', ...state })
      built.wrapper.vm.$apollo = {
        mutate: jest
          .fn()
          .mockResolvedValue({ data: { joinGroupVideoCall: { url: 'ws://lk', token: 'tok' } } }),
      }
      await built.wrapper.vm.connect()
      // No real waiting between the checks of a silent microphone.
      jest.spyOn(built.wrapper.vm, 'micSilencePause').mockResolvedValue()
      return { ...built, room: built.wrapper.vm.room }
    }

    const opened = async (state) => {
      const built = await connected(state)
      await built.wrapper.find(TOGGLE).trigger('click')
      return built
    }

    const deviceError = (name) => Object.assign(new Error(name), { name })

    beforeEach(() => {
      localStorage.clear()
    })

    describe('a device that does not start', () => {
      it('is named in the panel with its reason, until it runs', async () => {
        const { wrapper, room } = await opened()
        wrapper.setData({ cameraEnabled: false })
        room.localParticipant.setCameraEnabled.mockRejectedValueOnce(
          deviceError('NotReadableError'),
        )
        await wrapper.vm.toggleCamera()
        await wrapper.vm.$nextTick()
        expect(wrapper.findComponent({ name: 'DeviceSettings' }).props('cameraIssue')).toBe('busy')
        expect(wrapper.vm.deviceIssues.mic).toBe(null)

        room.localParticipant.setCameraEnabled.mockResolvedValueOnce()
        await wrapper.vm.toggleCamera()
        await wrapper.vm.$nextTick()
        expect(wrapper.findComponent({ name: 'DeviceSettings' }).props('cameraIssue')).toBe(null)
      })

      it('is named for a microphone missing at the join, which is joined without it', async () => {
        const { Room } = await import('livekit-client')
        Room.deviceErrors = { mic: deviceError('NotFoundError') }
        try {
          const { wrapper } = await connected({ micEnabled: true })
          expect(wrapper.vm.phase).toBe('in-call')
          expect(wrapper.vm.deviceIssues.mic).toBe('noDevice')
        } finally {
          Room.deviceErrors = {}
        }
      })

      it('is started again by the retry of the panel, the others left as they are', async () => {
        const { wrapper } = await opened()
        wrapper.setData({
          cameraEnabled: false,
          micEnabled: false,
          deviceIssues: { camera: null, mic: 'noDevice' },
        })
        const toggleMic = jest.spyOn(wrapper.vm, 'toggleMic').mockResolvedValue()
        const toggleCamera = jest.spyOn(wrapper.vm, 'toggleCamera').mockResolvedValue()
        wrapper.findComponent({ name: 'DeviceSettings' }).vm.$emit('retry')
        await flushPromises()
        expect(toggleMic).toHaveBeenCalledTimes(1)
        expect(toggleCamera).not.toHaveBeenCalled()
        expect(wrapper.vm.deviceIssues).toEqual({ camera: null, mic: null })
      })

      it('switches on no camera of a call joined while the microphone came back', async () => {
        const { wrapper } = await opened()
        wrapper.setData({
          micEnabled: true,
          cameraEnabled: false,
          deviceIssues: { camera: 'busy', mic: 'generic' },
        })
        jest.spyOn(wrapper.vm, 'restartMic').mockImplementation(async () => {
          wrapper.vm.room = { ...wrapper.vm.room }
        })
        const toggleCamera = jest.spyOn(wrapper.vm, 'toggleCamera').mockResolvedValue()
        await wrapper.vm.retryDevices()
        expect(toggleCamera).not.toHaveBeenCalled()
      })

      it('leaves the camera off that the user switched on and off while the microphone came back', async () => {
        const { wrapper, room } = await opened()
        wrapper.setData({
          micEnabled: true,
          cameraEnabled: false,
          deviceIssues: { camera: 'busy', mic: 'generic' },
        })
        jest.spyOn(wrapper.vm, 'restartMic').mockImplementation(async () => {
          await wrapper.vm.toggleCamera()
          await wrapper.vm.toggleCamera()
        })
        room.localParticipant.setCameraEnabled.mockClear()
        await wrapper.vm.retryDevices()
        expect(room.localParticipant.setCameraEnabled.mock.calls).toEqual([[true], [false]])
        expect(wrapper.vm.cameraEnabled).toBe(false)
      })

      it('restarts a microphone that is on but was cut off', async () => {
        const { wrapper } = await opened()
        wrapper.setData({ micEnabled: true, deviceIssues: { camera: null, mic: 'generic' } })
        const restartMic = jest.spyOn(wrapper.vm, 'restartMic').mockResolvedValue()
        const toggleMic = jest.spyOn(wrapper.vm, 'toggleMic').mockResolvedValue()
        await wrapper.vm.retryDevices()
        expect(restartMic).toHaveBeenCalledTimes(1)
        expect(toggleMic).not.toHaveBeenCalled()
      })

      it('is not one when a switch is refused: the device before it runs on', async () => {
        const { wrapper, room } = await opened()
        room.switchActiveDevice.mockRejectedValueOnce(deviceError('NotReadableError'))
        await wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: 'cam-2', label: 'Webcam' })
        expect(wrapper.vm.deviceIssues.camera).toBe(null)
      })

      it('is forgotten once another device is picked', async () => {
        const { wrapper } = await opened()
        wrapper.setData({ deviceIssues: { camera: 'busy', mic: null } })
        await wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: 'cam-2', label: 'Webcam' })
        expect(wrapper.vm.deviceIssues.camera).toBe(null)
      })
    })

    describe('the panel', () => {
      it('stays closed until its button is clicked, and closes on the next click', async () => {
        const { wrapper } = await connected()
        await wrapper.vm.$nextTick()
        expect(wrapper.find(PANEL).exists()).toBe(false)
        expect(wrapper.find(TOGGLE).attributes('aria-expanded')).toBe('false')

        await wrapper.find(TOGGLE).trigger('click')
        expect(wrapper.find(PANEL).exists()).toBe(true)
        expect(wrapper.find(TOGGLE).attributes('aria-expanded')).toBe('true')

        await wrapper.find(TOGGLE).trigger('click')
        expect(wrapper.find(PANEL).exists()).toBe(false)
        wrapper.destroy()
      })

      it('closes on a click anywhere else, but not on one inside', async () => {
        const { wrapper } = await opened()
        wrapper.vm.onDocumentClick({ target: wrapper.find(PANEL).element })
        expect(wrapper.vm.showDeviceSettings).toBe(true)

        document.body.click()
        await wrapper.vm.$nextTick()
        expect(wrapper.find(PANEL).exists()).toBe(false)
        wrapper.destroy()
      })

      it('closes on Escape only', async () => {
        const { wrapper } = await opened()
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))
        expect(wrapper.vm.showDeviceSettings).toBe(true)
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        expect(wrapper.vm.showDeviceSettings).toBe(false)
        wrapper.destroy()
      })

      it('closes when the panel asks for it', async () => {
        const { wrapper } = await opened()
        wrapper.findComponent({ name: 'DeviceSettings' }).vm.$emit('close')
        expect(wrapper.vm.showDeviceSettings).toBe(false)
        wrapper.destroy()
      })

      it('stops listening to the document once closed or destroyed', async () => {
        const remove = jest.spyOn(document, 'removeEventListener')
        const { wrapper } = await opened()
        wrapper.destroy()
        expect(remove).toHaveBeenCalledWith('click', expect.any(Function), true)
        expect(remove).toHaveBeenCalledWith('keydown', expect.any(Function))
        remove.mockRestore()
      })

      it('is gone after the call ended', async () => {
        const { wrapper } = await opened()
        await wrapper.vm.cleanup()
        expect(wrapper.vm.showDeviceSettings).toBe(false)
        wrapper.destroy()
      })
    })

    describe('switching', () => {
      it('hands a new camera to LiveKit and remembers it', async () => {
        const { wrapper, room } = await opened()
        wrapper
          .findComponent({ name: 'DeviceSettings' })
          .vm.$emit('switch', { kind: 'videoinput', deviceId: 'cam-2', label: 'Webcam' })
        await flushPromises()
        expect(room.switchActiveDevice).toHaveBeenCalledWith('videoinput', 'cam-2')
        expect(wrapper.vm.cameraDeviceId).toBe('cam-2')
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).videoinput).toEqual({
          deviceId: 'cam-2',
          label: 'Webcam',
        })
        wrapper.destroy()
      })

      it('hands a new microphone to LiveKit and remembers it', async () => {
        const { wrapper, room } = await connected()
        await wrapper.vm.switchDevice({ kind: 'audioinput', deviceId: 'mic-2', label: 'Headset' })
        expect(room.switchActiveDevice).toHaveBeenCalledWith('audioinput', 'mic-2')
        expect(wrapper.vm.micDeviceId).toBe('mic-2')
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).audioinput.deviceId).toBe('mic-2')
      })

      it('hands a new speaker to LiveKit and remembers it', async () => {
        const { wrapper, room } = await connected()
        await wrapper.vm.switchDevice({ kind: 'audiooutput', deviceId: 'spk-2', label: 'Box' })
        expect(room.switchActiveDevice).toHaveBeenCalledWith('audiooutput', 'spk-2')
        expect(wrapper.vm.speakerDeviceId).toBe('spk-2')
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).audiooutput.deviceId).toBe('spk-2')
      })

      it('does nothing without a room, for an unknown kind or for the device in use', async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ cameraDeviceId: 'cam-1' })
        await wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: 'cam-1' })
        await wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: '' })
        await wrapper.vm.switchDevice({ kind: 'nonsense', deviceId: 'x' })
        expect(room.switchActiveDevice).not.toHaveBeenCalled()

        wrapper.setData({ room: null })
        await wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: 'cam-2' })
        expect(wrapper.vm.cameraDeviceId).toBe('cam-1')
      })

      it('goes back to the previous device and says why when the new one refuses', async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ cameraDeviceId: 'cam-1' })
        wrapper.vm.showDeviceErrorToast = jest.fn()
        const err = deviceError('NotReadableError')
        room.switchActiveDevice.mockRejectedValueOnce(err)

        await wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: 'cam-2', label: 'Webcam' })
        expect(wrapper.vm.cameraDeviceId).toBe('cam-1')
        expect(wrapper.vm.showDeviceErrorToast).toHaveBeenCalledWith('camera', err)
        expect(room.switchActiveDevice).toHaveBeenLastCalledWith('videoinput', 'cam-1')
        expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
      })

      it('treats a capture that restarted on another device as refused', async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ micDeviceId: 'mic-1' })
        wrapper.vm.showDeviceErrorToast = jest.fn()
        room.switchActiveDevice.mockResolvedValueOnce(false)

        await wrapper.vm.switchDevice({ kind: 'audioinput', deviceId: 'mic-2' })
        expect(wrapper.vm.micDeviceId).toBe('mic-1')
        expect(wrapper.vm.showDeviceErrorToast).toHaveBeenCalledWith('mic', expect.any(Error))
        expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
      })

      it('says so when the speaker refuses', async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ speakerDeviceId: 'spk-1' })
        wrapper.vm.$toast = { error: jest.fn() }
        room.switchActiveDevice.mockRejectedValueOnce(deviceError('NotFoundError'))

        await wrapper.vm.switchDevice({ kind: 'audiooutput', deviceId: 'spk-2' })
        expect(wrapper.vm.speakerDeviceId).toBe('spk-1')
        expect(wrapper.vm.$toast.error).toHaveBeenCalledWith(
          'videoCall.deviceSettings.speakerError',
        )
        expect(room.switchActiveDevice).toHaveBeenLastCalledWith('audiooutput', 'spk-1')
      })

      it('survives a refusing speaker without a toast plugin', async () => {
        const { wrapper, room } = await connected()
        room.switchActiveDevice.mockRejectedValueOnce(deviceError('NotFoundError'))
        await expect(
          wrapper.vm.switchDevice({ kind: 'audiooutput', deviceId: 'spk-2' }),
        ).resolves.toBeUndefined()
        expect(wrapper.vm.speakerDeviceId).toBeNull()
      })

      it('survives the previous device refusing as well', async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ micDeviceId: 'mic-1' })
        wrapper.vm.showDeviceErrorToast = jest.fn()
        room.switchActiveDevice.mockRejectedValue(deviceError('NotFoundError'))

        await expect(
          wrapper.vm.switchDevice({ kind: 'audioinput', deviceId: 'mic-2' }),
        ).resolves.toBeUndefined()
        expect(wrapper.vm.micDeviceId).toBe('mic-1')
        expect(wrapper.vm.showDeviceErrorToast).toHaveBeenCalledWith('mic', expect.any(Error))
      })

      it('has no previous device to go back to when none was known', async () => {
        const { wrapper, room } = await connected()
        wrapper.vm.showDeviceErrorToast = jest.fn()
        room.switchActiveDevice.mockRejectedValueOnce(deviceError('NotReadableError'))
        await wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: 'cam-2' })
        expect(room.switchActiveDevice).toHaveBeenCalledTimes(1)
        expect(wrapper.vm.cameraDeviceId).toBeNull()
      })

      it('drops the outcome of a switch that outlived the call', async () => {
        const { wrapper, room } = await connected()
        wrapper.vm.showDeviceErrorToast = jest.fn()
        room.switchActiveDevice.mockImplementationOnce(async () => {
          wrapper.setData({ room: null })
        })
        await wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: 'cam-2' })
        expect(localStorage.getItem(STORAGE_KEY)).toBeNull()

        wrapper.setData({ room })
        room.switchActiveDevice.mockImplementationOnce(async () => {
          wrapper.setData({ room: null })
          throw deviceError('NotReadableError')
        })
        await wrapper.vm.switchDevice({ kind: 'audioinput', deviceId: 'mic-2' })
        expect(wrapper.vm.showDeviceErrorToast).not.toHaveBeenCalled()
      })

      it('drops a stale microphone warning once the new microphone carries sound', async () => {
        const { wrapper, room } = await connected()
        const checkForSilence = jest.fn().mockResolvedValue(false)
        room.localParticipant.getTrackPublication.mockReturnValue({ track: { checkForSilence } })
        wrapper.setData({ micProblem: true })
        await wrapper.vm.switchDevice({ kind: 'audioinput', deviceId: 'mic-2' })
        expect(checkForSilence).toHaveBeenCalled()
        expect(wrapper.vm.micProblem).toBe(false)
      })

      it('starts a running look at the microphone over for the new one', async () => {
        const { wrapper, room } = await connected()
        const handlers = {}
        const track = {
          on: jest.fn((evt, cb) => {
            handlers[evt] = cb
          }),
          checkForSilence: jest.fn().mockResolvedValue(true),
        }
        room.localParticipant.getTrackPublication.mockReturnValue({ track })
        room.handlers.LocalTrackPublished({ source: 'microphone', track })
        let goOn
        wrapper.vm.micSilencePause.mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              goOn = resolve
            }),
        )
        handlers.audioSilenceDetected()
        await flushPromises()
        // Still looking at the old microphone, no warning yet — and the new one works.
        track.checkForSilence.mockResolvedValue(false)
        const switched = wrapper.vm.switchDevice({ kind: 'audioinput', deviceId: 'mic-2' })
        await flushPromises()
        goOn()
        await switched
        await flushPromises()
        expect(wrapper.vm.micProblem).toBe(false)
      })

      it('keeps the warning when the new microphone is silent too, or has no track', async () => {
        const { wrapper, room } = await connected()
        room.localParticipant.getTrackPublication.mockReturnValue({
          track: { checkForSilence: jest.fn().mockResolvedValue(true) },
        })
        wrapper.setData({ micProblem: true })
        await wrapper.vm.switchDevice({ kind: 'audioinput', deviceId: 'mic-2' })
        expect(wrapper.vm.micProblem).toBe(true)

        room.localParticipant.getTrackPublication.mockReturnValue(null)
        await wrapper.vm.switchDevice({ kind: 'audioinput', deviceId: 'mic-3' })
        expect(wrapper.vm.micProblem).toBe(true)
      })
    })

    describe('a switch that takes its time', () => {
      // Made up front and handed out when LiveKit is asked: switches of one kind wait
      // their turn, so the second is only asked for once the first is through.
      const pendingSwitch = (room) => {
        let finish, fail
        const outcome = new Promise((resolve, reject) => {
          finish = () => resolve(true)
          fail = reject
        })
        // Refusing before LiveKit was asked must not count as an unhandled rejection.
        outcome.catch(() => {})
        room.switchActiveDevice.mockImplementationOnce(() => outcome)
        return { finish, fail }
      }

      it('counts the camera as starting until it runs', async () => {
        const { wrapper, room } = await connected()
        const pending = pendingSwitch(room)
        const switching = wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: 'cam-2' })
        expect(wrapper.vm.devicesStarting).toMatchObject({ videoinput: 1, audioinput: 0 })

        pending.finish()
        await switching
        expect(wrapper.vm.devicesStarting.videoinput).toBe(0)
      })

      it('counts the microphone as starting also while it falls back after a refusal', async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ micDeviceId: 'mic-1' })
        wrapper.vm.showDeviceErrorToast = jest.fn()
        const first = pendingSwitch(room)
        const back = pendingSwitch(room)
        const switching = wrapper.vm.switchDevice({ kind: 'audioinput', deviceId: 'mic-2' })
        expect(wrapper.vm.devicesStarting.audioinput).toBe(1)

        first.fail(deviceError('NotReadableError'))
        await flushPromises()
        // The previous microphone is on its way back.
        expect(wrapper.vm.devicesStarting.audioinput).toBe(1)

        back.finish()
        await switching
        expect(wrapper.vm.devicesStarting.audioinput).toBe(0)
      })

      describe('picking again before the first switch is through', () => {
        const pickTwice = async () => {
          const built = await connected()
          built.wrapper.setData({ cameraDeviceId: 'cam-1' })
          built.wrapper.vm.showDeviceErrorToast = jest.fn()
          const first = pendingSwitch(built.room)
          const second = pendingSwitch(built.room)
          const one = built.wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: 'cam-2' })
          // The first is with LiveKit by the time the user picks again.
          await flushPromises()
          const two = built.wrapper.vm.switchDevice({
            kind: 'videoinput',
            deviceId: 'cam-3',
            label: 'Third',
          })
          return { ...built, first, second, one, two }
        }
        const refused = () => deviceError('NotReadableError')

        it('asks LiveKit for one at a time, in the order they were picked', async () => {
          const { wrapper, room, first, second, one, two } = await pickTwice()
          // The later pick waits: handed over side by side, the earlier one could finish
          // last and leave its camera behind.
          expect(room.switchActiveDevice).toHaveBeenCalledTimes(1)
          expect(room.switchActiveDevice).toHaveBeenLastCalledWith('videoinput', 'cam-2')

          // Even with the later one's answer ready first, the order stays.
          second.finish()
          await flushPromises()
          expect(room.switchActiveDevice).toHaveBeenCalledTimes(1)

          first.finish()
          await Promise.all([one, two])
          expect(room.switchActiveDevice).toHaveBeenCalledTimes(2)
          expect(room.switchActiveDevice).toHaveBeenLastCalledWith('videoinput', 'cam-3')
          expect(wrapper.vm.cameraDeviceId).toBe('cam-3')
          expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).videoinput).toEqual({
            deviceId: 'cam-3',
            label: 'Third',
          })
        })

        it('never starts a pick that was overtaken while it waited its turn', async () => {
          const { wrapper, room, first, second, one, two } = await pickTwice()
          const three = wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: 'cam-4' })
          first.finish()
          // LiveKit's second answer goes to the third pick: the second never asked.
          second.finish()
          await Promise.all([one, two, three])

          const asked = room.switchActiveDevice.mock.calls.map(([, deviceId]) => deviceId)
          expect(asked).toEqual(['cam-2', 'cam-4'])
          expect(wrapper.vm.cameraDeviceId).toBe('cam-4')
          expect(wrapper.vm.devicesStarting.videoinput).toBe(0)
        })

        it('keeps the later pick when the earlier one is refused, and still says so', async () => {
          const { wrapper, room, first, second, one, two } = await pickTwice()
          first.fail(refused())
          await one
          expect(wrapper.vm.showDeviceErrorToast).toHaveBeenCalledWith('camera', expect.any(Error))
          expect(wrapper.vm.cameraDeviceId).toBe('cam-3')
          // LiveKit is not sent back to the first camera underneath the later pick: the
          // only thing asked of it next is that later pick.
          await flushPromises()
          expect(room.switchActiveDevice).toHaveBeenCalledTimes(2)
          expect(room.switchActiveDevice).toHaveBeenLastCalledWith('videoinput', 'cam-3')

          second.finish()
          await two
          expect(wrapper.vm.cameraDeviceId).toBe('cam-3')
        })

        it('goes back to the camera that ran before both when both are refused', async () => {
          const { wrapper, room, first, second, one, two } = await pickTwice()
          first.fail(refused())
          await one
          second.fail(refused())
          await two
          // Not to cam-2, the earlier pick that never ran.
          expect(wrapper.vm.cameraDeviceId).toBe('cam-1')
          expect(room.switchActiveDevice).toHaveBeenLastCalledWith('videoinput', 'cam-1')
          expect(wrapper.vm.showDeviceErrorToast).toHaveBeenCalledTimes(2)
        })

        it('goes back to the earlier pick when that one ran and the later is refused', async () => {
          const { wrapper, room, first, second, one, two } = await pickTwice()
          first.finish()
          await one
          second.fail(refused())
          await two
          expect(wrapper.vm.cameraDeviceId).toBe('cam-2')
          expect(room.switchActiveDevice).toHaveBeenLastCalledWith('videoinput', 'cam-2')
        })

        it('does not let a pick of another kind count as the later one', async () => {
          const { wrapper, room } = await connected()
          wrapper.setData({ cameraDeviceId: 'cam-1', micDeviceId: 'mic-1' })
          wrapper.vm.showDeviceErrorToast = jest.fn()
          const camera = pendingSwitch(room)
          const mic = pendingSwitch(room)
          const one = wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: 'cam-2' })
          const two = wrapper.vm.switchDevice({ kind: 'audioinput', deviceId: 'mic-2' })
          camera.fail(refused())
          await one
          expect(wrapper.vm.cameraDeviceId).toBe('cam-1')
          mic.finish()
          await two
          expect(wrapper.vm.micDeviceId).toBe('mic-2')
        })

        it('starts afresh with the next call', async () => {
          const { wrapper, first, second, one, two } = await pickTwice()
          await wrapper.vm.cleanup()
          first.finish()
          second.finish()
          await Promise.all([one, two])
          expect(wrapper.vm.deviceSwitches.videoinput).toMatchObject({ latest: 0, settled: null })
        })
      })

      it('keeps saying so while a second pick follows the first', async () => {
        const { wrapper, room } = await opened()
        const first = pendingSwitch(room)
        const second = pendingSwitch(room)
        const one = wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: 'cam-2' })
        const two = wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: 'cam-3' })
        first.finish()
        await one
        expect(wrapper.vm.devicesStarting.videoinput).toBe(1)
        second.finish()
        await two
        expect(wrapper.vm.devicesStarting.videoinput).toBe(0)
        wrapper.destroy()
      })

      it('starts from zero again after a call that ended mid-switch', async () => {
        const { wrapper, room } = await connected()
        const pending = pendingSwitch(room)
        const switching = wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: 'cam-2' })
        await wrapper.vm.cleanup()
        expect(wrapper.vm.devicesStarting.videoinput).toBe(0)
        pending.finish()
        await switching
        expect(wrapper.vm.devicesStarting.videoinput).toBe(0)
      })
    })

    describe('hung up while a device switches', () => {
      it.each([
        ['videoinput', 'camera'],
        ['audioinput', 'microphone'],
      ])('stops the %s capture it opened, and remembers nothing', async (kind, source) => {
        const { wrapper, room } = await connected()
        const track = capture()
        room.localParticipant.getTrackPublication.mockImplementation((s) =>
          s === source ? { track } : undefined,
        )
        localStorage.removeItem(STORAGE_KEY)
        room.switchActiveDevice.mockImplementationOnce(async () => {
          hangUpPending(wrapper, room)
          return true
        })
        await wrapper.vm.switchDevice({ kind, deviceId: 'new-1' })
        expect(track.stop).toHaveBeenCalled()
        expect(localStorage.getItem(STORAGE_KEY)).toBe(null)
      })

      it('stops the capture of the device it went back to', async () => {
        const { wrapper, room } = await connected()
        const track = capture()
        room.localParticipant.getTrackPublication.mockReturnValue({ track })
        wrapper.setData({ cameraDeviceId: 'cam-1' })
        const toast = jest.spyOn(wrapper.vm, 'showSwitchErrorToast').mockImplementation(() => {})
        room.switchActiveDevice
          .mockResolvedValueOnce(false)
          .mockImplementationOnce(async () => hangUpPending(wrapper, room))
        await wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: 'cam-2' })
        expect(room.switchActiveDevice).toHaveBeenLastCalledWith('videoinput', 'cam-1')
        expect(toast).toHaveBeenCalled()
        expect(track.stop).toHaveBeenCalled()
      })

      it('does not start a switch still waiting its turn', async () => {
        const { wrapper, room } = await connected()
        let finish
        room.switchActiveDevice.mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              finish = resolve
            }),
        )
        const first = wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: 'cam-2' })
        await flushPromises()
        // The latest pick, so nothing but the hang-up holds it back.
        const second = wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: 'cam-3' })
        hangUpPending(wrapper, room)
        finish(true)
        await Promise.all([first, second])
        expect(room.switchActiveDevice).toHaveBeenCalledTimes(1)
      })
    })

    describe('a device switched on with its button', () => {
      const pendingToggle = (fn) => {
        let finish, fail
        fn.mockImplementationOnce(
          () =>
            new Promise((resolve, reject) => {
              finish = resolve
              fail = reject
            }),
        )
        return { finish: () => finish(), fail: (err) => fail(err) }
      }

      it('counts as starting until the camera runs — switching it off does not', async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ cameraEnabled: false })
        const pending = pendingToggle(room.localParticipant.setCameraEnabled)
        const toggling = wrapper.vm.toggleCamera()
        expect(wrapper.vm.devicesStarting.videoinput).toBe(1)
        pending.finish()
        await toggling
        expect(wrapper.vm.devicesStarting.videoinput).toBe(0)

        const off = pendingToggle(room.localParticipant.setCameraEnabled)
        const switchingOff = wrapper.vm.toggleCamera()
        expect(wrapper.vm.devicesStarting.videoinput).toBe(0)
        off.finish()
        await switchingOff
      })

      it('counts as starting until the microphone runs — muting does not', async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ micEnabled: false })
        const pending = pendingToggle(room.localParticipant.setMicrophoneEnabled)
        const toggling = wrapper.vm.toggleMic()
        expect(wrapper.vm.devicesStarting.audioinput).toBe(1)
        pending.finish()
        await toggling
        expect(wrapper.vm.devicesStarting.audioinput).toBe(0)

        const mute = pendingToggle(room.localParticipant.setMicrophoneEnabled)
        const muting = wrapper.vm.toggleMic()
        expect(wrapper.vm.devicesStarting.audioinput).toBe(0)
        mute.finish()
        await muting
      })

      it('stops counting when the device refuses', async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ cameraEnabled: false, micEnabled: false })
        wrapper.vm.showDeviceErrorToast = jest.fn()
        const camera = pendingToggle(room.localParticipant.setCameraEnabled)
        const mic = pendingToggle(room.localParticipant.setMicrophoneEnabled)
        const toggling = Promise.all([wrapper.vm.toggleCamera(), wrapper.vm.toggleMic()])
        camera.fail(deviceError('NotReadableError'))
        mic.fail(deviceError('NotReadableError'))
        await toggling
        expect(wrapper.vm.devicesStarting).toMatchObject({ videoinput: 0, audioinput: 0 })
      })
    })

    describe('saying that a device is starting', () => {
      const starting = (wrapper, kinds) =>
        wrapper.setData({
          devicesStarting: { videoinput: 0, audioinput: 0, audiooutput: 0, ...kinds },
        })

      it('says nothing any more once the call has ended', async () => {
        const { wrapper } = factory({ show: true })
        wrapper.vm.deviceStarts('videoinput')
        wrapper.vm.deviceStarts('audioinput')
        await wrapper.vm.cleanup()
        expect(wrapper.vm.devicesStarting).toEqual({ videoinput: 0, audioinput: 0, audiooutput: 0 })
      })

      it('shows it on the button of that device, which waits meanwhile', async () => {
        const { wrapper } = await connected()
        const button = (label) =>
          wrapper.findAll('.stub-button').wrappers.find((b) => b.attributes('aria-label') === label)
        expect(button(wrapper.vm.micAction).attributes('loading')).toBeUndefined()
        expect(button(wrapper.vm.cameraAction).attributes('loading')).toBeUndefined()

        await starting(wrapper, { videoinput: 1 })
        expect(button(wrapper.vm.cameraAction).attributes('loading')).toBe('true')
        expect(button(wrapper.vm.micAction).attributes('loading')).toBeUndefined()

        await starting(wrapper, { audioinput: 1 })
        expect(button(wrapper.vm.micAction).attributes('loading')).toBe('true')
        expect(button(wrapper.vm.cameraAction).attributes('loading')).toBeUndefined()
      })

      it('shows it in the device settings', async () => {
        const { wrapper } = await opened()
        const panel = wrapper.findComponent({ name: 'DeviceSettings' })
        expect(panel.props('cameraStarting')).toBe(false)
        await starting(wrapper, { videoinput: 1, audioinput: 1 })
        expect(panel.props('cameraStarting')).toBe(true)
        expect(panel.props('micStarting')).toBe(true)
        wrapper.destroy()
      })

      it('shows it on the own camera tile only', async () => {
        const { wrapper } = await connected()
        const tile = (overrides) => ({
          key: `${overrides.identity}/${overrides.isScreen ? 'screen' : 'main'}`,
          name: overrides.identity,
          isLocal: false,
          isScreen: false,
          ...overrides,
        })
        wrapper.setData({
          tiles: [
            tile({ identity: 'me', isLocal: true }),
            tile({ identity: 'me', isLocal: true, isScreen: true }),
            tile({ identity: 'bob' }),
          ],
        })
        await starting(wrapper, { videoinput: 1, audioinput: 1 })
        const shown = wrapper
          .findAllComponents({ name: 'VideoTile' })
          .wrappers.map((t) => [t.props('cameraStarting'), t.props('micStarting')])
        expect(shown).toEqual([
          [true, true],
          [false, false],
          [false, false],
        ])
      })
    })

    describe('devices LiveKit changes on its own', () => {
      it('follows a device LiveKit moved to', async () => {
        const { wrapper, room } = await connected()
        room.handlers.ActiveDeviceChanged('videoinput', 'cam-9')
        room.handlers.ActiveDeviceChanged('audioinput', 'mic-9')
        room.handlers.ActiveDeviceChanged('audiooutput', 'spk-9')
        expect(wrapper.vm.cameraDeviceId).toBe('cam-9')
        expect(wrapper.vm.micDeviceId).toBe('mic-9')
        expect(wrapper.vm.speakerDeviceId).toBe('spk-9')
      })

      it('ignores unknown kinds and a missing device', async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ cameraDeviceId: 'cam-1' })
        room.handlers.ActiveDeviceChanged('nonsense', 'x')
        room.handlers.ActiveDeviceChanged('videoinput', '')
        expect(wrapper.vm.cameraDeviceId).toBe('cam-1')
      })

      it('tells LiveKit the speaker chosen before the call, so it does not reset it', async () => {
        const built = factory({ show: true, groupId: 'g1', groupSlug: 'yoga' })
        built.wrapper.vm.$apollo = {
          mutate: jest.fn().mockResolvedValue({
            data: { joinGroupVideoCall: { url: 'ws://lk', token: 'tok' } },
          }),
        }
        built.wrapper.setData({ speakerDeviceId: 'spk-2' })
        await built.wrapper.vm.connect()
        expect(built.wrapper.vm.room.opts.audioOutput).toEqual({ deviceId: 'spk-2' })

        const { room } = await connected()
        expect(room.opts).not.toHaveProperty('audioOutput')
      })
    })

    describe('microphone level', () => {
      const originalMediaStream = global.MediaStream

      beforeEach(() => {
        global.MediaStream = jest.fn(function (tracks) {
          this.tracks = tracks
        })
      })

      afterEach(() => {
        global.MediaStream = originalMediaStream
      })

      it('listens to the published microphone while the panel is open', async () => {
        const { wrapper, room } = await connected()
        const mediaStreamTrack = { kind: 'audio' }
        room.localParticipant.getTrackPublication.mockReturnValue({ track: { mediaStreamTrack } })

        wrapper.vm.refreshMicMeter()
        expect(wrapper.vm.micMeterStream).toBeNull()

        await wrapper.find(TOGGLE).trigger('click')
        expect(wrapper.vm.micMeterStream.tracks).toEqual([mediaStreamTrack])

        wrapper.vm.closeDeviceSettings()
        expect(wrapper.vm.micMeterStream).toBeNull()
      })

      it('shows no level for a muted microphone or without a track', async () => {
        const { wrapper, room } = await connected()
        room.localParticipant.getTrackPublication.mockReturnValue({
          track: { mediaStreamTrack: {} },
        })
        wrapper.setData({ micEnabled: false })
        await wrapper.find(TOGGLE).trigger('click')
        expect(wrapper.vm.micMeterStream).toBeNull()

        wrapper.setData({ micEnabled: true })
        room.localParticipant.getTrackPublication.mockReturnValue(null)
        wrapper.vm.refreshMicMeter()
        expect(wrapper.vm.micMeterStream).toBeNull()
        wrapper.destroy()
      })

      it('has no track to offer before the call is connected', () => {
        const { wrapper } = factory({ show: true })
        expect(wrapper.vm.localMicTrack()).toBeNull()
      })
    })
  })

  describe('join token fetched during the pre-join dialog', () => {
    const payload = { url: 'ws://lk', token: 'tok' }
    const apolloResolving = () => ({
      mutate: jest.fn().mockResolvedValue({ data: { joinGroupVideoCall: payload } }),
    })
    // Once connected, the call also asks for its conference chat — only the requests for a
    // join token count here.
    const tokenRequests = (apollo) =>
      apollo.mutate.mock.calls.filter(
        ([{ mutation }]) =>
          mutation.definitions[0].selectionSet.selections[0].name.value === 'joinGroupVideoCall',
      ).length

    it('asks for the token as soon as the dialog opens and joins with it', async () => {
      const apollo = apolloResolving()
      const { wrapper } = factory({ show: true, groupId: 'g1', groupSlug: 'yoga', apollo })
      await flushPromises()
      expect(tokenRequests(apollo)).toBe(1)
      expect(apollo.mutate.mock.calls[0][0].variables).toEqual({ groupId: 'g1' })

      await wrapper.vm.connect()
      // The click only opens the socket — no second round trip.
      expect(tokenRequests(apollo)).toBe(1)
      expect(wrapper.vm.room.connect).toHaveBeenCalledWith('ws://lk', 'tok', expect.any(Object))
      expect(wrapper.vm.phase).toBe('in-call')
    })

    it('waits for a request that is still under way', async () => {
      let resolve
      const apollo = {
        mutate: jest.fn().mockReturnValue(
          new Promise((r) => {
            resolve = r
          }),
        ),
      }
      const { wrapper } = factory({ show: true, groupId: 'g1', groupSlug: 'yoga', apollo })
      const joining = wrapper.vm.connect()
      await flushPromises()
      resolve({ data: { joinGroupVideoCall: payload } })
      await joining
      expect(tokenRequests(apollo)).toBe(1)
      expect(wrapper.vm.phase).toBe('in-call')
    })

    it('asks again once the token is too old to vouch for the open-call right', async () => {
      const apollo = apolloResolving()
      const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000)
      try {
        const { wrapper } = factory({ show: true, groupId: 'g1', groupSlug: 'yoga', apollo })
        await flushPromises()
        now.mockReturnValue(1_000_000 + 60_000)
        await wrapper.vm.connect()
        expect(tokenRequests(apollo)).toBe(2)
      } finally {
        now.mockRestore()
      }
    })

    it('lets the join report the error instead of the background request', async () => {
      const apollo = {
        mutate: jest
          .fn()
          .mockRejectedValueOnce(new Error('prefetch failed'))
          .mockRejectedValueOnce(new Error('join failed')),
      }
      const { wrapper } = factory({ show: true, groupId: 'g1', groupSlug: 'yoga', apollo })
      await flushPromises()
      await wrapper.vm.connect()
      expect(tokenRequests(apollo)).toBe(2)
      expect(wrapper.vm.error).toBe('join failed')
    })

    it('uses a token only once, so a retry asks for a fresh one', async () => {
      const apollo = apolloResolving()
      const { wrapper } = factory({ show: true, groupId: 'g1', groupSlug: 'yoga', apollo })
      await flushPromises()
      await wrapper.vm.connect()
      await wrapper.vm.retryConnect()
      expect(tokenRequests(apollo)).toBe(2)
    })

    it('never hands out a token fetched for another group', async () => {
      const apollo = apolloResolving()
      const { wrapper } = factory({ show: true, groupId: 'g1', groupSlug: 'yoga', apollo })
      await flushPromises()
      await wrapper.vm.takeJoinPayload('g2')
      expect(tokenRequests(apollo)).toBe(2)
      expect(apollo.mutate.mock.calls[1][0].variables).toEqual({ groupId: 'g2' })
    })

    it('does not ask without a group', async () => {
      const apollo = apolloResolving()
      factory({ show: true, groupId: null, apollo })
      await flushPromises()
      expect(apollo.mutate).not.toHaveBeenCalled()
    })

    it('forgets the token when the call is closed', async () => {
      const apollo = apolloResolving()
      const { wrapper } = factory({ show: true, groupId: 'g1', groupSlug: 'yoga', apollo })
      await flushPromises()
      await wrapper.vm.cleanup()
      expect(wrapper.vm.prefetched).toBeNull()
    })
  })

  describe('tiles the viewer hides, enlarges or shrinks', () => {
    const remoteParticipant = (identity, pubs = []) => ({
      identity,
      name: identity,
      connectionQuality: 'excellent',
      isCameraEnabled: true,
      isScreenShareEnabled: true,
      audioTrackPublications: new Map(),
      videoTrackPublications: new Map(pubs.map((pub, i) => [`${identity}-${i}`, pub])),
    })
    // isDesired mirrors LiveKit: true until setSubscribed(false), then whatever was asked.
    const videoPub = (source) => {
      const pub = { source, track: { sid: source }, isDesired: true }
      pub.setSubscribed = jest.fn((subscribed) => {
        pub.isDesired = subscribed
      })
      return pub
    }

    const connected = async (state = {}) => {
      const built = factory({ show: true, groupId: 'g1', groupSlug: 'yoga', ...state })
      built.wrapper.vm.$apollo = {
        mutate: jest
          .fn()
          .mockResolvedValue({ data: { joinGroupVideoCall: { url: 'ws://lk', token: 'tok' } } }),
      }
      await built.wrapper.vm.connect()
      const room = built.wrapper.vm.room
      const camera = videoPub('camera')
      const screen = videoPub('screen_share')
      const bob = remoteParticipant('bob', [camera, screen])
      room.remoteParticipants.set('bob', bob)
      built.wrapper.vm.refreshTiles()
      const tile = (key) => built.wrapper.vm.tiles.find((t) => t.key === key)
      return { ...built, room, bob, camera, screen, tile }
    }

    it("hides somebody's camera for the viewer alone, and no longer receives it", async () => {
      const { wrapper, camera, screen, tile } = await connected()
      wrapper.vm.toggleTileVideo(tile('bob/main'))

      expect(camera.setSubscribed).toHaveBeenCalledWith(false)
      expect(screen.setSubscribed).not.toHaveBeenCalled()
      expect(tile('bob/main').videoTrack).toBe(null)
      expect(wrapper.vm.hiddenVideos).toEqual({ 'bob/main': true })

      wrapper.vm.toggleTileVideo(tile('bob/main'))
      expect(camera.setSubscribed).toHaveBeenLastCalledWith(true)
      expect(wrapper.vm.hiddenVideos).toEqual({})
    })

    it('keeps a hidden camera hidden when sound only goes off again', async () => {
      const { wrapper, camera, tile } = await connected()
      wrapper.vm.toggleTileVideo(tile('bob/main'))
      wrapper.vm.setAudioOnly(true)
      wrapper.vm.setAudioOnly(false)

      expect(camera.isDesired).toBe(false)
    })

    it('hides a screen share, keeps its tile without a picture, and forgets it once it ends', async () => {
      const { wrapper, bob, screen, tile } = await connected()
      wrapper.vm.toggleTileVideo(tile('bob/screen'))
      expect(screen.setSubscribed).toHaveBeenCalledWith(false)

      // LiveKit drops the track of a publication unsubscribed: the tile stays, to show it again.
      screen.track = null
      wrapper.vm.refreshTiles()
      expect(tile('bob/screen').videoTrack).toBe(null)

      bob.isScreenShareEnabled = false
      wrapper.vm.refreshTiles()
      expect(tile('bob/screen')).toBeUndefined()
      expect(wrapper.vm.hiddenVideos).toEqual({})
    })

    // A reconnect may take somebody out of the call for a moment: back with their share, it is
    // still hidden.
    it('keeps a screen share hidden while its sharer is away for a moment', async () => {
      const { wrapper, room, bob, tile } = await connected()
      wrapper.vm.toggleTileVideo(tile('bob/screen'))
      room.remoteParticipants.delete('bob')
      wrapper.vm.refreshTiles()
      expect(wrapper.vm.hiddenVideos).toEqual({ 'bob/screen': true })

      room.remoteParticipants.set('bob', bob)
      wrapper.vm.refreshTiles()
      expect(tile('bob/screen').videoTrack).toBe(null)
    })

    // Between asking for it again and receiving it, the share has no track: its tile would go,
    // and a spotlight on it with it.
    it('keeps a screen share shown again hidden until its picture is there', async () => {
      const { wrapper, room, bob, screen, tile } = await connected({ minimized: false })
      wrapper.vm.toggleTileVideo(tile('bob/screen'))
      screen.track = null
      wrapper.vm.refreshTiles()
      wrapper.vm.spotlightKey = 'bob/screen'

      wrapper.vm.toggleTileVideo(tile('bob/screen'))
      expect(screen.setSubscribed).toHaveBeenLastCalledWith(true)
      expect(tile('bob/screen')).toBeDefined()
      expect(tile('bob/screen').videoTrack).toBe(null)
      expect(wrapper.vm.hiddenVideos).toEqual({ 'bob/screen': 'showing' })
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.spotlightKey).toBe('bob/screen')

      // Received: shown, and no longer hidden.
      screen.track = { sid: 'screen_share' }
      room.handlers.TrackSubscribed(screen.track, screen, bob)
      expect(tile('bob/screen').videoTrack).toBe(screen.track)
      expect(wrapper.vm.hiddenVideos).toEqual({})

      // Asked for again while still on its way — the button still says "show": it stays so.
      wrapper.vm.toggleTileVideo(tile('bob/screen'))
      screen.track = null
      wrapper.vm.refreshTiles()
      wrapper.vm.toggleTileVideo(tile('bob/screen'))
      expect(wrapper.vm.hiddenVideos).toEqual({ 'bob/screen': 'showing' })
      wrapper.vm.toggleTileVideo(tile('bob/screen'))
      expect(wrapper.vm.hiddenVideos).toEqual({ 'bob/screen': 'showing' })
      expect(screen.setSubscribed).toHaveBeenLastCalledWith(true)
    })

    // LiveKit holds the track of a publication unsubscribed until the server confirms: shown again
    // before that, the share shows what still comes, and its tile stays when it is taken away.
    it('keeps a screen share shown again before its unsubscribe was through', async () => {
      const { wrapper, room, bob, screen, tile } = await connected({ minimized: false })
      const held = screen.track
      wrapper.vm.toggleTileVideo(tile('bob/screen'))
      wrapper.vm.toggleTileVideo(tile('bob/screen'))
      expect(wrapper.vm.hiddenVideos).toEqual({ 'bob/screen': 'showing' })
      expect(tile('bob/screen').videoTrack).toBe(held)
      expect(wrapper.vm.tileVideoHidden(tile('bob/screen'))).toBe(false)
      wrapper.vm.spotlightKey = 'bob/screen'

      // The unsubscribe comes through after all: the tile stays, hidden, until the picture is back.
      screen.track = null
      wrapper.vm.refreshTiles()
      await wrapper.vm.$nextTick()
      expect(tile('bob/screen')).toBeDefined()
      expect(wrapper.vm.tileVideoHidden(tile('bob/screen'))).toBe(true)
      expect(wrapper.vm.spotlightKey).toBe('bob/screen')
      expect(wrapper.vm.hiddenVideos).toEqual({ 'bob/screen': 'showing' })

      screen.track = { sid: 'fresh' }
      room.handlers.TrackSubscribed(screen.track, screen, bob)
      expect(wrapper.vm.hiddenVideos).toEqual({})
      expect(tile('bob/screen').videoTrack).toBe(screen.track)
    })

    it('hides again a screen share shown again whose picture still comes', async () => {
      const { wrapper, screen, tile } = await connected()
      wrapper.vm.toggleTileVideo(tile('bob/screen'))
      wrapper.vm.toggleTileVideo(tile('bob/screen'))
      wrapper.vm.toggleTileVideo(tile('bob/screen'))

      expect(wrapper.vm.hiddenVideos).toEqual({ 'bob/screen': true })
      expect(screen.setSubscribed).toHaveBeenLastCalledWith(false)
    })

    // LiveKit tells of a participant before it fills in what they publish.
    it('keeps a screen share hidden when its sharer is told of before what they publish', async () => {
      const { wrapper, room, bob, tile } = await connected()
      wrapper.vm.toggleTileVideo(tile('bob/screen'))
      room.remoteParticipants.delete('bob')
      wrapper.vm.refreshTiles()

      bob.isScreenShareEnabled = false
      room.remoteParticipants.set('bob', bob)
      room.handlers.ParticipantConnected(bob)
      bob.isScreenShareEnabled = true
      await wrapper.vm.$nextTick()

      expect(wrapper.vm.hiddenVideos).toEqual({ 'bob/screen': true })
      expect(tile('bob/screen').videoTrack).toBe(null)
    })

    it('forgets a hidden screen share whose sharer is back without it', async () => {
      const { wrapper, room, bob, tile } = await connected()
      wrapper.vm.toggleTileVideo(tile('bob/screen'))
      room.remoteParticipants.delete('bob')
      wrapper.vm.refreshTiles()

      bob.isScreenShareEnabled = false
      room.remoteParticipants.set('bob', bob)
      room.handlers.ParticipantConnected(bob)
      await wrapper.vm.$nextTick()

      expect(wrapper.vm.hiddenVideos).toEqual({})
    })

    it('unsubscribes again what is published or subscribed after the tile was hidden', async () => {
      const { wrapper, room, camera, tile } = await connected()
      wrapper.vm.toggleTileVideo(tile('bob/main'))
      // Published anew, and auto-subscribed.
      camera.isDesired = true
      room.handlers.TrackPublished()
      expect(camera.isDesired).toBe(false)

      camera.isDesired = true
      room.handlers.TrackSubscribed({}, camera)
      expect(camera.isDesired).toBe(false)
    })

    it('starts every call with everything shown', async () => {
      const { wrapper, tile } = await connected()
      wrapper.vm.toggleTileVideo(tile('bob/main'))
      await wrapper.vm.connect()

      expect(wrapper.vm.hiddenVideos).toEqual({})
    })

    it('hands the tile what is hidden and which steps it has', async () => {
      const { wrapper, tile } = await connected()
      wrapper.vm.toggleTileVideo(tile('bob/main'))
      wrapper.vm.phase = 'in-call'
      await wrapper.vm.$nextTick()
      const bobTile = wrapper
        .findAllComponents({ name: 'VideoTile' })
        .wrappers.find((t) => t.props('tile').key === 'bob/main')

      expect(bobTile.props('videoHidden')).toBe(true)
      expect(bobTile.props('controls')).toBe(true)
      expect(bobTile.props('canEnlarge')).toBe(true)

      bobTile.vm.$emit('toggle-video', bobTile.props('tile'))
      expect(wrapper.vm.hiddenVideos).toEqual({})
    })

    describe('one step larger or smaller', () => {
      it('goes from the grid onto the stage and back, and from the grid into the parked window', async () => {
        const { wrapper, tile } = await connected({ minimized: false })
        wrapper.vm.phase = 'in-call'
        const bob = tile('bob/main')

        expect(wrapper.vm.canEnlargeTile(bob)).toBe(true)
        expect(wrapper.vm.canShrinkTile(bob)).toBe(true)
        wrapper.vm.enlargeTile(bob)
        expect(wrapper.vm.spotlightKey).toBe('bob/main')
        expect(wrapper.vm.canEnlargeTile(bob)).toBe(false)

        // A small tile beside the spotlighted one has no step of its own to go down.
        expect(wrapper.vm.canShrinkTile(tile('bob/screen'))).toBe(false)

        wrapper.vm.shrinkTile(bob)
        expect(wrapper.vm.spotlightKey).toBe(null)
        expect(wrapper.vm.minimized).toBe(false)

        wrapper.vm.shrinkTile(bob)
        expect(wrapper.vm.minimized).toBe(true)
        expect(wrapper.vm.canShrinkTile(bob)).toBe(false)
      })

      it('shows the tile made smaller in the parked window, until the call comes back up', async () => {
        const { wrapper, tile } = await connected({ minimized: false })
        wrapper.vm.phase = 'in-call'
        // Without a choice the parked window would show the screen share.
        expect(wrapper.vm.primaryTile.key).toBe('bob/screen')

        wrapper.vm.shrinkTile(tile('bob/main'))
        expect(wrapper.vm.minimized).toBe(true)
        expect(wrapper.vm.primaryTile.key).toBe('bob/main')

        await wrapper.vm.$nextTick()
        wrapper.vm.toggleMinimize()
        await wrapper.vm.$nextTick()
        expect(wrapper.vm.parkedKey).toBe(null)
        expect(wrapper.vm.primaryTile.key).toBe('bob/screen')
      })

      it('falls back to what the parked window shows anyway once that tile is gone', async () => {
        const { wrapper, tile } = await connected({ minimized: false })
        wrapper.vm.phase = 'in-call'
        wrapper.vm.shrinkTile(tile('bob/main'))
        wrapper.vm.tiles = wrapper.vm.tiles.filter((t) => t.key !== 'bob/main')
        expect(wrapper.vm.primaryTile.key).toBe('bob/screen')
      })

      // The parked window's header, which comes with the mouse, lies over a tile's controls and
      // brings the call up itself.
      it('gives the tiles of the parked window no controls', async () => {
        const { wrapper, tile } = await connected({ minimized: true })
        wrapper.vm.phase = 'in-call'
        await wrapper.vm.$nextTick()
        expect(wrapper.vm.canEnlargeTile(tile('bob/main'))).toBe(false)
        expect(wrapper.vm.canShrinkTile(tile('bob/main'))).toBe(false)
        const tiles = wrapper.findAllComponents({ name: 'VideoTile' }).wrappers
        expect(tiles.length).toBeGreaterThan(0)
        tiles.forEach((t) => expect(t.props('controls')).toBe(false))
      })

      it('forgets the tile chosen for the parked window once it is gone, but not on a reconnect', async () => {
        const { wrapper, tile } = await connected({ minimized: false })
        wrapper.vm.phase = 'in-call'
        wrapper.vm.shrinkTile(tile('bob/main'))
        const all = wrapper.vm.tiles

        wrapper.vm.reconnecting = true
        wrapper.vm.tiles = all.filter((t) => t.key !== 'bob/main')
        await wrapper.vm.$nextTick()
        expect(wrapper.vm.parkedKey).toBe('bob/main')

        wrapper.vm.reconnecting = false
        wrapper.vm.tiles = all.filter((t) => t.key !== 'bob/main')
        await wrapper.vm.$nextTick()
        expect(wrapper.vm.parkedKey).toBe(null)
      })

      // Beside the open chat on a phone the stage shows only the one speaking: the chat goes.
      it('closes the chat on a phone, where the stage beside it shows one tile only', () => {
        const call = {
          minimized: false,
          mobileChatOpen: true,
          spotlightKey: null,
          closeInCallChat: jest.fn(),
          toggleMinimize: jest.fn(),
        }
        VideoCall.methods.enlargeTile.call(call, { key: 'bob/main' })

        expect(call.closeInCallChat).toHaveBeenCalled()
        expect(call.toggleMinimize).not.toHaveBeenCalled()
        expect(call.spotlightKey).toBe('bob/main')

        call.mobileChatOpen = false
        call.closeInCallChat.mockClear()
        VideoCall.methods.enlargeTile.call(call, { key: 'anna/main' })
        expect(call.closeInCallChat).not.toHaveBeenCalled()
      })

      // Beside the open chat even the spotlighted tile is small: larger closes the chat.
      it('offers larger to the spotlighted tile beside the open chat on a phone', () => {
        const can = (state) =>
          VideoCall.methods.canEnlargeTile.call(
            { phase: 'in-call', minimized: false, spotlightKey: 'bob/main', ...state },
            { key: 'bob/main' },
          )
        expect(can({ mobileChatOpen: false })).toBe(false)
        expect(can({ mobileChatOpen: true })).toBe(true)
        expect(can({ mobileChatOpen: true, minimized: true })).toBe(false)
      })

      it('offers no smaller to the spotlighted tile beside the open chat on a phone', () => {
        const can = (state, key = 'bob/main') =>
          VideoCall.methods.canShrinkTile.call(
            { phase: 'in-call', minimized: false, spotlightKey: 'bob/main', ...state },
            { key },
          )
        expect(can({ mobileChatOpen: false })).toBe(true)
        expect(can({ mobileChatOpen: true })).toBe(false)
        expect(can({ mobileChatOpen: true, spotlightKey: null })).toBe(true)
      })

      it('offers no step outside a call', async () => {
        const { wrapper, tile } = await connected()
        wrapper.vm.phase = 'connecting'
        expect(wrapper.vm.canEnlargeTile(tile('bob/main'))).toBe(false)
        expect(wrapper.vm.canShrinkTile(tile('bob/main'))).toBe(false)
      })
    })

    describe('the names of who speaks, over the buttons of a tile', () => {
      const rect = (left, top, width, height) => ({
        left,
        top,
        right: left + width,
        bottom: top + height,
        height,
      })
      // Names centred at the top of a stage 1000px wide; tiles in two columns, buttons 26px high.
      const names = { getBoundingClientRect: () => rect(400, 8, 200, 24) }
      const tileWithButtonsAt = (left, top) => ({
        isConnected: true,
        querySelector: () => ({ getBoundingClientRect: () => rect(left, top, 60, 26) }),
      })
      const leftTop = tileWithButtonsAt(430, 4)
      const rightTop = tileWithButtonsAt(935, 4)
      const leftBelow = tileWithButtonsAt(430, 504)
      const call = (state = {}) => ({
        $refs: { speakersEl: names },
        pointerTileEl: null,
        focusTileEl: null,
        speakersBelowControls: false,
        pointsWithMouse: VideoCall.methods.pointsWithMouse,
        ...state,
      })
      const place = (state) => {
        const vm = call(state)
        VideoCall.methods.updateSpeakersPlace.call(vm)
        return vm.speakersBelowControls
      }
      let matchMedia
      beforeEach(() => {
        matchMedia = window.matchMedia
        window.matchMedia = jest.fn(() => ({ matches: true }))
      })
      afterEach(() => {
        window.matchMedia = matchMedia
      })

      it('move down where they lie on the buttons of the tile pointed at or focused', () => {
        expect(place({ pointerTileEl: leftTop })).toBe(true)
        expect(place({ focusTileEl: leftTop })).toBe(true)
      })

      it('stay where the buttons are elsewhere: beside them, or in a row further down', () => {
        expect(place({ pointerTileEl: rightTop })).toBe(false)
        expect(place({ pointerTileEl: leftBelow })).toBe(false)
        expect(place({})).toBe(false)
        expect(place({ pointerTileEl: { ...leftTop, isConnected: false } })).toBe(false)
        expect(place({ $refs: {}, pointerTileEl: leftTop })).toBe(false)
      })

      // On a touch screen the three dots are there all the time, on every tile.
      it('move down on a touch screen where they lie on the three dots of any tile', () => {
        window.matchMedia = jest.fn(() => ({ matches: false }))
        const stage = (...tiles) => ({ querySelectorAll: () => tiles })
        expect(place({ $refs: { speakersEl: names, stageEl: stage(rightTop, leftTop) } })).toBe(
          true,
        )
        expect(place({ $refs: { speakersEl: names, stageEl: stage(rightTop, leftBelow) } })).toBe(
          false,
        )
        // Not the tile last tapped: a touch screen keeps it as hovered.
        expect(place({ pointerTileEl: leftTop })).toBe(false)
      })

      it('follow the mouse from tile to tile and off the videos', () => {
        const vm = call({ updateSpeakersPlace: jest.fn() })
        const target = { closest: () => leftTop }
        VideoCall.methods.onStagePointer.call(vm, { target })
        expect(vm.pointerTileEl).toBe(leftTop)
        // Still on the same tile: nothing to measure again.
        VideoCall.methods.onStagePointer.call(vm, { target })
        expect(vm.updateSpeakersPlace).toHaveBeenCalledTimes(1)
        VideoCall.methods.onStagePointer.call(vm, null)
        expect(vm.pointerTileEl).toBe(null)
        expect(vm.updateSpeakersPlace).toHaveBeenCalledTimes(2)
      })

      it('follow the focus to where it goes next', () => {
        const vm = call({ updateSpeakersPlace: jest.fn() })
        VideoCall.methods.onStageFocus.call(vm, {
          type: 'focusin',
          target: { closest: () => leftTop },
        })
        expect(vm.focusTileEl).toBe(leftTop)
        VideoCall.methods.onStageFocus.call(vm, { type: 'focusout', relatedTarget: null })
        expect(vm.focusTileEl).toBe(null)
      })

      // A tile may move under a mouse that stays where it is: larger, smaller, the window resized.
      it('measure again after every render, with a mouse too', async () => {
        const { wrapper } = await connected()
        const update = jest.spyOn(wrapper.vm, 'updateSpeakersPlace')
        wrapper.vm.spotlightKey = 'bob/main'
        await wrapper.vm.$nextTick()
        expect(window.matchMedia().matches).toBe(true)
        expect(update).toHaveBeenCalled()
      })

      it('measure again when other names make the row wider or narrower', async () => {
        const { wrapper } = await connected()
        const update = jest.spyOn(wrapper.vm, 'updateSpeakersPlace')
        wrapper.vm.activeSpeakerIds = ['bob']
        await wrapper.vm.$nextTick()
        await wrapper.vm.$nextTick()
        expect(update).toHaveBeenCalled()
      })
    })

    const { tileHoldsFocus, focusIfLost, tileGone } = VideoCall.methods
    const focusMethods = { tileHoldsFocus, focusIfLost, tileGone }

    // On a phone the parked call is the bar below the header, the tile out of sight with the rest.
    describe('a tile made smaller into the parked call, from the keyboard', () => {
      let root
      const setUp = (docked) => {
        root = document.createElement('div')
        root.innerHTML =
          '<div class="video-tile" data-tile-key="bob/main"><button class="shrink"></button></div>' +
          '<button class="video-call__dock-info"></button>'
        document.body.appendChild(root)
        const state = {
          ...focusMethods,
          $el: root,
          spotlightKey: null,
          minimized: false,
          docked: false,
          parkedKey: null,
          $nextTick: (fn) => Promise.resolve().then(fn),
        }
        state.toggleMinimize = jest.fn(() => {
          state.minimized = true
          state.docked = docked
        })
        root.querySelector('.shrink').focus()
        return state
      }
      const flush = () => new Promise((resolve) => setTimeout(resolve))
      afterEach(() => root.remove())

      it('hands the focus on to the bar on a phone', async () => {
        const state = setUp(true)
        VideoCall.methods.shrinkTile.call(state, { key: 'bob/main' })
        await flush()
        expect(state.parkedKey).toBe('bob/main')
        expect(document.activeElement).toBe(root.querySelector('.video-call__dock-info'))
      })

      it('leaves it to the tile in the corner window', async () => {
        const state = setUp(false)
        VideoCall.methods.shrinkTile.call(state, { key: 'bob/main' })
        await flush()
        expect(document.activeElement).toBe(root.querySelector('.shrink'))
      })
    })

    // A camera's picture, turned round for the viewer alone: one's own as in a mirror, and kept
    // for the next calls; somebody else's for this call. Not a screen share.
    describe('cameras the viewer mirrors', () => {
      const STORAGE_KEY = 'ocelot-video-call-devices'
      const cam = (state = {}) => ({
        key: 'bob/main',
        isLocal: false,
        isScreen: false,
        videoTrack: {},
        ...state,
      })
      const call = (state = {}) => ({
        hiddenVideos: {},
        mirroredVideos: {},
        mirrorOwn: true,
        tileVideoHidden: VideoCall.methods.tileVideoHidden,
        ...state,
      })
      beforeEach(() => localStorage.clear())

      it('is offered on a camera with a picture to see, not on a screen share', () => {
        const can = (tile, state) => VideoCall.methods.canMirrorTile.call(call(state), tile)
        expect(can(cam())).toBe(true)
        expect(can(cam({ isLocal: true, key: 'me/main' }))).toBe(true)
        expect(can(cam({ isScreen: true, key: 'bob/screen' }))).toBe(false)
        expect(can(cam({ videoTrack: null }))).toBe(false)
        expect(can(cam(), { hiddenVideos: { 'bob/main': true } })).toBe(false)
      })

      it("mirrors one's own as before joining, and keeps the choice for the next calls", () => {
        const state = call()
        const own = cam({ isLocal: true, key: 'me/main' })
        expect(VideoCall.methods.tileMirrored.call(state, own)).toBe(true)

        VideoCall.methods.toggleTileMirror.call(state, own)
        expect(VideoCall.methods.tileMirrored.call(state, own)).toBe(false)
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).mirrorOwn).toBe(false)
        expect(state.mirroredVideos).toEqual({})
      })

      it("mirrors somebody else's for the viewer, for this call", () => {
        const state = call()
        expect(VideoCall.methods.tileMirrored.call(state, cam())).toBe(false)
        VideoCall.methods.toggleTileMirror.call(state, cam())
        expect(VideoCall.methods.tileMirrored.call(state, cam())).toBe(true)
        expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
        VideoCall.methods.toggleTileMirror.call(state, cam())
        expect(VideoCall.methods.tileMirrored.call(state, cam())).toBe(false)
      })

      it('never mirrors a screen share', () => {
        const state = call({ mirroredVideos: { 'bob/screen': true } })
        const screen = cam({ isScreen: true, key: 'bob/screen' })
        expect(VideoCall.methods.tileMirrored.call(state, screen)).toBe(false)
        VideoCall.methods.toggleTileMirror.call(state, screen)
        expect(state.mirroredVideos).toEqual({ 'bob/screen': true })
      })

      it('reaches the call from the tile, and starts each call unmirrored for the others', async () => {
        const { wrapper, tile } = await connected()
        wrapper.vm.phase = 'in-call'
        await wrapper.vm.$nextTick()
        const bobTile = wrapper
          .findAllComponents({ name: 'VideoTile' })
          .wrappers.find((t) => t.props('tile').key === 'bob/main')
        bobTile.vm.$emit('toggle-mirror', tile('bob/main'))
        expect(wrapper.vm.mirroredVideos).toEqual({ 'bob/main': true })

        await wrapper.vm.connect()
        expect(wrapper.vm.mirroredVideos).toEqual({})
      })
    })

    describe("one's own camera or screen share, switched off from its tile", () => {
      const call = (state = {}) => ({
        ...focusMethods,
        phase: 'in-call',
        cameraEnabled: true,
        screenShareEnabled: true,
        switchOff: jest.fn(),
        ...state,
      })
      const own = { key: 'me/main', isLocal: true, isScreen: false }
      const ownScreen = { key: 'me/screen', isLocal: true, isScreen: true }

      it("is offered on one's own tiles only, while the camera is on or the screen shared", () => {
        const can = (state, tile) => VideoCall.methods.canSwitchOffTile.call(call(state), tile)
        expect(can({}, own)).toBe(true)
        expect(can({}, ownScreen)).toBe(true)
        expect(can({}, { key: 'bob/main', isLocal: false, isScreen: false })).toBe(false)
        expect(can({ cameraEnabled: false }, own)).toBe(false)
        expect(can({ screenShareEnabled: false }, ownScreen)).toBe(false)
        expect(can({ phase: 'connecting' }, own)).toBe(false)
      })

      it('switches off as the control bar does', () => {
        const state = call()
        VideoCall.methods.switchOffTile.call(state, own)
        VideoCall.methods.switchOffTile.call(state, ownScreen)
        expect(state.switchOff.mock.calls).toEqual([['camera'], ['screen']])
      })

      // The shared screen goes with its tile, and with it the focus.
      describe('hands the focus on to the button that shares the screen', () => {
        let root
        const setUp = () => {
          root = document.createElement('div')
          root.innerHTML =
            '<div data-tile-key="me/screen"><button class="stop"></button></div>' +
            '<button class="video-call__control--screen"></button><input class="elsewhere" />' +
            '<button class="video-call__show-bars-button"></button>'
          document.body.appendChild(root)
          return call({
            $el: root,
            $nextTick: () => Promise.resolve(),
            switchOff: jest.fn(async () => root.querySelector('[data-tile-key]').remove()),
          })
        }
        afterEach(() => root.remove())

        it('when the tile held it', async () => {
          const state = setUp()
          root.querySelector('.stop').focus()
          await VideoCall.methods.switchOffTile.call(state, ownScreen)
          expect(state.switchOff).toHaveBeenCalledWith('screen')
          expect(document.activeElement).toBe(root.querySelector('.video-call__control--screen'))
        })

        // With the bars folded away the screen's button is out of sight.
        it('or to the one that brings the bars back, when they are folded away', async () => {
          const state = setUp()
          Object.assign(state, { barsManual: true, barsCollapsed: true })
          root.querySelector('.stop').focus()
          await VideoCall.methods.switchOffTile.call(state, ownScreen)
          expect(document.activeElement).toBe(root.querySelector('.video-call__show-bars-button'))
        })

        // Another tile's menu, opened meanwhile, keeps its focus; a closed one does not.
        const meanwhileInMenu = async (open) => {
          const state = setUp()
          const menu = document.createElement('div')
          menu.className = open
            ? 'os-popover__content os-popover__content--open'
            : 'os-popover__content'
          menu.innerHTML =
            '<div class="video-tile__menu-popover"><button class="entry"></button></div>'
          root.appendChild(menu)
          root.querySelector('.stop').focus()
          state.switchOff.mockImplementation(async () => {
            menu.querySelector('.entry').focus()
            root.querySelector('[data-tile-key]').remove()
          })
          await VideoCall.methods.switchOffTile.call(state, ownScreen)
          return menu.querySelector('.entry')
        }

        it("not from another tile's menu that is open", async () => {
          const entry = await meanwhileInMenu(true)
          expect(document.activeElement).toBe(entry)
        })

        it('but from a menu that is closed', async () => {
          await meanwhileInMenu(false)
          expect(document.activeElement).toBe(root.querySelector('.video-call__control--screen'))
        })

        it('not when it went on elsewhere meanwhile', async () => {
          const state = setUp()
          root.querySelector('.stop').focus()
          state.switchOff.mockImplementation(async () => {
            root.querySelector('.elsewhere').focus()
            root.querySelector('[data-tile-key]').remove()
          })
          await VideoCall.methods.switchOffTile.call(state, ownScreen)
          expect(document.activeElement).toBe(root.querySelector('.elsewhere'))
        })

        it('not when the tile did not hold it', async () => {
          const state = setUp()
          root.querySelector('.elsewhere').focus()
          root.querySelector('.elsewhere').blur()
          await VideoCall.methods.switchOffTile.call(state, ownScreen)
          expect(document.activeElement).toBe(document.body)
        })
      })

      it('reaches the call from the tile', async () => {
        const { wrapper } = await connected()
        wrapper.vm.phase = 'in-call'
        await wrapper.vm.$nextTick()
        const switchOff = jest.spyOn(wrapper.vm, 'switchOff').mockImplementation(() => {})
        const ownTile = wrapper
          .findAllComponents({ name: 'VideoTile' })
          .wrappers.find((t) => t.props('tile').isLocal)
        ownTile.vm.$emit('switch-off', ownTile.props('tile'))
        expect(switchOff).toHaveBeenCalledWith('camera')
      })
    })
  })

  describe('connection quality', () => {
    const remoteParticipant = (identity, pubs = []) => ({
      identity,
      name: identity,
      connectionQuality: 'excellent',
      isCameraEnabled: true,
      audioTrackPublications: new Map(),
      videoTrackPublications: new Map(pubs.map((pub, i) => [`${identity}-${i}`, pub])),
    })
    // isDesired mirrors LiveKit: true until setSubscribed(false), then whatever was asked.
    const videoPub = (source) => {
      const pub = { source, track: { sid: source }, isDesired: true }
      pub.setSubscribed = jest.fn((subscribed) => {
        pub.isDesired = subscribed
      })
      return pub
    }

    const connected = async () => {
      const built = factory({ show: true, groupId: 'g1', groupSlug: 'yoga' })
      built.wrapper.vm.$apollo = {
        mutate: jest
          .fn()
          .mockResolvedValue({ data: { joinGroupVideoCall: { url: 'ws://lk', token: 'tok' } } }),
      }
      await built.wrapper.vm.connect()
      const room = built.wrapper.vm.room
      const camera = videoPub('camera')
      const screen = videoPub('screen_share')
      room.remoteParticipants.set('bob', remoteParticipant('bob', [camera, screen]))
      return { ...built, room, camera, screen }
    }

    afterEach(() => {
      jest.useRealTimers()
    })

    it("puts every participant's rating on their tile", async () => {
      const { wrapper, room } = await connected()
      room.remoteParticipants.get('bob').connectionQuality = 'poor'
      room.handlers.ConnectionQualityChanged('poor', room.remoteParticipants.get('bob'))
      const bob = wrapper.vm.tiles.find((t) => t.identity === 'bob' && !t.isScreen)
      expect(bob.connectionQuality).toBe('poor')
      // The local participant of the mock carries no rating yet.
      expect(wrapper.vm.tiles.find((t) => t.isLocal).connectionQuality).toBe('unknown')
      // Someone else's weak line is no reason to drop our videos.
      expect(wrapper.vm.qualityTimer).toBeNull()
    })

    it('pauses the cameras once our own connection stays weak', async () => {
      jest.useFakeTimers()
      const { wrapper, room, camera, screen } = await connected()
      room.handlers.ConnectionQualityChanged('poor', room.localParticipant)
      jest.advanceTimersByTime(4_999)
      expect(wrapper.vm.audioOnly).toBe(false)
      jest.advanceTimersByTime(1)
      expect(wrapper.vm.audioOnly).toBe(true)
      expect(camera.setSubscribed).toHaveBeenCalledWith(false)
      // Screen shares are what the call is about — they keep running.
      expect(screen.setSubscribed).not.toHaveBeenCalled()
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[data-test="video-call-audio-only"]').exists()).toBe(true)
    })

    it('marks a camera it does not receive as hidden, for the weak line or by choice', async () => {
      const { wrapper, camera } = await connected()
      const bob = () => wrapper.vm.tiles.find((t) => t.identity === 'bob' && !t.isScreen)
      wrapper.vm.refreshTiles()
      expect(bob().cameraHidden).toBe(false)
      wrapper.vm.setAudioOnly(true)
      // At once, not only when the server confirms: until then LiveKit keeps the track,
      // and no picture comes from it.
      expect(camera.track).not.toBe(null)
      expect(bob().videoTrack).toBe(null)
      expect(bob().cameraHidden).toBe(true)
      // LiveKit drops the track of a publication unsubscribed.
      camera.track = null
      wrapper.vm.refreshTiles()
      expect(bob().cameraHidden).toBe(true)
      expect(wrapper.vm.qualityLimitOf(bob())).toEqual({ reason: 'bandwidth', hidden: true })
      // Ours is never hidden from us.
      expect(wrapper.vm.tiles.find((t) => t.isLocal).cameraHidden).toBe(false)
      wrapper.vm.setAudioOnly(false)
      // Received again any moment: not ours to call hidden.
      expect(wrapper.vm.qualityLimitOf(bob())).toBe(null)
      wrapper.vm.setReceiveQuality('audio')
      expect(wrapper.vm.qualityLimitOf(bob())).toEqual({ reason: 'choice', hidden: true })
    })

    it('keeps counting while a weak line flips between poor and lost', async () => {
      jest.useFakeTimers()
      const { wrapper, room } = await connected()
      room.handlers.ConnectionQualityChanged('poor', room.localParticipant)
      jest.advanceTimersByTime(3000)
      room.handlers.ConnectionQualityChanged('lost', room.localParticipant)
      jest.advanceTimersByTime(2000)
      expect(wrapper.vm.audioOnly).toBe(true)
    })

    it('keeps counting while a recovered line flips between good and excellent', async () => {
      jest.useFakeTimers()
      const { wrapper, room } = await connected()
      room.handlers.ConnectionQualityChanged('poor', room.localParticipant)
      jest.advanceTimersByTime(5000)
      room.handlers.ConnectionQualityChanged('good', room.localParticipant)
      jest.advanceTimersByTime(15000)
      room.handlers.ConnectionQualityChanged('excellent', room.localParticipant)
      jest.advanceTimersByTime(5000)
      expect(wrapper.vm.audioOnly).toBe(false)
    })

    it('ignores a dip that recovers within the grace period', async () => {
      jest.useFakeTimers()
      const { wrapper, room } = await connected()
      room.handlers.ConnectionQualityChanged('lost', room.localParticipant)
      jest.advanceTimersByTime(3_000)
      room.handlers.ConnectionQualityChanged('good', room.localParticipant)
      jest.advanceTimersByTime(10_000)
      expect(wrapper.vm.audioOnly).toBe(false)
    })

    it('brings the cameras back only after the connection has been fine for a while', async () => {
      jest.useFakeTimers()
      const { wrapper, room, camera } = await connected()
      room.handlers.ConnectionQualityChanged('poor', room.localParticipant)
      jest.advanceTimersByTime(5_000)
      room.handlers.ConnectionQualityChanged('excellent', room.localParticipant)
      jest.advanceTimersByTime(19_999)
      expect(wrapper.vm.audioOnly).toBe(true)
      jest.advanceTimersByTime(1)
      expect(wrapper.vm.audioOnly).toBe(false)
      expect(camera.setSubscribed).toHaveBeenLastCalledWith(true)
    })

    it('stays in audio-only mode while the rating is unknown', async () => {
      jest.useFakeTimers()
      const { wrapper, room } = await connected()
      room.handlers.ConnectionQualityChanged('poor', room.localParticipant)
      jest.advanceTimersByTime(5_000)
      room.handlers.ConnectionQualityChanged('unknown', room.localParticipant)
      jest.advanceTimersByTime(60_000)
      expect(wrapper.vm.audioOnly).toBe(true)
    })

    it('respects a user who wants the videos back', async () => {
      jest.useFakeTimers()
      const { wrapper, room, camera } = await connected()
      room.handlers.ConnectionQualityChanged('poor', room.localParticipant)
      jest.advanceTimersByTime(5_000)
      await wrapper.vm.$nextTick()
      // On the videos, in the stage that anchors it — not over the control bar.
      expect(wrapper.find('.video-call__stage [data-test="video-call-audio-only"]').exists()).toBe(
        true,
      )
      await wrapper.find('[data-test="video-call-show-videos"]').trigger('click')
      expect(wrapper.vm.audioOnly).toBe(false)
      expect(camera.setSubscribed).toHaveBeenLastCalledWith(true)

      room.handlers.ConnectionQualityChanged('good', room.localParticipant)
      room.handlers.ConnectionQualityChanged('poor', room.localParticipant)
      jest.advanceTimersByTime(60_000)
      expect(wrapper.vm.audioOnly).toBe(false)
    })

    it('keeps cameras that arrive during audio-only mode paused', async () => {
      const { wrapper, room, camera } = await connected()
      room.handlers.TrackPublished()
      room.handlers.TrackSubscribed()
      expect(camera.setSubscribed).not.toHaveBeenCalled()

      wrapper.setData({ audioOnly: true })
      room.handlers.TrackPublished()
      expect(camera.setSubscribed).toHaveBeenCalledTimes(1)
      expect(camera.setSubscribed).toHaveBeenLastCalledWith(false)

      // Someone else's camera arrives: only that one is unsubscribed — the
      // one already paused costs no further signalling on a weak line.
      const late = videoPub('camera')
      room.remoteParticipants.set('carol', remoteParticipant('carol', [late]))
      room.handlers.TrackSubscribed()
      expect(late.setSubscribed).toHaveBeenCalledWith(false)
      expect(camera.setSubscribed).toHaveBeenCalledTimes(1)
    })

    it('leaves cameras that were never paused alone when the videos come back', async () => {
      jest.useFakeTimers()
      const { wrapper, room, camera } = await connected()
      room.handlers.ConnectionQualityChanged('poor', room.localParticipant)
      jest.advanceTimersByTime(5000)
      // Published meanwhile but never paused — nothing to undo for it.
      const untouched = videoPub('camera')
      room.remoteParticipants.set('carol', remoteParticipant('carol', [untouched]))

      wrapper.vm.showVideos()
      expect(camera.setSubscribed).toHaveBeenLastCalledWith(true)
      expect(untouched.setSubscribed).not.toHaveBeenCalled()
    })

    it('applyVideoSubscriptions is a no-op without a room', () => {
      const { wrapper } = factory({ show: true })
      expect(() => wrapper.vm.applyVideoSubscriptions()).not.toThrow()
    })

    it('starts every call with videos on', async () => {
      jest.useFakeTimers()
      const { wrapper, room } = await connected()
      room.handlers.ConnectionQualityChanged('poor', room.localParticipant)
      wrapper.setData({ audioOnly: true, audioOnlyDismissed: true })
      await wrapper.vm.cleanup()
      expect(wrapper.vm.audioOnly).toBe(false)
      expect(wrapper.vm.audioOnlyDismissed).toBe(false)
      jest.advanceTimersByTime(60_000)
      expect(wrapper.vm.audioOnly).toBe(false)
    })
  })

  describe('video quality chosen by the user', () => {
    const STORAGE_KEY = 'ocelot-video-call-devices'
    const remoteVideo = (source) => ({
      source,
      isDesired: true,
      setVideoQuality: jest.fn(),
      setSubscribed: jest.fn(function (on) {
        this.isDesired = on
      }),
    })
    // Nothing of the quality is kept in the browser: it holds for one call only.
    const stored = () => localStorage.getItem(STORAGE_KEY)

    const connected = async (quality = {}) => {
      const built = factory({ show: true, groupId: 'g1', groupSlug: 'yoga' })
      built.wrapper.setData({
        sendQuality: quality.send || 'auto',
        receiveQuality: quality.receive || 'auto',
      })
      built.wrapper.vm.$apollo = {
        mutate: jest
          .fn()
          .mockResolvedValue({ data: { joinGroupVideoCall: { url: 'ws://lk', token: 'tok' } } }),
      }
      await built.wrapper.vm.connect()
      const room = built.wrapper.vm.room
      const camera = remoteVideo('camera')
      const screen = remoteVideo('screen_share')
      room.remoteParticipants.set('bob', {
        identity: 'bob',
        audioTrackPublications: new Map(),
        videoTrackPublications: new Map([
          ['c', camera],
          ['s', screen],
        ]),
      })
      const ownCamera = { prioritizePerformance: jest.fn().mockResolvedValue() }
      room.localParticipant.getTrackPublication.mockImplementation((source) =>
        source === 'camera' ? { track: ownCamera } : undefined,
      )
      room.localParticipant.unpublishTrack = jest.fn().mockResolvedValue()
      room.localParticipant.setCameraEnabled.mockClear()
      const constrained = () => room.localParticipant.handlers.localTrackCpuConstrained()
      return { ...built, room, camera, screen, ownCamera, constrained }
    }

    let warn
    beforeEach(() => {
      localStorage.clear()
      warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    })
    afterEach(() => {
      localStorage.clear()
      warn.mockRestore()
    })

    it('joins on a choice made before, capturing our camera as chosen', async () => {
      const { wrapper, room } = await connected({ send: 'low', receive: 'medium' })
      expect(wrapper.vm.sendQuality).toBe('low')
      expect(wrapper.vm.receiveQuality).toBe('medium')
      expect(room.opts.videoCaptureDefaults).toEqual({ resolution: { width: 320, height: 180 } })
    })

    it('starts every call on auto, whatever the one before was set to', async () => {
      const { wrapper } = await connected({ send: 'low', receive: 'audio' })
      await wrapper.vm.cleanup()
      expect(wrapper.vm.sendQuality).toBe('auto')
      expect(wrapper.vm.receiveQuality).toBe('auto')
      expect(stored()).toBe(null)
      // A choice an older version kept in the browser is not taken up either.
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ quality: { send: 'low' } }))
      const fresh = factory({ show: true, groupId: 'g1', groupSlug: 'yoga' }).wrapper
      expect(fresh.vm.sendQuality).toBe('auto')
    })

    it('captures the chosen camera so as well', async () => {
      const { wrapper } = factory({ show: true, groupId: 'g1', groupSlug: 'yoga' })
      wrapper.setData({ sendQuality: 'medium' })
      wrapper.vm.$apollo = {
        mutate: jest
          .fn()
          .mockResolvedValue({ data: { joinGroupVideoCall: { url: 'ws://lk', token: 'tok' } } }),
      }
      wrapper.setData({ cameraDeviceId: 'cam-1' })
      await wrapper.vm.connect()
      expect(wrapper.vm.room.opts.videoCaptureDefaults).toEqual({
        deviceId: 'cam-1',
        resolution: { width: 640, height: 360 },
      })
    })

    it('leaves the capture to LiveKit when nothing was chosen', async () => {
      const { wrapper, room } = await connected()
      expect(wrapper.vm.sendQuality).toBe('auto')
      expect(room.opts.videoCaptureDefaults).toEqual({})
    })

    it('hands the choices from the device settings on', async () => {
      const { wrapper } = await connected()
      const setSend = jest.spyOn(wrapper.vm, 'setSendQuality').mockResolvedValue()
      const setReceive = jest.spyOn(wrapper.vm, 'setReceiveQuality').mockImplementation(() => {})
      await wrapper.find('[data-test="video-call-device-settings-toggle"]').trigger('click')
      const settings = wrapper.findComponent({ name: 'DeviceSettings' })
      expect(settings.props()).toMatchObject({
        sendQuality: 'auto',
        receiveQuality: 'auto',
        cameraRenewing: false,
      })
      settings.vm.$emit('send-quality-change', 'medium')
      settings.vm.$emit('receive-quality-change', 'low')
      expect(setSend).toHaveBeenCalledWith('medium')
      expect(setReceive).toHaveBeenCalledWith('low')
      wrapper.destroy()
    })

    describe('received', () => {
      it('caps every camera, not the screen shares, and keeps nothing of it', async () => {
        const { wrapper, camera, screen } = await connected()
        wrapper.vm.setReceiveQuality('medium')
        expect(camera.setVideoQuality).toHaveBeenLastCalledWith(1)
        expect(screen.setVideoQuality).not.toHaveBeenCalled()
        expect(stored()).toBe(null)
      })

      it('lifts the cap again on auto, and caps at the top layer for high', async () => {
        const { wrapper, camera } = await connected()
        wrapper.vm.setReceiveQuality('low')
        wrapper.vm.setReceiveQuality('auto')
        expect(camera.setVideoQuality).toHaveBeenLastCalledWith(2)
        camera.setVideoQuality.mockClear()
        wrapper.vm.setReceiveQuality('high')
        expect(camera.setVideoQuality).toHaveBeenLastCalledWith(2)
      })

      it('touches no camera as long as nothing was ever capped', async () => {
        const { wrapper, room, camera } = await connected()
        wrapper.vm.setReceiveQuality('auto')
        room.handlers.TrackSubscribed({}, camera)
        expect(camera.setVideoQuality).not.toHaveBeenCalled()
      })

      it('caps a camera subscribed only later as well', async () => {
        const { room } = await connected({ receive: 'low' })
        const later = remoteVideo('camera')
        room.handlers.TrackSubscribed({}, later)
        expect(later.setVideoQuality).toHaveBeenCalledWith(0)
      })

      it('takes the cameras off for sound only, and gives them back', async () => {
        const { wrapper, camera, screen } = await connected()
        wrapper.vm.setReceiveQuality('audio')
        expect(camera.setSubscribed).toHaveBeenLastCalledWith(false)
        expect(screen.setSubscribed).not.toHaveBeenCalled()
        // The user's choice, not a weak line: no notice says otherwise.
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-test="video-call-audio-only"]').exists()).toBe(false)
        wrapper.vm.setReceiveQuality('auto')
        expect(camera.setSubscribed).toHaveBeenLastCalledWith(true)
      })

      it('lets no weak line decide about sound only once the user did', async () => {
        jest.useFakeTimers()
        try {
          const { wrapper } = await connected({ receive: 'audio' })
          wrapper.vm.onLocalConnectionQuality('poor')
          jest.advanceTimersByTime(60_000)
          expect(wrapper.vm.audioOnly).toBe(false)
        } finally {
          jest.useRealTimers()
        }
      })

      it('replaces the automatic sound only, notice and all, by the choice', async () => {
        const { wrapper, camera } = await connected()
        wrapper.vm.setAudioOnly(true)
        camera.setSubscribed.mockClear()
        wrapper.vm.setReceiveQuality('audio')
        expect(wrapper.vm.audioOnly).toBe(false)
        // Off already, so nothing to signal the server.
        expect(camera.setSubscribed).not.toHaveBeenCalled()
      })

      it('gives a line still weak its grace period once the cameras come back', async () => {
        jest.useFakeTimers()
        try {
          const { wrapper } = await connected()
          // Weak before and during sound only: LiveKit says so once, not again.
          wrapper.vm.onLocalConnectionQuality('poor')
          wrapper.vm.setReceiveQuality('audio')
          wrapper.vm.setReceiveQuality('auto')
          expect(wrapper.vm.audioOnly).toBe(false)
          jest.advanceTimersByTime(5000)
          expect(wrapper.vm.audioOnly).toBe(true)
        } finally {
          jest.useRealTimers()
        }
      })

      it('starts no grace period on a line that is fine, nor once the user declined it', async () => {
        jest.useFakeTimers()
        try {
          const { wrapper } = await connected()
          wrapper.vm.onLocalConnectionQuality('good')
          wrapper.vm.setReceiveQuality('audio')
          wrapper.vm.setReceiveQuality('auto')
          jest.advanceTimersByTime(60_000)
          expect(wrapper.vm.audioOnly).toBe(false)
          wrapper.vm.onLocalConnectionQuality('poor')
          jest.advanceTimersByTime(5000)
          wrapper.vm.showVideos()
          wrapper.vm.setReceiveQuality('audio')
          wrapper.vm.setReceiveQuality('auto')
          jest.advanceTimersByTime(60_000)
          expect(wrapper.vm.audioOnly).toBe(false)
        } finally {
          jest.useRealTimers()
        }
      })

      it('is only taken note of outside a call', async () => {
        const { wrapper } = factory({ show: false })
        wrapper.vm.setReceiveQuality('low')
        wrapper.vm.setReceiveQuality('low')
        expect(wrapper.vm.receiveQuality).toBe('low')
      })
    })

    describe('sent', () => {
      it('captures our camera anew as chosen', async () => {
        const { wrapper, room, ownCamera } = await connected()
        wrapper.setData({ cameraEnabled: true, cameraDeviceId: 'cam-1' })
        await wrapper.vm.setSendQuality('medium')
        expect(room.options.videoCaptureDefaults.resolution).toEqual({ width: 640, height: 360 })
        // A fresh track: the server learns the layers of its new size only from a publish.
        expect(room.localParticipant.unpublishTrack).toHaveBeenCalledWith(ownCamera, true)
        expect(room.localParticipant.setCameraEnabled).toHaveBeenCalledWith(true, {
          deviceId: 'cam-1',
        })
      })

      it("goes back to LiveKit's own capture on auto", async () => {
        const { wrapper, room } = await connected({ send: 'low' })
        await wrapper.vm.setSendQuality('auto')
        expect(room.options.videoCaptureDefaults).toEqual({})
      })

      it('gives a camera switched off its new capture when it is switched on', async () => {
        const { wrapper, room, ownCamera } = await connected()
        wrapper.setData({ cameraEnabled: false })
        await wrapper.vm.setSendQuality('low')
        expect(room.localParticipant.unpublishTrack).toHaveBeenCalledWith(ownCamera, true)
        expect(room.localParticipant.setCameraEnabled).not.toHaveBeenCalled()
      })

      it('has a camera switch wait for the camera being started anew', async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ cameraEnabled: true })
        let unpublished
        room.localParticipant.unpublishTrack.mockReturnValue(
          new Promise((resolve) => {
            unpublished = resolve
          }),
        )
        const renewing = wrapper.vm.setSendQuality('low')
        const switching = wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: 'cam-2' })
        await flushPromises()
        expect(room.switchActiveDevice).not.toHaveBeenCalled()
        unpublished()
        await Promise.all([renewing, switching])
        // Moved once the fresh camera is out — not before, on the one going away.
        expect(room.switchActiveDevice).toHaveBeenCalledWith('videoinput', 'cam-2')
        expect(wrapper.vm.cameraRenewal).toBe(null)
      })

      it('starts our camera anew only once a camera switch asked for before is through', async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ cameraEnabled: true })
        let switched, switchedAgain
        room.switchActiveDevice
          .mockReturnValueOnce(
            new Promise((resolve) => {
              switched = resolve
            }),
          )
          .mockReturnValueOnce(
            new Promise((resolve) => {
              switchedAgain = resolve
            }),
          )
        const switching = wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: 'cam-2' })
        // Under way with LiveKit, so not overtaken by the next pick.
        await flushPromises()
        // Queued behind the first, still waiting its turn when the renewal begins: had it
        // looked for a renewal only on its turn, each would wait for the other for good.
        const queued = wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: 'cam-3' })
        await flushPromises()
        const renewing = wrapper.vm.setSendQuality('low')
        await flushPromises()
        // Two captures of a camera still starting could lock each other out.
        expect(room.localParticipant.unpublishTrack).not.toHaveBeenCalled()
        switched(true)
        await flushPromises()
        // The second switch is under way now — the renewal waits for it as well.
        expect(room.switchActiveDevice).toHaveBeenLastCalledWith('videoinput', 'cam-3')
        expect(room.localParticipant.unpublishTrack).not.toHaveBeenCalled()
        switchedAgain(true)
        await Promise.all([switching, queued, renewing])
        expect(room.localParticipant.unpublishTrack).toHaveBeenCalledTimes(1)
        // The fresh camera starts on the latest pick.
        expect(room.localParticipant.setCameraEnabled).toHaveBeenCalledWith(true, {
          deviceId: 'cam-3',
        })
      })

      it('starts no camera anew after waiting for a switch in a call left meanwhile', async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ cameraEnabled: true })
        let switched
        room.switchActiveDevice.mockReturnValueOnce(
          new Promise((resolve) => {
            switched = resolve
          }),
        )
        const switching = wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: 'cam-2' })
        await flushPromises()
        const renewing = wrapper.vm.setSendQuality('low')
        hangUpPending(wrapper, room)
        switched(true)
        await Promise.all([switching, renewing])
        expect(room.localParticipant.unpublishTrack).not.toHaveBeenCalled()
      })

      it('keeps a camera off that is being switched off when the renewal begins', async () => {
        const { wrapper, room, ownCamera } = await connected()
        wrapper.setData({ cameraEnabled: true })
        let off
        room.localParticipant.setCameraEnabled.mockReturnValueOnce(
          new Promise((resolve) => {
            off = resolve
          }),
        )
        // LiveKit holds the switching off back — a reconnect delaying a publish, say.
        const toggling = wrapper.vm.toggleCamera()
        expect(wrapper.vm.cameraEnabled).toBe(true)
        let unpublished
        room.localParticipant.unpublishTrack.mockReturnValue(
          new Promise((resolve) => {
            unpublished = resolve
          }),
        )
        const renewing = wrapper.vm.setSendQuality('low')
        await flushPromises()
        // No "camera starting" for a camera on its way off.
        expect(wrapper.vm.devicesStarting.videoinput).toBe(0)
        unpublished()
        await renewing
        expect(room.localParticipant.unpublishTrack).toHaveBeenCalledWith(ownCamera, true)
        expect(room.localParticipant.setCameraEnabled).toHaveBeenCalledTimes(1)
        expect(room.localParticipant.setCameraEnabled).toHaveBeenCalledWith(false)
        off()
        await toggling
        expect(wrapper.vm.cameraEnabled).toBe(false)
        expect(wrapper.vm.cameraOffPending).toBe(false)
      })

      it('keeps a camera off that is switched off while the renewal is under way', async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ cameraEnabled: true })
        let unpublished
        room.localParticipant.unpublishTrack.mockReturnValue(
          new Promise((resolve) => {
            unpublished = resolve
          }),
        )
        room.localParticipant.setCameraEnabled.mockImplementation(() => new Promise(() => {}))
        const renewing = wrapper.vm.setSendQuality('low')
        await flushPromises()
        wrapper.vm.toggleCamera()
        unpublished()
        await renewing
        const switchedOn = room.localParticipant.setCameraEnabled.mock.calls.filter(([on]) => on)
        expect(switchedOn).toEqual([])
      })

      it('keeps a camera off that was switched off completely while the renewal ran', async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ cameraEnabled: true })
        let unpublished
        room.localParticipant.unpublishTrack.mockReturnValue(
          new Promise((resolve) => {
            unpublished = resolve
          }),
        )
        const renewing = wrapper.vm.setSendQuality('low')
        await flushPromises()
        // Done before the old track is gone: nothing marks it as on its way any more.
        await wrapper.vm.toggleCamera()
        expect(wrapper.vm.cameraOffPending).toBe(false)
        unpublished()
        await renewing
        const switchedOn = room.localParticipant.setCameraEnabled.mock.calls.filter(([on]) => on)
        expect(switchedOn).toEqual([])
        expect(wrapper.vm.cameraEnabled).toBe(false)
      })

      it("switches a camera on with its button on the room's capture defaults alone", async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ cameraEnabled: false })
        await wrapper.vm.setSendQuality('medium')
        await wrapper.vm.toggleCamera()
        // No options of its own, which would override the chosen capture.
        expect(room.localParticipant.setCameraEnabled).toHaveBeenLastCalledWith(true)
        expect(room.options.videoCaptureDefaults.resolution).toEqual({ width: 640, height: 360 })
      })

      it('drops a camera switch that waited for the renewal of a call left meanwhile', async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ cameraEnabled: true })
        let unpublished
        room.localParticipant.unpublishTrack.mockReturnValue(
          new Promise((resolve) => {
            unpublished = resolve
          }),
        )
        const renewing = wrapper.vm.setSendQuality('low')
        const switching = wrapper.vm.switchDevice({ kind: 'videoinput', deviceId: 'cam-2' })
        await flushPromises()
        hangUpPending(wrapper, room)
        unpublished()
        await Promise.all([renewing, switching])
        expect(room.switchActiveDevice).not.toHaveBeenCalled()
      })

      describe('as LiveKit asks the browser for it', () => {
        // LiveKit's own room merges our capture defaults into what it asks getUserMedia for,
        // the way it does for the fresh camera of renewOwnCamera().
        let mediaDevices, MediaStreamBefore
        beforeEach(() => {
          mediaDevices = Object.getOwnPropertyDescriptor(global.navigator, 'mediaDevices')
          MediaStreamBefore = global.MediaStream
        })
        afterEach(() => {
          if (mediaDevices) Object.defineProperty(global.navigator, 'mediaDevices', mediaDevices)
          else delete global.navigator.mediaDevices
          global.MediaStream = MediaStreamBefore
        })

        const askedFor = async (options) => {
          const { TextEncoder, TextDecoder } = require('util')
          Object.assign(global, { TextEncoder, TextDecoder })
          const { Room: LiveKitRoom } = jest.requireActual('livekit-client')
          const track = {
            kind: 'video',
            id: 't1',
            label: 'cam',
            enabled: true,
            readyState: 'live',
            getSettings: () => ({ deviceId: 'cam-1' }),
            getConstraints: () => ({}),
            addEventListener: jest.fn(),
            removeEventListener: jest.fn(),
            stop: jest.fn(),
          }
          const getUserMedia = jest.fn(async () => ({
            getTracks: () => [track],
            getVideoTracks: () => [track],
            getAudioTracks: () => [],
          }))
          Object.defineProperty(global.navigator, 'mediaDevices', {
            value: {
              getUserMedia,
              enumerateDevices: jest.fn(async () => []),
              addEventListener: jest.fn(),
              removeEventListener: jest.fn(),
            },
            configurable: true,
          })
          global.MediaStream = function (tracks) {
            this.getTracks = () => tracks || []
          }
          const room = new LiveKitRoom(options)
          return { room, getUserMedia }
        }

        it.each([
          ['medium', { width: 640, height: 360 }],
          ['low', { width: 320, height: 180 }],
        ])('captures %s as chosen', async (quality, size) => {
          const { wrapper, room: mocked } = await connected()
          await wrapper.vm.setSendQuality(quality)
          const { room, getUserMedia } = await askedFor(mocked.opts)
          room.options.videoCaptureDefaults = mocked.options.videoCaptureDefaults
          await room.localParticipant.createTracks({ video: { deviceId: 'cam-1' } })
          expect(getUserMedia.mock.calls[0][0].video).toMatchObject(size)
          // Switched on with its button, the camera comes with no options of its own
          // (toggleCamera): the room's defaults alone decide.
          await room.localParticipant.createTracks({ video: true })
          expect(getUserMedia.mock.calls[1][0].video).toMatchObject(size)
        })

        it('leaves the size to LiveKit on auto', async () => {
          const { wrapper, room: mocked } = await connected({ send: 'low' })
          await wrapper.vm.setSendQuality('auto')
          const { room, getUserMedia } = await askedFor(mocked.opts)
          room.options.videoCaptureDefaults = mocked.options.videoCaptureDefaults
          await room.localParticipant.createTracks({ video: { deviceId: 'cam-1' } })
          // LiveKit's own default, 720p.
          expect(getUserMedia.mock.calls[0][0].video).toMatchObject({ width: 1280, height: 720 })
        })
      })

      it('waits for a camera being started anew, and is only taken note of outside a call', async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ renewingCamera: true })
        await wrapper.vm.setSendQuality('low')
        expect(wrapper.vm.sendQuality).toBe('auto')
        expect(room.localParticipant.unpublishTrack).not.toHaveBeenCalled()
        const idle = factory({ show: false }).wrapper
        await idle.vm.setSendQuality('high')
        await idle.vm.setSendQuality('high')
        expect(idle.vm.sendQuality).toBe('high')
      })
    })

    describe('shown on the tiles', () => {
      const own = { key: 'me', isLocal: true, isScreen: false }
      const other = { key: 'bob', isLocal: false, isScreen: false, name: 'Bob' }
      const sending = (room, stats) => {
        const track = {
          prioritizePerformance: jest.fn().mockResolvedValue(),
          getSenderStats: jest.fn().mockResolvedValue(stats),
        }
        room.localParticipant.getTrackPublication.mockImplementation((source) =>
          source === 'camera' ? { track } : undefined,
        )
        return track
      }

      it('marks nothing while nothing is held back, screen shares never', async () => {
        const { wrapper } = await connected()
        expect(wrapper.vm.qualityLimitOf(own)).toBe(null)
        expect(wrapper.vm.qualityLimitOf(other)).toBe(null)
        await wrapper.vm.setSendQuality('low')
        wrapper.vm.setReceiveQuality('low')
        expect(wrapper.vm.qualityLimitOf({ ...own, isScreen: true })).toBe(null)
        expect(wrapper.vm.qualityLimitOf({ ...other, isScreen: true })).toBe(null)
      })

      it('says what our camera sends, read from WebRTC every few seconds', async () => {
        jest.useFakeTimers()
        try {
          const { wrapper, room } = await connected({ send: 'medium' })
          wrapper.setData({ cameraEnabled: true })
          const track = sending(room, [
            // A layer paused because nobody watches it: no limit.
            { frameHeight: 0, qualityLimitationReason: 'none' },
            { frameHeight: 180, framesPerSecond: 29.6, qualityLimitationReason: 'none' },
            { frameHeight: 360, framesPerSecond: 29.6, qualityLimitationReason: 'none' },
          ])
          expect(wrapper.vm.qualityLimitOf(own)).toEqual({
            reason: 'choice',
            height: null,
            fps: null,
          })
          jest.advanceTimersByTime(3000)
          await flushPromises()
          expect(track.getSenderStats).toHaveBeenCalledTimes(1)
          expect(wrapper.vm.qualityLimitOf(own)).toEqual({
            reason: 'choice',
            height: 360,
            fps: 30,
          })
        } finally {
          jest.useRealTimers()
        }
      })

      it("names what WebRTC holds it back by, before the user's own choice", async () => {
        const { wrapper, room } = await connected({ send: 'low' })
        wrapper.setData({ cameraEnabled: true })
        sending(room, [
          { frameHeight: 180, framesPerSecond: 12, qualityLimitationReason: 'bandwidth' },
        ])
        await wrapper.vm.readSenderStats()
        expect(wrapper.vm.qualityLimitOf(own)).toMatchObject({ reason: 'bandwidth', height: 180 })
        await wrapper.vm.setSendQuality('auto')
        // Held back by the line alone, with nothing chosen.
        expect(wrapper.vm.qualityLimitOf(own)).toMatchObject({ reason: 'bandwidth' })
      })

      it('takes the largest layer, whatever its place, and a frame rate not yet known as 0', async () => {
        const { wrapper, room } = await connected({ send: 'low' })
        wrapper.setData({ cameraEnabled: true })
        sending(room, [
          { frameHeight: 360, qualityLimitationReason: 'none' },
          { frameHeight: 180, framesPerSecond: 30, qualityLimitationReason: 'none' },
        ])
        await wrapper.vm.readSenderStats()
        expect(wrapper.vm.sentVideo).toEqual({ height: 360, fps: 0, limitedBy: null })
      })

      it('names the relief once it reaches our camera', async () => {
        const { wrapper, room, constrained } = await connected()
        wrapper.setData({ cameraEnabled: true })
        sending(room, [{ frameHeight: 360, framesPerSecond: 15, qualityLimitationReason: 'cpu' }])
        constrained()
        await wrapper.vm.readSenderStats()
        expect(wrapper.vm.qualityLimitOf(own)).toEqual({ reason: 'cpu', height: 360, fps: 15 })
      })

      it('knows of nothing sent while our camera is off, sends nothing, or cannot tell', async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ cameraEnabled: false })
        const track = sending(room, [{ frameHeight: 360, qualityLimitationReason: 'cpu' }])
        await wrapper.vm.readSenderStats()
        expect(track.getSenderStats).not.toHaveBeenCalled()
        expect(wrapper.vm.sentVideo).toBe(null)
        wrapper.setData({ cameraEnabled: true })
        sending(room, [{ frameHeight: 0 }])
        await wrapper.vm.readSenderStats()
        expect(wrapper.vm.sentVideo).toBe(null)
        sending(room, undefined)
        await wrapper.vm.readSenderStats()
        expect(wrapper.vm.sentVideo).toBe(null)
        room.localParticipant.getTrackPublication.mockReturnValue({ track: {} })
        await wrapper.vm.readSenderStats()
        expect(wrapper.vm.sentVideo).toBe(null)
      })

      it('takes the reason of the layer it shows, not of another one', async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ cameraEnabled: true })
        const track = sending(room, [
          { frameHeight: 180, framesPerSecond: 30, qualityLimitationReason: 'bandwidth' },
          { frameHeight: 360, framesPerSecond: 30, qualityLimitationReason: 'none' },
        ])
        await wrapper.vm.readSenderStats()
        expect(wrapper.vm.sentVideo).toEqual({ height: 360, fps: 30, limitedBy: null })
        track.getSenderStats.mockResolvedValue([
          { frameHeight: 180, framesPerSecond: 30, qualityLimitationReason: 'none' },
          { frameHeight: 360, framesPerSecond: 15, qualityLimitationReason: 'cpu' },
        ])
        await wrapper.vm.readSenderStats()
        expect(wrapper.vm.sentVideo).toEqual({ height: 360, fps: 15, limitedBy: 'cpu' })
      })

      it('keeps the object while nothing changes, so the call is not rendered anew', async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ cameraEnabled: true })
        const track = sending(room, [
          { frameHeight: 360, framesPerSecond: 30, qualityLimitationReason: 'none' },
        ])
        await wrapper.vm.readSenderStats()
        const known = wrapper.vm.sentVideo
        await wrapper.vm.readSenderStats()
        expect(wrapper.vm.sentVideo).toBe(known)
        track.getSenderStats.mockResolvedValue([
          { frameHeight: 360, framesPerSecond: 24, qualityLimitationReason: 'none' },
        ])
        await wrapper.vm.readSenderStats()
        expect(wrapper.vm.sentVideo).toEqual({ height: 360, fps: 24, limitedBy: null })
      })

      it('reads one at a time, and drops an answer about a camera renewed meanwhile', async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ cameraEnabled: true })
        const old = sending(room, [])
        let answer
        old.getSenderStats.mockReturnValue(
          new Promise((resolve) => {
            answer = resolve
          }),
        )
        const reading = wrapper.vm.readSenderStats()
        // The next tick comes while the first is still out: it waits for none, it is left out.
        await wrapper.vm.readSenderStats()
        expect(old.getSenderStats).toHaveBeenCalledTimes(1)
        const fresh = sending(room, [
          { frameHeight: 180, framesPerSecond: 30, qualityLimitationReason: 'none' },
        ])
        answer([{ frameHeight: 720, framesPerSecond: 30, qualityLimitationReason: 'none' }])
        await reading
        expect(wrapper.vm.sentVideo).toBe(null)
        await wrapper.vm.readSenderStats()
        expect(fresh.getSenderStats).toHaveBeenCalledTimes(1)
        expect(wrapper.vm.sentVideo).toEqual({ height: 180, fps: 30, limitedBy: null })
      })

      describe('while nobody watches our camera', () => {
        const paused = (room, { stats, encodings, settings }) => {
          const track = sending(room, stats)
          track.sender = { getParameters: () => ({ encodings }) }
          track.mediaStreamTrack = { getSettings: () => settings }
          return track
        }

        it('passes over a layer paused by the server, though its stats keep its last size', async () => {
          const { wrapper, room } = await connected({ send: 'low' })
          wrapper.setData({ cameraEnabled: true })
          paused(room, {
            stats: [
              { rid: 'f', frameHeight: 720, qualityLimitationReason: 'none' },
              { rid: 'h', frameHeight: 360, framesPerSecond: 24, qualityLimitationReason: 'none' },
            ],
            encodings: [
              { rid: 'h', active: true, scaleResolutionDownBy: 2 },
              { rid: 'f', active: false, scaleResolutionDownBy: 1 },
            ],
            settings: { height: 720, frameRate: 30 },
          })
          await wrapper.vm.readSenderStats()
          expect(wrapper.vm.sentVideo).toEqual({ height: 360, fps: 24, limitedBy: null })
        })

        it('says what the sender is set up to send once all its layers are paused', async () => {
          const { wrapper, room } = await connected({ send: 'low' })
          wrapper.setData({ cameraEnabled: true })
          paused(room, {
            stats: [{ rid: 'q', frameHeight: 180, qualityLimitationReason: 'none' }],
            encodings: [
              { rid: 'q', active: false, scaleResolutionDownBy: 4 },
              { rid: 'f', active: false },
              { rid: 'h', active: false, scaleResolutionDownBy: 2 },
            ],
            settings: { height: 180, frameRate: 29.97 },
          })
          await wrapper.vm.readSenderStats()
          expect(wrapper.vm.qualityLimitOf(own)).toEqual({ reason: 'choice', height: 180, fps: 30 })
        })

        it('takes the layer the relief keeps, at its frame rate, over the ones it switched off', async () => {
          const { wrapper, room, constrained } = await connected()
          wrapper.setData({ cameraEnabled: true })
          constrained()
          paused(room, {
            stats: [],
            encodings: [
              { rid: 'q', active: true, scaleResolutionDownBy: 2, maxFramerate: 15 },
              { rid: 'h', active: false, scaleResolutionDownBy: 1, maxFramerate: 0 },
            ],
            settings: { height: 720, frameRate: 30 },
          })
          await wrapper.vm.readSenderStats()
          expect(wrapper.vm.qualityLimitOf(own)).toEqual({ reason: 'cpu', height: 360, fps: 15 })
        })

        it('reads a single layer without a rid, and keeps the capture as it is without settings', async () => {
          const { wrapper, room } = await connected({ send: 'low' })
          wrapper.setData({ cameraEnabled: true })
          const track = paused(room, {
            stats: [{ rid: 'x', frameHeight: 180, framesPerSecond: 30 }],
            encodings: [{ active: false }],
            settings: { height: 180 },
          })
          await wrapper.vm.readSenderStats()
          expect(wrapper.vm.sentVideo).toEqual({ height: 180, fps: 0, limitedBy: null })
          track.sender.getParameters = () => {
            throw new Error('closed')
          }
          track.getSenderStats.mockResolvedValue([])
          await wrapper.vm.readSenderStats()
          expect(wrapper.vm.sentVideo).toEqual({ height: 180, fps: 0, limitedBy: null })
          track.sender = {}
          track.mediaStreamTrack = { getSettings: () => ({ frameRate: 30 }) }
          await wrapper.vm.readSenderStats()
          expect(wrapper.vm.sentVideo).toBe(null)
        })
      })

      it('keeps what it knew when WebRTC fails to say, and drops an answer for a call left', async () => {
        const { wrapper, room } = await connected()
        wrapper.setData({ cameraEnabled: true })
        sending(room, [{ frameHeight: 360, framesPerSecond: 30, qualityLimitationReason: 'none' }])
        await wrapper.vm.readSenderStats()
        const known = wrapper.vm.sentVideo
        const failing = sending(room, [])
        failing.getSenderStats.mockRejectedValue(new Error('closed'))
        await wrapper.vm.readSenderStats()
        expect(wrapper.vm.sentVideo).toBe(known)
        let answer
        failing.getSenderStats.mockReturnValue(
          new Promise((resolve) => {
            answer = resolve
          }),
        )
        const reading = wrapper.vm.readSenderStats()
        hangUpPending(wrapper, room)
        answer([{ frameHeight: 180, qualityLimitationReason: 'bandwidth' }])
        await reading
        expect(wrapper.vm.sentVideo).toBe(null)
        const idle = factory({ show: false }).wrapper
        await expect(idle.vm.readSenderStats()).resolves.toBeUndefined()
      })

      it('stops reading once the call is left', async () => {
        jest.useFakeTimers()
        try {
          const { wrapper, room } = await connected()
          wrapper.setData({ cameraEnabled: true })
          const track = sending(room, [{ frameHeight: 360, qualityLimitationReason: 'none' }])
          await wrapper.vm.cleanup()
          jest.advanceTimersByTime(30_000)
          expect(track.getSenderStats).not.toHaveBeenCalled()
        } finally {
          jest.useRealTimers()
        }
      })

      it('marks the videos of others as held back by the choice or the relief', async () => {
        const { wrapper, constrained } = await connected({ receive: 'medium' })
        expect(wrapper.vm.qualityLimitOf(other)).toEqual({ reason: 'choice' })
        wrapper.vm.setReceiveQuality('auto')
        expect(wrapper.vm.qualityLimitOf(other)).toBe(null)
        constrained()
        expect(wrapper.vm.qualityLimitOf(other)).toEqual({ reason: 'cpu' })
        // High is no limit: each camera is sized to its tile as ever.
        wrapper.vm.setReceiveQuality('high')
        expect(wrapper.vm.qualityLimitOf(other)).toBe(null)
      })

      it('hands each tile its limit', async () => {
        const { wrapper } = await connected({ receive: 'low' })
        wrapper.setData({ tiles: [other] })
        await wrapper.vm.$nextTick()
        const tile = wrapper.findComponent({ name: 'VideoTile' })
        expect(tile.props('qualityLimit')).toEqual({ reason: 'choice' })
      })

      it('knows of no limit before the call has a client library', () => {
        const { wrapper } = factory({ show: false })
        expect(wrapper.vm.qualityLimitOf(other)).toBe(null)
      })
    })

    describe('and the CPU relief', () => {
      it('lowers only what the user left to the call', async () => {
        const { camera, ownCamera, constrained } = await connected({ receive: 'medium' })
        camera.setVideoQuality.mockClear()
        constrained()
        // Our camera is the call's to lower; the videos received are the user's.
        expect(ownCamera.prioritizePerformance).toHaveBeenCalled()
        expect(camera.setVideoQuality).toHaveBeenLastCalledWith(1)
        const {
          camera: other,
          ownCamera: own,
          constrained: again,
        } = await connected({
          send: 'high',
        })
        again()
        expect(own.prioritizePerformance).not.toHaveBeenCalled()
        expect(other.setVideoQuality).toHaveBeenLastCalledWith(0)
      })

      it('relieves no camera of ours switched on later when the user chose how it sends', async () => {
        const { room, ownCamera, constrained } = await connected({ send: 'medium' })
        constrained()
        room.handlers.LocalTrackPublished({ source: 'camera', track: ownCamera })
        expect(ownCamera.prioritizePerformance).not.toHaveBeenCalled()
      })

      it('only offers itself when the user chose both, and lowers both when asked', async () => {
        const { wrapper, camera, ownCamera, constrained } = await connected({
          send: 'high',
          receive: 'high',
        })
        constrained()
        await wrapper.vm.$nextTick()
        expect(wrapper.vm.cpuConstrained).toBe(false)
        expect(wrapper.find('[data-test="video-call-cpu-strained"]').exists()).toBe(true)
        await wrapper.find('[data-test="video-call-lower-quality"]').trigger('click')
        expect(ownCamera.prioritizePerformance).toHaveBeenCalled()
        expect(camera.setVideoQuality).toHaveBeenLastCalledWith(0)
        // Said as it is: offered, not lowered.
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('offering'))
      })

      it('lets a new choice for one direction off the relief the user accepted', async () => {
        const { wrapper, room, camera, constrained } = await connected({
          send: 'high',
          receive: 'high',
        })
        constrained()
        wrapper.vm.onCpuStrainedAction('lower')
        expect(camera.setVideoQuality).toHaveBeenLastCalledWith(0)
        wrapper.vm.setReceiveQuality('medium')
        expect(camera.setVideoQuality).toHaveBeenLastCalledWith(1)
        // The other direction stays relieved: a fresh camera of ours gets it again.
        const fresh = { prioritizePerformance: jest.fn().mockResolvedValue() }
        room.localParticipant.getTrackPublication.mockReturnValue({ track: fresh })
        room.handlers.LocalTrackPublished({ source: 'camera', track: fresh })
        expect(fresh.prioritizePerformance).toHaveBeenCalled()
        await wrapper.vm.setSendQuality('low')
        const fresher = { prioritizePerformance: jest.fn().mockResolvedValue() }
        room.localParticipant.getTrackPublication.mockReturnValue({ track: fresher })
        room.handlers.LocalTrackPublished({ source: 'camera', track: fresher })
        expect(fresher.prioritizePerformance).not.toHaveBeenCalled()
        expect(camera.setVideoQuality).toHaveBeenLastCalledWith(1)
      })

      it('takes its notice away once both directions were chosen anew, and offers itself later', async () => {
        const { wrapper, constrained } = await connected({ send: 'high', receive: 'high' })
        constrained()
        wrapper.vm.onCpuStrainedAction('lower')
        wrapper.vm.setReceiveQuality('medium')
        expect(wrapper.vm.cpuConstrained).toBe(true)
        await wrapper.vm.setSendQuality('medium')
        expect(wrapper.vm.cpuConstrained).toBe(false)
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-test="video-call-cpu-relief"]').exists()).toBe(false)
        constrained()
        expect(wrapper.vm.cpuStrained).toBe(true)
      })

      it('gives way on the videos received once the user chooses for them', async () => {
        const { wrapper, camera, constrained } = await connected()
        constrained()
        expect(camera.setVideoQuality).toHaveBeenLastCalledWith(0)
        wrapper.vm.setReceiveQuality('high')
        expect(camera.setVideoQuality).toHaveBeenLastCalledWith(2)
      })

      it("goes back to the user's choice when it is taken back", async () => {
        const { wrapper, camera, constrained } = await connected({ receive: 'medium' })
        await wrapper.vm.restoreVideoQuality()
        constrained()
        wrapper.vm.onCpuStrainedAction('lower')
        expect(camera.setVideoQuality).toHaveBeenLastCalledWith(0)
        await wrapper.vm.restoreVideoQuality()
        expect(camera.setVideoQuality).toHaveBeenLastCalledWith(1)
      })

      it('starts no camera of ours anew on taking it back when it did not reach ours', async () => {
        const { wrapper, room, constrained } = await connected({ send: 'low' })
        constrained()
        await wrapper.vm.restoreVideoQuality()
        expect(room.localParticipant.unpublishTrack).not.toHaveBeenCalled()
      })

      it('keeps relieving a camera captured anew while the relief still reaches it', async () => {
        const { wrapper, room, ownCamera, constrained } = await connected()
        constrained()
        wrapper.setData({ cameraEnabled: true })
        await wrapper.vm.setSendQuality('auto')
        // Unchanged: nothing to do. A real change to a choice of the user's own lets it off.
        await wrapper.vm.setSendQuality('medium')
        expect(room.localParticipant.unpublishTrack).toHaveBeenCalledTimes(1)
        const fresh = { prioritizePerformance: jest.fn().mockResolvedValue() }
        room.localParticipant.getTrackPublication.mockReturnValue({ track: fresh })
        room.handlers.LocalTrackPublished({ source: 'camera', track: fresh })
        expect(fresh.prioritizePerformance).not.toHaveBeenCalled()
        await wrapper.vm.setSendQuality('auto')
        room.handlers.LocalTrackPublished({ source: 'camera', track: fresh })
        expect(fresh.prioritizePerformance).toHaveBeenCalled()
        expect(ownCamera.prioritizePerformance).toHaveBeenCalledTimes(1)
      })
    })
  })

  describe('cpu relief', () => {
    const remoteVideo = (source) => ({ source, setVideoQuality: jest.fn() })

    const connected = async () => {
      const built = factory({ show: true, groupId: 'g1', groupSlug: 'yoga' })
      built.wrapper.vm.$apollo = {
        mutate: jest
          .fn()
          .mockResolvedValue({ data: { joinGroupVideoCall: { url: 'ws://lk', token: 'tok' } } }),
      }
      await built.wrapper.vm.connect()
      const room = built.wrapper.vm.room
      const camera = remoteVideo('camera')
      const screen = remoteVideo('screen_share')
      room.remoteParticipants.set('bob', {
        identity: 'bob',
        audioTrackPublications: new Map(),
        videoTrackPublications: new Map([
          ['c', camera],
          ['s', screen],
        ]),
      })
      const ownCamera = { prioritizePerformance: jest.fn().mockResolvedValue() }
      room.localParticipant.getTrackPublication.mockImplementation((source) =>
        source === 'camera' ? { track: ownCamera } : undefined,
      )
      const constrained = () => room.localParticipant.handlers.localTrackCpuConstrained()
      return { ...built, room, camera, screen, ownCamera, constrained }
    }

    let warn
    beforeEach(() => {
      warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    })

    afterEach(() => {
      warn.mockRestore()
    })

    it('leaves the video alone as long as the CPU keeps up', async () => {
      const { wrapper, camera, ownCamera } = await connected()
      expect(wrapper.vm.cpuConstrained).toBe(false)
      expect(camera.setVideoQuality).not.toHaveBeenCalled()
      expect(ownCamera.prioritizePerformance).not.toHaveBeenCalled()
    })

    it('lets the cameras give way once the CPU holds our video back', async () => {
      const { wrapper, camera, screen, ownCamera, constrained } = await connected()
      constrained()
      expect(wrapper.vm.cpuConstrained).toBe(true)
      expect(ownCamera.prioritizePerformance).toHaveBeenCalledTimes(1)
      expect(camera.setVideoQuality).toHaveBeenCalledWith(0)
      // Screen shares stay readable.
      expect(screen.setVideoQuality).not.toHaveBeenCalled()
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('CPU constrained'))
    })

    it('acts only once per call', async () => {
      const { camera, ownCamera, constrained } = await connected()
      constrained()
      constrained()
      expect(ownCamera.prioritizePerformance).toHaveBeenCalledTimes(1)
      expect(camera.setVideoQuality).toHaveBeenCalledTimes(1)
    })

    it('lowers cameras subscribed afterwards as well, but no screen shares', async () => {
      const { room, constrained } = await connected()
      constrained()
      const later = remoteVideo('camera')
      const laterScreen = remoteVideo('screen_share')
      room.handlers.TrackSubscribed({}, later)
      room.handlers.TrackSubscribed({}, laterScreen)
      expect(later.setVideoQuality).toHaveBeenCalledWith(0)
      expect(laterScreen.setVideoQuality).not.toHaveBeenCalled()
    })

    it('does not lower what is subscribed while the CPU keeps up', async () => {
      const { room } = await connected()
      const later = remoteVideo('camera')
      room.handlers.TrackSubscribed({}, later)
      expect(later.setVideoQuality).not.toHaveBeenCalled()
    })

    it('relieves our own camera when it is switched on only later', async () => {
      const { room, ownCamera, constrained } = await connected()
      room.localParticipant.getTrackPublication.mockReturnValue(undefined)
      constrained()
      room.localParticipant.getTrackPublication.mockReturnValue({ track: ownCamera })
      room.handlers.LocalTrackPublished({ source: 'screen_share' })
      expect(ownCamera.prioritizePerformance).not.toHaveBeenCalled()
      room.handlers.LocalTrackPublished({ source: 'camera' })
      expect(ownCamera.prioritizePerformance).toHaveBeenCalledTimes(1)
    })

    it('does not relieve a camera switched on while the CPU keeps up', async () => {
      const { room, ownCamera } = await connected()
      room.handlers.LocalTrackPublished({ source: 'camera' })
      expect(ownCamera.prioritizePerformance).not.toHaveBeenCalled()
    })

    it('copes with a camera that is not being sent', async () => {
      const { ownCamera, camera, constrained } = await connected()
      ownCamera.prioritizePerformance.mockRejectedValue(new Error('sender not found'))
      constrained()
      await flushPromises()
      expect(camera.setVideoQuality).toHaveBeenCalled()
    })

    it('copes with a camera track that cannot be relieved', async () => {
      const { room, camera, constrained } = await connected()
      room.localParticipant.getTrackPublication.mockReturnValue({ track: {} })
      constrained()
      expect(camera.setVideoQuality).toHaveBeenCalled()
    })

    it('ignores a late event of a room already replaced', async () => {
      const { wrapper, room, camera, ownCamera, constrained } = await connected()
      await wrapper.vm.connect()
      expect(wrapper.vm.room).not.toBe(room)
      constrained()
      expect(wrapper.vm.cpuConstrained).toBe(false)
      expect(ownCamera.prioritizePerformance).not.toHaveBeenCalled()
      expect(camera.setVideoQuality).not.toHaveBeenCalled()
    })

    it('resets the CPU state only once the next room takes over', async () => {
      const { wrapper, constrained } = await connected()
      let join
      wrapper.vm.$apollo.mutate.mockReturnValue(
        new Promise((resolve) => {
          join = resolve
        }),
      )
      const connecting = wrapper.vm.connect()
      constrained()
      join({ data: { joinGroupVideoCall: { url: 'ws://lk', token: 'tok' } } })
      await connecting
      expect(wrapper.vm.cpuConstrained).toBe(false)
    })

    it('starts the next call unconstrained', async () => {
      const { wrapper, constrained } = await connected()
      constrained()
      await wrapper.vm.connect()
      expect(wrapper.vm.cpuConstrained).toBe(false)
    })

    it('leaves a camera unsubscribed by audio-only mode to its resubscription', async () => {
      const { camera, constrained } = await connected()
      camera.isDesired = false
      constrained()
      expect(camera.setVideoQuality).not.toHaveBeenCalled()
    })

    describe('taking the relief back', () => {
      const withOwnCamera = (room, { enabled }) => {
        const freshCamera = { prioritizePerformance: jest.fn().mockResolvedValue() }
        room.localParticipant.unpublishTrack = jest.fn().mockResolvedValue()
        room.localParticipant.isCameraEnabled = enabled
        return freshCamera
      }

      it('says why the cameras got coarse and offers the way back, on the videos', async () => {
        const { wrapper, constrained } = await connected()
        expect(wrapper.find('[data-test="video-call-cpu-relief"]').exists()).toBe(false)
        constrained()
        await wrapper.vm.$nextTick()
        // In the stage, which anchors it — not over the control bar.
        expect(
          wrapper.find('.video-call__stage [data-test="video-call-cpu-relief"]').exists(),
        ).toBe(true)
        expect(wrapper.find('[data-test="video-call-cpu-relief"]').text()).toContain(
          'videoCall.cpuRelief',
        )
        expect(wrapper.find('[data-test="video-call-restore-quality"]').exists()).toBe(true)
      })

      it('lifts the cap of every camera and starts our own one anew', async () => {
        const { wrapper, room, camera, screen, ownCamera, constrained } = await connected()
        constrained()
        withOwnCamera(room, { enabled: true })
        wrapper.setData({ cameraEnabled: true, cameraDeviceId: 'cam-1' })
        const restoring = wrapper.vm.restoreVideoQuality()
        expect(wrapper.vm.renewingCamera).toBe(true)
        expect(wrapper.vm.devicesStarting.videoinput).toBe(1)
        await restoring
        expect(camera.setVideoQuality).toHaveBeenLastCalledWith(2)
        expect(screen.setVideoQuality).not.toHaveBeenCalled()
        // HIGH is only a cap: LiveKit still sizes each camera to its tile, which takes the
        // room's adaptive stream — without it, every tile would get the full layer.
        expect(room.opts).toMatchObject({ adaptiveStream: true })
        // A fresh track: the relieved one stays in performance mode for good.
        expect(room.localParticipant.unpublishTrack).toHaveBeenCalledWith(ownCamera, true)
        expect(room.localParticipant.setCameraEnabled).toHaveBeenLastCalledWith(true, {
          deviceId: 'cam-1',
        })
        expect(ownCamera.prioritizePerformance).toHaveBeenCalledTimes(1)
        expect(wrapper.vm.cpuConstrained).toBe(false)
        expect(wrapper.vm.renewingCamera).toBe(false)
        expect(wrapper.vm.devicesStarting.videoinput).toBe(0)
        expect(wrapper.vm.cameraEnabled).toBe(true)
      })

      describe('with the SDK sizing a real camera', () => {
        // LiveKit's own publication, so what reaches the server is what LiveKit makes of
        // our caps and of the tile's size — not merely which call we made.
        const sdkCamera = (layers) => {
          const { TextEncoder, TextDecoder } = require('util')
          Object.assign(global, { TextEncoder, TextDecoder })
          const { RemoteTrackPublication } = jest.requireActual('livekit-client')
          const protocol = jest.requireActual('@livekit/protocol')
          const info = new protocol.TrackInfo({
            sid: 'TR_cam',
            type: protocol.TrackType.VIDEO,
            source: protocol.TrackSource.CAMERA,
            layers: layers.map(
              ([quality, width, height]) => new protocol.VideoLayer({ quality, width, height }),
            ),
          })
          const pub = new RemoteTrackPublication('video', info, true)
          const sent = []
          pub.on('updateSettings', ({ width, height, quality }) =>
            sent.push({ width, height, quality }),
          )
          // What adaptiveStream reports for the tile the camera is shown in.
          pub.handleVideoDimensionsChange({ width: 400, height: 225 })
          return { pub, sent }
        }

        const restoredWith = async (layers) => {
          const { wrapper, room, constrained } = await connected()
          const { pub, sent } = sdkCamera(layers)
          room.remoteParticipants.get('bob').videoTrackPublications.set('c', pub)
          room.localParticipant.getTrackPublication.mockReturnValue(undefined)
          constrained()
          await wrapper.vm.restoreVideoQuality()
          return { settings: sent[sent.length - 1], cap: pub.videoQuality }
        }

        it('sizes a simulcast camera to its tile again', async () => {
          const { settings, cap } = await restoredWith([
            [0, 320, 180],
            [1, 640, 360],
            [2, 1280, 720],
          ])
          expect(settings).toMatchObject({ width: 400, height: 225 })
          expect(cap).toBe(2)
        })

        it('sizes a camera without a HIGH layer to its tile too, not to its largest layer', async () => {
          // SVC sent in two spatial layers.
          const { settings, cap } = await restoredWith([
            [0, 640, 360],
            [1, 1280, 720],
          ])
          expect(settings).toMatchObject({ width: 400, height: 225 })
          // Lifted, not left at LOW — whose layer here is larger than the tile as well.
          expect(cap).toBe(1)
        })
      })

      it('caps a camera with no layers known at HIGH', async () => {
        const { wrapper, room, camera, constrained } = await connected()
        camera.trackInfo = { layers: [] }
        room.localParticipant.getTrackPublication.mockReturnValue(undefined)
        constrained()
        await wrapper.vm.restoreVideoQuality()
        expect(camera.setVideoQuality).toHaveBeenLastCalledWith(2)
      })

      it('starts the fresh camera only once the relieved one is gone', async () => {
        const { wrapper, room, constrained } = await connected()
        constrained()
        withOwnCamera(room, { enabled: true })
        wrapper.setData({ cameraEnabled: true })
        let unpublished
        room.localParticipant.unpublishTrack.mockReturnValue(
          new Promise((resolve) => {
            unpublished = resolve
          }),
        )
        room.localParticipant.setCameraEnabled.mockClear()
        const restoring = wrapper.vm.restoreVideoQuality()
        await flushPromises()
        // Published while the old one still is, LiveKit would take the new one down with it.
        expect(room.localParticipant.setCameraEnabled).not.toHaveBeenCalled()
        unpublished()
        await restoring
        expect(room.localParticipant.setCameraEnabled).toHaveBeenCalledTimes(1)
      })

      it('restarts the camera on the default device when none was picked', async () => {
        const { wrapper, room, constrained } = await connected()
        constrained()
        withOwnCamera(room, { enabled: true })
        wrapper.setData({ cameraEnabled: true, cameraDeviceId: null })
        await wrapper.vm.restoreVideoQuality()
        expect(room.localParticipant.setCameraEnabled).toHaveBeenLastCalledWith(true, undefined)
      })

      it('leaves a camera switched off off, its fresh track comes when it is switched on', async () => {
        const { wrapper, room, ownCamera, constrained } = await connected()
        constrained()
        withOwnCamera(room, { enabled: false })
        wrapper.setData({ cameraEnabled: false })
        room.localParticipant.setCameraEnabled.mockClear()
        await wrapper.vm.restoreVideoQuality()
        expect(room.localParticipant.unpublishTrack).toHaveBeenCalledWith(ownCamera, true)
        expect(room.localParticipant.setCameraEnabled).not.toHaveBeenCalled()
        expect(wrapper.vm.devicesStarting.videoinput).toBe(0)
        expect(wrapper.vm.cameraEnabled).toBe(false)
      })

      it('only lifts the remote caps when we send no camera', async () => {
        const { wrapper, room, camera, constrained } = await connected()
        constrained()
        room.localParticipant.getTrackPublication.mockReturnValue(undefined)
        room.localParticipant.unpublishTrack = jest.fn()
        await wrapper.vm.restoreVideoQuality()
        expect(camera.setVideoQuality).toHaveBeenLastCalledWith(2)
        expect(room.localParticipant.unpublishTrack).not.toHaveBeenCalled()
        expect(wrapper.vm.renewingCamera).toBe(false)
      })

      it('says so when the camera does not come back', async () => {
        const { wrapper, room, constrained } = await connected()
        constrained()
        withOwnCamera(room, { enabled: false })
        wrapper.setData({ cameraEnabled: true })
        room.localParticipant.setCameraEnabled.mockRejectedValue(new Error('denied'))
        const toast = jest.spyOn(wrapper.vm, 'showDeviceErrorToast').mockImplementation(() => {})
        await wrapper.vm.restoreVideoQuality()
        expect(toast).toHaveBeenCalledWith('camera', expect.any(Error))
        expect(wrapper.vm.cameraEnabled).toBe(false)
        expect(wrapper.vm.renewingCamera).toBe(false)
      })

      it('does nothing twice at once, nor outside a call', async () => {
        const { wrapper, room, constrained } = await connected()
        constrained()
        withOwnCamera(room, { enabled: true })
        wrapper.setData({ renewingCamera: true })
        await wrapper.vm.restoreVideoQuality()
        expect(room.localParticipant.unpublishTrack).not.toHaveBeenCalled()
        const idle = factory({ show: false }).wrapper
        await idle.vm.restoreVideoQuality()
        idle.vm.relieveCpu()
        expect(idle.vm.cpuConstrained).toBe(false)
      })

      it('leaves a call that was left meanwhile alone', async () => {
        const { wrapper, room, constrained } = await connected()
        constrained()
        withOwnCamera(room, { enabled: true })
        wrapper.setData({ cameraEnabled: true })
        room.localParticipant.unpublishTrack.mockImplementation(async () => {
          wrapper.vm.room = null
          throw new Error('gone')
        })
        room.localParticipant.setCameraEnabled.mockClear()
        const toast = jest.spyOn(wrapper.vm, 'showDeviceErrorToast').mockImplementation(() => {})
        await wrapper.vm.restoreVideoQuality()
        expect(room.localParticipant.setCameraEnabled).not.toHaveBeenCalled()
        expect(toast).not.toHaveBeenCalled()
        expect(wrapper.vm.devicesStarting.videoinput).toBe(0)
      })

      it('starts no camera when the call is hung up meanwhile', async () => {
        const { wrapper, room, constrained } = await connected()
        constrained()
        withOwnCamera(room, { enabled: true })
        wrapper.setData({ cameraEnabled: true })
        // Hanging up begins while the relieved camera is still being taken down — and the
        // room stays ours until its disconnect is through.
        room.localParticipant.unpublishTrack.mockImplementation(async () => {
          hangUpPending(wrapper, room)
        })
        room.localParticipant.setCameraEnabled.mockClear()
        await wrapper.vm.restoreVideoQuality()
        expect(wrapper.vm.room).toBe(room)
        expect(room.localParticipant.setCameraEnabled).not.toHaveBeenCalled()
        expect(wrapper.vm.devicesStarting.videoinput).toBe(0)
      })

      it('starts no camera when the window is torn down meanwhile, without hanging up', async () => {
        const { wrapper, room, constrained } = await connected()
        constrained()
        withOwnCamera(room, { enabled: true })
        wrapper.setData({ cameraEnabled: true })
        room.disconnect.mockReturnValue(new Promise(() => {}))
        room.localParticipant.unpublishTrack.mockImplementation(async () => wrapper.destroy())
        room.localParticipant.setCameraEnabled.mockClear()
        await wrapper.vm.restoreVideoQuality()
        expect(wrapper.vm.leaving).toBe(false)
        expect(room.localParticipant.setCameraEnabled).not.toHaveBeenCalled()
      })

      it('starts no camera while leaving still navigates away from the call', async () => {
        const { wrapper, room, constrained } = await connected()
        constrained()
        withOwnCamera(room, { enabled: true })
        wrapper.setData({ cameraEnabled: true })
        wrapper.vm.$route.name = 'call-id-slug'
        // leave() hangs up only once the navigation is through — it is not, yet.
        wrapper.vm.$router.replace.mockReturnValue(new Promise(() => {}))
        room.localParticipant.unpublishTrack.mockImplementation(async () => {
          wrapper.vm.leave()
        })
        room.localParticipant.setCameraEnabled.mockClear()
        await wrapper.vm.restoreVideoQuality()
        expect(room.disconnect).not.toHaveBeenCalled()
        expect(room.localParticipant.setCameraEnabled).not.toHaveBeenCalled()
      })

      it('says nothing of a camera failing while the call is hung up', async () => {
        const { wrapper, room, constrained } = await connected()
        constrained()
        withOwnCamera(room, { enabled: true })
        wrapper.setData({ cameraEnabled: true })
        room.localParticipant.setCameraEnabled.mockImplementation(async () => {
          hangUpPending(wrapper, room)
          throw new Error('cannot publish track when not connected')
        })
        const toast = jest.spyOn(wrapper.vm, 'showDeviceErrorToast').mockImplementation(() => {})
        await wrapper.vm.restoreVideoQuality()
        expect(toast).not.toHaveBeenCalled()
      })

      it('lifts the cap of a camera subscribed again only afterwards', async () => {
        const { wrapper, room, constrained } = await connected()
        constrained()
        room.localParticipant.getTrackPublication.mockReturnValue(undefined)
        await wrapper.vm.restoreVideoQuality()
        const later = remoteVideo('camera')
        room.handlers.TrackSubscribed({}, later)
        expect(later.setVideoQuality).toHaveBeenCalledWith(2)
      })

      it('afterwards only offers the relief again, and applies it on request', async () => {
        const { wrapper, room, camera, ownCamera, constrained } = await connected()
        constrained()
        room.localParticipant.getTrackPublication.mockReturnValue(undefined)
        await wrapper.vm.restoreVideoQuality()
        camera.setVideoQuality.mockClear()
        constrained()
        await wrapper.vm.$nextTick()
        expect(wrapper.vm.cpuConstrained).toBe(false)
        expect(camera.setVideoQuality).not.toHaveBeenCalled()
        expect(warn).toHaveBeenLastCalledWith(expect.stringContaining('offering'))
        expect(wrapper.find('[data-test="video-call-cpu-strained"]').exists()).toBe(true)

        room.localParticipant.getTrackPublication.mockReturnValue({ track: ownCamera })
        await wrapper.find('[data-test="video-call-lower-quality"]').trigger('click')
        expect(wrapper.vm.cpuConstrained).toBe(true)
        expect(wrapper.vm.cpuStrained).toBe(false)
        expect(camera.setVideoQuality).toHaveBeenCalledWith(0)
        expect(ownCamera.prioritizePerformance).toHaveBeenCalledTimes(2)
        expect(wrapper.find('[data-test="video-call-cpu-relief"]').exists()).toBe(true)
      })

      it('lets the offer be dismissed', async () => {
        const { wrapper, room, constrained } = await connected()
        constrained()
        room.localParticipant.getTrackPublication.mockReturnValue(undefined)
        await wrapper.vm.$nextTick()
        await wrapper.find('[data-test="video-call-restore-quality"]').trigger('click')
        await flushPromises()
        constrained()
        await wrapper.vm.$nextTick()
        await wrapper.find('[data-test="video-call-dismiss-cpu"]').trigger('click')
        expect(wrapper.vm.cpuStrained).toBe(false)
        expect(wrapper.find('[data-test="video-call-cpu-strained"]').exists()).toBe(false)
      })

      it('starts the next call deciding for the user again', async () => {
        const { wrapper, room, constrained } = await connected()
        constrained()
        room.localParticipant.getTrackPublication.mockReturnValue(undefined)
        await wrapper.vm.restoreVideoQuality()
        constrained()
        await wrapper.vm.connect()
        expect(wrapper.vm.cpuReliefDeclined).toBe(false)
        expect(wrapper.vm.cpuStrained).toBe(false)
      })
    })
  })

  describe('dtx (pauses in speech)', () => {
    const connected = async (state = {}) => {
      const built = factory({ show: true, groupId: 'g1', groupSlug: 'yoga', ...state })
      built.wrapper.vm.$apollo = {
        mutate: jest
          .fn()
          .mockResolvedValue({ data: { joinGroupVideoCall: { url: 'ws://lk', token: 'tok' } } }),
      }
      await built.wrapper.vm.connect()
      return { ...built, room: built.wrapper.vm.room }
    }

    const withMic = (room, track = { on: jest.fn() }) => {
      room.localParticipant.getTrackPublication.mockImplementation((source) =>
        source === 'microphone' ? { track } : undefined,
      )
      return track
    }

    it('leaves the pauses in by default', async () => {
      const { wrapper, room } = await connected()
      expect(room.opts.publishDefaults).toEqual({ dtx: false })
      expect(wrapper.vm.dtx).toBe(false)
    })

    it("follows the network's default", async () => {
      const { room } = await connected({ policy: { videoCallDtx: true } })
      expect(room.opts.publishDefaults).toEqual({ dtx: true })
    })

    it('keeps the default the call started with, a changed network default waits for the next', async () => {
      const policy = Vue.observable({ videoCallDtx: true })
      const { wrapper, room } = await connected({ policy })
      policy.videoCallDtx = false
      expect(wrapper.vm.dtx).toBe(true)
      expect(room.opts.publishDefaults).toEqual({ dtx: true })
      await wrapper.vm.connect()
      expect(wrapper.vm.dtx).toBe(false)
      expect(wrapper.vm.room.opts.publishDefaults).toEqual({ dtx: false })
    })

    it("starts every call on the network's default, whatever was chosen in the last one", async () => {
      const { wrapper, room } = await connected({ policy: { videoCallDtx: true } })
      await wrapper.vm.setDtx(false)
      expect(wrapper.vm.dtx).toBe(false)
      await wrapper.vm.connect()
      expect(wrapper.vm.dtx).toBe(true)
      expect(wrapper.vm.room.opts.publishDefaults).toEqual({ dtx: true })
      expect(wrapper.vm.room).not.toBe(room)
    })

    it('stores nothing in the browser', async () => {
      const setItem = jest.spyOn(Storage.prototype, 'setItem')
      const { wrapper } = await connected()
      await wrapper.vm.setDtx(true)
      expect(setItem).not.toHaveBeenCalled()
      setItem.mockRestore()
    })

    it('publishes the microphone anew when the user changes it during the call', async () => {
      const { wrapper, room } = await connected()
      const track = withMic(room)
      room.localParticipant.isMicrophoneEnabled = true
      const applying = wrapper.vm.setDtx(true)
      expect(wrapper.vm.dtxApplying).toBe(true)
      await applying
      expect(room.localParticipant.unpublishTrack).toHaveBeenCalledWith(track, false)
      expect(room.localParticipant.publishTrack).toHaveBeenCalledWith(track, {
        source: 'microphone',
        dtx: true,
      })
      expect(room.options.publishDefaults.dtx).toBe(true)
      expect(wrapper.vm.dtx).toBe(true)
      expect(wrapper.vm.dtxApplying).toBe(false)
      expect(wrapper.vm.micEnabled).toBe(true)
    })

    it('keeps a muted microphone muted', async () => {
      const { wrapper, room } = await connected()
      withMic(room)
      room.localParticipant.isMicrophoneEnabled = false
      await wrapper.vm.setDtx(true)
      expect(wrapper.vm.micEnabled).toBe(false)
    })

    it('only takes note while the microphone is not published', async () => {
      const { wrapper, room } = await connected()
      await wrapper.vm.setDtx(true)
      expect(room.options.publishDefaults.dtx).toBe(true)
      expect(room.localParticipant.unpublishTrack).not.toHaveBeenCalled()
    })

    it('only takes note outside a call', async () => {
      const { wrapper } = factory({ show: false })
      await wrapper.vm.setDtx(true)
      expect(wrapper.vm.dtx).toBe(true)
    })

    describe('while the microphone is being published anew', () => {
      // Holds the switch between taking the microphone off and publishing it again.
      const switching = async (micEnabled = true) => {
        const built = await connected()
        const track = withMic(built.room, {
          on: jest.fn(),
          mute: jest.fn().mockResolvedValue(),
          restartTrack: jest.fn().mockResolvedValue(),
          stop: jest.fn(),
        })
        await built.wrapper.setData({ micEnabled })
        // Joining switched the microphone on; only what happens from here on counts.
        built.room.localParticipant.setMicrophoneEnabled.mockClear()
        // As LiveKit has it: between unpublishing and publishing again, there is no
        // publication of the microphone to be found.
        const lp = built.room.localParticipant
        let published = true
        lp.getTrackPublication.mockImplementation((source) =>
          source === 'microphone' && published ? { track } : undefined,
        )
        lp.unpublishTrack.mockImplementation(async () => {
          published = false
        })
        lp.publishTrack.mockImplementation(async () => {
          published = true
        })
        let release
        lp.unpublishTrack.mockImplementationOnce(() => {
          published = false
          return new Promise((resolve) => {
            release = resolve
          })
        })
        const done = built.wrapper.vm.setDtx(true)
        await flushPromises()
        return { ...built, track, done, release: () => release() }
      }

      it('mutes at once, on the track itself, which then goes out muted', async () => {
        const { wrapper, room, track, done, release } = await switching()
        room.localParticipant.isMicrophoneEnabled = false
        await wrapper.vm.toggleMic()
        expect(track.mute).toHaveBeenCalled()
        expect(wrapper.vm.micEnabled).toBe(false)
        expect(room.localParticipant.setMicrophoneEnabled).not.toHaveBeenCalled()
        release()
        await done
        expect(room.localParticipant.publishTrack).toHaveBeenCalledWith(track, expect.anything())
        expect(wrapper.vm.micEnabled).toBe(false)
      })

      it('switches it on only once it is published again, without a second capture', async () => {
        const { wrapper, room, done, release } = await switching(false)
        const toggled = wrapper.vm.toggleMic()
        await flushPromises()
        expect(room.localParticipant.setMicrophoneEnabled).not.toHaveBeenCalled()
        release()
        await done
        await toggled
        expect(room.localParticipant.setMicrophoneEnabled).toHaveBeenCalledTimes(1)
        expect(room.localParticipant.setMicrophoneEnabled).toHaveBeenCalledWith(true)
      })

      it('does not switch it on in a call that was left meanwhile', async () => {
        const { wrapper, room, done, release } = await switching(false)
        const toggled = wrapper.vm.toggleMic()
        await flushPromises()
        wrapper.vm.room = null
        release()
        await done
        await toggled
        expect(room.localParticipant.setMicrophoneEnabled).not.toHaveBeenCalled()
      })

      it('restarts it only once it is published again', async () => {
        const { wrapper, track, done, release } = await switching()
        jest.spyOn(wrapper.vm, 'micStaysSilent').mockResolvedValue(false)
        const restarted = wrapper.vm.restartMic()
        await flushPromises()
        expect(track.restartTrack).not.toHaveBeenCalled()
        release()
        await done
        await restarted
        expect(track.restartTrack).toHaveBeenCalled()
      })

      it('does not restart the microphone of a call joined meanwhile', async () => {
        const { wrapper, track, done, release } = await switching()
        const restarted = wrapper.vm.restartMic()
        await flushPromises()
        // Still waiting for the switch, not given up already: the case this is about.
        expect(wrapper.vm.micRestart).not.toBeNull()
        expect(track.restartTrack).not.toHaveBeenCalled()
        // The next call, its microphone published.
        const theirs = { on: jest.fn(), restartTrack: jest.fn().mockResolvedValue() }
        wrapper.vm.room = {
          localParticipant: { getTrackPublication: () => ({ track: theirs }) },
        }
        release()
        await done
        await restarted
        expect(theirs.restartTrack).not.toHaveBeenCalled()
        expect(track.restartTrack).not.toHaveBeenCalled()
      })

      it('moves it to another device only once it is published again', async () => {
        const { wrapper, room, done, release } = await switching()
        const moved = wrapper.vm.switchDevice({ kind: 'audioinput', deviceId: 'mic-2', label: 'B' })
        await flushPromises()
        expect(room.switchActiveDevice).not.toHaveBeenCalled()
        release()
        await done
        await moved
        expect(room.switchActiveDevice).toHaveBeenCalledWith('audioinput', 'mic-2')
      })

      it('stops the unpublished track when the call is left, which no publication would', async () => {
        const { wrapper, room, track, done, release } = await switching()
        const toast = jest.spyOn(wrapper.vm, 'showDeviceErrorToast').mockImplementation(() => {})
        await wrapper.vm.cleanup()
        expect(track.stop).toHaveBeenCalled()
        release()
        await done
        await flushPromises()
        expect(room.localParticipant.publishTrack).not.toHaveBeenCalled()
        expect(toast).not.toHaveBeenCalled()
      })

      it('leaves the button of a call left while muting alone', async () => {
        const { wrapper, track, done, release } = await switching()
        let muted
        track.mute.mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              muted = resolve
            }),
        )
        const toggled = wrapper.vm.toggleMic()
        wrapper.vm.room = null
        wrapper.vm.micEnabled = true
        muted()
        await toggled
        release()
        await done
        await flushPromises()
        expect(wrapper.vm.micEnabled).toBe(true)
      })

      it('does not move it in a call that was left meanwhile', async () => {
        const { wrapper, room, done, release } = await switching()
        const moved = wrapper.vm.switchDevice({ kind: 'audioinput', deviceId: 'mic-2', label: 'B' })
        await flushPromises()
        wrapper.vm.room = null
        release()
        await done
        await moved
        expect(room.switchActiveDevice).not.toHaveBeenCalled()
      })
    })

    describe('when the microphone cannot be published with the new choice', () => {
      const failing = async () => {
        const built = await connected()
        const track = withMic(built.room, { on: jest.fn(), stop: jest.fn() })
        const toast = jest
          .spyOn(built.wrapper.vm, 'showDeviceErrorToast')
          .mockImplementation(() => {})
        built.wrapper.vm.$toast = { error: jest.fn() }
        return { ...built, track, toast }
      }

      it('publishes it again as it was, and takes the choice back', async () => {
        const { wrapper, room, track, toast } = await failing()
        room.localParticipant.publishTrack.mockRejectedValueOnce(new Error('signal lost'))
        await wrapper.vm.setDtx(true)
        expect(room.localParticipant.publishTrack).toHaveBeenLastCalledWith(track, {
          source: 'microphone',
          dtx: false,
        })
        expect(wrapper.vm.dtx).toBe(false)
        expect(room.options.publishDefaults.dtx).toBe(false)
        expect(wrapper.vm.$toast.error).toHaveBeenCalledWith('videoCall.deviceSettings.dtxFailed')
        expect(track.stop).not.toHaveBeenCalled()
        expect(toast).not.toHaveBeenCalled()
        expect(wrapper.vm.dtxApplying).toBe(false)
      })

      it('says nothing without a toast plugin, the microphone back all the same', async () => {
        const { wrapper, room } = await failing()
        wrapper.vm.$toast = undefined
        room.localParticipant.publishTrack.mockRejectedValueOnce(new Error('signal lost'))
        await wrapper.vm.setDtx(true)
        expect(room.localParticipant.publishTrack).toHaveBeenCalledTimes(2)
        expect(wrapper.vm.dtx).toBe(false)
      })

      it('stops the track that cannot go out at all, rather than leave it captured', async () => {
        const { wrapper, room, track, toast } = await failing()
        room.localParticipant.isMicrophoneEnabled = false
        room.localParticipant.publishTrack.mockRejectedValue(
          Object.assign(new Error('denied'), { name: 'NotAllowedError' }),
        )
        await wrapper.vm.setDtx(true)
        expect(track.stop).toHaveBeenCalled()
        expect(toast).toHaveBeenCalledWith(
          'mic',
          expect.objectContaining({ name: 'NotAllowedError' }),
        )
        expect(wrapper.vm.dtx).toBe(false)
        expect(wrapper.vm.micEnabled).toBe(false)
        expect(wrapper.vm.dtxApplying).toBe(false)
      })

      it('leaves a call that was left meanwhile alone', async () => {
        const { wrapper, room, track, toast } = await failing()
        room.localParticipant.publishTrack.mockImplementationOnce(async () => {
          wrapper.vm.room = null
          throw new Error('gone')
        })
        await wrapper.vm.setDtx(true)
        expect(room.localParticipant.publishTrack).toHaveBeenCalledTimes(1)
        expect(track.stop).not.toHaveBeenCalled()
        expect(toast).not.toHaveBeenCalled()
      })

      it('keeps quiet when the call was left while it went out again', async () => {
        const { wrapper, room, track, toast } = await failing()
        room.localParticipant.publishTrack
          .mockRejectedValueOnce(new Error('signal lost'))
          .mockImplementationOnce(async () => {
            wrapper.vm.room = null
          })
        await wrapper.vm.setDtx(true)
        expect(wrapper.vm.$toast.error).not.toHaveBeenCalled()
        expect(track.stop).not.toHaveBeenCalled()
        expect(toast).not.toHaveBeenCalled()
      })

      it('does not report a failure for a call that was left while it was stopped', async () => {
        const { wrapper, room, track, toast } = await failing()
        room.localParticipant.publishTrack
          .mockRejectedValueOnce(new Error('signal lost'))
          .mockImplementationOnce(async () => {
            wrapper.vm.room = null
            throw new Error('gone')
          })
        await wrapper.vm.setDtx(true)
        expect(track.stop).toHaveBeenCalled()
        expect(toast).not.toHaveBeenCalled()
      })
    })

    it('leaves a call that was left meanwhile alone', async () => {
      const { wrapper, room } = await connected()
      withMic(room)
      room.localParticipant.unpublishTrack.mockImplementation(async () => {
        wrapper.vm.room = null
      })
      const toast = jest.spyOn(wrapper.vm, 'showDeviceErrorToast').mockImplementation(() => {})
      await wrapper.vm.setDtx(true)
      expect(room.localParticipant.publishTrack).not.toHaveBeenCalled()
      expect(toast).not.toHaveBeenCalled()
    })

    it('swallows the failure of a call that was left meanwhile', async () => {
      const { wrapper, room } = await connected()
      withMic(room)
      room.localParticipant.unpublishTrack.mockImplementation(async () => {
        wrapper.vm.room = null
        throw new Error('gone')
      })
      const toast = jest.spyOn(wrapper.vm, 'showDeviceErrorToast').mockImplementation(() => {})
      await wrapper.vm.setDtx(true)
      expect(toast).not.toHaveBeenCalled()
    })

    it('does not listen twice to a microphone published anew', async () => {
      const { room } = await connected()
      const track = { on: jest.fn() }
      room.handlers.LocalTrackPublished({ source: 'microphone', track })
      const listeners = track.on.mock.calls.length
      room.handlers.LocalTrackPublished({ source: 'microphone', track })
      expect(track.on).toHaveBeenCalledTimes(listeners)
    })

    it('hands the setting to the device panel and takes changes from it', async () => {
      const { wrapper } = await connected()
      wrapper.vm.showDeviceSettings = true
      await wrapper.vm.$nextTick()
      const panel = wrapper.findComponent({ name: 'DeviceSettings' })
      expect(panel.props('dtx')).toBe(false)
      expect(panel.props('dtxApplying')).toBe(false)
      panel.vm.$emit('dtx-change', true)
      await flushPromises()
      expect(panel.props('dtx')).toBe(true)
    })
  })

  describe('refreshTiles (full tile build)', () => {
    it('builds local + remote tiles and sanitises avatar metadata', () => {
      const { wrapper } = factory({ show: false })
      const Track = {
        Source: { Microphone: 'microphone', Camera: 'camera', ScreenShare: 'screen_share' },
      }
      const localP = {
        identity: 'u1',
        name: 'Alice',
        isCameraEnabled: true,
        isScreenShareEnabled: true,
        metadata: null,
        audioTrackPublications: new Map([['a', { source: 'microphone', track: { id: 'at' } }]]),
        videoTrackPublications: new Map([
          ['c', { source: 'camera', track: { id: 'ct' } }],
          ['s', { source: 'screen_share', track: { id: 'st' } }],
        ]),
      }
      const remote = (identity, metadata) => ({
        identity,
        name: identity,
        isCameraEnabled: false,
        isScreenShareEnabled: false,
        metadata,
        audioTrackPublications: new Map(),
        videoTrackPublications: new Map(),
      })
      wrapper.vm.Track = Track
      wrapper.vm.room = {
        localParticipant: localP,
        remoteParticipants: new Map([
          ['r1', remote('r1', JSON.stringify({ userId: 'bob', avatarUrl: 'https://x.org/a.png' }))],
          ['r2', remote('r2', '{not json')],
          ['r3', remote('r3', JSON.stringify({ avatarUrl: 'javascript:alert(1)' }))],
          ['r4', remote('r4', JSON.stringify({ avatarUrl: 'http://[' }))],
        ]),
      }
      wrapper.vm.refreshTiles()
      const tiles = wrapper.vm.tiles
      expect(tiles.filter((t) => t.isLocal && !t.isScreen)).toHaveLength(1)
      expect(tiles.filter((t) => t.isLocal && t.isScreen)).toHaveLength(1)
      expect(tiles.filter((t) => !t.isLocal)).toHaveLength(4)
      expect(tiles.find((t) => t.identity === 'r1').profile.avatar.url).toBe('https://x.org/a.png')
      expect(tiles.find((t) => t.identity === 'r3').profile.avatar).toBeNull()
      expect(tiles.find((t) => t.identity === 'r4').profile.avatar).toBeNull()
    })
  })

  describe('refreshTiles (screen share audio)', () => {
    const Track = {
      Source: {
        Microphone: 'microphone',
        Camera: 'camera',
        ScreenShare: 'screen_share',
        ScreenShareAudio: 'screen_share_audio',
      },
    }
    const sharing = (identity, audioPubs) => ({
      identity,
      name: identity,
      isCameraEnabled: false,
      isScreenShareEnabled: true,
      metadata: null,
      audioTrackPublications: new Map(audioPubs.map((pub, i) => [`${identity}-a${i}`, pub])),
      videoTrackPublications: new Map([['s', { source: 'screen_share', track: { id: 'st' } }]]),
    })
    const tilesFor = (local, ...remotes) => {
      const { wrapper } = factory({ show: false })
      wrapper.vm.Track = Track
      wrapper.vm.room = {
        localParticipant: local,
        remoteParticipants: new Map(remotes.map((p) => [p.identity, p])),
      }
      wrapper.vm.refreshTiles()
      return wrapper.vm.tiles
    }
    const mic = { source: 'microphone', track: { id: 'mic' } }
    const shareAudio = { source: 'screen_share_audio', track: { id: 'share-audio' } }
    const local = sharing('me', [])

    it("plays a remote share's sound from its screen tile, the voice from the main tile", () => {
      // The screen audio published before the microphone.
      const tiles = tilesFor(local, sharing('bob', [shareAudio, mic]))
      const bob = tiles.filter((t) => t.identity === 'bob')
      expect(bob.find((t) => t.isScreen).audioTrack).toBe(shareAudio.track)
      expect(bob.find((t) => !t.isScreen).audioTrack).toBe(mic.track)
    })

    it('tells the two apart when the microphone was published first', () => {
      const tiles = tilesFor(local, sharing('bob', [mic, shareAudio]))
      const bob = tiles.filter((t) => t.identity === 'bob')
      expect(bob.find((t) => t.isScreen).audioTrack).toBe(shareAudio.track)
      expect(bob.find((t) => !t.isScreen).audioTrack).toBe(mic.track)
    })

    it('leaves the screen tile silent when the share carries no sound', () => {
      const tiles = tilesFor(local, sharing('bob', [mic]))
      expect(tiles.find((t) => t.identity === 'bob' && t.isScreen).audioTrack).toBeNull()
    })

    it('does not play our own share back to us', () => {
      const tiles = tilesFor(sharing('me', [shareAudio]))
      expect(tiles.find((t) => t.isLocal && t.isScreen).audioTrack).toBeNull()
    })
  })

  describe('cleanup (track teardown)', () => {
    it('stops local tracks (tolerating stop errors) and clears the speaker timer', async () => {
      const { wrapper } = factory({ show: false })
      const stop = jest.fn(() => {
        throw new Error('stop')
      })
      const mediaStop = jest.fn(() => {
        throw new Error('mstop')
      })
      const track = { stop, mediaStreamTrack: { stop: mediaStop } }
      const lp = {
        audioTrackPublications: new Map([['a', { track }]]),
        videoTrackPublications: new Map([['v', { track: null }]]),
      }
      wrapper.vm.room = { localParticipant: lp, disconnect: jest.fn().mockResolvedValue() }
      wrapper.vm.speakerHoldTimer = 123
      wrapper.vm.speakerSeenAt.set('u1', 1)
      const clearSpy = jest.spyOn(global, 'clearTimeout')
      await wrapper.vm.cleanup()
      expect(stop).toHaveBeenCalled()
      expect(mediaStop).toHaveBeenCalled()
      expect(clearSpy).toHaveBeenCalledWith(123)
      expect(wrapper.vm.speakerSeenAt.size).toBe(0)
      expect(wrapper.vm.room).toBeNull()
      clearSpy.mockRestore()
    })

    it('swallows errors while enumerating local tracks', async () => {
      const { wrapper } = factory({ show: false })
      wrapper.vm.room = {
        get localParticipant() {
          throw new Error('boom')
        },
        disconnect: jest.fn().mockResolvedValue(),
      }
      await expect(wrapper.vm.cleanup()).resolves.toBeUndefined()
      expect(wrapper.vm.room).toBeNull()
    })
  })

  describe('toggleScreenShare', () => {
    const enableScreenShare = () => {
      Object.defineProperty(global.navigator, 'mediaDevices', {
        value: { getDisplayMedia: jest.fn() },
        configurable: true,
      })
    }
    const roomWith = (setScreenShareEnabled) => ({
      localParticipant: {
        setScreenShareEnabled,
        isScreenShareEnabled: false,
        isCameraEnabled: false,
        audioTrackPublications: new Map(),
        videoTrackPublications: new Map(),
      },
      remoteParticipants: new Map(),
    })

    it('enables screen share and refreshes tiles', async () => {
      enableScreenShare()
      const { wrapper } = factory({ show: false })
      const setScreenShareEnabled = jest.fn().mockResolvedValue()
      wrapper.vm.room = roomWith(setScreenShareEnabled)
      wrapper.setData({ screenShareEnabled: false })
      await wrapper.vm.toggleScreenShare()
      expect(setScreenShareEnabled).toHaveBeenCalledWith(true, { audio: true })
      expect(wrapper.vm.screenShareEnabled).toBe(true)
    })

    it('surfaces a toast on a non-cancel screen-share error', async () => {
      enableScreenShare()
      const { wrapper } = factory({ show: false })
      const err = Object.assign(new Error('x'), { name: 'NotReadableError' })
      wrapper.vm.room = roomWith(jest.fn().mockRejectedValue(err))
      wrapper.vm.$toast = { error: jest.fn() }
      await wrapper.vm.toggleScreenShare()
      expect(wrapper.vm.$toast.error).toHaveBeenCalled()
    })

    it('stays silent when the user cancels the picker', async () => {
      enableScreenShare()
      const { wrapper } = factory({ show: false })
      const err = Object.assign(new Error('x'), { name: 'NotAllowedError' })
      wrapper.vm.room = roomWith(jest.fn().mockRejectedValue(err))
      wrapper.vm.$toast = { error: jest.fn() }
      await wrapper.vm.toggleScreenShare()
      expect(wrapper.vm.$toast.error).not.toHaveBeenCalled()
    })
  })

  // #11155: a link to the page already under the maximized call changes no route, so the route
  // watcher never parked it.
  describe('a link to the page under the call', () => {
    const { onPageLinkClick } = VideoCall.methods
    let call
    let page

    // A real router, so that "the same page" is what Vue Router takes for one.
    createLocalVue().use(VueRouter)
    const router = new VueRouter({
      mode: 'abstract',
      routes: [
        { path: '/', name: 'index' },
        { path: '/groups', name: 'groups' },
        { path: '/call/:id/:slug', name: 'call-id-slug' },
      ],
    })
    const context = (path = '/') => ({
      $el: call,
      $route: router.resolve(path).route,
      $router: router,
      setMinimized: jest.fn(),
    })
    const link = (href, attrs = {}, parent = page) => {
      const a = document.createElement('a')
      a.setAttribute('href', href)
      Object.entries(attrs).forEach(([name, value]) => a.setAttribute(name, value))
      const inner = document.createElement('span')
      a.appendChild(inner)
      parent.appendChild(a)
      return inner
    }
    const click = (ctx, target, init = {}) =>
      onPageLinkClick.call(ctx, { button: 0, target, ...init })

    beforeEach(() => {
      call = document.createElement('div')
      page = document.createElement('div')
    })

    it('parks the call, for a plain click on a link to the page under it', () => {
      const ctx = context()
      click(ctx, link('/'))
      expect(ctx.setMinimized).toHaveBeenCalledWith(true)
    })

    it('leaves a link to another page to the route watcher', () => {
      const ctx = context()
      click(ctx, link('/groups'))
      expect(ctx.setMinimized).not.toHaveBeenCalled()
    })

    it.each([
      ['with a trailing slash', '/groups', '/groups/'],
      ['without the trailing slash of the page', '/groups/', '/groups'],
      ['with its query in another order', '/groups?a=1&b=2', '/groups?b=2&a=1'],
      ['with a repeated query parameter', '/groups?a=1&a=2', '/groups?a=1&a=2'],
      ['with a query parameter without a value', '/groups?a', '/groups?a'],
    ])('parks it for a link to the page under it %s', (_case, page, href) => {
      const ctx = context(page)
      click(ctx, link(href))
      expect(ctx.setMinimized).toHaveBeenCalledWith(true)
    })

    it.each([
      ['another query', '/groups?a=1', '/groups?a=2'],
      ['another hash', '/groups', '/groups#top'],
      ['another query parameter', '/groups?a=1', '/groups?b=1'],
      ['one more query parameter', '/groups?a=1', '/groups?a=1&b=2'],
      ['an empty instead of no value', '/groups?a', '/groups?a='],
      ['another repeated value', '/groups?a=1&a=2', '/groups?a=1&a=3'],
    ])('leaves a link to the same path with %s to the route watcher', (_case, page, href) => {
      const ctx = context(page)
      click(ctx, link(href))
      expect(ctx.setMinimized).not.toHaveBeenCalled()
    })

    it.each([
      ['a middle click', { button: 1 }],
      ['a click with Ctrl', { ctrlKey: true }],
      ['a click with Cmd', { metaKey: true }],
      ['a click with Shift', { shiftKey: true }],
      ['a click with Alt', { altKey: true }],
    ])('does not park it for %s', (_case, init) => {
      const ctx = context()
      click(ctx, link('/'), init)
      expect(ctx.setMinimized).not.toHaveBeenCalled()
    })

    it.each([
      ['opens in another tab', { target: '_blank' }],
      ['downloads', { download: '' }],
    ])('does not park it for a link that %s', (_case, attrs) => {
      const ctx = context()
      click(ctx, link('/', attrs))
      expect(ctx.setMinimized).not.toHaveBeenCalled()
    })

    it('does not park it for a link of the call itself', () => {
      const ctx = context()
      click(ctx, link('/', {}, call))
      expect(ctx.setMinimized).not.toHaveBeenCalled()
    })

    it('does not park it for a click beside any link', () => {
      const ctx = context()
      click(ctx, page)
      expect(ctx.setMinimized).not.toHaveBeenCalled()
    })

    it("does nothing on the call's own page", () => {
      const ctx = context('/call/g1/yoga')
      click(ctx, link('/call/g1/yoga'))
      expect(ctx.setMinimized).not.toHaveBeenCalled()
    })

    it('is watched for only while a session covers the page', async () => {
      const add = jest.spyOn(document, 'addEventListener')
      const remove = jest.spyOn(document, 'removeEventListener')
      const { wrapper, store } = factory({ show: true })
      await wrapper.setData({ phase: 'in-call' })
      expect(add).toHaveBeenCalledWith('click', wrapper.vm.onPageLinkClick, true)
      store.commit('videoCall/SET_MINIMIZED', true)
      await wrapper.vm.$nextTick()
      expect(remove).toHaveBeenCalledWith('click', wrapper.vm.onPageLinkClick, true)
      add.mockRestore()
      remove.mockRestore()
    })
  })

  // #10679: the own tile copied the avatar when the tiles were built, on room events only.
  describe('a new avatar of the user', () => {
    it('builds the tiles anew, for the own tile to show it', () => {
      const ctx = { refreshTiles: jest.fn() }
      VideoCall.watch['currentUser.avatar'].call(ctx, { url: 'new.png' }, { url: 'a.png' })
      expect(ctx.refreshTiles).toHaveBeenCalled()
    })

    it('follows the avatar of the logged-in user in the store', async () => {
      const user = Vue.observable({ id: 'u1', name: 'Alice', avatar: { url: 'a.png' } })
      const { wrapper } = factory({ show: true, user })
      const refreshTiles = jest.spyOn(wrapper.vm, 'refreshTiles').mockImplementation(() => {})
      user.avatar = { url: 'new.png' }
      await wrapper.vm.$nextTick()
      expect(refreshTiles).toHaveBeenCalled()
    })
  })

  // #11152: where the bars lie on the videos, the name at a tile's lower edge lay under the
  // see-through control bar, the pin at its upper edge under the header.
  describe('measureTileBarInsets', () => {
    const { measureTileBarInsets, tileBarInsetStyle } = VideoCall.methods
    // A box with a rect, or with a place in its offset parent, as the browser lays it out.
    const box = ({ top = 0, bottom = 0, offsetTop, height = 0, parent } = {}, attrs = {}) => {
      const el = document.createElement('div')
      Object.entries(attrs).forEach(([name, value]) => el.setAttribute(name, value))
      el.getBoundingClientRect = () => ({ top, bottom })
      Object.defineProperty(el, 'offsetHeight', { value: height })
      Object.defineProperty(el, 'offsetTop', { value: offsetTop })
      Object.defineProperty(el, 'offsetParent', { value: parent ?? null })
      return el
    }
    // A call filling a window of 800px from its top: the page header (56px) and the call's
    // header (44px) reach 100px into it, the call's control bar (45px) and the page footer
    // (45px) from 665px on. The bars' rects say nothing: they may be moving in.
    const layout = (tiles) => {
      const call = box({ top: 0, bottom: 800 })
      call.appendChild(
        box({ offsetTop: 56, height: 44, parent: call }, { class: 'video-call__header' }),
      )
      call.appendChild(
        box({ offsetTop: 665, height: 45, parent: call }, { class: 'video-call__controls' }),
      )
      const stage = document.createElement('div')
      tiles.forEach(([key, top, bottom]) =>
        stage.appendChild(box({ top, bottom }, { 'data-tile-key': key })),
      )
      call.appendChild(stage)
      return { $el: call, $refs: { stageEl: stage } }
    }
    const measured = (ctx) => {
      ctx.tileBarInsets = {}
      measureTileBarInsets.call(ctx)
      return ctx.tileBarInsets
    }

    it('moves in what the bars cover, by as much as they cover, and only there', () => {
      const ctx = {
        ...layout([
          ['above', 0, 400],
          ['below', 400, 800],
        ]),
        barsOverlay: true,
        barsHidden: false,
      }
      expect(measured(ctx)).toEqual({
        above: { top: 100, bottom: 0 },
        below: { top: 0, bottom: 135 },
      })
    })

    it('leaves a tile in the middle as it is', () => {
      const ctx = { ...layout([['middle', 200, 600]]), barsOverlay: true, barsHidden: false }
      expect(measured(ctx)).toEqual({})
    })

    it.each([
      ['the bars are away', { barsOverlay: true, barsHidden: true }],
      ['the bars stand around the videos', { barsOverlay: false, barsHidden: false }],
    ])('moves nothing while %s', (_case, state) => {
      const ctx = { ...layout([['full', 0, 800]]), ...state }
      expect(measured(ctx)).toEqual({})
    })

    it('keeps the same insets when nothing moved, so a render does not cause another', () => {
      const ctx = { ...layout([['full', 0, 800]]), barsOverlay: true, barsHidden: false }
      measureTileBarInsets.call(ctx)
      const first = ctx.tileBarInsets
      measureTileBarInsets.call(ctx)
      expect(ctx.tileBarInsets).toBe(first)
    })

    it('hands a tile its insets as CSS variables, and nothing to a tile without', () => {
      const ctx = { tileBarInsets: { a: { top: 0, bottom: 90 } } }
      expect(tileBarInsetStyle.call(ctx, { key: 'a' })).toEqual({
        '--video-tile-inset-top': '0px',
        '--video-tile-inset-bottom': '90px',
      })
      expect(tileBarInsetStyle.call(ctx, { key: 'b' })).toBeNull()
    })

    // The page's header and footer set where the bars stand (--header-height,
    // --footer-height on the root element), and change without the call rendering.
    describe('a page header or footer changing size', () => {
      const { watchPageChrome } = VideoCall.methods
      const root = document.documentElement
      const settle = () => new Promise((resolve) => setTimeout(resolve))
      let ctx

      beforeEach(() => {
        ctx = { measureTileBarInsets: jest.fn() }
      })

      afterEach(() => {
        watchPageChrome.call(ctx, false)
        root.style.removeProperty('--header-height')
      })

      it('measures the insets anew while the bars lie on the videos', async () => {
        watchPageChrome.call(ctx, true)
        root.style.setProperty('--header-height', '72px')
        await settle()
        expect(ctx.measureTileBarInsets).toHaveBeenCalled()
      })

      it('is no longer watched once the bars stand around the videos', async () => {
        watchPageChrome.call(ctx, true)
        watchPageChrome.call(ctx, false)
        root.style.setProperty('--header-height', '72px')
        await settle()
        expect(ctx.measureTileBarInsets).not.toHaveBeenCalled()
      })

      it('is watched for exactly while the bars lie on the videos', () => {
        const watch = { watchPageChrome: jest.fn() }
        VideoCall.watch.barsOverlay.handler.call(watch, true)
        VideoCall.watch.barsOverlay.handler.call(watch, false)
        expect(watch.watchPageChrome.mock.calls).toEqual([[true], [false]])
      })

      it('lets go of the page when the call goes', () => {
        const { wrapper } = factory({ show: true })
        const watchPageChromeSpy = jest.spyOn(wrapper.vm, 'watchPageChrome')
        wrapper.destroy()
        expect(watchPageChromeSpy).toHaveBeenCalledWith(false)
      })
    })
  })

  describe('primaryTile', () => {
    it('prioritises screen share, then remote camera, then any remote, then the first tile', () => {
      const { wrapper } = factory({ show: false })
      expect(wrapper.vm.primaryTile).toBeNull()
      wrapper.setData({ tiles: [{ key: 'a', isLocal: true, isScreen: false, videoTrack: null }] })
      expect(wrapper.vm.primaryTile.key).toBe('a')
      wrapper.setData({
        tiles: [
          { key: 'local', isLocal: true, isScreen: false, videoTrack: null },
          { key: 'remote', isLocal: false, isScreen: false, videoTrack: null },
        ],
      })
      expect(wrapper.vm.primaryTile.key).toBe('remote')
      wrapper.setData({
        tiles: [
          { key: 'local', isLocal: true, isScreen: false, videoTrack: null },
          { key: 'rcam', isLocal: false, isScreen: false, videoTrack: {} },
        ],
      })
      expect(wrapper.vm.primaryTile.key).toBe('rcam')
      wrapper.setData({
        tiles: [
          { key: 'screen', isLocal: true, isScreen: true, videoTrack: {} },
          { key: 'rcam', isLocal: false, isScreen: false, videoTrack: {} },
        ],
      })
      expect(wrapper.vm.primaryTile.key).toBe('screen')
    })

    // #10678: the parked window ignored a pin and picked a tile of its own.
    describe('with a tile pinned', () => {
      const tiles = [
        { key: 'screen', isLocal: false, isScreen: true, videoTrack: {} },
        { key: 'rcam', isLocal: false, isScreen: false, videoTrack: {} },
        { key: 'local', isLocal: true, isScreen: false, videoTrack: {} },
      ]

      it('shows the pinned tile, before a screen share', async () => {
        const { wrapper } = factory({ show: false })
        await wrapper.setData({ tiles, spotlightKey: 'local' })
        expect(wrapper.vm.primaryTile.key).toBe('local')
      })

      it('keeps it when the call is parked, and goes back to the order once unpinned', async () => {
        const { wrapper, store } = factory({ show: true })
        await wrapper.setData({ phase: 'in-call', tiles })
        wrapper.vm.onTileSelect(tiles[1])
        store.commit('videoCall/SET_MINIMIZED', true)
        await wrapper.vm.$nextTick()
        expect(wrapper.vm.isMaximized).toBe(false)
        expect(wrapper.vm.primaryTile.key).toBe('rcam')
        // Maximized again, the same click takes the pin off.
        store.commit('videoCall/SET_MINIMIZED', false)
        wrapper.vm.onTileSelect(tiles[1])
        store.commit('videoCall/SET_MINIMIZED', true)
        await wrapper.vm.$nextTick()
        expect(wrapper.vm.primaryTile.key).toBe('screen')
      })

      it('falls back to the order when the pinned tile is gone', async () => {
        const { wrapper } = factory({ show: false })
        await wrapper.setData({ tiles, spotlightKey: 'gone' })
        expect(wrapper.vm.primaryTile.key).toBe('screen')
      })
    })
  })

  describe('watchers', () => {
    it('tears down when show flips from open to closed', () => {
      const { wrapper } = factory({ show: false })
      const cleanup = jest.spyOn(wrapper.vm, 'cleanup').mockResolvedValue()
      wrapper.vm.$options.watch.show.handler.call(wrapper.vm, false, true)
      expect(cleanup).toHaveBeenCalled()
    })

    it('$route watcher minimises / maximises with the call URL', () => {
      const min = factory({ show: true, minimized: true })
      min.wrapper.setData({ phase: 'in-call' })
      min.wrapper.vm.$options.watch.$route.call(min.wrapper.vm, { name: 'call-id-slug' })
      // Mutation handler receives (state, payload) — assert the payload.
      expect(min.setMinimized.mock.calls[0][1]).toBe(false)

      const max = factory({ show: true, minimized: false })
      max.wrapper.setData({ phase: 'in-call' })
      max.wrapper.vm.$options.watch.$route.call(max.wrapper.vm, { name: 'groups-id-slug' })
      expect(max.setMinimized.mock.calls[0][1]).toBe(true)
    })

    it('$route watcher ignores changes outside an active call', () => {
      const { wrapper, setMinimized } = factory({ show: false })
      wrapper.vm.$options.watch.$route.call(wrapper.vm, { name: 'call-id-slug' })
      expect(setMinimized).not.toHaveBeenCalled()
    })

    it('$route watcher closes a failed call when navigating away', async () => {
      const { wrapper, close, setMinimized } = factory({ show: true, groupId: 'g1' })
      wrapper.setData({ phase: 'error', error: 'invalid api key' })
      const replace = jest.fn()
      wrapper.vm.$router.replace = replace
      await wrapper.vm.$options.watch.$route.call(wrapper.vm, { name: 'groups-id-slug' })
      expect(close).toHaveBeenCalled()
      expect(wrapper.vm.phase).toBe('idle')
      // Parking the error card would leave litter in the corner…
      expect(setMinimized).not.toHaveBeenCalled()
      // …and redirecting would hijack the navigation already in flight.
      expect(replace).not.toHaveBeenCalled()
    })

    it('$route watcher keeps a failed call on the call route', async () => {
      const { wrapper, close } = factory({ show: true, groupId: 'g1' })
      wrapper.setData({ phase: 'error', error: 'invalid api key' })
      await wrapper.vm.$options.watch.$route.call(wrapper.vm, { name: 'call-id-slug' })
      expect(close).not.toHaveBeenCalled()
      expect(wrapper.vm.phase).toBe('error')
    })
  })

  describe('beforeDestroy', () => {
    it('runs cleanup on destroy', () => {
      const { wrapper } = factory({ show: false })
      const cleanup = jest.spyOn(wrapper.vm, 'cleanup').mockResolvedValue()
      wrapper.destroy()
      expect(cleanup).toHaveBeenCalled()
    })
  })

  describe('leaving the page (#10478)', () => {
    it('keeps LiveKit from leaving the room on beforeunload, before the leave dialog is answered', async () => {
      const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
      wrapper.vm.$apollo = {
        mutate: jest.fn().mockResolvedValue({
          data: { joinGroupVideoCall: { url: 'ws://lk', token: 'tok' } },
        }),
      }
      await wrapper.vm.connect()
      expect(wrapper.vm.room.opts).toMatchObject({ disconnectOnPageLeave: false })
    })

    // Called directly rather than through a pagehide on the window: other tests leave call windows
    // with stand-in rooms mounted, and they would all answer it.
    it('leaves the room once the page is really gone', () => {
      const { wrapper } = factory({ show: false })
      const room = { disconnect: jest.fn().mockResolvedValue() }
      wrapper.setData({ room })
      wrapper.vm.onPageHide()
      expect(room.disconnect).toHaveBeenCalledTimes(1)
    })

    it('has nothing to leave without a room', () => {
      const { wrapper } = factory({ show: false })
      expect(() => wrapper.vm.onPageHide()).not.toThrow()
    })

    it('listens for pagehide while the call window is there, and no longer', () => {
      const add = jest.spyOn(window, 'addEventListener')
      const remove = jest.spyOn(window, 'removeEventListener')
      try {
        const { wrapper } = factory({ show: false })
        expect(add).toHaveBeenCalledWith('pagehide', wrapper.vm.onPageHide)
        jest.spyOn(wrapper.vm, 'cleanup').mockResolvedValue()
        wrapper.destroy()
        expect(remove).toHaveBeenCalledWith('pagehide', wrapper.vm.onPageHide)
      } finally {
        add.mockRestore()
        remove.mockRestore()
      }
    })
  })

  describe('computed edge cases', () => {
    it('activeChatTab matches the active group chat', () => {
      const { wrapper } = factory({
        show: true,
        groupId: 'g1',
        chat: { showChat: true, chatUserId: null, groupId: 'g1' },
      })
      expect(wrapper.vm.activeChatTab).toBe('group')
      expect(wrapper.vm.chatOpenForThisCall).toBe(true)
    })

    it('activeChatTab matches the conference chat of the call', () => {
      const { wrapper } = factory({
        show: true,
        groupId: 'g1',
        chatRoomId: 'room-1',
        chat: { showChat: true, chatUserId: null, groupId: null, roomId: 'room-1' },
      })
      expect(wrapper.vm.activeChatTab).toBe('call')
      expect(wrapper.vm.chatOpenForThisCall).toBe(true)
    })

    it('activeChatTab is null for a chat that is not of this call', () => {
      const { wrapper } = factory({
        show: true,
        groupId: 'g1',
        chatRoomId: 'room-1',
        chat: { showChat: true, chatUserId: null, groupId: 'g2', roomId: null },
      })
      expect(wrapper.vm.activeChatTab).toBeNull()
      expect(wrapper.vm.chatOpenForThisCall).toBe(false)
    })

    it('chatButtonUnread is silent while the conference chat is on screen', () => {
      const { wrapper } = factory({
        show: true,
        groupId: 'g1',
        chatRoomId: 'room-1',
        conferenceUnread: 3,
        chat: { showChat: true, chatUserId: null, groupId: null, roomId: 'room-1' },
      })
      expect(wrapper.vm.chatButtonUnread).toBe(0)
    })

    it('chatButtonUnread adds up both chats while neither is on screen', () => {
      const { wrapper } = factory({
        show: true,
        groupId: 'g1',
        chatRoomId: 'room-1',
        conferenceUnread: 3,
        groupChatUnread: 4,
      })
      expect(wrapper.vm.chatButtonUnread).toBe(7)
    })

    it('chatButtonUnread leaves out the chat that is on screen', () => {
      const unread = { conferenceUnread: 3, groupChatUnread: 4 }
      const callOpen = factory({
        show: true,
        groupId: 'g1',
        chatRoomId: 'room-1',
        ...unread,
        chat: { showChat: true, chatUserId: null, groupId: null, roomId: 'room-1' },
      })
      expect(callOpen.wrapper.vm.chatButtonUnread).toBe(4)

      const groupOpen = factory({
        show: true,
        groupId: 'g1',
        chatRoomId: 'room-1',
        ...unread,
        chat: { showChat: true, chatUserId: null, groupId: 'g1', roomId: null },
      })
      expect(groupOpen.wrapper.vm.chatButtonUnread).toBe(3)
    })

    it('chatButtonUnread shows the unread count while another chat or none is open', () => {
      const { wrapper } = factory({
        show: true,
        groupId: 'g1',
        chatRoomId: 'room-1',
        conferenceUnread: 3,
      })
      expect(wrapper.vm.chatButtonUnread).toBe(3)
    })
  })

  describe('bars on the videos', () => {
    const { computed } = VideoCall

    it('lie on the videos with the call maximized on a phone', () => {
      expect(
        computed.barsOverlay.call({ isMaximized: true, isMobile: true, mobileChatOpen: false }),
      ).toBe(true)
    })

    it('lie on the videos in fullscreen on a desktop as well', () => {
      expect(
        computed.barsOverlay.call({
          isMaximized: true,
          isMobile: false,
          inFullscreen: true,
          mobileChatOpen: false,
        }),
      ).toBe(true)
    })

    it('stay where they are with the chat open on a phone, on a desktop, in the parked window and before joining', () => {
      const overlay = (ctx) =>
        computed.barsOverlay.call({ isMobile: true, inFullscreen: false, ...ctx })
      expect(overlay({ isMaximized: true, mobileChatOpen: true })).toBe(false)
      expect(overlay({ isMaximized: true, isMobile: false, mobileChatOpen: false })).toBe(false)
      expect(overlay({ isMaximized: false, mobileChatOpen: false })).toBe(false)
    })

    it('move only when asked to around the maximized call on a desktop', () => {
      const manual = (ctx) =>
        computed.barsManual.call({
          isMaximized: true,
          isMobile: false,
          inFullscreen: false,
          phase: 'in-call',
          error: null,
          ...ctx,
        })
      expect(manual({})).toBe(true)
      expect(manual({ isMobile: true })).toBe(false)
      expect(manual({ isMaximized: false })).toBe(false)
      expect(manual({ inFullscreen: true })).toBe(false)
      expect(manual({ phase: 'connecting' })).toBe(false)
      expect(manual({ error: 'broken' })).toBe(false)
    })

    it('tell the page what its header and footer are to do', () => {
      const page = (ctx) =>
        computed.pageBars.call({ barsOverlay: false, barsManual: false, ...ctx })
      expect(page({ barsHidden: true, barsCollapsed: true })).toBe('normal')
      expect(page({ barsOverlay: true, barsHidden: false })).toBe('overlay')
      expect(page({ barsOverlay: true, barsHidden: true })).toBe('hidden')
      expect(page({ barsManual: true, barsCollapsed: false })).toBe('manual')
      expect(page({ barsManual: true, barsCollapsed: true })).toBe('collapsed')
      // In fullscreen they stay away, also where the bars lie in no overlay (chat open on a phone).
      expect(page({ inFullscreen: true, barsHidden: false })).toBe('hidden')
    })

    describe('on a desktop', () => {
      const maximizedCall = async () => {
        const built = factory({ show: true, minimized: false })
        await built.wrapper.setData({ phase: 'in-call' })
        return built
      }

      it('stand solid around the videos, with a button to move them away', async () => {
        const { wrapper } = await maximizedCall()
        const call = wrapper.find('.video-call')
        expect(call.classes()).toContain('video-call--bars-manual')
        expect(call.classes()).not.toContain('video-call--bars-overlay')
        expect(wrapper.find('[data-test="video-call-hide-bars"]').exists()).toBe(true)
        expect(wrapper.find('[data-test="video-call-show-bars"]').exists()).toBe(false)
      })

      it('do not move by themselves', async () => {
        jest.useFakeTimers()
        try {
          const { wrapper } = await maximizedCall()
          jest.advanceTimersByTime(10000)
          expect(wrapper.find('.video-call').classes()).not.toContain('video-call--bars-collapsed')
          expect(wrapper.vm.barsHidden).toBe(false)
        } finally {
          jest.useRealTimers()
        }
      })

      it('move away at the button and come back at the one left on the videos', async () => {
        const { wrapper, setPageBars } = await maximizedCall()
        await wrapper.find('[data-test="video-call-hide-bars"]').trigger('click')
        expect(wrapper.find('.video-call').classes()).toContain('video-call--bars-collapsed')
        expect(setPageBars).toHaveBeenLastCalledWith(expect.anything(), 'collapsed')
        await wrapper.find('[data-test="video-call-show-bars"]').trigger('click')
        expect(wrapper.find('.video-call').classes()).not.toContain('video-call--bars-collapsed')
        expect(setPageBars).toHaveBeenLastCalledWith(expect.anything(), 'manual')
      })

      it('are back for the next call', async () => {
        const { wrapper } = await maximizedCall()
        await wrapper.setData({ barsCollapsed: true })
        // The `show` watcher sees a call opened anew.
        wrapper.vm.$options.watch.show.handler.call(wrapper.vm, true, false)
        expect(wrapper.vm.barsCollapsed).toBe(false)
      })
    })

    describe('during a call', () => {
      let wrapper
      let setPageBars
      let chatEl

      const move = (target = document, clientY = 300) =>
        target.dispatchEvent(new MouseEvent('mousemove', { clientY, bubbles: true }))

      // On a phone, where they move by themselves.
      beforeEach(async () => {
        jest.useFakeTimers()
        ;({ wrapper, setPageBars } = factory({ show: true, minimized: false }))
        await wrapper.setData({ phase: 'in-call', windowWidth: 400 })
        chatEl = document.createElement('div')
        chatEl.className = 'video-call__sidebar'
        chatEl.appendChild(document.createElement('textarea'))
        document.body.appendChild(chatEl)
      })

      afterEach(() => {
        wrapper.destroy()
        chatEl.remove()
        jest.useRealTimers()
      })

      it('move out of the way once the mouse has rested for 4 seconds', async () => {
        expect(wrapper.find('.video-call').classes()).toContain('video-call--bars-overlay')
        jest.advanceTimersByTime(3999)
        expect(wrapper.vm.barsHidden).toBe(false)
        jest.advanceTimersByTime(1)
        await wrapper.vm.$nextTick()
        expect(wrapper.vm.barsHidden).toBe(true)
        expect(wrapper.find('.video-call').classes()).toContain('video-call--bars-hidden')
        expect(setPageBars).toHaveBeenLastCalledWith(expect.anything(), 'hidden')
      })

      it('come back when the mouse moves, and wait for it to rest again', () => {
        jest.advanceTimersByTime(4000)
        move()
        expect(wrapper.vm.barsHidden).toBe(false)
        jest.advanceTimersByTime(3000)
        move()
        jest.advanceTimersByTime(3000)
        expect(wrapper.vm.barsHidden).toBe(false)
        jest.advanceTimersByTime(1000)
        expect(wrapper.vm.barsHidden).toBe(true)
      })

      it('do not come back for reading and writing in the chat', () => {
        jest.advanceTimersByTime(4000)
        move(chatEl.firstChild)
        chatEl.firstChild.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }))
        expect(wrapper.vm.barsHidden).toBe(true)
      })

      it("come back from the chat when the mouse goes to the window's edge", () => {
        jest.advanceTimersByTime(4000)
        move(chatEl.firstChild, 10)
        expect(wrapper.vm.barsHidden).toBe(false)
      })

      it('stay while the device settings are open', async () => {
        await wrapper.setData({ showDeviceSettings: true })
        jest.advanceTimersByTime(8000)
        expect(wrapper.vm.barsHidden).toBe(false)
        await wrapper.setData({ showDeviceSettings: false })
        jest.advanceTimersByTime(4000)
        expect(wrapper.vm.barsHidden).toBe(true)
      })

      it('stay while a menu of the page header is open', () => {
        // An open OsDropdown's content, under <body> while open.
        const menu = document.createElement('div')
        menu.className = 'os-popover__content os-popover__content--open'
        menu.innerHTML =
          '<div class="os-popover__inner"><div class="os-dropdown__content"></div></div>'
        document.body.appendChild(menu)
        jest.advanceTimersByTime(8000)
        expect(wrapper.vm.barsHidden).toBe(false)
        menu.remove()
      })

      it('are back, and no longer watched for, once the call is parked', async () => {
        jest.advanceTimersByTime(4000)
        await wrapper.setData({ phase: 'connecting' })
        expect(wrapper.vm.barsHidden).toBe(false)
        await wrapper.setData({ phase: 'in-call' })
        await wrapper.setData({ error: 'broken' })
        jest.advanceTimersByTime(4000)
        expect(wrapper.vm.barsHidden).toBe(false)
      })

      describe('on a touch screen', () => {
        // The call is not attached to the document here, so what lands on its videos is
        // handed to the listener directly, as the document would.
        const tap = (target) =>
          wrapper.vm.onBarActivity({ type: 'pointerdown', pointerType: 'touch', target })
        let stage
        let tile

        beforeEach(() => {
          stage = wrapper.find('.video-call__stage').element
          tile = document.createElement('div')
          tile.className = 'video-tile'
          stage.appendChild(tile)
        })

        it('are switched away by a tap beside the tiles, and back by the next', () => {
          tap(stage)
          expect(wrapper.vm.barsHidden).toBe(true)
          tap(stage)
          expect(wrapper.vm.barsHidden).toBe(false)
          jest.advanceTimersByTime(4000)
          expect(wrapper.vm.barsHidden).toBe(true)
        })

        it('come back at a tap on a tile, which then is not spotlighted', () => {
          jest.advanceTimersByTime(4000)
          tap(tile)
          expect(wrapper.vm.barsHidden).toBe(false)
          wrapper.vm.onTileSelect({ key: 'anna' })
          expect(wrapper.vm.spotlightKey).toBeNull()
        })

        it('stay at a tap on a notice lying on the videos, on its text, sign or action', async () => {
          await wrapper.setData({ audioBlocked: true })
          const notice = wrapper.find('[data-test="video-call-audio-blocked"]')
          const targets = [
            notice.find('span').element,
            notice.find('.stub-osicon').element,
            notice.find('[data-test="video-call-enable-audio"]').element,
          ]
          targets.forEach((target) => {
            tap(target)
            expect(wrapper.vm.barsHidden).toBe(false)
          })
        })

        // The bars coming in would lie over the controls of the top tile, and catch the tap.
        it("stay as they are at a tap on a tile's controls or the menu they open", () => {
          const controls = document.createElement('div')
          controls.className = 'video-tile__controls'
          tile.appendChild(controls)
          const menu = document.createElement('div')
          menu.className = 'video-tile__menu-popover'
          document.body.appendChild(menu)
          const eye = document.createElement('button')
          eye.className = 'video-tile__show-video'
          tile.appendChild(eye)

          jest.advanceTimersByTime(4000)
          tap(controls)
          tap(menu)
          tap(eye)
          expect(wrapper.vm.barsHidden).toBe(true)

          tap(stage)
          tap(controls)
          expect(wrapper.vm.barsHidden).toBe(false)
          menu.remove()
        })

        it('stay at a tap on a tile, which is spotlighted as ever', () => {
          tap(tile)
          expect(wrapper.vm.barsHidden).toBe(false)
          wrapper.vm.onTileSelect({ key: 'anna' })
          expect(wrapper.vm.spotlightKey).toBe('anna')
        })

        it('hear a tap through the document', () => {
          // The call is not attached to the document, so a stage of its own is.
          const attachedStage = document.createElement('div')
          attachedStage.className = 'video-call__stage'
          document.body.appendChild(attachedStage)
          const touch = () => {
            const event = new Event('pointerdown', { bubbles: true })
            Object.defineProperty(event, 'pointerType', { value: 'touch' })
            attachedStage.dispatchEvent(event)
          }
          touch()
          expect(wrapper.vm.barsHidden).toBe(true)
          touch()
          expect(wrapper.vm.barsHidden).toBe(false)
          attachedStage.remove()
        })

        it('come back at a key pressed right after a tap', () => {
          tap(stage)
          expect(wrapper.vm.barsHidden).toBe(true)
          document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }))
          expect(wrapper.vm.barsHidden).toBe(false)
        })

        it('spotlight a tile clicked with the mouse after a tap beside the tiles', () => {
          jest.advanceTimersByTime(4000)
          tap(stage)
          expect(wrapper.vm.barsHidden).toBe(false)
          wrapper.vm.onBarActivity({ type: 'pointerdown', pointerType: 'mouse', target: tile })
          wrapper.vm.onTileSelect({ key: 'anna' })
          expect(wrapper.vm.spotlightKey).toBe('anna')
        })

        it('ignore the mouse events the browser makes up after a tap', () => {
          tap(stage)
          move()
          wrapper.vm.onBarActivity({ type: 'focusin', target: tile })
          expect(wrapper.vm.barsHidden).toBe(true)
          jest.advanceTimersByTime(800)
          move()
          expect(wrapper.vm.barsHidden).toBe(false)
        })

        it("stay while the page's menu is open", () => {
          const menu = document.createElement('div')
          menu.className = 'mobil-header-box--open'
          document.body.appendChild(menu)
          jest.advanceTimersByTime(8000)
          expect(wrapper.vm.barsHidden).toBe(false)
          menu.remove()
        })
      })

      it("leave the page's header and footer as they were when the call goes", () => {
        wrapper.destroy()
        expect(setPageBars).toHaveBeenLastCalledWith(expect.anything(), 'normal')
      })
    })
  })

  describe('fullscreen', () => {
    let fullscreenElement
    const fullscreenChanged = () => document.dispatchEvent(new Event('fullscreenchange'))

    beforeEach(() => {
      fullscreenElement = null
      Object.defineProperty(document, 'fullscreenEnabled', { value: true, configurable: true })
      Object.defineProperty(document, 'fullscreenElement', {
        get: () => fullscreenElement,
        configurable: true,
      })
      document.documentElement.requestFullscreen = jest.fn(async () => {
        fullscreenElement = document.documentElement
        fullscreenChanged()
      })
      document.exitFullscreen = jest.fn(async () => {
        fullscreenElement = null
        fullscreenChanged()
      })
    })

    afterEach(() => {
      delete document.fullscreenEnabled
      delete document.fullscreenElement
      delete document.documentElement.requestFullscreen
      delete document.exitFullscreen
    })

    const maximizedCall = async () => {
      const built = factory({ show: true, minimized: false })
      await built.wrapper.setData({ phase: 'in-call' })
      return built
    }
    const button = (wrapper) => wrapper.find('[data-test="video-call-fullscreen"]')

    it('is offered for the maximized call on a desktop', async () => {
      const { wrapper } = await maximizedCall()
      expect(button(wrapper).exists()).toBe(true)
      expect(wrapper.vm.fullscreenLabel).toBe('videoCall.enterFullscreen')
    })

    it('is offered on a phone whose browser can, and keeps the page header away', async () => {
      const { wrapper, setPageBars } = await maximizedCall()
      await wrapper.setData({ windowWidth: 400 })
      expect(wrapper.vm.isMobile).toBe(true)
      expect(button(wrapper).exists()).toBe(true)
      await wrapper.vm.toggleFullscreen()
      await wrapper.setData({ barsHidden: false })
      expect(wrapper.vm.pageBars).toBe('hidden')
      expect(setPageBars).toHaveBeenLastCalledWith(expect.anything(), 'hidden')
    })

    it('is not offered where the browser cannot, nor before joining', async () => {
      const { wrapper } = await maximizedCall()
      await wrapper.setData({ canFullscreen: false })
      expect(button(wrapper).exists()).toBe(false)
      await wrapper.setData({ canFullscreen: true, phase: 'prejoin' })
      expect(button(wrapper).exists()).toBe(false)
    })

    it('puts the whole page in fullscreen, and keeps its header and footer away', async () => {
      const { wrapper, setPageBars } = await maximizedCall()
      await button(wrapper).trigger('click')
      await wrapper.vm.$nextTick()
      expect(document.documentElement.requestFullscreen).toHaveBeenCalled()
      expect(wrapper.vm.inFullscreen).toBe(true)
      expect(wrapper.vm.fullscreenLabel).toBe('videoCall.exitFullscreen')
      expect(wrapper.find('.video-call').classes()).toContain('video-call--fullscreen')
      expect(setPageBars).toHaveBeenLastCalledWith(expect.anything(), 'hidden')
    })

    it('ends at a second click', async () => {
      const { wrapper } = await maximizedCall()
      await wrapper.vm.toggleFullscreen()
      await wrapper.vm.toggleFullscreen()
      expect(document.exitFullscreen).toHaveBeenCalled()
      expect(wrapper.vm.inFullscreen).toBe(false)
    })

    it('follows the browser ending it (Esc)', async () => {
      const { wrapper } = await maximizedCall()
      await wrapper.vm.toggleFullscreen()
      fullscreenElement = null
      fullscreenChanged()
      expect(wrapper.vm.inFullscreen).toBe(false)
    })

    it('ends when the call is parked', async () => {
      const { wrapper } = factory({ show: true })
      await wrapper.setData({ phase: 'in-call' })
      await wrapper.vm.toggleFullscreen()
      wrapper.vm.$store.commit('videoCall/SET_MINIMIZED', true)
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.isMaximized).toBe(false)
      expect(document.exitFullscreen).toHaveBeenCalled()
      expect(wrapper.vm.inFullscreen).toBe(false)
    })

    it('ends when the call is connecting anew', async () => {
      const { wrapper } = await maximizedCall()
      await wrapper.vm.toggleFullscreen()
      await wrapper.setData({ phase: 'connecting' })
      expect(document.exitFullscreen).toHaveBeenCalled()
    })

    it('ends again when the call was parked while the browser was still entering it', async () => {
      const { wrapper } = await maximizedCall()
      let enter
      document.documentElement.requestFullscreen = jest.fn(
        () =>
          new Promise((resolve) => {
            enter = () => {
              fullscreenElement = document.documentElement
              fullscreenChanged()
              resolve()
            }
          }),
      )
      const entering = wrapper.vm.toggleFullscreen()
      await wrapper.setData({ phase: 'connecting' })
      expect(document.exitFullscreen).not.toHaveBeenCalled()
      enter()
      await entering
      expect(document.exitFullscreen).toHaveBeenCalled()
      expect(wrapper.vm.inFullscreen).toBe(false)
    })

    it('ends again when the call was gone from the page while the browser was still entering it', async () => {
      const { wrapper } = await maximizedCall()
      let enter
      document.documentElement.requestFullscreen = jest.fn(
        () =>
          new Promise((resolve) => {
            enter = () => {
              fullscreenElement = document.documentElement
              fullscreenChanged()
              resolve()
            }
          }),
      )
      // A call being left: the media server has yet to confirm the disconnect, so leaving
      // has not reset the call's phase when the browser reports fullscreen.
      wrapper.vm.room = { localParticipant: null, disconnect: () => new Promise(() => {}) }
      const entering = wrapper.vm.toggleFullscreen()
      wrapper.destroy()
      expect(document.exitFullscreen).not.toHaveBeenCalled()
      enter()
      await entering
      expect(document.exitFullscreen).toHaveBeenCalled()
      expect(fullscreenElement).toBe(null)
    })

    it('neither takes nor ends the fullscreen of something else on the page', async () => {
      const { wrapper } = await maximizedCall()
      fullscreenElement = document.createElement('video')
      fullscreenChanged()
      expect(wrapper.vm.inFullscreen).toBe(false)
      wrapper.vm.exitFullscreen()
      expect(document.exitFullscreen).not.toHaveBeenCalled()
      await wrapper.vm.toggleFullscreen()
      expect(document.documentElement.requestFullscreen).toHaveBeenCalled()
      expect(wrapper.vm.inFullscreen).toBe(true)
    })

    it('stays as it is when the browser refuses', async () => {
      const { wrapper } = await maximizedCall()
      document.documentElement.requestFullscreen = jest.fn(() => Promise.reject(new Error('no')))
      await expect(wrapper.vm.toggleFullscreen()).resolves.toBeUndefined()
      expect(wrapper.vm.inFullscreen).toBe(false)
    })
  })

  describe('bars of the parked window', () => {
    const parkedCall = async () => {
      const built = factory({ show: true, minimized: true })
      await built.wrapper.setData({ phase: 'in-call' })
      return built
    }

    it('lie on the videos, and the number of participants stays in their place', async () => {
      const { wrapper } = await parkedCall()
      expect(wrapper.find('.video-call').classes()).toContain('video-call--parked-bars')
      expect(wrapper.find('[data-test="video-call-parked-count"]').exists()).toBe(true)
    })

    it('are held while the device settings are open', async () => {
      const { wrapper } = await parkedCall()
      expect(wrapper.find('.video-call').classes()).not.toContain('video-call--bars-held')
      await wrapper.setData({ showDeviceSettings: true })
      expect(wrapper.find('.video-call').classes()).toContain('video-call--bars-held')
    })

    it('are held while the mouse is on the window', async () => {
      const { wrapper } = await parkedCall()
      const call = wrapper.find('.video-call')
      await call.trigger('mouseenter')
      expect(call.classes()).toContain('video-call--bars-held')
      await call.trigger('mouseleave')
      expect(call.classes()).not.toContain('video-call--bars-held')
    })

    it('know whether they are drawn by Chromium, which slides them without blur', async () => {
      const { wrapper } = await parkedCall()
      expect(wrapper.find('.video-call').classes()).not.toContain('video-call--chromium')
      Object.defineProperty(global.navigator, 'userAgentData', {
        value: { brands: [{ brand: 'Chromium', version: '140' }] },
        configurable: true,
      })
      try {
        const chromium = await parkedCall()
        expect(chromium.wrapper.find('.video-call').classes()).toContain('video-call--chromium')
      } finally {
        delete global.navigator.userAgentData
      }
    })

    it('are not those of a maximized call', async () => {
      const { wrapper } = factory({ show: true, minimized: false })
      await wrapper.setData({ phase: 'in-call' })
      expect(wrapper.find('.video-call').classes()).not.toContain('video-call--parked-bars')
      expect(wrapper.find('[data-test="video-call-parked-count"]').exists()).toBe(false)
    })
  })

  describe('notices of the parked window', () => {
    const call = async ({ minimized = true, ...data } = {}) => {
      const built = factory({ show: true, minimized })
      await built.wrapper.setData({ phase: 'in-call', ...data })
      return built
    }
    const notices = (wrapper) => wrapper.find('[data-test="video-call-notices"]')
    const toggle = (wrapper) => wrapper.find('[data-test="video-call-notices-toggle"]')
    const marker = (wrapper) => wrapper.find('[data-test="video-call-parked-notices"]')

    it('are folded behind a button in the header, and still there to be announced', async () => {
      const { wrapper } = await call({ reconnecting: true })
      expect(notices(wrapper).classes()).toContain('video-call__notices--collapsed')
      expect(wrapper.find('[data-test="video-call-reconnecting"]').exists()).toBe(true)
      expect(toggle(wrapper).attributes()).toMatchObject({
        'aria-expanded': 'false',
        'aria-controls': 'video-call-notices',
        'aria-label': 'videoCall.showNotices',
        variant: 'warning',
      })
      expect(notices(wrapper).attributes('id')).toBe('video-call-notices')
    })

    it('unfold and fold again with the button', async () => {
      const { wrapper } = await call({ reconnecting: true })
      await toggle(wrapper).trigger('click')
      expect(notices(wrapper).classes()).not.toContain('video-call__notices--collapsed')
      expect(toggle(wrapper).attributes()).toMatchObject({
        'aria-expanded': 'true',
        'aria-label': 'videoCall.hideNotices',
      })
      await toggle(wrapper).trigger('click')
      expect(notices(wrapper).classes()).toContain('video-call__notices--collapsed')
    })

    it('leave a mark beside the count while folded, for the header is away', async () => {
      const { wrapper } = await call({ reconnecting: true })
      expect(marker(wrapper).exists()).toBe(true)
      await toggle(wrapper).trigger('click')
      expect(marker(wrapper).exists()).toBe(false)
    })

    it.each(['cpuConstrained', 'cpuStrained'])(
      'are folded and marked for the coarse cameras alone too (%s)',
      async (flag) => {
        const { wrapper } = await call({ [flag]: true })
        // Only informing, they do not unfold by themselves — so the way to them must be there.
        expect(notices(wrapper).classes()).toContain('video-call__notices--collapsed')
        expect(marker(wrapper).exists()).toBe(true)
        await toggle(wrapper).trigger('click')
        expect(notices(wrapper).classes()).not.toContain('video-call__notices--collapsed')
      },
    )

    it('unfold by themselves for a warning, each time one comes up', async () => {
      const { wrapper } = await call({ reconnecting: true })
      await wrapper.setData({ micProblem: true })
      expect(notices(wrapper).classes()).not.toContain('video-call__notices--collapsed')
      await toggle(wrapper).trigger('click')
      expect(notices(wrapper).classes()).toContain('video-call__notices--collapsed')
      await wrapper.setData({ micProblem: false })
      await wrapper.setData({ micProblem: true })
      expect(notices(wrapper).classes()).not.toContain('video-call__notices--collapsed')
    })

    it('unfold for a new warning while one the user folded away stays', async () => {
      const { wrapper } = await call({ micProblem: true })
      await toggle(wrapper).trigger('click')
      expect(notices(wrapper).classes()).toContain('video-call__notices--collapsed')
      await wrapper.setData({ audioBlocked: true })
      expect(notices(wrapper).classes()).not.toContain('video-call__notices--collapsed')
    })

    it('start folded again once there was nothing to say', async () => {
      const { wrapper } = await call({ reconnecting: true })
      await toggle(wrapper).trigger('click')
      await wrapper.setData({ reconnecting: false })
      expect(notices(wrapper).findAllComponents(CallNotice)).toHaveLength(0)
      expect(toggle(wrapper).exists()).toBe(false)
      await wrapper.setData({ audioOnly: true })
      expect(notices(wrapper).classes()).toContain('video-call__notices--collapsed')
    })

    it('are announced from live regions that are there before they have anything to say', async () => {
      const { wrapper } = await call({ minimized: false })
      const alert = () => wrapper.find('[data-test="video-call-notices-alert"]')
      const status = () => wrapper.find('[data-test="video-call-notices-status"]')
      const [alertEl, statusEl] = [alert().element, status().element]
      expect(alert().attributes('role')).toBe('alert')
      expect(status().attributes('role')).toBe('status')
      expect(alert().findAllComponents(CallNotice)).toHaveLength(0)
      expect(status().findAllComponents(CallNotice)).toHaveLength(0)
      // A notice already shows when the connection drops: the drop is said into the same
      // region, not by one inserted along with it.
      await wrapper.setData({ audioOnly: true })
      await wrapper.setData({ reconnecting: true, micProblem: true })
      expect(status().element).toBe(statusEl)
      expect(alert().element).toBe(alertEl)
      expect(status().find('[data-test="video-call-reconnecting"]').exists()).toBe(true)
      expect(alert().find('[data-test="video-call-mic-problem"]').exists()).toBe(true)
      // What stands in the user's way, on top.
      expect(notices(wrapper).element.firstElementChild).toBe(alertEl)
      // Coarse cameras only inform.
      await wrapper.setData({ cpuConstrained: true })
      expect(status().find('[data-test="video-call-cpu-relief"]').exists()).toBe(true)
      await wrapper.setData({ cpuConstrained: false, cpuStrained: true })
      expect(status().find('[data-test="video-call-cpu-strained"]').exists()).toBe(true)
    })

    it('are not folded in the maximized call, which has room for them', async () => {
      const { wrapper } = await call({ minimized: false, reconnecting: true })
      expect(notices(wrapper).classes()).not.toContain('video-call__notices--collapsed')
      expect(toggle(wrapper).exists()).toBe(false)
      expect(marker(wrapper).exists()).toBe(false)
    })
  })

  describe('chat on a phone', () => {
    const { computed } = VideoCall
    const tile = (overrides) => ({ isLocal: false, isScreen: false, ...overrides })
    const me = tile({ key: 'me', identity: 'me', isLocal: true })
    const anna = tile({ key: 'anna', identity: 'anna' })
    const ben = tile({ key: 'ben', identity: 'ben' })
    const bensScreen = tile({ key: 'ben-screen', identity: 'ben', isScreen: true })

    it('shows the chat inside the call on a phone as well', () => {
      const ctx = { phase: 'in-call', chatOpenForThisCall: true, parked: false }
      expect(computed.showChatSidebar.call(ctx)).toBe(true)
      expect(computed.mobileChatOpen.call({ isMobile: true, showChatSidebar: true })).toBe(true)
      expect(computed.mobileChatOpen.call({ isMobile: false, showChatSidebar: true })).toBe(false)
      expect(computed.mobileChatOpen.call({ isMobile: true, showChatSidebar: false })).toBe(false)
    })

    it('drops the labels of the controls on a phone, but not their size', () => {
      const phone = { parked: false, isMobile: true, phase: 'in-call' }
      expect(computed.iconOnly.call(phone)).toBe(true)
      expect(VideoCall.methods.iconOnlyTooltip.call(phone, 'Mute')).toBe('')
      expect(VideoCall.methods.controlTooltip.call(phone, 'Headset: turn off')).toBe('')
    })

    it('names a control by its visible label too, while it shows one', () => {
      const name = (iconOnly, label, action) =>
        VideoCall.methods.controlName.call({ iconOnly }, label, action)
      expect(name(false, 'Microphone', 'Headset: turn off')).toBe('Microphone, Headset: turn off')
      // Not twice where the action has it already.
      expect(name(false, 'Microphone', 'Microphone: turn off')).toBe('Microphone: turn off')
      expect(name(false, 'Screen', 'Share your screen, a window or a tab')).toBe(
        'Share your screen, a window or a tab',
      )
      // Without a label to see, the action alone.
      expect(name(true, 'Microphone', 'Headset: turn off')).toBe('Headset: turn off')
    })

    it('drops the labels in the parked window, and offers them as tooltips', () => {
      const parkedWindow = { parked: true, isMobile: false, phase: 'in-call' }
      expect(computed.iconOnly.call(parkedWindow)).toBe(true)
      expect(VideoCall.methods.iconOnlyTooltip.call(parkedWindow, 'Mute')).toBe('Mute')
    })

    it('spells the controls out on a desktop with the call maximized', () => {
      expect(
        computed.iconOnly.call({
          parked: false,
          isMobile: false,
          phase: 'in-call',
          controlsCrowded: false,
        }),
      ).toBe(false)
    })

    it('drops the labels on a desktop where they would take a second row', () => {
      const desktop = { parked: false, isMobile: false, phase: 'in-call', controlsCrowded: true }
      expect(computed.iconOnly.call(desktop)).toBe(true)
      const crowded = (controlsWidth, labeledControlsWidth, isMobile = false) =>
        computed.controlsCrowded.call({ controlsWidth, labeledControlsWidth, isMobile })
      expect(crowded(500, 640)).toBe(true)
      expect(crowded(700, 640)).toBe(false)
      // Not measured yet, or a phone, which has its own rule.
      expect(crowded(500, 0)).toBe(false)
      expect(crowded(0, 640)).toBe(false)
      expect(crowded(500, 640, true)).toBe(false)
    })

    describe('measureControls', () => {
      let getComputedStyleSpy

      afterEach(() => {
        getComputedStyleSpy?.mockRestore()
      })

      it('measures the control bar and what its labeled buttons need in one row', async () => {
        const { wrapper } = factory({ show: true, minimized: false })
        await wrapper.setData({ phase: 'in-call', windowWidth: 1200 })
        const bar = wrapper.find('.video-call__controls').element
        const items = Array.from(bar.children)
        items.forEach((item) => Object.defineProperty(item, 'offsetWidth', { value: 100 }))
        const width = (value) =>
          Object.defineProperty(bar, 'clientWidth', { value, configurable: true })
        getComputedStyleSpy = jest
          .spyOn(window, 'getComputedStyle')
          .mockReturnValue({ columnGap: '8px', paddingLeft: '10px', paddingRight: '10px' })
        const needed = items.length * 100 + 8 * (items.length - 1) + 20

        width(needed - 1)
        wrapper.vm.measureControls()
        expect(wrapper.vm.controlsWidth).toBe(needed - 1)
        expect(wrapper.vm.labeledControlsWidth).toBe(needed)
        expect(wrapper.vm.iconOnly).toBe(true)

        width(needed + 100)
        wrapper.vm.measureControls()
        expect(wrapper.vm.controlsWidth).toBe(needed + 100)
        expect(wrapper.vm.iconOnly).toBe(false)
        wrapper.destroy()
      })
    })

    it('never parks the call on a phone', () => {
      expect(computed.parked.call({ phase: 'in-call', minimized: true, isMobile: true })).toBe(
        false,
      )
      expect(computed.parked.call({ phase: 'in-call', minimized: true, isMobile: false })).toBe(
        true,
      )
    })

    it('keeps the chat out of the parked window', () => {
      const ctx = { phase: 'in-call', chatOpenForThisCall: true, parked: true }
      expect(computed.showChatSidebar.call(ctx)).toBe(false)
    })

    it('shrinks the stage to a single tile beside the chat', () => {
      expect(computed.singleTile.call({ isMaximized: true, mobileChatOpen: true })).toBe(true)
      expect(computed.singleTile.call({ isMaximized: true, mobileChatOpen: false })).toBe(false)
      expect(computed.singleTile.call({ isMaximized: false, mobileChatOpen: false })).toBe(true)
      expect(computed.stageLayoutClass.call({ singleTile: true, spotlightTile: anna })).toBe(
        'video-call__single',
      )
      expect(computed.gridStyleConditional.call({ singleTile: true, gridStyle: {} })).toBeNull()
    })

    it('keeps the grid and the spotlight for the full stage', () => {
      expect(computed.stageLayoutClass.call({ singleTile: false, spotlightTile: null })).toBe(
        'video-call__grid',
      )
      expect(computed.stageLayoutClass.call({ singleTile: false, spotlightTile: anna })).toBe(
        'video-call__stage--spotlight',
      )
    })

    it('shows whoever spoke last, by their camera rather than their screen', () => {
      const ctx = {
        tiles: [me, anna, bensScreen, ben],
        lastRemoteSpeakerId: 'ben',
        primaryTile: anna,
      }
      expect(computed.speakerTile.call(ctx)).toBe(ben)
    })

    it('shows what the parked window would before anybody has spoken', () => {
      const ctx = { tiles: [me, anna, ben], lastRemoteSpeakerId: null, primaryTile: anna }
      expect(computed.speakerTile.call(ctx)).toBe(anna)
    })

    it('falls back when the last speaker has left', () => {
      const ctx = { tiles: [me, anna], lastRemoteSpeakerId: 'ben', primaryTile: anna }
      expect(computed.speakerTile.call(ctx)).toBe(anna)
    })

    it('picks the speaker beside the chat and the primary tile in the parked window', () => {
      const ctx = { speakerTile: ben, primaryTile: anna }
      expect(computed.soloTile.call({ ...ctx, mobileChatOpen: true })).toBe(ben)
      expect(computed.soloTile.call({ ...ctx, mobileChatOpen: false })).toBe(anna)
    })

    it('remembers the remote participant heard last, not the user themselves', () => {
      const ctx = { tiles: [me, anna, ben], lastRemoteSpeakerId: null }
      VideoCall.watch.activeSpeakerIds.call(ctx, ['me'])
      expect(ctx.lastRemoteSpeakerId).toBeNull()
      VideoCall.watch.activeSpeakerIds.call(ctx, ['me', 'ben'])
      expect(ctx.lastRemoteSpeakerId).toBe('ben')
      // Silence does not take the face away.
      VideoCall.watch.activeSpeakerIds.call(ctx, [])
      expect(ctx.lastRemoteSpeakerId).toBe('ben')
    })
  })

  describe('joinCallChat', () => {
    const room = { name: 'the room' }
    const context = (mutate, overrides = {}) => ({
      groupId: 'g1',
      room,
      $apollo: { mutate },
      setChatRoomId: jest.fn(),
      joinCallChat: jest.fn(),
      callChatRetryTimer: null,
      callChatAsks: 0,
      loadConferenceUnread: jest.fn(),
      cancelCallChatRetry: VideoCall.methods.cancelCallChatRetry,
      ...overrides,
    })

    afterEach(() => {
      jest.useRealTimers()
    })

    it('stores the conference chat room the server returns', async () => {
      const ctx = context(
        jest.fn().mockResolvedValue({ data: { joinGroupVideoCallChat: 'room-1' } }),
      )
      await VideoCall.methods.joinCallChat.call(ctx, room)
      expect(ctx.$apollo.mutate.mock.calls[0][0].variables).toEqual({ groupId: 'g1' })
      expect(ctx.setChatRoomId).toHaveBeenCalledWith('room-1')
      expect(ctx.loadConferenceUnread).toHaveBeenCalledWith('room-1')
    })

    it('asks for nothing unread where the server gives no chat', async () => {
      const ctx = context(jest.fn().mockResolvedValue({ data: { joinGroupVideoCallChat: null } }))
      await VideoCall.methods.joinCallChat.call(ctx, room)
      expect(ctx.setChatRoomId).toHaveBeenCalledWith(null)
      expect(ctx.loadConferenceUnread).not.toHaveBeenCalled()
    })

    it('drops an answer for a call that has been left meanwhile', async () => {
      const ctx = context(
        jest.fn().mockResolvedValue({ data: { joinGroupVideoCallChat: 'room-1' } }),
        { room: null },
      )
      await VideoCall.methods.joinCallChat.call(ctx, room)
      expect(ctx.setChatRoomId).not.toHaveBeenCalled()
    })

    it('drops an older answer that arrives after a newer one', async () => {
      let answerFirst
      const mutate = jest
        .fn()
        .mockReturnValueOnce(
          new Promise((resolve) => {
            answerFirst = () => resolve({ data: { joinGroupVideoCallChat: 'room-old' } })
          }),
        )
        .mockResolvedValueOnce({ data: { joinGroupVideoCallChat: 'room-new' } })
      const ctx = context(mutate)
      const first = VideoCall.methods.joinCallChat.call(ctx, room)
      await VideoCall.methods.joinCallChat.call(ctx, room)
      answerFirst()
      await first
      expect(ctx.setChatRoomId.mock.calls).toEqual([['room-new']])
    })

    it('asks again after a failure, and gives up after the last attempt', async () => {
      jest.useFakeTimers()
      const ctx = context(jest.fn().mockRejectedValue(new Error('not in call yet')))
      await VideoCall.methods.joinCallChat.call(ctx, room)
      jest.runOnlyPendingTimers()
      expect(ctx.joinCallChat).toHaveBeenCalledWith(room, 2)

      ctx.joinCallChat.mockClear()
      await VideoCall.methods.joinCallChat.call(ctx, room, 3)
      jest.runOnlyPendingTimers()
      expect(ctx.joinCallChat).not.toHaveBeenCalled()
      expect(ctx.setChatRoomId).not.toHaveBeenCalled()
    })

    it('does not ask again once the retry has been called off', async () => {
      jest.useFakeTimers()
      const ctx = context(jest.fn().mockRejectedValue(new Error('not in call yet')))
      await VideoCall.methods.joinCallChat.call(ctx, room)
      expect(ctx.callChatRetryTimer).not.toBeNull()

      VideoCall.methods.cancelCallChatRetry.call(ctx)
      jest.runOnlyPendingTimers()

      expect(ctx.callChatRetryTimer).toBeNull()
      expect(ctx.joinCallChat).not.toHaveBeenCalled()
    })

    it('keeps one retry pending, not one per failure', async () => {
      jest.useFakeTimers()
      const ctx = context(jest.fn().mockRejectedValue(new Error('not in call yet')))
      await VideoCall.methods.joinCallChat.call(ctx, room)
      await VideoCall.methods.joinCallChat.call(ctx, room)
      jest.runOnlyPendingTimers()

      expect(ctx.joinCallChat).toHaveBeenCalledTimes(1)
    })

    it('calls a pending retry off when the call is left, before hanging up', async () => {
      jest.useFakeTimers()
      const { wrapper } = factory({ show: false })
      const retry = jest.fn()
      wrapper.vm.callChatRetryTimer = setTimeout(retry, 2000)
      // Hanging up takes a moment; the retry must be gone before that moment begins.
      let pendingWhileHangingUp
      wrapper.vm.room = {
        localParticipant: null,
        disconnect: jest.fn(async () => {
          pendingWhileHangingUp = wrapper.vm.callChatRetryTimer
        }),
      }

      await wrapper.vm.cleanup()
      jest.runOnlyPendingTimers()

      expect(pendingWhileHangingUp).toBeNull()
      expect(retry).not.toHaveBeenCalled()
    })
  })

  describe('conference chat', () => {
    const subscription = () => {
      const handlers = {}
      const unsubscribe = jest.fn()
      const $apollo = {
        subscribe: jest.fn(() => ({
          subscribe: (given) => {
            Object.assign(handlers, given)
            return { unsubscribe }
          },
        })),
      }
      return { handlers, unsubscribe, $apollo }
    }

    it('listens for the length of the call, and stops when told to', () => {
      const { handlers, unsubscribe, $apollo } = subscription()
      const ctx = { callChatsSub: null, onCallChatUpdated: jest.fn(), $apollo }
      VideoCall.methods.watchCallChats.call(ctx, true)
      handlers.next({ data: { roomUpdated: { id: 'room-1', unreadCount: 2 } } })
      expect(ctx.onCallChatUpdated).toHaveBeenCalledWith({ id: 'room-1', unreadCount: 2 })

      VideoCall.methods.watchCallChats.call(ctx, false)
      expect(unsubscribe).toHaveBeenCalled()
      expect(ctx.callChatsSub).toBeNull()
    })

    it('leaves the call alone when listening cannot be set up', () => {
      const ctx = {
        callChatsSub: null,
        $apollo: {
          subscribe: () => {
            throw new Error('no socket')
          },
        },
      }
      expect(() => VideoCall.methods.watchCallChats.call(ctx, true)).not.toThrow()
      expect(ctx.callChatsSub).toBeNull()
    })

    describe("the group's rights while the call runs", () => {
      const context = ($apollo, overrides = {}) => ({
        groupRightsSub: null,
        groupId: 'g1',
        loadModerationPermission: jest.fn(),
        loadGroupChatUnread: jest.fn(),
        $apollo,
        ...overrides,
      })

      it('asks for them anew whenever they change, and stops when told to', () => {
        const { handlers, unsubscribe, $apollo } = subscription()
        const ctx = context($apollo)
        VideoCall.methods.watchGroupRights.call(ctx, true)
        expect($apollo.subscribe).toHaveBeenCalledWith(
          expect.objectContaining({ variables: { groupId: 'g1' } }),
        )

        handlers.next({ data: { groupPermissionsChanged: { groupId: 'g1' } } })
        expect(ctx.loadModerationPermission).toHaveBeenCalled()
        expect(ctx.loadGroupChatUnread).toHaveBeenCalled()

        VideoCall.methods.watchGroupRights.call(ctx, false)
        expect(unsubscribe).toHaveBeenCalled()
        expect(ctx.groupRightsSub).toBeNull()
      })

      it('listens to nothing without a group', () => {
        const { $apollo } = subscription()
        const ctx = context($apollo, { groupId: null })
        VideoCall.methods.watchGroupRights.call(ctx, true)
        expect($apollo.subscribe).not.toHaveBeenCalled()
      })

      it('leaves the call alone when listening cannot be set up', () => {
        const ctx = context({
          subscribe: () => {
            throw new Error('no socket')
          },
        })
        expect(() => VideoCall.methods.watchGroupRights.call(ctx, true)).not.toThrow()
        expect(ctx.groupRightsSub).toBeNull()
      })
    })

    describe('unread counts of the two chats', () => {
      const context = (overrides = {}) => ({
        chatRoomId: 'room-1',
        groupChatRoomId: 'group-room',
        conferenceUnreadPushes: 0,
        groupChatUnreadPushes: 0,
        setConferenceUnread: jest.fn(),
        setGroupChatUnread: jest.fn(),
        loadGroupChatUnread: jest.fn(),
        ...overrides,
      })
      const update = (ctx, room) => VideoCall.methods.onCallChatUpdated.call(ctx, room)

      it('counts the conference chat by its room', () => {
        const ctx = context()
        update(ctx, { id: 'room-1', unreadCount: 2 })
        expect(ctx.setConferenceUnread).toHaveBeenCalledWith(2)
        expect(ctx.setGroupChatUnread).not.toHaveBeenCalled()
        expect(ctx.conferenceUnreadPushes).toBe(1)
        expect(ctx.groupChatUnreadPushes).toBe(0)
      })

      it('counts the chat of the group by its room', () => {
        const ctx = context()
        update(ctx, { id: 'group-room', unreadCount: 5 })
        expect(ctx.setGroupChatUnread).toHaveBeenCalledWith(5)
        expect(ctx.setConferenceUnread).not.toHaveBeenCalled()
        expect(ctx.groupChatUnreadPushes).toBe(1)
        expect(ctx.conferenceUnreadPushes).toBe(0)
      })

      it('leaves every other room alone', () => {
        const ctx = context()
        update(ctx, { id: 'another-room', unreadCount: 7 })
        update(ctx, null)
        expect(ctx.setConferenceUnread).not.toHaveBeenCalled()
        expect(ctx.setGroupChatUnread).not.toHaveBeenCalled()
        expect(ctx.loadGroupChatUnread).not.toHaveBeenCalled()
      })

      it('asks for the room of the group while it is not known yet', () => {
        const ctx = context({ groupChatRoomId: null })
        update(ctx, { id: 'maybe-the-new-group-room', unreadCount: 1 })
        expect(ctx.loadGroupChatUnread).toHaveBeenCalledTimes(1)
      })
    })

    describe('loading the chat of the group', () => {
      const context = (query, overrides = {}) => ({
        groupId: 'g1',
        phase: 'in-call',
        groupChatRoomId: null,
        groupChatUnreadPushes: 0,
        $apollo: { query },
        setGroupChatUnread: jest.fn(),
        readGroupChatUnread(groupId) {
          return VideoCall.methods.readGroupChatUnread.call(this, groupId)
        },
        ...overrides,
      })
      const load = (ctx) => VideoCall.methods.loadGroupChatUnread.call(ctx)

      it('reads one after the other, so a read after a rights change is not handed an older one', async () => {
        let answerFirst
        const query = jest
          .fn()
          .mockImplementationOnce(() => new Promise((resolve) => (answerFirst = resolve)))
          .mockResolvedValueOnce({ data: { Room: [{ id: 'group-room', unreadCount: 2 }] } })
        const ctx = context(query)

        const first = load(ctx)
        const second = load(ctx)
        await Promise.resolve()
        expect(query).toHaveBeenCalledTimes(1)

        answerFirst({ data: { Room: [] } })
        await Promise.all([first, second])

        expect(query).toHaveBeenCalledTimes(2)
        expect(ctx.setGroupChatUnread.mock.calls.map(([count]) => count)).toEqual([0, 2])
      })

      it('takes the room and what is unread in it', async () => {
        const ctx = context(
          jest.fn().mockResolvedValue({ data: { Room: [{ id: 'group-room', unreadCount: 4 }] } }),
        )
        await load(ctx)
        expect(ctx.$apollo.query.mock.calls[0][0].variables).toEqual({ groupId: 'g1' })
        expect(ctx.groupChatRoomId).toBe('group-room')
        expect(ctx.setGroupChatUnread).toHaveBeenCalledWith(4)
      })

      it('counts nothing for a group that has no chat room yet', async () => {
        const ctx = context(jest.fn().mockResolvedValue({ data: { Room: [] } }))
        await load(ctx)
        expect(ctx.groupChatRoomId).toBeNull()
        expect(ctx.setGroupChatUnread).toHaveBeenCalledWith(0)
      })

      it('drops an answer that arrives after the call was left', async () => {
        const ctx = context(
          jest.fn().mockResolvedValue({ data: { Room: [{ id: 'group-room', unreadCount: 4 }] } }),
          { phase: 'prejoin' },
        )
        await load(ctx)
        expect(ctx.groupChatRoomId).toBeNull()
        expect(ctx.setGroupChatUnread).not.toHaveBeenCalled()
      })

      it('gives way to a count pushed while it was asking', async () => {
        const ctx = context(
          jest.fn(async () => {
            ctx.groupChatUnreadPushes++
            return { data: { Room: [{ id: 'group-room', unreadCount: 4 }] } }
          }),
          { groupChatRoomId: 'group-room' },
        )
        await load(ctx)
        expect(ctx.setGroupChatUnread).not.toHaveBeenCalled()
      })

      it('goes without a count when the request fails', async () => {
        const ctx = context(jest.fn().mockRejectedValue(new Error('offline')))
        await expect(load(ctx)).resolves.toBeUndefined()
        expect(ctx.setGroupChatUnread).not.toHaveBeenCalled()
      })
    })

    describe('loading what is unread in the conference chat', () => {
      const context = (query, overrides = {}) => ({
        chatRoomId: 'call-room',
        conferenceUnreadPushes: 0,
        $apollo: { query },
        setConferenceUnread: jest.fn(),
        ...overrides,
      })
      const load = (ctx) => VideoCall.methods.loadConferenceUnread.call(ctx, 'call-room')

      it('takes what is unread in the room', async () => {
        const ctx = context(
          jest.fn().mockResolvedValue({ data: { Room: [{ id: 'call-room', unreadCount: 3 }] } }),
        )
        await load(ctx)
        expect(ctx.$apollo.query.mock.calls[0][0].variables).toEqual({ id: 'call-room' })
        expect(ctx.setConferenceUnread).toHaveBeenCalledWith(3)
      })

      it("drops an answer for a chat that is no longer the call's", async () => {
        const ctx = context(
          jest.fn().mockResolvedValue({ data: { Room: [{ id: 'call-room', unreadCount: 3 }] } }),
          { chatRoomId: 'another-room' },
        )
        await load(ctx)
        expect(ctx.setConferenceUnread).not.toHaveBeenCalled()
      })

      it('gives way to a count pushed while it was asking', async () => {
        const ctx = context(
          jest.fn(async () => {
            ctx.conferenceUnreadPushes++
            return { data: { Room: [{ id: 'call-room', unreadCount: 3 }] } }
          }),
        )
        await load(ctx)
        expect(ctx.setConferenceUnread).not.toHaveBeenCalled()
      })

      it('goes without a count when the request fails', async () => {
        const ctx = context(jest.fn().mockRejectedValue(new Error('offline')))
        await expect(load(ctx)).resolves.toBeUndefined()
        expect(ctx.setConferenceUnread).not.toHaveBeenCalled()
      })
    })

    describe('hint above the chat', () => {
      const hintFor = (activeChatTab) =>
        VideoCall.computed.chatHint.call({ activeChatTab, $t: (key) => key })

      it('says what the chat on screen is, as its tab does', () => {
        expect(hintFor('call')).toBe('videoCall.chatTabs.callHint')
        expect(hintFor('group')).toBe('videoCall.chatTabs.groupHint')
      })

      it('has nothing to say while neither of the call chats is open', () => {
        expect(hintFor(null)).toBeNull()
      })
    })

    describe('remembering the tab', () => {
      const remember = (ctx, tab) => VideoCall.watch.activeChatTab.call(ctx, tab)

      it('notes the tab that is looked at', () => {
        const ctx = { chatRoomId: 'room-1', setLastChatTab: jest.fn() }
        remember(ctx, 'group')
        expect(ctx.setLastChatTab).toHaveBeenCalledWith('group')
      })

      it('keeps what it has when the chat is closed', () => {
        const ctx = { chatRoomId: 'room-1', setLastChatTab: jest.fn() }
        remember(ctx, null)
        expect(ctx.setLastChatTab).not.toHaveBeenCalled()
      })

      it('does not take the chat of the group for a choice while it is the only one', () => {
        const ctx = { chatRoomId: null, setLastChatTab: jest.fn() }
        remember(ctx, 'group')
        expect(ctx.setLastChatTab).not.toHaveBeenCalled()
      })
    })

    describe('export from the tab row', () => {
      it('has the chat export its room, and shows it is busy meanwhile', async () => {
        let finish
        const exportRoom = jest.fn(() => new Promise((resolve) => (finish = resolve)))
        const ctx = { chatExporting: false, $refs: { inCallChat: { exportRoom } } }
        const exporting = VideoCall.methods.exportCallChat.call(ctx)
        expect(exportRoom).toHaveBeenCalledTimes(1)
        expect(ctx.chatExporting).toBe(true)
        finish()
        await exporting
        expect(ctx.chatExporting).toBe(false)
      })

      it('does not start a second export on top of a running one', async () => {
        const exportRoom = jest.fn()
        const ctx = { chatExporting: true, $refs: { inCallChat: { exportRoom } } }
        await VideoCall.methods.exportCallChat.call(ctx)
        expect(exportRoom).not.toHaveBeenCalled()
      })

      it('is ready again after an export that failed', async () => {
        const exportRoom = jest.fn().mockRejectedValue(new Error('offline'))
        const ctx = { chatExporting: false, $refs: { inCallChat: { exportRoom } } }
        await expect(VideoCall.methods.exportCallChat.call(ctx)).rejects.toThrow('offline')
        expect(ctx.chatExporting).toBe(false)
      })
    })

    it('selectChatTab opens the chat of the group for the group tab', () => {
      const setShowChat = jest.fn()
      VideoCall.methods.selectChatTab.call(
        { groupId: 'g1', chatRoomId: 'room-1', setShowChat },
        'group',
      )
      expect(setShowChat).toHaveBeenCalledWith({
        showChat: true,
        chatUserId: null,
        groupId: 'g1',
      })
    })

    it('selectChatTab opens the chat of the call instead where the group chat may not be read', () => {
      const setShowChat = jest.fn()
      VideoCall.methods.selectChatTab.call(
        { groupId: 'g1', chatRoomId: 'room-1', setShowChat, groupChatReadable: false },
        'group',
      )
      expect(setShowChat).toHaveBeenCalledWith({
        showChat: true,
        chatUserId: null,
        groupId: null,
        roomId: 'room-1',
      })
    })

    it('onCallRoute reflects the call route name', () => {
      expect(factory({ show: true, routeName: 'call-id-slug' }).wrapper.vm.onCallRoute).toBe(true)
      expect(factory({ show: true, routeName: 'groups-id-slug' }).wrapper.vm.onCallRoute).toBe(
        false,
      )
    })
  })
})

describe('VideoCall — the people in the call and their moderation', () => {
  const encode = (notice) => new TextEncoder().encode(JSON.stringify(notice))
  const tile = (identity, userId, overrides = {}) => ({
    key: `${identity}/main`,
    identity,
    name: userId,
    profile: { id: userId, slug: `${userId}-slug` },
    isLocal: false,
    isScreen: false,
    micEnabled: true,
    videoTrack: null,
    ...overrides,
  })
  const moderationOf = (moderation) => JSON.stringify({ moderation })
  const withApollo = (wrapper, overrides = {}) => {
    wrapper.vm.$apollo = {
      query: jest.fn().mockResolvedValue({ data: {} }),
      mutate: jest.fn().mockResolvedValue({ data: {} }),
      ...overrides,
    }
    return wrapper.vm.$apollo
  }
  const joining = (wrapper, permissions = []) => {
    wrapper.vm.$apollo = {
      query: jest.fn().mockResolvedValue({
        data: { Group: [{ id: 'g1', myGroupPermissions: permissions }] },
      }),
      mutate: jest
        .fn()
        .mockResolvedValue({ data: { joinGroupVideoCall: { url: 'ws://lk', token: 'tok' } } }),
      subscribe: jest.fn(() => ({ subscribe: () => ({ unsubscribe: jest.fn() }) })),
    }
  }

  describe('people', () => {
    it('makes one entry of every person, however many devices they are in it with', () => {
      const { wrapper } = factory({ show: true })
      wrapper.setData({
        tiles: [
          tile('me#1', 'u1', { isLocal: true, micEnabled: false }),
          tile('bob#1', 'bob', { micEnabled: false }),
          tile('bob#2', 'bob', { videoTrack: {} }),
          { ...tile('bob#2', 'bob'), key: 'bob#2/screen', isScreen: true },
        ],
        activeSpeakerIds: ['bob#2'],
      })
      expect(wrapper.vm.people).toEqual([
        expect.objectContaining({
          userId: 'u1',
          isMe: true,
          micOn: false,
          devices: 1,
          here: { mic: false, camera: false },
        }),
        expect.objectContaining({
          userId: 'bob',
          slug: 'bob-slug',
          micOn: true,
          cameraOn: true,
          screenSharing: true,
          speaking: true,
          devices: 2,
        }),
      ])
      expect(wrapper.vm.handoverCandidates.map((p) => p.userId)).toEqual(['bob'])
      // Only one's own devices tell this one apart from the others.
      expect(wrapper.vm.people[1].here).toBeUndefined()
    })

    it("keeps what this device has on apart from one's other devices", () => {
      const { wrapper } = factory({ show: true })
      wrapper.setData({
        tiles: [
          tile('me#1', 'u1', { isLocal: true, micEnabled: false }),
          tile('me#2', 'u1', { micEnabled: true, videoTrack: {} }),
        ],
      })
      expect(wrapper.vm.people).toEqual([
        expect.objectContaining({
          userId: 'u1',
          micOn: true,
          cameraOn: true,
          devices: 2,
          here: { mic: false, camera: false },
        }),
      ])
    })
  })

  describe('the moderation from the room', () => {
    it('reads who moderates, whether everybody does, and who has the floor', () => {
      const { wrapper } = factory({ show: true })
      wrapper.vm.applyRoomMetadata(
        moderationOf({ moderators: ['a'], everyone: true, speakers: ['b'] }),
      )
      expect(wrapper.vm.moderation).toEqual({ moderators: ['a'], everyone: true, speakers: ['b'] })
    })

    it('knows of nobody moderating without readable metadata', () => {
      const { wrapper } = factory({ show: true })
      for (const metadata of ['not json', '', moderationOf({ moderators: 'x' })]) {
        wrapper.vm.applyRoomMetadata(metadata)
        expect(wrapper.vm.moderation).toEqual({ moderators: [], everyone: false, speakers: [] })
      }
    })

    it('follows the room from the join on, and takes notices from the server only', async () => {
      const { Room } = await import('livekit-client')
      Room.initialMetadata = moderationOf({ moderators: ['u1'], everyone: false, speakers: [] })
      const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
      joining(wrapper, ['group.videoCall.moderate'])
      await wrapper.vm.connect()
      await flushPromises()
      Room.initialMetadata = ''
      const room = wrapper.vm.room
      expect(wrapper.vm.moderation.moderators).toEqual(['u1'])
      expect(wrapper.vm.mayTakeOverModeration).toBe(true)
      room.handlers.RoomMetadataChanged(
        moderationOf({ moderators: [], everyone: true, speakers: [] }),
      )
      expect(wrapper.vm.moderation.everyone).toBe(true)
      const notice = jest.spyOn(wrapper.vm, 'onModerationNotice').mockImplementation(() => {})
      room.handlers.DataReceived(encode({ type: 'floor' }), { identity: 'bob#1' }, 0, 'moderation')
      room.handlers.DataReceived(encode({ type: 'floor' }), undefined, 0, 'chat')
      // A participant not yet known: no participant object, but its identity.
      room.handlers.DataReceived(
        encode({ type: 'microphoneMuted' }),
        undefined,
        0,
        'moderation',
        undefined,
        'bob#1',
      )
      expect(notice).not.toHaveBeenCalled()
      room.handlers.DataReceived(encode({ type: 'floor' }), undefined, 0, 'moderation')
      expect(notice).toHaveBeenCalledTimes(1)
      // A room left behind tells nothing any more.
      wrapper.vm.room = null
      room.handlers.RoomMetadataChanged(moderationOf({ moderators: ['x'] }))
      room.handlers.DataReceived(encode({ type: 'floor' }), undefined, 0, 'moderation')
      expect(wrapper.vm.moderation.everyone).toBe(true)
      expect(notice).toHaveBeenCalledTimes(1)
    })

    it('says so and leaves when a moderator removed us', async () => {
      const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
      joining(wrapper)
      wrapper.vm.$toast = { error: jest.fn(), info: jest.fn() }
      await wrapper.vm.connect()
      await flushPromises()
      expect(wrapper.vm.mayTakeOverModeration).toBe(false)
      const leave = jest.spyOn(wrapper.vm, 'leave').mockResolvedValue()
      wrapper.vm.room.handlers.Disconnected('PARTICIPANT_REMOVED')
      expect(wrapper.vm.$toast.error).toHaveBeenCalledWith('videoCall.moderation.removedPlain')
      expect(leave).toHaveBeenCalled()
    })

    it('takes no answer about the take-over for a call left meanwhile', async () => {
      const { wrapper } = factory({ show: true, groupId: 'g1' })
      wrapper.vm.room = { name: 'first' }
      wrapper.vm.$apollo = {
        query: jest.fn().mockImplementation(async () => {
          wrapper.vm.room = { name: 'second' }
          return { data: { Group: [{ myGroupPermissions: ['group.videoCall.moderate'] }] } }
        }),
      }
      await wrapper.vm.loadModerationPermission()
      expect(wrapper.vm.mayTakeOverModeration).toBe(false)
    })

    it('takes no answer about the take-over while the call is being left', async () => {
      const { wrapper } = factory({ show: true, groupId: 'g1' })
      const room = { name: 'first' }
      wrapper.vm.room = room
      wrapper.vm.$apollo = {
        query: jest.fn().mockImplementation(async () => {
          wrapper.vm.closingRoom = room
          return { data: { Group: [{ myGroupPermissions: ['group.videoCall.moderate'] }] } }
        }),
      }
      await wrapper.vm.loadModerationPermission()
      expect(wrapper.vm.mayTakeOverModeration).toBe(false)
    })

    it('learns whether the chat of the group may be read, and leaves it when not', async () => {
      const { wrapper, showChat } = factory({
        show: true,
        groupId: 'g1',
        chatRoomId: 'room-1',
        chat: { showChat: true, chatUserId: null, groupId: 'g1' },
      })
      wrapper.vm.room = { name: 'first' }
      const setReadable = jest.spyOn(wrapper.vm, 'setGroupChatReadable')
      wrapper.vm.$apollo = {
        query: jest
          .fn()
          .mockResolvedValue({ data: { Group: [{ myGroupPermissions: ['group.read'] }] } }),
      }
      await wrapper.vm.loadModerationPermission()
      expect(setReadable).toHaveBeenCalledWith(false)
      expect(showChat).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ roomId: 'room-1', groupId: null }),
      )
    })

    it('reads the rights one after the other, so the newest answer is the one kept', async () => {
      const { wrapper } = factory({ show: true, groupId: 'g1' })
      wrapper.vm.room = { name: 'first' }
      const setReadable = jest.spyOn(wrapper.vm, 'setGroupChatReadable')
      let answerFirst
      const answer = (permissions) => ({ data: { Group: [{ myGroupPermissions: permissions }] } })
      const query = jest
        .fn()
        .mockImplementationOnce(() => new Promise((resolve) => (answerFirst = resolve)))
        .mockResolvedValueOnce(answer(['group.chat.read']))
      wrapper.vm.$apollo = { query }

      const first = wrapper.vm.loadModerationPermission()
      const second = wrapper.vm.loadModerationPermission()
      await Promise.resolve()
      // The second waits for the first, rather than being handed its answer.
      expect(query).toHaveBeenCalledTimes(1)

      answerFirst(answer(['group.read']))
      await Promise.all([first, second])

      expect(query).toHaveBeenCalledTimes(2)
      expect(setReadable.mock.calls.map(([readable]) => readable)).toEqual([false, true])
    })

    it("moves an open group chat the viewer may not read to the call's, once there is one", () => {
      const { wrapper, showChat } = factory({
        show: true,
        groupId: 'g1',
        chatRoomId: 'room-1',
        groupChatReadable: false,
        chat: { showChat: true, chatUserId: null, groupId: 'g1' },
      })
      showChat.mockClear()

      wrapper.vm.$options.watch.chatRoomId.call(wrapper.vm, 'room-1', null)

      expect(showChat).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ roomId: 'room-1', groupId: null }),
      )
    })

    it('takes the chat of the group as readable with either chat right', async () => {
      const { wrapper } = factory({ show: true, groupId: 'g1' })
      wrapper.vm.room = { name: 'first' }
      const setReadable = jest.spyOn(wrapper.vm, 'setGroupChatReadable')
      wrapper.vm.$apollo = {
        query: jest
          .fn()
          .mockResolvedValue({ data: { Group: [{ myGroupPermissions: ['group.chat.read'] }] } }),
      }
      await wrapper.vm.loadModerationPermission()
      expect(setReadable).toHaveBeenCalledWith(true)
    })

    it('offers no take-over when the group cannot be asked, or there is none', async () => {
      const { wrapper } = factory({ show: true, groupId: 'g1' })
      wrapper.vm.$apollo = { query: jest.fn().mockRejectedValue(new Error('offline')) }
      await wrapper.vm.loadModerationPermission()
      expect(wrapper.vm.mayTakeOverModeration).toBe(false)
      const { wrapper: groupless } = factory({ show: true })
      await groupless.vm.loadModerationPermission()
      expect(groupless.vm.mayTakeOverModeration).toBe(false)
    })
  })

  describe('notices of the moderation', () => {
    it('drops a warning about the microphone once a moderator has switched it off', async () => {
      const { wrapper } = factory({ show: true })
      const refreshMicMeter = jest.spyOn(wrapper.vm, 'refreshMicMeter').mockImplementation(() => {})
      wrapper.setData({ micEnabled: true, micProblem: true })
      await wrapper.vm.syncSwitchedOff('mic')
      expect(wrapper.vm.micEnabled).toBe(false)
      expect(wrapper.vm.micProblem).toBe(false)
      expect(refreshMicMeter).toHaveBeenCalled()
    })

    const setup = () => {
      const { wrapper } = factory({ show: true })
      wrapper.vm.$toast = { info: jest.fn(), error: jest.fn() }
      const local = {
        setMicrophoneEnabled: jest.fn().mockResolvedValue(),
        setCameraEnabled: jest.fn().mockResolvedValue(),
        setScreenShareEnabled: jest.fn().mockResolvedValue(),
      }
      wrapper.vm.room = { localParticipant: local, remoteParticipants: new Map() }
      jest.spyOn(wrapper.vm, 'refreshTiles').mockImplementation(() => {})
      return { wrapper, local }
    }

    it.each([
      ['microphoneMuted', 'videoCall.moderation.microphoneMuted'],
      ['cameraOff', 'videoCall.moderation.cameraOff'],
      ['screenShareStopped', 'videoCall.moderation.screenShareStopped'],
      ['moderationTakenOver', 'videoCall.moderation.takenOver'],
      ['moderationRevoked', 'videoCall.moderation.revoked'],
      ['everyoneModerates', 'videoCall.moderation.everyone'],
      ['everyoneModeratesOff', 'videoCall.moderation.everyoneOff'],
      ['floor', 'videoCall.moderation.floor'],
    ])('tells of %s, naming who did it', (type, key) => {
      const { wrapper } = setup()
      wrapper.vm.onModerationNotice(encode({ type, by: 'Anna' }))
      expect(wrapper.vm.$toast.info).toHaveBeenCalledWith(`${key}:{"name":"Anna"}`)
    })

    it.each([
      ['automatic', 'videoCall.moderation.moderatorAutomatic'],
      ['handedOver', 'videoCall.moderation.moderatorHandedOver:{"name":"Anna"}'],
      ['appointed', 'videoCall.moderation.moderatorAppointed:{"name":"Anna"}'],
    ])('tells of being made a moderator (%s)', (reason, message) => {
      const { wrapper } = setup()
      wrapper.vm.onModerationNotice(encode({ type: 'moderator', reason, by: 'Anna' }))
      expect(wrapper.vm.$toast.info).toHaveBeenCalledWith(message)
    })

    it('asks whoever is given the floor with the microphone off to switch it on', async () => {
      const { wrapper, local } = setup()
      wrapper.setData({ micEnabled: false })
      jest.spyOn(wrapper.vm, 'refreshMicMeter').mockImplementation(() => {})
      jest.spyOn(wrapper.vm, 'refreshKnownDevices').mockImplementation(() => {})
      wrapper.vm.onModerationNotice(encode({ type: 'floor', by: 'Anna <b>' }))
      const [message, title, options] = wrapper.vm.$toast.info.mock.calls[0]
      expect(message).toBe('videoCall.moderation.floorMicOff:{"name":"Anna &lt;b&gt;"}')
      expect(title).toBe('')
      expect(options.timeout).toBeGreaterThan(5000)
      const [html, onClick] = options.buttons[0]
      expect(html).toBe('<button type="button">videoCall.moderation.switchMicOn</button>')
      const instance = { hide: jest.fn() }
      onClick(instance, 'toast')
      await flushPromises()
      expect(instance.hide).toHaveBeenCalledWith({}, 'toast', 'button')
      expect(local.setMicrophoneEnabled).toHaveBeenCalledWith(true)
      expect(wrapper.vm.micEnabled).toBe(true)
      // Switched on meanwhile: the button only closes the toast.
      onClick(instance, 'toast')
      await flushPromises()
      expect(local.setMicrophoneEnabled).toHaveBeenCalledTimes(1)
    })

    it('switches the microphone on only in the call that asked', async () => {
      const { wrapper, local } = setup()
      wrapper.setData({ micEnabled: false })
      wrapper.vm.onModerationNotice(encode({ type: 'floor', by: 'Anna' }))
      const [, , options] = wrapper.vm.$toast.info.mock.calls[0]
      const [, onClick] = options.buttons[0]
      wrapper.vm.room = { localParticipant: local, remoteParticipants: new Map() }
      const toggleMic = jest.spyOn(wrapper.vm, 'toggleMic').mockResolvedValue()
      onClick({ hide: jest.fn() }, 'toast')
      await flushPromises()
      expect(toggleMic).not.toHaveBeenCalled()
    })

    it('switches the microphone on not while the call is being left', async () => {
      const { wrapper } = setup()
      wrapper.setData({ micEnabled: false })
      wrapper.vm.onModerationNotice(encode({ type: 'floor', by: 'Anna' }))
      const [, , options] = wrapper.vm.$toast.info.mock.calls[0]
      const [, onClick] = options.buttons[0]
      wrapper.vm.leaving = true
      const toggleMic = jest.spyOn(wrapper.vm, 'toggleMic').mockResolvedValue()
      onClick({ hide: jest.fn() }, 'toast')
      await flushPromises()
      expect(toggleMic).not.toHaveBeenCalled()
    })

    it('follows what was done on another device of ours, telling nothing', () => {
      const { wrapper } = setup()
      const sync = jest.spyOn(wrapper.vm, 'syncSwitchedOff').mockImplementation(() => {})
      wrapper.vm.onModerationNotice(encode({ type: 'microphoneMuted', self: true }))
      expect(sync).toHaveBeenCalledWith('mic')
      expect(wrapper.vm.$toast.info).not.toHaveBeenCalled()
    })

    it('mutes the held microphone while a dtx switch has it unpublished', async () => {
      const { wrapper, local } = setup()
      const dtxTrack = { mute: jest.fn().mockResolvedValue() }
      wrapper.vm.dtxSwitch = new Promise(() => {})
      wrapper.vm.dtxTrack = dtxTrack
      wrapper.setData({ micEnabled: true })
      await wrapper.vm.syncSwitchedOff('mic')
      expect(dtxTrack.mute).toHaveBeenCalled()
      expect(local.setMicrophoneEnabled).not.toHaveBeenCalled()
      expect(wrapper.vm.micEnabled).toBe(false)
    })

    it('lets no name bring HTML into a toast', () => {
      const { wrapper } = setup()
      wrapper.vm.onModerationNotice(
        encode({ type: 'cameraOff', by: '<img src=x onerror=alert(1)>' }),
      )
      expect(wrapper.vm.$toast.info).toHaveBeenCalledWith(
        'videoCall.moderation.cameraOff:{"name":"&lt;img src=x onerror=alert(1)&gt;"}',
      )
    })

    it('asks nothing of whoever cannot be shown a toast', () => {
      const { wrapper } = setup()
      wrapper.setData({ micEnabled: false })
      wrapper.vm.$toast = null
      expect(() =>
        wrapper.vm.onModerationNotice(encode({ type: 'floor', by: 'Anna' })),
      ).not.toThrow()
    })

    it('switches off what was switched off for us, so the buttons say so', async () => {
      const { wrapper, local } = setup()
      wrapper.setData({ micEnabled: true, cameraEnabled: true, screenShareEnabled: true })
      wrapper.vm.onModerationNotice(encode({ type: 'microphoneMuted' }))
      wrapper.vm.onModerationNotice(encode({ type: 'cameraOff' }))
      wrapper.vm.onModerationNotice(encode({ type: 'screenShareStopped' }))
      await flushPromises()
      expect(wrapper.vm.micEnabled).toBe(false)
      expect(wrapper.vm.cameraEnabled).toBe(false)
      expect(wrapper.vm.screenShareEnabled).toBe(false)
      expect(local.setMicrophoneEnabled).toHaveBeenCalledWith(false)
      expect(local.setCameraEnabled).toHaveBeenCalledWith(false)
      expect(local.setScreenShareEnabled).toHaveBeenCalledWith(false)
    })

    it('keeps the buttons right when the room will not take it', async () => {
      const { wrapper, local } = setup()
      local.setMicrophoneEnabled.mockRejectedValue(new Error('gone'))
      await wrapper.vm.syncSwitchedOff('mic')
      expect(wrapper.vm.micEnabled).toBe(false)
      wrapper.vm.room = null
      await wrapper.vm.syncSwitchedOff('camera')
      await wrapper.vm.syncSwitchedOff('screen')
      expect(wrapper.vm.cameraEnabled).toBe(false)
    })

    it("switches one's own microphone or camera on again from the list, only when off", () => {
      const { wrapper } = setup()
      const toggleMic = jest.spyOn(wrapper.vm, 'toggleMic').mockResolvedValue()
      const toggleCamera = jest.spyOn(wrapper.vm, 'toggleCamera').mockResolvedValue()
      wrapper.setData({ micEnabled: false, cameraEnabled: true })
      wrapper.vm.switchOn('mic')
      wrapper.vm.switchOn('camera')
      expect(toggleMic).toHaveBeenCalledTimes(1)
      expect(toggleCamera).not.toHaveBeenCalled()
    })

    it("switches one's own off from the list as the buttons do, only what is on", () => {
      const { wrapper } = setup()
      const toggleMic = jest.spyOn(wrapper.vm, 'toggleMic').mockResolvedValue()
      const toggleCamera = jest.spyOn(wrapper.vm, 'toggleCamera').mockResolvedValue()
      const toggleScreenShare = jest.spyOn(wrapper.vm, 'toggleScreenShare').mockResolvedValue()
      const sync = jest.spyOn(wrapper.vm, 'syncSwitchedOff')
      wrapper.setData({ micEnabled: true, cameraEnabled: false, screenShareEnabled: true })
      for (const kind of ['mic', 'camera', 'screen']) wrapper.vm.switchOff(kind)
      expect(toggleMic).toHaveBeenCalledTimes(1)
      expect(toggleCamera).not.toHaveBeenCalled()
      expect(toggleScreenShare).toHaveBeenCalledTimes(1)
      expect(sync).not.toHaveBeenCalled()
    })

    it('shows the microphone on still when switching it off from the list fails', async () => {
      const { wrapper, local } = setup()
      wrapper.setData({ micEnabled: true })
      local.setMicrophoneEnabled.mockRejectedValue(new Error('busy'))
      local.isMicrophoneEnabled = true
      wrapper.vm.switchOff('mic')
      await flushPromises()
      expect(wrapper.vm.micEnabled).toBe(true)
    })

    it('tells of a removal once, with or without a name', () => {
      const { wrapper } = setup()
      wrapper.vm.onModerationNotice(encode({ type: 'removed', by: 'Anna' }))
      wrapper.vm.tellRemoved()
      expect(wrapper.vm.$toast.error).toHaveBeenCalledTimes(1)
      expect(wrapper.vm.$toast.error).toHaveBeenCalledWith(
        'videoCall.moderation.removed:{"name":"Anna"}',
      )
    })

    it('ignores what it cannot read or does not know', () => {
      const { wrapper } = setup()
      wrapper.vm.onModerationNotice(new TextEncoder().encode('nonsense'))
      wrapper.vm.onModerationNotice(encode({ type: 42 }))
      wrapper.vm.onModerationNotice(encode({ type: 'somethingNew' }))
      expect(wrapper.vm.$toast.info).not.toHaveBeenCalled()
    })

    it('counts a camera as on that is not received here, as with audio only', () => {
      const { wrapper } = factory({ show: true })
      wrapper.setData({
        tiles: [tile('bob#1', 'bob', { cameraHidden: true }), tile('ann#1', 'ann')],
      })
      expect(wrapper.vm.people.map(({ userId, cameraOn }) => [userId, cameraOn])).toEqual([
        ['bob', true],
        ['ann', false],
      ])
    })

    it('counts people, not their devices, on the tab', async () => {
      const { wrapper } = factory({ show: true, participantsOpen: true })
      wrapper.setData({
        phase: 'in-call',
        tiles: [tile('me#1', 'u1', { isLocal: true }), tile('bob#1', 'bob'), tile('bob#2', 'bob')],
      })
      await wrapper.vm.$nextTick()
      expect(wrapper.findComponent({ name: 'CallChatTabs' }).vm.$attrs['participant-count']).toBe(2)
    })
  })

  describe('the sidebar on the participants', () => {
    // There, beside the parked call, the floating window shows the list (layouts/default.vue).
    it('opens the participants beside a parked call, which stays parked', async () => {
      const { wrapper, setParticipantsOpen, setMinimized } = factory({
        show: true,
        minimized: true,
      })
      wrapper.setData({ phase: 'in-call' })
      expect(wrapper.vm.participantsAction).toBe('videoCall.participants.open')
      wrapper.vm.toggleParticipants()
      expect(setParticipantsOpen).toHaveBeenLastCalledWith(expect.anything(), true)
      expect(setMinimized).not.toHaveBeenCalled()
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.participantsVisible).toBe(true)
      expect(wrapper.vm.participantsAction).toBe('videoCall.participants.close')
      expect(
        wrapper.find('[data-test="video-call-participants-toggle"]').attributes('variant'),
      ).toBe('primary')

      // Again: closed, the call still parked.
      wrapper.vm.toggleParticipants()
      expect(setParticipantsOpen).toHaveBeenLastCalledWith(expect.anything(), false)
      expect(setMinimized).not.toHaveBeenCalled()
    })

    it('opens the participants beside a parked call from the count in its header too', async () => {
      const { wrapper, setParticipantsOpen, setMinimized } = factory({
        show: true,
        minimized: true,
      })
      wrapper.setData({ phase: 'in-call' })
      await wrapper.vm.$nextTick()
      await wrapper.find('[data-test="video-call-participants"]').trigger('click')
      expect(setParticipantsOpen).toHaveBeenLastCalledWith(expect.anything(), true)
      expect(setMinimized).not.toHaveBeenCalled()
    })

    it('closes the participants when they are on screen', () => {
      const { wrapper, setParticipantsOpen, showChat } = factory({
        show: true,
        participantsOpen: true,
      })
      wrapper.setData({ phase: 'in-call' })
      expect(wrapper.vm.participantsShown).toBe(true)
      expect(wrapper.vm.participantsAction).toBe('videoCall.participants.close')
      wrapper.vm.toggleParticipants()
      expect(setParticipantsOpen).toHaveBeenLastCalledWith(expect.anything(), false)
      expect(showChat).toHaveBeenCalled()
    })

    it('brings the chat in place of the participants on the chat button', () => {
      const { wrapper, setParticipantsOpen, showChat } = factory({
        show: true,
        participantsOpen: true,
      })
      wrapper.setData({ phase: 'in-call' })
      wrapper.vm.toggleChat()
      expect(setParticipantsOpen).toHaveBeenLastCalledWith(expect.anything(), false)
      expect(showChat).toHaveBeenCalled()
    })

    it('brings the chat in place of the participants beside the parked call too', () => {
      const { wrapper, setParticipantsOpen, showChat } = factory({
        show: true,
        minimized: true,
        participantsOpen: true,
      })
      wrapper.setData({ phase: 'in-call' })
      expect(wrapper.vm.participantsShown).toBe(false)
      wrapper.vm.toggleChat()
      expect(setParticipantsOpen).toHaveBeenLastCalledWith(expect.anything(), false)
      expect(showChat).toHaveBeenCalled()
    })

    it('opens the list from the count in the header', async () => {
      const { wrapper, setParticipantsOpen } = factory({ show: true })
      wrapper.setData({ phase: 'in-call' })
      await wrapper.vm.$nextTick()
      await wrapper.find('[data-test="video-call-participants"]').trigger('click')
      expect(setParticipantsOpen).toHaveBeenCalledWith(expect.anything(), true)
      await wrapper.vm.$nextTick()
      expect(wrapper.findComponent({ name: 'CallParticipants' }).exists()).toBe(true)
      wrapper.vm.toggleParticipants()
      await wrapper.vm.$nextTick()
      expect(wrapper.findComponent({ name: 'CallParticipants' }).exists()).toBe(false)
    })

    it('hands what the list shows to the store, for the window beside the parked call', () => {
      const { wrapper, store } = factory({ show: true })
      const commit = jest.spyOn(store, 'commit')
      wrapper.setData({ mayTakeOverModeration: true })
      return wrapper.vm.$nextTick().then(() => {
        expect(commit).toHaveBeenCalledWith(
          'videoCall/SET_PARTICIPANTS_VIEW',
          expect.objectContaining({ mayTakeOver: true, people: [] }),
        )
      })
    })

    it('brings a parked call up to show somebody large', () => {
      const { wrapper, setMinimized } = factory({ show: true, minimized: true })
      wrapper.setData({ phase: 'in-call', tiles: [tile('bob#1', 'bob')] })
      wrapper.vm.spotlightPerson('bob')
      expect(setMinimized).toHaveBeenCalled()
      expect(wrapper.vm.spotlightKey).toBe('bob#1/main')
    })

    it('shows somebody large', () => {
      const { wrapper } = factory({ show: true })
      wrapper.setData({ tiles: [tile('bob#1', 'bob')] })
      wrapper.vm.spotlightPerson('bob')
      expect(wrapper.vm.spotlightKey).toBe('bob#1/main')
      wrapper.vm.spotlightPerson('nobody')
      expect(wrapper.vm.spotlightKey).toBe('bob#1/main')
    })

    it('shows somebody large on the device whose camera is on, else on the first', () => {
      const { wrapper } = factory({ show: true })
      wrapper.setData({
        tiles: [
          tile('bob#1', 'bob'),
          { ...tile('bob#2', 'bob', { videoTrack: {} }), key: 'bob#2/screen', isScreen: true },
          tile('bob#3', 'bob', { videoTrack: {} }),
          tile('anna#1', 'anna'),
        ],
      })
      wrapper.vm.spotlightPerson('bob')
      expect(wrapper.vm.spotlightKey).toBe('bob#3/main')
      wrapper.vm.spotlightPerson('anna')
      expect(wrapper.vm.spotlightKey).toBe('anna#1/main')
    })

    it('closes the list on a phone to show somebody large, where it keeps the stage to one tile', () => {
      const closeInCallChat = jest.fn()
      const ctx = (isMobile, participantsShown) => ({
        minimized: false,
        isMobile,
        participantsShown,
        closeInCallChat,
        tiles: [],
      })
      VideoCall.methods.spotlightPerson.call(ctx(false, true), 'bob')
      VideoCall.methods.spotlightPerson.call(ctx(true, false), 'bob')
      expect(closeInCallChat).not.toHaveBeenCalled()
      VideoCall.methods.spotlightPerson.call(ctx(true, true), 'bob')
      expect(closeInCallChat).toHaveBeenCalled()
    })

    it('mutes the sound of a shared screen along with the voice', () => {
      const { wrapper } = factory({ show: true })
      const setVolume = jest.fn()
      wrapper.vm.Track = { Source: { Microphone: 'microphone', ScreenShareAudio: 'screen' } }
      wrapper.vm.room = {
        remoteParticipants: new Map([
          ['bob#1', { identity: 'bob#1', metadata: JSON.stringify({ userId: 'bob' }), setVolume }],
        ]),
      }
      wrapper.vm.muteForMe('bob', true)
      expect(setVolume).toHaveBeenCalledWith(0, 'microphone')
      expect(setVolume).toHaveBeenCalledWith(0, 'screen')
    })

    it('mutes somebody for us alone, on every device, and lets us hear them again', () => {
      const { wrapper } = factory({ show: true })
      const setVolume = jest.fn()
      const other = jest.fn()
      const second = jest.fn()
      const bob = JSON.stringify({ userId: 'bob' })
      wrapper.vm.room = {
        remoteParticipants: new Map([
          ['bob#1', { identity: 'bob#1', metadata: bob, setVolume }],
          ['bob#2', { identity: 'bob#2', metadata: bob, setVolume: second }],
          ['x#1', { identity: 'x#1', metadata: 'broken', setVolume: other }],
          ['old', { identity: 'old' }],
        ]),
      }
      wrapper.vm.muteForMe('bob', true)
      expect(setVolume).toHaveBeenLastCalledWith(0)
      expect(second).toHaveBeenLastCalledWith(0)
      expect(other).toHaveBeenLastCalledWith(1)
      wrapper.vm.muteForMe('bob', false)
      expect(wrapper.vm.locallyMuted).toEqual({})
      expect(setVolume).toHaveBeenLastCalledWith(1)
      expect(second).toHaveBeenLastCalledWith(1)
      expect(other).not.toHaveBeenCalledWith(0)
      wrapper.vm.room = null
      expect(() => wrapper.vm.applyLocalVolumes()).not.toThrow()
    })
  })

  describe('hanging up as the last moderator', () => {
    const inCall = (moderation, apollo = {}) => {
      const { wrapper } = factory({ show: true, groupId: 'g1', user: { id: 'u1', name: 'Me' } })
      wrapper.setData({
        phase: 'in-call',
        tiles: [tile('u1#1', 'u1', { isLocal: true }), tile('bob#1', 'bob')],
        moderation,
      })
      const leave = jest.spyOn(wrapper.vm, 'leave').mockResolvedValue()
      const $apollo = withApollo(wrapper, apollo)
      return { wrapper, leave, $apollo }
    }

    it('just leaves when somebody else moderates, or everybody does, or nobody', async () => {
      for (const moderation of [
        { moderators: ['u1', 'bob'], everyone: false, speakers: [] },
        { moderators: ['u1'], everyone: true, speakers: [] },
        { moderators: [], everyone: false, speakers: [] },
      ]) {
        const { wrapper, leave } = inCall(moderation)
        await wrapper.vm.requestLeave()
        expect(leave).toHaveBeenCalled()
        expect(wrapper.vm.handover).toBeNull()
      }
    })

    it('just leaves while one stays in the call on another device, moderating on', async () => {
      const { wrapper, leave, $apollo } = inCall({
        moderators: ['u1'],
        everyone: false,
        speakers: [],
      })
      wrapper.setData({
        tiles: [tile('u1#1', 'u1', { isLocal: true }), tile('u1#2', 'u1'), tile('bob#1', 'bob')],
      })
      expect(wrapper.vm.people.find((person) => person.isMe).devices).toBe(2)
      await wrapper.vm.requestLeave()
      expect(leave).toHaveBeenCalled()
      expect(wrapper.vm.handover).toBeNull()
      // Nobody asked who moderates on, nothing handed over.
      expect($apollo.query).not.toHaveBeenCalled()
      expect(
        $apollo.mutate.mock.calls.filter(([{ variables }]) => 'toUserId' in variables),
      ).toEqual([])
    })

    it('just leaves when, by the time the choice is made, one is in the call on another device', async () => {
      const { wrapper, leave, $apollo } = inCall(
        { moderators: ['u1'], everyone: false, speakers: [] },
        { query: jest.fn().mockResolvedValue({ data: { videoCallModerationSuccessor: 'bob' } }) },
      )
      await wrapper.vm.requestLeave()
      expect(wrapper.vm.handover).not.toBeNull()
      // While the question is open, one joins from a second device.
      wrapper.setData({
        tiles: [tile('u1#1', 'u1', { isLocal: true }), tile('u1#2', 'u1'), tile('bob#1', 'bob')],
      })
      await wrapper.vm.leaveAfterHandover('everyone')
      expect(wrapper.vm.handover).toBeNull()
      expect(leave).toHaveBeenCalled()
      expect(
        $apollo.mutate.mock.calls.filter(([{ variables }]) => 'toUserId' in variables),
      ).toEqual([])
    })

    it('asks who moderates on, with the suggestion of the server picked', async () => {
      const { wrapper, leave, $apollo } = inCall(
        { moderators: ['u1'], everyone: false, speakers: [] },
        { query: jest.fn().mockResolvedValue({ data: { videoCallModerationSuccessor: 'bob' } }) },
      )
      await wrapper.vm.requestLeave()
      expect(leave).not.toHaveBeenCalled()
      expect(wrapper.vm.handover).toEqual({ suggested: 'bob', choice: 'bob', busy: false })
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[data-test="video-call-handover"]').exists()).toBe(true)
      // The whole label is the translation's, the name put in.
      expect(wrapper.find('[data-test="handover-to-bob"]').text()).toMatch(
        /^videoCall\.handover\.suggestedName:\{"name":/,
      )
      expect($apollo.query.mock.calls[0][0].variables).toEqual({ groupId: 'g1' })
      await wrapper.vm.leaveAfterHandover('bob')
      expect($apollo.mutate.mock.calls.at(-1)[0].variables).toEqual({
        groupId: 'g1',
        toUserId: 'bob',
        everyone: false,
      })
      expect(leave).toHaveBeenCalled()
    })

    it('just leaves when the last of the others has gone while the server was asked', async () => {
      const { wrapper, leave } = inCall({ moderators: ['u1'], everyone: false, speakers: [] })
      wrapper.vm.$apollo.query = jest.fn().mockImplementation(async () => {
        wrapper.setData({ tiles: [tile('u1#1', 'u1', { isLocal: true })] })
        return { data: { videoCallModerationSuccessor: 'bob' } }
      })
      await wrapper.vm.requestLeave()
      expect(wrapper.vm.handover).toBeNull()
      expect(leave).toHaveBeenCalled()
    })

    it('just leaves when somebody else moderates by the time the server has answered', async () => {
      const { wrapper, leave } = inCall({ moderators: ['u1'], everyone: false, speakers: [] })
      wrapper.vm.$apollo.query = jest.fn().mockImplementation(async () => {
        wrapper.setData({
          moderation: { moderators: ['u1', 'bob'], everyone: false, speakers: [] },
        })
        return { data: { videoCallModerationSuccessor: 'bob' } }
      })
      await wrapper.vm.requestLeave()
      expect(wrapper.vm.handover).toBeNull()
      expect(leave).toHaveBeenCalled()
    })

    describe('a server that does not answer', () => {
      // The deadline's timer, run at once instead of waiting for it.
      const passDeadline = (setTimeoutSpy) => {
        const [run] = setTimeoutSpy.mock.calls.find(([, ms]) => ms === LEAVE_REQUEST_DEADLINE_MS)
        run()
      }
      afterEach(() => {
        jest.restoreAllMocks()
      })

      it('asks without a suggestion once the deadline has passed', async () => {
        const { wrapper, leave } = inCall(
          { moderators: ['u1'], everyone: false, speakers: [] },
          { query: jest.fn(() => new Promise(() => {})) },
        )
        const setTimeoutSpy = jest.spyOn(global, 'setTimeout')
        const asking = wrapper.vm.requestLeave()
        passDeadline(setTimeoutSpy)
        await asking
        expect(wrapper.vm.handover).toEqual({ suggested: null, choice: 'bob', busy: false })
        expect(leave).not.toHaveBeenCalled()
      })

      it('leaves once the deadline of the handover has passed', async () => {
        const { wrapper, leave } = inCall(
          { moderators: ['u1'], everyone: false, speakers: [] },
          { mutate: jest.fn(() => new Promise(() => {})) },
        )
        await wrapper.vm.requestLeave()
        const setTimeoutSpy = jest.spyOn(global, 'setTimeout')
        const going = wrapper.vm.leaveAfterHandover('bob')
        passDeadline(setTimeoutSpy)
        await going
        expect(wrapper.vm.handover).toBeNull()
        expect(leave).toHaveBeenCalled()
      })
    })

    it('puts the rest of the call out of reach while it asks', async () => {
      const { wrapper } = inCall({ moderators: ['u1'], everyone: false, speakers: [] })
      await wrapper.vm.requestLeave()
      await wrapper.vm.$nextTick()
      await wrapper.vm.$nextTick()
      const question = wrapper.find('[data-test="video-call-handover"]').element
      const others = [...question.parentElement.children].filter((el) => el !== question)
      expect(others.length).toBeGreaterThan(0)
      expect(others.every((el) => el.hasAttribute('inert'))).toBe(true)
      wrapper.vm.cancelHandover()
      await wrapper.vm.$nextTick()
      expect(others.some((el) => el.hasAttribute('inert'))).toBe(false)
    })

    // Whoever waits for the call to be left (logging out, components/LogoutGuard) is told.
    it('says so when the question is called off, and only then', async () => {
      const { wrapper } = inCall({ moderators: ['u1'], everyone: false, speakers: [] })
      wrapper.vm.cancelHandover()
      expect(wrapper.emitted('handover-cancelled')).toBeFalsy()
      await wrapper.vm.requestLeave()
      wrapper.vm.cancelHandover()
      expect(wrapper.emitted('handover-cancelled')).toHaveLength(1)
    })

    it('neither asks nor leaves again once the call is being left meanwhile', async () => {
      for (const teardown of [{ leaving: true }, { closingRoom: { name: 'room' } }]) {
        const { wrapper, leave } = inCall({ moderators: ['u1'], everyone: false, speakers: [] })
        wrapper.vm.$apollo.query = jest.fn().mockImplementation(async () => {
          Object.assign(wrapper.vm, teardown)
          return { data: { videoCallModerationSuccessor: 'bob' } }
        })
        await wrapper.vm.requestLeave()
        expect(wrapper.vm.handover).toBeNull()
        expect(leave).not.toHaveBeenCalled()
      }
    })

    it('does not leave a second time when the handover is answered while the call is left', async () => {
      const { wrapper, leave } = inCall({ moderators: ['u1'], everyone: false, speakers: [] })
      await wrapper.vm.requestLeave()
      wrapper.vm.$apollo.mutate = jest.fn().mockImplementation(async () => {
        wrapper.vm.leaving = true
        return { data: {} }
      })
      await wrapper.vm.leaveAfterHandover('bob')
      expect(wrapper.vm.handover).toBeNull()
      expect(leave).not.toHaveBeenCalled()
    })

    it('brings the page back in reach when it goes with the question open', async () => {
      // A control of the page outside the call.
      const outside = document.createElement('button')
      document.body.appendChild(outside)
      const { wrapper } = inCall({ moderators: ['u1'], everyone: false, speakers: [] })
      // In the page beside it, as the call is in the layout.
      document.body.appendChild(wrapper.element)
      await wrapper.vm.requestLeave()
      await wrapper.vm.$nextTick()
      await wrapper.vm.$nextTick()
      const question = wrapper.find('[data-test="video-call-handover"]').element
      const others = [...question.parentElement.children].filter((el) => el !== question)
      expect([outside, ...others].every((el) => el.hasAttribute('inert'))).toBe(true)
      const call = wrapper.element
      wrapper.destroy()
      expect([outside, ...others].some((el) => el.hasAttribute('inert'))).toBe(false)
      outside.remove()
      call.remove()
    })

    it('suggests nobody who has gone meanwhile', async () => {
      const { wrapper } = inCall(
        { moderators: ['u1'], everyone: false, speakers: [] },
        { query: jest.fn().mockResolvedValue({ data: { videoCallModerationSuccessor: 'gone' } }) },
      )
      await wrapper.vm.requestLeave()
      expect(wrapper.vm.handover).toEqual({ suggested: null, choice: 'bob', busy: false })
    })

    it('neither asks nor leaves for a call that is over meanwhile', async () => {
      const { wrapper, leave } = inCall({ moderators: ['u1'], everyone: false, speakers: [] })
      wrapper.vm.room = { name: 'first' }
      wrapper.vm.$apollo.query = jest.fn().mockImplementation(async () => {
        wrapper.vm.room = { name: 'second' }
        return { data: { videoCallModerationSuccessor: 'bob' } }
      })
      await wrapper.vm.requestLeave()
      expect(wrapper.vm.handover).toBeNull()
      wrapper.vm.handover = { suggested: null, choice: 'bob', busy: false }
      wrapper.vm.$apollo.mutate = jest.fn().mockImplementation(async () => {
        wrapper.vm.room = { name: 'third' }
        return { data: {} }
      })
      await wrapper.vm.leaveAfterHandover('bob')
      expect(wrapper.vm.handover).toBeNull()
      expect(leave).not.toHaveBeenCalled()
    })

    it('offers the suggestion first in the menu, then everybody else by name', () => {
      const { handoverOptions } = VideoCall.computed
      const candidates = [
        { userId: 'c', name: 'Carl' },
        { userId: 'b', name: 'Bea' },
        { userId: 'a', name: 'Anna' },
      ]
      const ids = (suggested) =>
        handoverOptions
          .call({ handover: { suggested }, handoverCandidates: candidates })
          .map((person) => person.userId)
      expect(ids('c')).toEqual(['c', 'a', 'b'])
      expect(ids(null)).toEqual(['a', 'b', 'c'])
      expect(
        handoverOptions.call({
          handover: null,
          handoverCandidates: [{ userId: 'x' }, { userId: 'y' }],
        }),
      ).toHaveLength(2)
    })

    it('picks the first of the others without a suggestion, and hands on to everybody', async () => {
      const { wrapper, $apollo } = inCall(
        { moderators: ['u1'], everyone: false, speakers: [] },
        { query: jest.fn().mockRejectedValue(new Error('offline')) },
      )
      await wrapper.vm.requestLeave()
      expect(wrapper.vm.handover.choice).toBe('bob')
      // Chosen freely from the menu.
      const options = wrapper.findAll('[data-test="handover-select"] option')
      expect(options.at(0).attributes('value')).toBe('everyone')
      await wrapper.find('[data-test="handover-select"]').setValue('everyone')
      expect(wrapper.vm.handover.choice).toBe('everyone')
      await wrapper.vm.leaveAfterHandover('everyone')
      expect($apollo.mutate.mock.calls.at(-1)[0].variables).toEqual({
        groupId: 'g1',
        toUserId: null,
        everyone: true,
      })
    })

    it('cannot be cancelled once the handover is on its way', async () => {
      let settle
      const { wrapper, leave } = inCall(
        { moderators: ['u1'], everyone: false, speakers: [] },
        {
          mutate: jest.fn().mockImplementation(() => new Promise((resolve) => (settle = resolve))),
        },
      )
      await wrapper.vm.requestLeave()
      const going = wrapper.vm.leaveAfterHandover('bob')
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[data-test="handover-cancel"]').attributes('disabled')).toBe('disabled')
      expect(wrapper.find('[data-test="handover-skip"]').attributes('disabled')).toBe('disabled')
      wrapper.vm.cancelHandover()
      await wrapper.find('[data-test="video-call-handover"]').trigger('keydown.esc')
      expect(wrapper.vm.handover).not.toBeNull()
      // Nor asked a second time.
      const asked = wrapper.vm.$apollo.mutate.mock.calls.length
      await wrapper.vm.leaveAfterHandover(null)
      expect(wrapper.vm.$apollo.mutate).toHaveBeenCalledTimes(asked)
      settle({ data: {} })
      await going
      expect(leave).toHaveBeenCalledTimes(1)
    })

    it('is cancelled by button or Escape before it is on its way', async () => {
      const { wrapper, leave } = inCall({ moderators: ['u1'], everyone: false, speakers: [] })
      await wrapper.vm.requestLeave()
      await wrapper.vm.$nextTick()
      await wrapper.find('[data-test="handover-cancel"]').trigger('click')
      expect(wrapper.vm.handover).toBeNull()
      await wrapper.vm.requestLeave()
      await wrapper.vm.$nextTick()
      await wrapper.find('[data-test="video-call-handover"]').trigger('keydown.esc')
      expect(wrapper.vm.handover).toBeNull()
      expect(leave).not.toHaveBeenCalled()
    })

    it('takes the keyboard into the question, keeps it there and gives it back', async () => {
      const { wrapper } = inCall({ moderators: ['u1'], everyone: false, speakers: [] })
      document.body.appendChild(wrapper.vm.$el)
      const hangUp = document.createElement('button')
      document.body.appendChild(hangUp)
      hangUp.focus()
      await wrapper.vm.requestLeave()
      await wrapper.vm.$nextTick()
      await wrapper.vm.$nextTick()
      const select = wrapper.find('[data-test="handover-select"]').element
      expect(document.activeElement).toBe(select)
      // From the first answer back to the last, without leaving the question.
      await wrapper.find('[data-test="video-call-handover"]').trigger('keydown', {
        key: 'Tab',
        shiftKey: true,
      })
      expect(document.activeElement).toBe(wrapper.find('[data-test="handover-confirm"]').element)
      // Another question in its place changes nothing about where the keyboard goes back to.
      wrapper.vm.handover = { ...wrapper.vm.handover }
      await wrapper.vm.$nextTick()
      wrapper.vm.cancelHandover()
      await wrapper.vm.$nextTick()
      expect(document.activeElement).toBe(hangUp)
      hangUp.remove()
      wrapper.vm.$el.remove()
    })

    it('takes the keyboard nowhere for a question gone before it was drawn', async () => {
      const { wrapper } = inCall({ moderators: ['u1'], everyone: false, speakers: [] })
      wrapper.vm.$options.watch.handover.call(wrapper.vm, { busy: false }, null)
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.giveHandoverFocusBack).toBeUndefined()
      // Closing it then has nothing to give back.
      wrapper.vm.$options.watch.handover.call(wrapper.vm, null, { busy: false })
      expect(wrapper.vm.giveHandoverFocusBack).toBeNull()
    })

    it('is gone with the call it asked about', async () => {
      const { wrapper } = inCall({ moderators: ['u1'], everyone: false, speakers: [] })
      await wrapper.vm.requestLeave()
      expect(wrapper.vm.handover).not.toBeNull()
      await wrapper.vm.cleanup()
      expect(wrapper.vm.handover).toBeNull()
    })

    it('leaves all the same when the server cannot be told, or when skipped', async () => {
      const { wrapper, leave } = inCall(
        { moderators: ['u1'], everyone: false, speakers: [] },
        { mutate: jest.fn().mockRejectedValue(new Error('offline')) },
      )
      await wrapper.vm.requestLeave()
      await wrapper.vm.leaveAfterHandover(null)
      expect(leave).toHaveBeenCalled()
      expect(wrapper.vm.handover).toBeNull()
      // Nothing to hand on once the question is gone.
      await wrapper.vm.leaveAfterHandover('bob')
      expect(leave).toHaveBeenCalledTimes(1)
    })
  })

  describe('the handle of the sidebar', () => {
    it('names the sidebar it resizes, and how small it gets', async () => {
      const { wrapper } = factory({ show: true, participantsOpen: true })
      wrapper.setData({ phase: 'in-call' })
      await wrapper.vm.$nextTick()
      const handle = wrapper.find('[data-test="video-call-sidebar-resizer"]')
      expect(handle.attributes('aria-controls')).toBe('video-call-sidebar')
      expect(wrapper.find('#video-call-sidebar').exists()).toBe(true)
      expect(handle.attributes('aria-valuemin')).toBe('280')
      // A range a screen reader can place the handle in, in the same units.
      wrapper.setData({ sidebarWidth: 300 })
      await wrapper.vm.$nextTick()
      const [min, max, now] = ['aria-valuemin', 'aria-valuemax', 'aria-valuenow'].map((name) =>
        Number(handle.attributes(name)),
      )
      expect(max).toBeGreaterThanOrEqual(min)
      expect(now).toBeGreaterThanOrEqual(min)
      expect(now).toBeLessThanOrEqual(max)
    })
  })

  describe('the size of the sidebar', () => {
    // The body and the sidebar, measured as on a screen; anything else as rendered.
    const measured = (wrapper, found = true) => {
      const own = wrapper.vm.$el.querySelector.bind(wrapper.vm.$el)
      jest.spyOn(wrapper.vm.$el, 'querySelector').mockImplementation((selector) => {
        if (selector !== '.video-call__body' && selector !== '.video-call__sidebar') {
          return own(selector)
        }
        if (!found) return null
        return {
          getBoundingClientRect: () =>
            selector === '.video-call__body'
              ? { width: 1000, height: 800 }
              : { width: 360, height: 300, right: 1000, bottom: 800 },
        }
      })
    }
    const sized = () => {
      const { wrapper } = factory({ show: true })
      measured(wrapper)
      return wrapper
    }

    afterEach(() => {
      window.localStorage.clear()
    })

    it('starts at what was remembered, and at the stylesheet without it', () => {
      window.localStorage.setItem('videoCall.sidebarWidth', '420')
      const { wrapper } = factory({ show: true })
      expect(wrapper.vm.sidebarWidth).toBe(420)
      expect(wrapper.vm.sidebarHeight).toBeNull()
      expect(wrapper.vm.sidebarStyle).toEqual({
        flex: '0 0 420px',
        width: '420px',
        // Remembered on a larger screen, it is capped all the same.
        maxWidth: '50vw',
      })
    })

    it('tells its bounds and where it stands, beside the videos and below them', () => {
      const wrapper = sized()
      expect(wrapper.vm.sidebarBounds()).toEqual({ min: 280, max: 500 })
      // Not pulled: where the stylesheet put it.
      expect(wrapper.vm.sidebarValueNow()).toBe(360)
      // Remembered on a larger window: as far as it goes in this one, as it is shown.
      wrapper.setData({ sidebarWidth: 600 })
      expect(wrapper.vm.sidebarValueNow()).toBe(500)
      const below = {
        mobileChatOpen: true,
        $el: wrapper.vm.$el,
      }
      expect(VideoCall.methods.sidebarBounds.call(below)).toEqual({ min: 200, max: 690 })
    })

    it('is pulled within its bounds and remembered', () => {
      const wrapper = sized()
      const target = { setPointerCapture: jest.fn() }
      wrapper.vm.startSidebarResize({ button: 0, pointerId: 1, target, preventDefault: jest.fn() })
      expect(target.setPointerCapture).toHaveBeenCalledWith(1)
      wrapper.vm.onSidebarResize({ clientX: 500 })
      expect(wrapper.vm.sidebarWidth).toBe(500)
      wrapper.vm.onSidebarResize({ clientX: 100 })
      expect(wrapper.vm.sidebarWidth).toBe(500)
      wrapper.vm.onSidebarResize({ clientX: 950 })
      expect(wrapper.vm.sidebarWidth).toBe(280)
      wrapper.vm.stopSidebarResize()
      expect(window.localStorage.getItem('videoCall.sidebarWidth')).toBe('280')
      // Moves after letting go change nothing.
      wrapper.vm.onSidebarResize({ clientX: 500 })
      expect(wrapper.vm.sidebarWidth).toBe(280)
      wrapper.vm.stopSidebarResize()
    })

    it('keeps the pointer where it took hold of the edge, as on its grip', () => {
      const wrapper = sized()
      const querySelector = wrapper.vm.$el.querySelector
      wrapper.vm.$el.querySelector = (selector) =>
        selector === '.video-call__sidebar'
          ? { getBoundingClientRect: () => ({ left: 640, right: 1000, top: 500, bottom: 800 }) }
          : querySelector(selector)
      // Taken hold of 4px inside the edge: the edge does not jump, but follows 4px ahead.
      wrapper.vm.startSidebarResize({
        button: 0,
        clientX: 644,
        target: {},
        preventDefault: jest.fn(),
      })
      wrapper.vm.onSidebarResize({ clientX: 644 })
      expect(wrapper.vm.sidebarWidth).toBe(360)
      wrapper.vm.onSidebarResize({ clientX: 604 })
      expect(wrapper.vm.sidebarWidth).toBe(400)
      wrapper.vm.stopSidebarResize()
    })

    it('is lit while it is pulled, and dark again the moment it is let go', () => {
      const wrapper = sized()
      expect(wrapper.vm.sidebarResizing).toBe(false)
      wrapper.vm.startSidebarResize({ button: 0, target: {}, preventDefault: jest.fn() })
      expect(wrapper.vm.sidebarResizing).toBe(true)
      wrapper.vm.stopSidebarResize()
      expect(wrapper.vm.sidebarResizing).toBe(false)
    })

    it('ignores another button than the main one, and a capture that fails', () => {
      const wrapper = sized()
      wrapper.vm.startSidebarResize({ button: 2, preventDefault: jest.fn() })
      expect(wrapper.vm.sidebarDrag).toBeNull()
      const target = {
        setPointerCapture: () => {
          throw new Error('no')
        },
      }
      wrapper.vm.startSidebarResize({ button: 0, pointerId: 1, target, preventDefault: jest.fn() })
      expect(wrapper.vm.sidebarDrag).not.toBeNull()
      wrapper.vm.stopSidebarResize()
    })

    it('follows the arrow keys, further with shift, and resets on a double click', () => {
      const wrapper = sized()
      const key = (k, shiftKey = false) => ({ key: k, shiftKey, preventDefault: jest.fn() })
      wrapper.vm.onSidebarResizeKey(key('ArrowLeft'))
      expect(wrapper.vm.sidebarWidth).toBe(376)
      wrapper.vm.onSidebarResizeKey(key('ArrowRight', true))
      expect(wrapper.vm.sidebarWidth).toBe(296)
      wrapper.vm.onSidebarResizeKey(key('Enter'))
      expect(wrapper.vm.sidebarWidth).toBe(296)
      wrapper.vm.resetSidebarSize()
      expect(wrapper.vm.sidebarWidth).toBeNull()
      expect(window.localStorage.getItem('videoCall.sidebarWidth')).toBeNull()
    })

    it('below the videos on a phone, is pulled in its height', () => {
      const wrapper = sized()
      Object.defineProperty(wrapper.vm, 'mobileChatOpen', { get: () => true })
      expect(wrapper.vm.sidebarStorageKey()).toBe('videoCall.sidebarHeight')
      wrapper.vm.startSidebarResize({ preventDefault: jest.fn(), target: {} })
      wrapper.vm.onSidebarResize({ clientY: 400 })
      expect(wrapper.vm.sidebarHeight).toBe(400)
      wrapper.vm.onSidebarResize({ clientY: 750 })
      expect(wrapper.vm.sidebarHeight).toBe(200)
      expect(wrapper.vm.sidebarStyle).toEqual({
        flex: '0 0 200px',
        maxHeight: 'calc(100% - 110px)',
      })
      wrapper.vm.stopSidebarResize()
      wrapper.vm.onSidebarResizeKey({ key: 'ArrowUp', shiftKey: false, preventDefault: jest.fn() })
      expect(wrapper.vm.sidebarHeight).toBe(316)
      wrapper.vm.resetSidebarSize()
      expect(wrapper.vm.sidebarHeight).toBeNull()
      expect(wrapper.vm.sidebarStyle).toBeNull()
    })

    it('measures the call itself where its body has no box of its own (maximized)', () => {
      const { wrapper } = factory({ show: true })
      const own = wrapper.vm.$el.querySelector.bind(wrapper.vm.$el)
      jest
        .spyOn(wrapper.vm.$el, 'querySelector')
        .mockImplementation((selector) =>
          selector === '.video-call__body'
            ? { getBoundingClientRect: () => ({ width: 0, height: 0 }) }
            : own(selector),
        )
      jest
        .spyOn(wrapper.vm.$el, 'getBoundingClientRect')
        .mockReturnValue({ width: 1600, height: 900 })
      expect(wrapper.vm.clampSidebarSize(600)).toBe(600)
      expect(wrapper.vm.clampSidebarSize(10000)).toBe(800)
    })

    it('measures nothing without the elements', () => {
      const { wrapper } = factory({ show: true })
      measured(wrapper, false)
      expect(wrapper.vm.currentSidebarSize()).toBe(360)
      expect(wrapper.vm.clampSidebarSize(10000)).toBe(500)
    })

    it('carries on without storage', () => {
      const { wrapper } = factory({ show: true })
      const getItem = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked')
      })
      const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked')
      })
      wrapper.vm.restoreSidebarSize()
      wrapper.vm.sidebarWidth = 300
      expect(() => wrapper.vm.saveSidebarSize()).not.toThrow()
      getItem.mockRestore()
      setItem.mockRestore()
    })
  })
})

describe('VideoCall — a join whose device fails', () => {
  const notFound = () =>
    Object.assign(new Error('Requested device not found'), { name: 'NotFoundError' })
  const withApollo = (wrapper) => {
    wrapper.vm.$apollo = {
      mutate: jest
        .fn()
        .mockResolvedValue({ data: { joinGroupVideoCall: { url: 'ws://lk', token: 'tok' } } }),
    }
  }

  afterEach(async () => {
    const { Room } = await import('livekit-client')
    Room.deviceErrors = {}
  })

  it.each([
    ['camera', 'cameraEnabled'],
    ['mic', 'micEnabled'],
  ])('stays in the call without the %s that does not start', async (kind, field) => {
    const { Room } = await import('livekit-client')
    Room.deviceErrors = { [kind]: notFound() }
    const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
    withApollo(wrapper)
    const toast = jest.spyOn(wrapper.vm, 'showDeviceErrorToast').mockImplementation(() => {})
    wrapper.setData({ cameraEnabled: true, micEnabled: true })
    await wrapper.vm.connect()
    expect(wrapper.vm.phase).toBe('in-call')
    expect(wrapper.vm.error).toBeNull()
    expect(wrapper.vm[field]).toBe(false)
    expect(toast).toHaveBeenCalledWith(kind, expect.objectContaining({ name: 'NotFoundError' }))
  })

  it('drops the room even when leaving it fails, and says so in the console', async () => {
    const { wrapper } = factory({ show: true })
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const err = new Error('boom')
    wrapper.setData({ room: { disconnect: jest.fn().mockRejectedValue(err) } })
    await expect(wrapper.vm.leaveRoom()).resolves.toBeUndefined()
    expect(wrapper.vm.room).toBeNull()
    expect(warn).toHaveBeenCalledWith('VideoCall: leaving the room failed', err)
    warn.mockRestore()
  })

  it('backToPrejoin leaves the room the failed attempt had joined', async () => {
    const { wrapper } = factory({ show: true })
    const disconnect = jest.fn().mockResolvedValue()
    wrapper.setData({ room: { disconnect }, error: 'boom', phase: 'error' })
    await wrapper.vm.backToPrejoin()
    expect(disconnect).toHaveBeenCalled()
    expect(wrapper.vm.room).toBeNull()
    expect(wrapper.vm.phase).toBe('prejoin')
  })

  it('connect leaves an earlier room before it joins anew — no second self in the call', async () => {
    const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
    withApollo(wrapper)
    const disconnect = jest.fn().mockResolvedValue()
    wrapper.setData({ room: { disconnect } })
    await wrapper.vm.connect()
    expect(disconnect).toHaveBeenCalled()
    expect(wrapper.vm.room.disconnect).not.toBe(disconnect)
    expect(wrapper.vm.phase).toBe('in-call')
  })

  it('hands back the capture of a room still being left when the call is hung up', async () => {
    const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
    const camera = capture()
    const room = {
      disconnect: jest.fn(() => new Promise(() => {})),
      localParticipant: {
        audioTrackPublications: new Map(),
        videoTrackPublications: new Map([['cam', { track: camera }]]),
      },
    }
    wrapper.setData({ room })
    // Joining anew leaves the old room first; its disconnect does not come through.
    wrapper.vm.leaveRoom()
    expect(wrapper.vm.room).toBeNull()

    await wrapper.vm.cleanup()

    expect(camera.stop).toHaveBeenCalled()
    expect(camera.mediaStreamTrack.stop).toHaveBeenCalled()
  })

  it('hands back the capture of a room whose disconnect fails', async () => {
    const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
    const microphone = capture()
    const room = {
      disconnect: jest.fn().mockRejectedValue(new Error('gone')),
      localParticipant: {
        audioTrackPublications: new Map([['mic', { track: microphone }]]),
        videoTrackPublications: new Map(),
      },
    }
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})

    await wrapper.vm.leaveRoom(room)

    expect(microphone.stop).toHaveBeenCalled()
    expect(wrapper.vm.roomsLeaving.size).toBe(0)
    warn.mockRestore()
  })

  it('keeps the room of the later of two clicks on retry', async () => {
    const { Room } = await import('livekit-client')
    Room.instances = []
    const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
    withApollo(wrapper)
    let gone
    const disconnect = jest.fn(() => new Promise((resolve) => (gone = resolve)))
    wrapper.setData({ room: { disconnect }, error: 'boom', phase: 'error' })
    // The first click still waits for the failed room to go when the second one comes.
    const first = wrapper.vm.retryConnect()
    const second = wrapper.vm.retryConnect()
    await second
    const joined = wrapper.vm.room
    gone()
    await first
    await flushPromises()
    expect(Room.instances).toEqual([joined])
    expect(joined.disconnect).not.toHaveBeenCalled()
    expect(wrapper.vm.room).toBe(joined)
    expect(wrapper.vm.phase).toBe('in-call')
  })

  it('leaves no second room behind when a join begins while another one runs', async () => {
    const { Room } = await import('livekit-client')
    Room.instances = []
    const { wrapper } = factory({ show: false, groupId: 'g1', groupSlug: 'yoga' })
    withApollo(wrapper)
    // Retry clicked twice: the first join still waits for the failed room to go.
    let gone
    const disconnect = jest.fn(() => new Promise((resolve) => (gone = resolve)))
    wrapper.setData({ room: { disconnect } })
    const first = wrapper.vm.connect()
    const second = wrapper.vm.connect()
    gone()
    await Promise.all([first, second])
    await flushPromises()
    const stayed = Room.instances.filter((room) => !room.disconnect.mock.calls.length)
    expect(stayed).toEqual([wrapper.vm.room])
    expect(wrapper.vm.phase).toBe('in-call')
  })
})
