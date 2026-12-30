import { mount, createLocalVue } from '@vue/test-utils'
import { vOsTooltip } from '@ocelot-social/ui'
import VideoTile from './VideoTile.vue'
import VideoCall from './VideoCall.vue'
import { iconRegistry } from '~/utils/iconRegistry'

const localVue = createLocalVue()
localVue.directive('os-tooltip', vOsTooltip)

const Stub = (name) => ({ name, template: `<div class="${name.toLowerCase()}" />` })
const stubs = {
  OsIcon: Stub('OsIcon'),
  OsSpinner: Stub('OsSpinner'),
  AvatarImage: Stub('AvatarImage'),
  // The menu behind the three dots, opened: its trigger and its entries side by side.
  OsDropdown: {
    name: 'OsDropdown',
    props: { strategy: String },
    // Open and closed as the real one: the popover is there only while open.
    data: () => ({ open: false }),
    methods: {
      toggle() {
        this.open = !this.open
      },
    },
    template:
      '<div class="dropdown"><slot :toggleMenu="toggle" /><slot v-if="open" name="content" :toggleMenu="toggle" /></div>',
  },
  OsMenu: {
    name: 'OsMenu',
    props: ['routes'],
    template:
      '<div><template v-for="route in routes"><slot name="menuitem" :route="route" :parents="[]" /></template></div>',
  },
  OsMenuItem: {
    name: 'OsMenuItem',
    props: ['route', 'parents'],
    template: '<button @click="$emit(\'click\', $event)"><slot /></button>',
  },
}

const buildTrack = () => {
  const track = {
    attach: jest.fn(),
    detach: jest.fn(),
  }
  return track
}

const buildTile = (overrides = {}) => ({
  key: 'tile-1',
  identity: 'user-1',
  name: 'Alice',
  isLocal: false,
  isScreen: false,
  videoTrack: null,
  audioTrack: null,
  profile: { id: 'user-1', name: 'Alice' },
  ...overrides,
})

const factory = (props = {}) =>
  mount(VideoTile, {
    propsData: {
      tile: buildTile(),
      ...props,
    },
    localVue,
    stubs,
    mocks: { $t: (k) => k },
  })

describe('VideoTile', () => {
  describe("a device of one's own that is starting", () => {
    const CAMERA = '[data-test="video-tile-camera-starting"]'
    const MIC = '[data-test="video-tile-mic-starting"]'

    it('shows no sign by default', () => {
      const wrapper = factory({ tile: buildTile({ isLocal: true }) })
      expect(wrapper.find(CAMERA).exists()).toBe(false)
      expect(wrapper.find(MIC).exists()).toBe(false)
    })

    it('says that the camera is starting, across the tile', () => {
      const wrapper = factory({ tile: buildTile({ isLocal: true }), cameraStarting: true })
      expect(wrapper.find(CAMERA).text()).toBe('videoCall.prejoin.cameraStarting')
      expect(wrapper.find(CAMERA).attributes('role')).toBe('status')
      expect(wrapper.find(MIC).exists()).toBe(false)
    })

    it('says that the microphone is starting', () => {
      const wrapper = factory({ tile: buildTile({ isLocal: true }), micStarting: true })
      expect(wrapper.find(MIC).text()).toBe('videoCall.prejoin.micStarting')
      expect(wrapper.find(CAMERA).exists()).toBe(false)
    })

    it('keeps the name readable on top of the camera sign', () => {
      const wrapper = factory({ tile: buildTile({ isLocal: true }), cameraStarting: true })
      const children = [...wrapper.element.children]
      expect(children.indexOf(wrapper.find(CAMERA).element)).toBeLessThan(
        children.indexOf(wrapper.find('.video-tile__label').element),
      )
    })

    it('drops the wording on a tile too small for it, but still says it to screen readers', () => {
      const wrapper = factory({
        tile: buildTile({ isLocal: true }),
        avatarSize: 'small',
        cameraStarting: true,
        micStarting: true,
      })
      expect(wrapper.find(CAMERA).text()).toBe('')
      expect(wrapper.find(CAMERA).attributes('aria-label')).toBe('videoCall.prejoin.cameraStarting')
      expect(wrapper.find(MIC).text()).toBe('')
      expect(wrapper.find(MIC).attributes('aria-label')).toBe('videoCall.prejoin.micStarting')
    })
  })

  describe('rendering', () => {
    it('renders the participant name', () => {
      const wrapper = factory({ tile: buildTile({ name: 'Bob' }) })
      expect(wrapper.text()).toContain('Bob')
    })

    it('marks the local participant with the "you" tag', () => {
      const wrapper = factory({ tile: buildTile({ isLocal: true }) })
      expect(wrapper.html()).toContain('videoCall.you')
    })

    it('marks a screen share tile with the screen-share tag', () => {
      const wrapper = factory({ tile: buildTile({ isScreen: true }) })
      expect(wrapper.html()).toContain('videoCall.screenShare')
    })

    // Live by default, the mirror included when the shared surface holds the call; hidden, the
    // placeholder of before.
    it('renders the own-screen placeholder once the own screen share is hidden', () => {
      const tile = buildTile({ isScreen: true, isLocal: true, videoTrack: buildTrack() })
      expect(factory({ tile }).html()).not.toContain('videoCall.youAreSharingScreen')
      expect(factory({ tile, videoHidden: true }).html()).toContain('videoCall.youAreSharingScreen')
    })

    it('renders the avatar fallback when no video track is attached', () => {
      const wrapper = factory({ tile: buildTile() })
      expect(wrapper.find('.avatarimage').exists()).toBe(true)
    })

    it('shows the camera-disabled hint for the local user when large avatar', () => {
      const wrapper = factory({
        tile: buildTile({ isLocal: true }),
        avatarSize: 'large',
      })
      expect(wrapper.html()).toContain('videoCall.prejoin.cameraDisabled')
    })

    it('omits the camera-disabled hint when avatar is small', () => {
      const wrapper = factory({
        tile: buildTile({ isLocal: true }),
        avatarSize: 'small',
      })
      expect(wrapper.html()).not.toContain('videoCall.prejoin.cameraDisabled')
    })

    it('renders the spotlight marker when isSpotlighted', () => {
      const wrapper = factory({ isSpotlighted: true })
      expect(wrapper.find('.video-tile__pin').exists()).toBe(true)
    })

    // In a call the tile has controls, and "show smaller" there says what the marker said.
    it('leaves the spotlight marker out where the tile has controls', () => {
      const wrapper = factory({ isSpotlighted: true, controls: true })
      expect(wrapper.find('.video-tile__pin').exists()).toBe(false)
    })

    it('does not render the audio element for the local participant', () => {
      const wrapper = factory({ tile: buildTile({ isLocal: true }) })
      expect(wrapper.find('audio').exists()).toBe(false)
    })

    it('applies the speaking class only when not a screen tile', () => {
      const speaking = factory({ isActiveSpeaker: true })
      expect(speaking.classes()).toContain('video-tile--speaking')
      const screen = factory({
        tile: buildTile({ isScreen: true }),
        isActiveSpeaker: true,
      })
      expect(screen.classes()).not.toContain('video-tile--speaking')
    })
  })

  describe('connection warning', () => {
    const badge = (wrapper) => wrapper.find('[data-test="video-tile-weak-connection"]')
    const tFactory = (tile) =>
      mount(VideoTile, {
        propsData: { tile: buildTile(tile) },
        localVue,
        stubs,
        mocks: { $t: (k, vars) => (vars ? `${k}:${vars.name}` : k) },
      })

    it.each(['excellent', 'good', 'unknown', undefined])('stays out of the way when %s', (q) => {
      expect(badge(tFactory({ connectionQuality: q })).exists()).toBe(false)
    })

    it('warns about a weak connection, naming whose it is', () => {
      const el = badge(tFactory({ connectionQuality: 'poor', name: 'Bob' }))
      expect(el.attributes('aria-label')).toBe('videoCall.connectionPoor:Bob')
      expect(el.classes()).not.toContain('video-tile__connection--lost')
    })

    // The tooltip element of an element that has one, as v-os-tooltip links it.
    const tooltipOf = (el) => document.getElementById(el.attributes('aria-describedby'))

    it('explains the warning in a tooltip, not a native title', () => {
      // A native title never shows here: the label lets the pointer through to the tile.
      const el = badge(tFactory({ connectionQuality: 'poor', name: 'Bob' }))
      expect(tooltipOf(el).getAttribute('role')).toBe('tooltip')
      expect(tooltipOf(el).textContent).toBe('videoCall.connectionPoor:Bob')
      expect(el.attributes('title')).toBeUndefined()
    })

    it('shows a name with markup as text, not as markup', () => {
      // The label carries the participant's name, which they choose themselves.
      const name = '<img src="x" data-test="injected">'
      const wrapper = tFactory({ connectionQuality: 'poor', name })
      expect(tooltipOf(badge(wrapper)).textContent).toBe(`videoCall.connectionPoor:${name}`)
      expect(document.querySelector('[data-test="injected"]')).toBeNull()
      wrapper.destroy()
    })

    it('updates the tooltip when the connection gets worse', async () => {
      const wrapper = tFactory({ connectionQuality: 'poor', name: 'Bob' })
      await wrapper.setProps({ tile: buildTile({ connectionQuality: 'lost', name: 'Bob' }) })
      expect(tooltipOf(badge(wrapper)).textContent).toBe('videoCall.connectionLost:Bob')
    })

    it('marks a lost connection more urgently', () => {
      const el = badge(tFactory({ connectionQuality: 'lost', name: 'Bob' }))
      expect(el.attributes('aria-label')).toBe('videoCall.connectionLost:Bob')
      expect(el.classes()).toContain('video-tile__connection--lost')
    })

    it('leaves it to the camera tile, not the screen share', () => {
      expect(badge(tFactory({ connectionQuality: 'poor', isScreen: true })).exists()).toBe(false)
    })
  })

  describe('quality limit', () => {
    const badge = (wrapper) => wrapper.find('[data-test="video-tile-quality-limit"]')
    const withVideo = (overrides) => buildTile({ videoTrack: buildTrack(), ...overrides })

    it('shows nothing while the video is not held back, or there is none', () => {
      expect(badge(factory({ tile: withVideo() })).exists()).toBe(false)
      const noVideo = factory({ tile: buildTile(), qualityLimit: { reason: 'choice' } })
      expect(badge(noVideo).exists()).toBe(false)
    })

    it('says on our own tile what goes out, and why', () => {
      const wrapper = factory({
        tile: withVideo({ isLocal: true }),
        qualityLimit: { reason: 'cpu', height: 360, fps: 15 },
      })
      expect(badge(wrapper).text()).toBe('360p · 15 fps')
      // The sign beside the numbers: held back, not all the camera can.
      expect(badge(wrapper).find('.osicon').exists()).toBe(true)
      expect(badge(wrapper).attributes()).toMatchObject({
        role: 'img',
        'aria-label': '360p · 15 fps: videoCall.qualityLimit.ownCpu',
      })
    })

    it.each([
      ['cpu', 'videoCall.qualityLimit.ownCpu'],
      ['bandwidth', 'videoCall.qualityLimit.ownBandwidth'],
      ['choice', 'videoCall.qualityLimit.ownChoice'],
    ])('names %s as the reason on our own tile', (reason, label) => {
      const wrapper = factory({
        tile: withVideo({ isLocal: true }),
        qualityLimit: { reason, height: 180, fps: 0 },
      })
      // A frame rate not yet known is left out.
      expect(badge(wrapper).text()).toBe('180p')
      expect(badge(wrapper).attributes('aria-label')).toBe(`180p: ${label}`)
    })

    it('falls back to the sign on our own tile while nothing was measured yet', () => {
      const wrapper = factory({
        tile: withVideo({ isLocal: true }),
        qualityLimit: { reason: 'choice', height: null, fps: null },
      })
      expect(badge(wrapper).find('.osicon').exists()).toBe(true)
      expect(badge(wrapper).attributes('aria-label')).toBe('videoCall.qualityLimit.ownChoice')
    })

    it.each([
      ['cpu', 'videoCall.qualityLimit.remoteCpu'],
      ['choice', 'videoCall.qualityLimit.remoteChoice'],
    ])('only signs on the tiles of others, naming %s', (reason, label) => {
      const wrapper = factory({ tile: withVideo(), qualityLimit: { reason } })
      expect(badge(wrapper).find('.osicon').exists()).toBe(true)
      expect(badge(wrapper).text()).toBe('')
      expect(badge(wrapper).attributes('aria-label')).toBe(label)
    })

    describe('for a camera we do not receive at all', () => {
      const HINT = '[data-test="video-tile-camera-hidden"]'
      const hidden = (reason, props = {}) =>
        factory({ tile: buildTile(), qualityLimit: { reason, hidden: true }, ...props })

      it.each([
        ['choice', 'videoCall.qualityLimit.remoteHiddenChoice'],
        ['bandwidth', 'videoCall.qualityLimit.remoteHiddenBandwidth'],
      ])('says so on the tile and signs it hidden, naming %s', (reason, label) => {
        const wrapper = hidden(reason)
        expect(wrapper.find(HINT).text()).toBe('videoCall.qualityLimit.cameraHidden')
        const icon = badge(wrapper).findComponent({ name: 'OsIcon' })
        // Hidden by us, not switched off at the other end: not the sign of a lower layer.
        expect(icon.attributes('icon')).toBeDefined()
        expect(icon.vm.$attrs.icon).toBe(wrapper.vm.icons.eyeSlash)
        expect(badge(wrapper).attributes('aria-label')).toBe(label)
      })

      it('leaves the hint to the sign on a small tile', () => {
        const wrapper = hidden('choice', { avatarSize: 'small' })
        expect(wrapper.find(HINT).exists()).toBe(false)
        expect(badge(wrapper).exists()).toBe(true)
      })

      it('says nothing of it on a camera simply switched off', () => {
        const wrapper = factory({ tile: buildTile() })
        expect(wrapper.find(HINT).exists()).toBe(false)
        expect(badge(wrapper).exists()).toBe(false)
      })
    })

    it('shows nothing for a reason it does not know', () => {
      const own = factory({ tile: withVideo({ isLocal: true }), qualityLimit: { reason: 'x' } })
      const other = factory({ tile: withVideo(), qualityLimit: { reason: 'bandwidth' } })
      expect(badge(own).exists()).toBe(false)
      expect(badge(other).exists()).toBe(false)
    })
  })

  describe('clickability', () => {
    it('emits select when clicked and clickable', async () => {
      const wrapper = factory({ clickable: true })
      await wrapper.trigger('click')
      expect(wrapper.emitted('select')).toBeTruthy()
      expect(wrapper.emitted('select')[0][0]).toEqual(wrapper.props('tile'))
    })

    it('does not emit when not clickable', async () => {
      const wrapper = factory({ clickable: false })
      await wrapper.trigger('click')
      expect(wrapper.emitted('select')).toBeFalsy()
    })

    it('sets role=button + tabindex only when clickable', () => {
      const c = factory({ clickable: true })
      expect(c.attributes('role')).toBe('button')
      expect(c.attributes('tabindex')).toBe('0')
      const nc = factory({ clickable: false })
      expect(nc.attributes('role')).toBeFalsy()
      expect(nc.attributes('tabindex')).toBeFalsy()
    })

    it('handles Enter key like a click', async () => {
      const wrapper = factory({ clickable: true })
      await wrapper.trigger('keydown.enter')
      expect(wrapper.emitted('select')).toBeTruthy()
    })

    it('prevents Space default and emits select when clickable', async () => {
      const wrapper = factory({ clickable: true })
      const preventDefault = jest.fn()
      wrapper.vm.onSpaceKey({ preventDefault })
      expect(preventDefault).toHaveBeenCalled()
      expect(wrapper.emitted('select')).toBeTruthy()
    })

    it('does not preventDefault Space when not clickable', () => {
      const wrapper = factory({ clickable: false })
      const preventDefault = jest.fn()
      wrapper.vm.onSpaceKey({ preventDefault })
      expect(preventDefault).not.toHaveBeenCalled()
    })
  })

  describe('track attach/detach', () => {
    it('attaches video track on mount when present', () => {
      const videoTrack = buildTrack()
      factory({ tile: buildTile({ videoTrack }) })
      return Promise.resolve().then(() => {
        expect(videoTrack.attach).toHaveBeenCalled()
      })
    })

    it('attaches audio track on mount when present', () => {
      const audioTrack = buildTrack()
      factory({ tile: buildTile({ audioTrack }) })
      return Promise.resolve().then(() => {
        expect(audioTrack.attach).toHaveBeenCalled()
      })
    })

    it("attaches the audio track of a screen tile, which plays the share's sound", () => {
      const audioTrack = buildTrack()
      factory({ tile: buildTile({ audioTrack, isScreen: true }) })
      return Promise.resolve().then(() => {
        expect(audioTrack.attach).toHaveBeenCalled()
      })
    })

    it('detaches video and audio on unmount', async () => {
      const videoTrack = buildTrack()
      const audioTrack = buildTrack()
      const wrapper = factory({ tile: buildTile({ videoTrack, audioTrack }) })
      await wrapper.vm.$nextTick()
      wrapper.destroy()
      expect(videoTrack.detach).toHaveBeenCalled()
      expect(audioTrack.detach).toHaveBeenCalled()
    })

    it('replaces the previous video track when it changes', async () => {
      const oldTrack = buildTrack()
      const newTrack = buildTrack()
      const wrapper = factory({ tile: buildTile({ videoTrack: oldTrack }) })
      await wrapper.vm.$nextTick()
      await wrapper.setProps({ tile: buildTile({ videoTrack: newTrack }) })
      await wrapper.vm.$nextTick()
      expect(oldTrack.detach).toHaveBeenCalled()
      expect(newTrack.attach).toHaveBeenCalled()
    })

    it("attaches one's own screen share, and not once it is hidden", async () => {
      const shown = buildTrack()
      factory({ tile: buildTile({ videoTrack: shown, isScreen: true, isLocal: true }) })
      const hidden = buildTrack()
      factory({
        tile: buildTile({ videoTrack: hidden, isScreen: true, isLocal: true }),
        videoHidden: true,
      })
      await new Promise((resolve) => setTimeout(resolve))
      expect(shown.attach).toHaveBeenCalled()
      expect(hidden.attach).not.toHaveBeenCalled()
    })

    // Hidden while shown: the same track must not keep painting; shown again, it is back.
    it('detaches a video once it is hidden, and attaches it again when shown', async () => {
      const videoTrack = buildTrack()
      const wrapper = factory({ tile: buildTile({ videoTrack, isLocal: true }) })
      await wrapper.vm.$nextTick()
      expect(videoTrack.attach).toHaveBeenCalledTimes(1)

      await wrapper.setProps({ videoHidden: true })
      await wrapper.vm.$nextTick()
      expect(videoTrack.detach).toHaveBeenCalled()

      await wrapper.setProps({ videoHidden: false })
      await wrapper.vm.$nextTick()
      expect(videoTrack.attach).toHaveBeenCalledTimes(2)
    })

    it('swallows attach errors gracefully', async () => {
      const videoTrack = {
        attach: jest.fn(() => {
          throw new Error('boom')
        }),
        detach: jest.fn(),
      }
      expect(() => factory({ tile: buildTile({ videoTrack }) })).not.toThrow()
    })
  })

  describe('ended video tracks', () => {
    // A live MediaStreamTrack, plus the listener bookkeeping tests need.
    const buildMediaTrack = (readyState = 'live') => {
      const listeners = {}
      return {
        readyState,
        addEventListener: jest.fn((event, cb) => {
          listeners[event] = cb
        }),
        removeEventListener: jest.fn(),
        end: () => listeners.ended && listeners.ended(),
      }
    }

    it('replaces an ended screen share with a placeholder instead of a black box', async () => {
      const mediaStreamTrack = buildMediaTrack()
      const videoTrack = { ...buildTrack(), mediaStreamTrack }
      const wrapper = factory({ tile: buildTile({ videoTrack, isScreen: true }) })
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.hasVideo).toBe(true)

      // The sharer hits the browser's own "Stop sharing" bar: the track ends
      // before the unpublish message lands, and the <video> would otherwise
      // keep painting its last decoded frame.
      mediaStreamTrack.end()
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.hasVideo).toBe(false)
      expect(wrapper.html()).toContain('videoCall.screenShareEnded')
    })

    it('detects a track that had already ended before attaching', async () => {
      const videoTrack = { ...buildTrack(), mediaStreamTrack: buildMediaTrack('ended') }
      const wrapper = factory({ tile: buildTile({ videoTrack, isScreen: true }) })
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.hasVideo).toBe(false)
    })

    it('gives a replacement track a clean slate', async () => {
      const first = buildMediaTrack()
      const wrapper = factory({
        tile: buildTile({ videoTrack: { ...buildTrack(), mediaStreamTrack: first } }),
      })
      await wrapper.vm.$nextTick()
      first.end()
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.hasVideo).toBe(false)

      await wrapper.setProps({
        tile: buildTile({ videoTrack: { ...buildTrack(), mediaStreamTrack: buildMediaTrack() } }),
      })
      await wrapper.vm.$nextTick()
      // The old track ending says nothing about the new one.
      expect(wrapper.vm.hasVideo).toBe(true)
      expect(first.removeEventListener).toHaveBeenCalledWith('ended', expect.any(Function))
    })

    it('drops the listener on unmount', async () => {
      const mediaStreamTrack = buildMediaTrack()
      const wrapper = factory({
        tile: buildTile({ videoTrack: { ...buildTrack(), mediaStreamTrack } }),
      })
      await wrapper.vm.$nextTick()
      wrapper.destroy()
      expect(mediaStreamTrack.removeEventListener).toHaveBeenCalledWith(
        'ended',
        expect.any(Function),
      )
    })

    it('copes with tracks that expose no MediaStreamTrack', async () => {
      const wrapper = factory({ tile: buildTile({ videoTrack: buildTrack() }) })
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.hasVideo).toBe(true)
    })

    it('swallows removeEventListener errors', async () => {
      const mediaStreamTrack = buildMediaTrack()
      mediaStreamTrack.removeEventListener = jest.fn(() => {
        throw new Error('gone')
      })
      const wrapper = factory({
        tile: buildTile({ videoTrack: { ...buildTrack(), mediaStreamTrack } }),
      })
      await wrapper.vm.$nextTick()
      expect(() => wrapper.destroy()).not.toThrow()
    })
  })

  describe('sink id', () => {
    it('calls setSinkId on the audio element when changed', async () => {
      const wrapper = factory({ sinkId: 'speaker-1' })
      const setSinkId = jest.fn().mockResolvedValue(undefined)
      wrapper.vm.$refs.audioEl.setSinkId = setSinkId
      await wrapper.setProps({ sinkId: 'speaker-2' })
      await wrapper.vm.$nextTick()
      expect(setSinkId).toHaveBeenCalledWith('speaker-2')
    })

    it('is a no-op when setSinkId is unavailable', async () => {
      const wrapper = factory({ sinkId: 'speaker-1' })
      // audioEl has no setSinkId — should not throw
      await wrapper.setProps({ sinkId: 'speaker-2' })
      await wrapper.vm.$nextTick()
      expect(true).toBe(true)
    })

    it('silently catches setSinkId rejections', async () => {
      const wrapper = factory({ sinkId: 'speaker-1' })
      wrapper.vm.$refs.audioEl.setSinkId = jest.fn().mockRejectedValue(new Error('nope'))
      await expect(wrapper.vm.applySinkId()).resolves.toBeUndefined()
    })
  })

  describe("the viewer's controls", () => {
    const CONTROLS = '[data-test="video-tile-controls"]'
    const button = (wrapper, name) => wrapper.find(`[data-test="video-tile-${name}"]`)

    it('are there only in a call', () => {
      expect(factory().find(CONTROLS).exists()).toBe(false)
      expect(factory({ controls: true }).find(CONTROLS).exists()).toBe(true)
    })

    it('offer larger and smaller only where there is a step to go', () => {
      const none = factory({ controls: true })
      expect(button(none, 'enlarge').exists()).toBe(false)
      expect(button(none, 'shrink').exists()).toBe(false)
      expect(button(none, 'hide-video').exists()).toBe(true)

      const both = factory({ controls: true, canEnlarge: true, canShrink: true })
      expect(button(both, 'enlarge').exists()).toBe(true)
      expect(button(both, 'shrink').exists()).toBe(true)
    })

    it('ask for each step, and do not select the tile on the way', async () => {
      const wrapper = factory({
        controls: true,
        canEnlarge: true,
        canShrink: true,
        clickable: true,
      })
      await button(wrapper, 'enlarge').trigger('click')
      await button(wrapper, 'shrink').trigger('click')
      await button(wrapper, 'hide-video').trigger('click')

      expect(wrapper.emitted('enlarge')[0]).toEqual([wrapper.props('tile')])
      expect(wrapper.emitted('shrink')).toHaveLength(1)
      expect(wrapper.emitted('toggle-video')).toHaveLength(1)
      expect(wrapper.emitted('select')).toBeFalsy()
    })

    it('show the video again with the open eye', () => {
      const wrapper = factory({ controls: true, videoHidden: true })
      expect(button(wrapper, 'hide-video').exists()).toBe(false)
      expect(button(wrapper, 'show-video').attributes('aria-label')).toBe(
        'videoCall.tile.showVideo',
      )
    })

    // A camera's picture, turned round for the viewer alone: the picture only.
    const camera = () => buildTile({ videoTrack: buildTrack() })
    const actionIcon = (wrapper) => wrapper.vm.actions.find((a) => a.key === 'toggle-mirror').icon

    it('mirror a camera, and stop mirroring it, where the call offers it', async () => {
      expect(button(factory({ controls: true, tile: camera() }), 'mirror').exists()).toBe(false)

      const wrapper = factory({ controls: true, canMirror: true, tile: camera() })
      const video = () => wrapper.find('video')
      expect(video().classes('video-tile__video--mirrored')).toBe(false)
      const mirror = button(wrapper, 'mirror')
      expect(mirror.attributes('aria-label')).toBe('videoCall.tile.mirror')
      await mirror.trigger('click')
      expect(wrapper.emitted('toggle-mirror')[0]).toEqual([wrapper.props('tile')])

      await wrapper.setProps({ mirrored: true })
      expect(video().classes('video-tile__video--mirrored')).toBe(true)
      // The same button, for the focus on it.
      expect(button(wrapper, 'unmirror').element).toBe(mirror.element)
      expect(button(wrapper, 'unmirror').attributes('aria-label')).toBe('videoCall.tile.unmirror')
    })

    // As the eye's: what a click does, struck through to stop.
    it('strike the mirror through to stop mirroring', async () => {
      const wrapper = factory({ controls: true, canMirror: true, tile: camera() })
      expect(actionIcon(wrapper)).toBe(iconRegistry.mirror)
      await wrapper.setProps({ mirrored: true })
      expect(actionIcon(wrapper)).toBe(iconRegistry.mirrorSlash)
      expect(iconRegistry.mirrorSlash).toBeTruthy()
    })

    // The track ended, the avatar shows: nothing to mirror, until a new picture comes.
    it('offer no mirroring while the picture is gone', async () => {
      const listeners = {}
      const mediaStreamTrack = {
        readyState: 'live',
        addEventListener: jest.fn((event, cb) => {
          listeners[event] = cb
        }),
        removeEventListener: jest.fn(),
      }
      const wrapper = factory({
        controls: true,
        canMirror: true,
        tile: buildTile({ videoTrack: { ...buildTrack(), mediaStreamTrack } }),
      })
      await wrapper.vm.$nextTick()
      expect(button(wrapper, 'mirror').exists()).toBe(true)

      listeners.ended()
      await wrapper.vm.$nextTick()
      expect(button(wrapper, 'mirror').exists()).toBe(false)

      await wrapper.setProps({ tile: camera() })
      await wrapper.vm.$nextTick()
      expect(button(wrapper, 'mirror').exists()).toBe(true)
    })

    // Absolute, the menu at the screen's edge would widen the page in Firefox on a phone, and the
    // call over it with it, for a moment.
    it('hold the menu fixed, so that it does not widen the page', () => {
      const wrapper = factory({ controls: true, canMirror: true, tile: camera() })
      expect(wrapper.findComponent({ name: 'OsDropdown' }).props('strategy')).toBe('fixed')
    })

    it('offer mirroring in the menu behind three dots too', async () => {
      const wrapper = factory({ controls: true, canMirror: true, tile: camera() })
      await wrapper.find('[data-test="video-tile-menu"]').trigger('click')
      await wrapper.find('[data-test="video-tile-menu-mirror"]').trigger('click')
      expect(wrapper.emitted('toggle-mirror')).toHaveLength(1)
      expect(wrapper.emitted('select')).toBeFalsy()
    })

    // A new button would drop the keyboard's focus, and with it the bar shown for it.
    it('keep the same button when hiding turns into showing, for the focus on it', async () => {
      const wrapper = factory({ controls: true })
      const hide = button(wrapper, 'hide-video').element
      await wrapper.setProps({ videoHidden: true })
      expect(button(wrapper, 'show-video').element).toBe(hide)
    })

    // The eye goes with the video it showed again: the focus must not fall back to the page.
    describe('hand the focus on when the eye that holds it goes', () => {
      const mountIn = (props) =>
        mount(VideoTile, {
          propsData: { tile: buildTile(), videoHidden: true, ...props },
          localVue,
          stubs,
          mocks: { $t: (k) => k },
          attachTo: document.body,
        })
      // As in production, which drops data-test: found by what stays.
      const showAgain = async (wrapper) => {
        wrapper.find('[data-test="video-tile-show-video-eye"]').element.focus()
        wrapper.element
          .querySelectorAll('[data-test]')
          .forEach((el) => el.removeAttribute('data-test'))
        await wrapper.setProps({ videoHidden: false })
        await wrapper.vm.$nextTick()
      }

      it('to the button that hides it again', async () => {
        const wrapper = mountIn({ controls: true })
        const hide = button(wrapper, 'show-video').element
        await showAgain(wrapper)
        expect(document.activeElement).toBe(hide)
        wrapper.destroy()
      })

      // The parked window, or a phone with the chat open: the tile, for the moment only.
      it('to the tile, without controls and not to click', async () => {
        const wrapper = mountIn({})
        await showAgain(wrapper)
        expect(document.activeElement).toBe(wrapper.element)
        expect(wrapper.element.getAttribute('tabindex')).toBe('-1')

        wrapper.element.blur()
        expect(wrapper.element.hasAttribute('tabindex')).toBe(false)
        wrapper.destroy()
      })

      it('keeps the tab stop of a tile that turned clickable meanwhile', async () => {
        const wrapper = mountIn({})
        await showAgain(wrapper)
        await wrapper.setProps({ clickable: true })
        expect(wrapper.element.getAttribute('tabindex')).toBe('0')

        wrapper.element.blur()
        expect(wrapper.element.getAttribute('tabindex')).toBe('0')
        wrapper.destroy()
      })

      it('to the tile, where it has no controls', async () => {
        const wrapper = mountIn({ clickable: true })
        await showAgain(wrapper)
        expect(document.activeElement).toBe(wrapper.element)
        wrapper.destroy()
      })

      it('not while the focus is elsewhere', async () => {
        const wrapper = mountIn({ controls: true })
        await wrapper.setProps({ videoHidden: false })
        await wrapper.vm.$nextTick()
        expect(document.activeElement).toBe(document.body)
        wrapper.destroy()
      })
    })

    // "Larger" takes its own button away, the menu its own entry: the focus must not fall back
    // to the page.
    describe('keep the focus in the tile after an action', () => {
      let wrapper
      // As the call does: enlarged, the tile can only go smaller.
      const mountIn = (props = {}) => {
        wrapper = mount(VideoTile, {
          propsData: { tile: buildTile(), controls: true, canEnlarge: true, ...props },
          localVue,
          stubs,
          mocks: { $t: (k) => k },
          attachTo: document.body,
          listeners: {
            enlarge: () => wrapper.setProps({ canEnlarge: false, canShrink: true }),
          },
        })
        return wrapper
      }
      // As in production, which drops data-test: found by what stays.
      const dropTestIds = () =>
        wrapper.element
          .querySelectorAll('[data-test]')
          .forEach((el) => el.removeAttribute('data-test'))
      const settle = async () => {
        await wrapper.vm.$nextTick()
        await wrapper.vm.$nextTick()
      }

      afterEach(() => wrapper.destroy())

      it('from "larger" to "smaller", which comes in its place', async () => {
        mountIn()
        const enlarge = button(wrapper, 'enlarge')
        enlarge.element.focus()
        dropTestIds()
        await enlarge.trigger('click')
        await settle()
        expect(document.activeElement).toBe(wrapper.find('.video-tile__button--shrink').element)
      })

      it('from an entry of the menu back to the three dots', async () => {
        mountIn()
        const trigger = wrapper.find('[data-test="video-tile-menu"]')
        await trigger.trigger('click')
        const entry = wrapper.find('[data-test="video-tile-menu-enlarge"]')
        entry.element.focus()
        dropTestIds()
        await entry.trigger('click')
        await settle()
        expect(document.activeElement).toBe(trigger.element)
      })

      it('not where the action left it in its place', async () => {
        mountIn()
        const hide = button(wrapper, 'hide-video')
        hide.element.focus()
        await hide.trigger('click')
        await settle()
        expect(document.activeElement).toBe(hide.element)
      })

      // The real menu, closed, may stay there hidden, with the focus still in it.
      it('from an entry of a menu that stays there hidden', async () => {
        wrapper = mount(VideoTile, {
          propsData: { tile: buildTile(), controls: true, canEnlarge: true },
          localVue,
          stubs: {
            ...stubs,
            OsDropdown: {
              name: 'OsDropdown',
              data: () => ({ open: false }),
              methods: {
                toggle() {
                  this.open = !this.open
                },
              },
              template:
                '<div class="dropdown"><slot :toggleMenu="toggle" /><div v-show="open"><slot name="content" :toggleMenu="toggle" /></div></div>',
            },
          },
          mocks: { $t: (k) => k },
          attachTo: document.body,
        })
        const trigger = wrapper.find('[data-test="video-tile-menu"]')
        await trigger.trigger('click')
        const entry = wrapper.find('[data-test="video-tile-menu-hide-video"]')
        entry.element.focus()
        await entry.trigger('click')
        await settle()
        expect(document.activeElement).toBe(trigger.element)
      })

      it('not from what holds the focus outside the menu', async () => {
        mountIn()
        const input = document.createElement('input')
        document.body.appendChild(input)
        await wrapper.find('[data-test="video-tile-menu"]').trigger('click')
        input.focus()
        await wrapper.find('[data-test="video-tile-menu-enlarge"]').trigger('click')
        await settle()
        expect(document.activeElement).toBe(input)
        input.remove()
      })

      // LiveKit is through only well after the click: the button goes then.
      it("from switching one's own camera off, once it is off", async () => {
        mountIn({ canSwitchOff: true, tile: buildTile({ isLocal: true }) })
        const off = button(wrapper, 'camera-off')
        off.element.focus()
        await off.trigger('click')
        await settle()
        expect(document.activeElement).toBe(off.element)

        await wrapper.setProps({ canSwitchOff: false })
        await settle()
        expect(document.activeElement).toBe(
          wrapper.find('.video-tile__button--toggle-video').element,
        )
      })

      // The picture ends, the avatar shows: the mirror goes, and the focus it held stays.
      it('from mirroring, once the picture is gone', async () => {
        const listeners = {}
        const mediaStreamTrack = {
          readyState: 'live',
          addEventListener: jest.fn((event, cb) => {
            listeners[event] = cb
          }),
          removeEventListener: jest.fn(),
        }
        mountIn({
          canMirror: true,
          tile: buildTile({ videoTrack: { ...buildTrack(), mediaStreamTrack } }),
        })
        await settle()
        dropTestIds()
        const mirror = wrapper.find('.video-tile__button--toggle-mirror')
        mirror.element.focus()
        expect(document.activeElement).toBe(mirror.element)

        listeners.ended()
        await settle()
        expect(wrapper.find('.video-tile__button--toggle-mirror').exists()).toBe(false)
        expect(document.activeElement).toBe(
          wrapper.find('.video-tile__button--toggle-video').element,
        )
      })

      // The whole way, with the call's own hand-over: the menu's entry stops the share, the call
      // takes the tile away, the focus goes to the button below that shares the screen again.
      it('from stopping a screen share in the menu, to the button below, once the tile is gone', async () => {
        const { switchOffTile, tileHoldsFocus, focusIfLost, tileGone } = VideoCall.methods
        const Call = {
          components: { VideoTile },
          data: () => ({
            sharing: true,
            screenShareEnabled: true,
            barsManual: false,
            barsCollapsed: false,
            docked: false,
            tile: buildTile({ key: 'me/screen', isLocal: true, isScreen: true }),
          }),
          methods: {
            switchOffTile,
            tileHoldsFocus,
            focusIfLost,
            tileGone,
            switchOff() {
              return Promise.resolve().then(() => {
                this.sharing = false
              })
            },
          },
          template: `<div>
            <video-tile v-if="sharing" :tile="tile" :data-tile-key="tile.key" controls can-switch-off @switch-off="switchOffTile" />
            <button class="video-call__control--screen" />
          </div>`,
        }
        wrapper = mount(Call, { localVue, stubs, mocks: { $t: (k) => k }, attachTo: document.body })
        await wrapper.find('[data-test="video-tile-menu"]').trigger('click')
        const entry = wrapper.find('[data-test="video-tile-menu-stop-sharing"]')
        entry.element.focus()
        dropTestIds()
        await entry.trigger('click')
        for (let i = 0; i < 5; i++) await wrapper.vm.$nextTick()

        expect(wrapper.findComponent(VideoTile).exists()).toBe(false)
        expect(document.activeElement).toBe(wrapper.find('.video-call__control--screen').element)
      })

      it('not after a click that gave the focus to nothing', async () => {
        mountIn()
        await wrapper.find('[data-test="video-tile-menu"]').trigger('click')
        document.activeElement.blur()
        await wrapper.find('[data-test="video-tile-menu-enlarge"]').trigger('click')
        await settle()
        expect(document.activeElement).toBe(document.body)
      })
    })

    // On a touch screen, with nothing to hover: the same behind three dots.
    it('offer the same in the menu behind three dots', async () => {
      const wrapper = factory({ controls: true, canEnlarge: true })
      const trigger = wrapper.find('[data-test="video-tile-menu"]')
      const POPOVER = '.video-tile__menu-popover'
      expect(trigger.attributes('aria-label')).toBe('videoCall.participants.actionsFor')
      expect(wrapper.find(POPOVER).exists()).toBe(false)

      // Each entry closes the menu again.
      await trigger.trigger('click')
      expect(wrapper.find(POPOVER).exists()).toBe(true)
      await wrapper.find('[data-test="video-tile-menu-enlarge"]').trigger('click')
      expect(wrapper.find(POPOVER).exists()).toBe(false)
      await trigger.trigger('click')
      await wrapper.find('[data-test="video-tile-menu-hide-video"]').trigger('click')
      expect(wrapper.find(POPOVER).exists()).toBe(false)

      expect(wrapper.emitted('enlarge')).toHaveLength(1)
      expect(wrapper.emitted('toggle-video')).toHaveLength(1)
      expect(wrapper.emitted('select')).toBeFalsy()
    })

    it("switch off one's own camera, or stop sharing one's own screen", async () => {
      const camera = factory({
        controls: true,
        canSwitchOff: true,
        tile: buildTile({ isLocal: true }),
      })
      expect(button(camera, 'camera-off').attributes('aria-label')).toBe(
        'videoCall.participants.cameraOffAction',
      )
      expect(button(camera, 'stop-sharing').exists()).toBe(false)
      await button(camera, 'camera-off').trigger('click')
      expect(camera.emitted('switch-off')[0]).toEqual([camera.props('tile')])

      const screen = factory({
        controls: true,
        canSwitchOff: true,
        tile: buildTile({ isLocal: true, isScreen: true }),
      })
      expect(button(screen, 'stop-sharing').attributes('aria-label')).toBe(
        'videoCall.participants.stopSharing',
      )
      await screen.find('[data-test="video-tile-menu"]').trigger('click')
      await screen.find('[data-test="video-tile-menu-stop-sharing"]').trigger('click')
      expect(screen.emitted('switch-off')).toHaveLength(1)

      expect(button(factory({ controls: true }), 'camera-off').exists()).toBe(false)
    })
  })

  describe('a video hidden by the viewer', () => {
    const HIDDEN = '[data-test="video-tile-video-hidden"]'

    it('leaves the avatar and says whose video is hidden', () => {
      const wrapper = factory({ tile: buildTile({ videoTrack: buildTrack() }), videoHidden: true })
      expect(wrapper.find(HIDDEN).attributes('aria-label')).toBe('videoCall.tile.videoHidden')
      // With the name filled in: without it the placeholder would be read out as it is.
      const $t = jest.fn((key) => key)
      mount(VideoTile, {
        propsData: { tile: buildTile(), videoHidden: true },
        localVue,
        stubs,
        mocks: { $t },
      })
      expect($t).toHaveBeenCalledWith('videoCall.tile.videoHidden', { name: 'Alice' })
      expect(wrapper.find(`${HIDDEN} .avatarimage`).exists()).toBe(true)
      expect(wrapper.find('video').isVisible()).toBe(false)
    })

    // The crossed-out eye on it undoes what it says — without selecting the tile.
    it('is shown again by a click on its crossed-out eye', async () => {
      const wrapper = factory({ videoHidden: true, clickable: true })
      const eye = wrapper.find('[data-test="video-tile-show-video-eye"]')
      expect(eye.attributes('aria-label')).toBe('videoCall.tile.showVideo')
      // Crossed out at rest, open when pointed at (CSS).
      expect(eye.find('.video-tile__hidden-icon').exists()).toBe(true)
      expect(eye.find('.video-tile__show-icon').exists()).toBe(true)
      await eye.trigger('click')

      expect(wrapper.emitted('toggle-video')).toHaveLength(1)
      expect(wrapper.emitted('select')).toBeFalsy()
    })

    it('is not attached at all', async () => {
      const videoTrack = buildTrack()
      factory({ tile: buildTile({ videoTrack }), videoHidden: true })
      await new Promise((resolve) => setTimeout(resolve))
      expect(videoTrack.attach).not.toHaveBeenCalled()
    })

    // One's own screen share, hidden: the placeholder of before, and the eye below it.
    it("is shown again from one's own hidden screen share as well", async () => {
      const wrapper = factory({
        tile: buildTile({ isScreen: true, isLocal: true, videoTrack: buildTrack() }),
        videoHidden: true,
      })
      expect(wrapper.find(HIDDEN).text()).toContain('videoCall.youAreSharingScreen')
      await wrapper.find('[data-test="video-tile-show-video-eye"]').trigger('click')
      expect(wrapper.emitted('toggle-video')).toHaveLength(1)
    })

    it('is also a hidden screen share of somebody else', () => {
      const wrapper = factory({ tile: buildTile({ isScreen: true }), videoHidden: true })
      expect(wrapper.find(HIDDEN).exists()).toBe(true)
      expect(wrapper.html()).not.toContain('videoCall.screenShareEnded')
    })
  })
})
