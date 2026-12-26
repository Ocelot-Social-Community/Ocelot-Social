<template>
  <div
    :class="[
      'video-tile',
      {
        'video-tile--screen': tile.isScreen,
        'video-tile--speaking': isActiveSpeaker && !tile.isScreen,
        'video-tile--clickable': clickable,
      },
    ]"
    :role="clickable ? 'button' : null"
    :tabindex="clickable ? 0 : null"
    @click="onSelect"
    @keydown.enter="onSelect"
    @keydown.space="onSpaceKey"
  >
    <video
      v-show="hasVideo"
      ref="videoEl"
      :class="{ 'video-tile__video--mirrored': mirrored }"
      autoplay
      playsinline
      :muted="tile.isLocal"
    />
    <audio v-if="!tile.isLocal" ref="audioEl" autoplay />
    <!--
      Hidden by the viewer, for themselves (VideoCall's hiddenVideos): the person stays — avatar,
      name, voice — only the picture goes. One's own screen share says what it always said. The
      crossed-out eye below shows the video again: what it says is what undoes it.
    -->
    <div
      v-if="videoHidden"
      class="video-tile__fallback"
      :class="
        showOwnScreenPlaceholder
          ? 'video-tile__fallback--own-screen'
          : 'video-tile__fallback--hidden'
      "
      role="group"
      :aria-label="$t('videoCall.tile.videoHidden', { name: tile.name })"
      data-test="video-tile-video-hidden"
    >
      <template v-if="showOwnScreenPlaceholder">
        <os-icon :icon="icons.desktop" class="video-tile__fallback-icon" />
        <span class="video-tile__fallback-text">
          {{ $t('videoCall.youAreSharingScreen') }}
        </span>
      </template>
      <avatar-image v-else :profile="tile.profile" :size="avatarSize" loading="eager" />
      <button
        v-tooltip="{ content: $t('videoCall.tile.showVideo'), placement: 'top', html: false }"
        type="button"
        ref="showVideoEye"
        class="video-tile__show-video"
        :aria-label="$t('videoCall.tile.showVideo')"
        data-test="video-tile-show-video-eye"
        @click.stop="$emit('toggle-video', tile)"
        @keydown.stop
      >
        <!-- Pointed at, the green button with the open eye says what a click does. -->
        <!-- Plain wrappers: the scoped CSS reaches them, not always OsIcon's own root. -->
        <span class="video-tile__hidden-icon"><os-icon :icon="icons.eyeSlash" /></span>
        <span class="video-tile__show-icon"><os-icon :icon="icons.eye" /></span>
      </button>
    </div>
    <div
      v-else-if="!hasVideo && tile.isScreen"
      class="video-tile__fallback video-tile__fallback--own-screen"
    >
      <os-icon :icon="icons.desktop" class="video-tile__fallback-icon" />
      <span class="video-tile__fallback-text">
        {{ $t('videoCall.screenShareEnded') }}
      </span>
    </div>
    <div v-else-if="!hasVideo" class="video-tile__fallback">
      <!-- Tiles outside the minimized window's primary slot are display:none,
           where a lazy image never gets fetched — load avatars eagerly. -->
      <avatar-image :profile="tile.profile" :size="avatarSize" loading="eager" />
      <span v-if="tile.isLocal && avatarSize !== 'small'" class="video-tile__fallback-text">
        {{ $t('videoCall.prejoin.cameraDisabled') }}
      </span>
      <span
        v-else-if="cameraHidden && avatarSize !== 'small'"
        class="video-tile__fallback-text"
        data-test="video-tile-camera-hidden"
      >
        {{ $t('videoCall.qualityLimit.cameraHidden') }}
      </span>
    </div>
    <!--
      A camera or microphone of one's own that is on its way — it can take
      seconds, and without a sign the tile just looks stuck. Before the label
      in the DOM, so the name stays readable on top of the dimmed picture.
    -->
    <div
      v-if="cameraStarting"
      class="video-tile__starting"
      role="status"
      :aria-label="$t('videoCall.prejoin.cameraStarting')"
      data-test="video-tile-camera-starting"
    >
      <!-- Named by the text beside it; a small tile shows none, so the spinner names itself -->
      <os-spinner
        :size="avatarSize === 'small' ? 'lg' : '2xl'"
        :aria-hidden="avatarSize === 'small' ? null : 'true'"
        :aria-label="$t('videoCall.prejoin.cameraStarting')"
      />
      <span v-if="avatarSize !== 'small'" class="video-tile__starting-text">
        {{ $t('videoCall.prejoin.cameraStarting') }}
      </span>
    </div>
    <div
      v-if="micStarting"
      class="video-tile__mic-starting"
      role="status"
      :aria-label="$t('videoCall.prejoin.micStarting')"
      data-test="video-tile-mic-starting"
    >
      <os-spinner
        size="sm"
        :aria-hidden="avatarSize === 'small' ? null : 'true'"
        :aria-label="$t('videoCall.prejoin.micStarting')"
      />
      <span v-if="avatarSize !== 'small'">
        {{ $t('videoCall.prejoin.micStarting') }}
      </span>
    </div>
    <div class="video-tile__label">
      {{ tile.name }}
      <os-icon
        v-if="!tile.isScreen"
        :icon="tile.micEnabled ? icons.microphone : icons.microphoneSlash"
        class="video-tile__mic-status"
        :class="{ 'video-tile__mic-status--muted': !tile.micEnabled }"
        :aria-label="tile.micEnabled ? $t('videoCall.micUnmuted') : $t('videoCall.micMuted')"
      />
      <span
        v-if="weakConnectionLabel"
        class="video-tile__connection"
        :class="{ 'video-tile__connection--lost': tile.connectionQuality === 'lost' }"
        role="img"
        v-tooltip="{ content: weakConnectionLabel, placement: 'top', html: false }"
        :aria-label="weakConnectionLabel"
        data-test="video-tile-weak-connection"
      >
        <os-icon :icon="icons.warning" class="video-tile__connection-icon" />
      </span>
      <!--
        Only while the video is held back: a badge on every tile would be noise. Our own camera
        says what it sends, as we can change that; the others only that theirs arrives lower.
      -->
      <span
        v-if="(hasVideo || cameraHidden) && qualityLimitLabel"
        class="video-tile__quality"
        role="img"
        v-tooltip="{ content: qualityLimitLabel, placement: 'top', html: false }"
        :aria-label="
          qualityLimitSize ? `${qualityLimitSize}: ${qualityLimitLabel}` : qualityLimitLabel
        "
        data-test="video-tile-quality-limit"
      >
        <!-- The sign always: it marks the numbers as held back, not as what the camera can. -->
        <os-icon
          :icon="cameraHidden ? icons.eyeSlash : icons.levelDown"
          class="video-tile__quality-icon"
        />
        <template v-if="qualityLimitSize">{{ qualityLimitSize }}</template>
      </span>
      <span v-if="tile.isLocal" class="video-tile__local-tag">({{ $t('videoCall.you') }})</span>
      <span v-if="tile.isScreen" class="video-tile__screen-tag">
        — {{ $t('videoCall.screenShare') }}
      </span>
    </div>
    <!-- Only where the tile has no controls of its own: there, "show smaller" says it. -->
    <div
      v-if="isSpotlighted && !controls"
      class="video-tile__pin"
      :aria-label="$t('videoCall.spotlightExit')"
    >
      <os-icon :icon="icons.expand" />
    </div>
    <!--
      What the viewer can do with this tile: show it larger or smaller, hide or show its video.
      With a pointer the buttons come on hovering or focusing the tile; on a touch screen, with
      nothing to hover, they wait in a menu behind three dots. A click on them is theirs alone —
      it does not reach the tile, which spotlights on a click of its own.
    -->
    <div
      v-if="controls"
      class="video-tile__controls"
      data-test="video-tile-controls"
      @click.stop
      @keydown.stop
    >
      <div class="video-tile__buttons">
        <os-button
          v-for="action in actions"
          :key="action.key"
          v-tooltip="{ content: action.label, placement: 'top', html: false }"
          :data-test="'video-tile-' + action.name"
          class="video-tile__button"
          :class="'video-tile__button--' + action.key"
          variant="primary"
          appearance="filled"
          size="sm"
          circle
          :aria-label="action.label"
          @click="runAction(action)"
        >
          <template #icon>
            <os-icon :icon="action.icon" />
          </template>
        </os-button>
      </div>
      <dropdown class="video-tile__menu" placement="bottom-end" offset="5" position-fixed>
        <template #default="{ toggleMenu, isOpen }">
          <!-- A wrapper of this template's own: the scoped CSS reaches it with either compiler,
               not always OsButton's root (see the narrow tiles below). -->
          <span
            class="video-tile__menu-handle"
            :class="{ 'video-tile__menu-handle--open': isOpen }"
          >
            <os-button
              data-test="video-tile-menu"
              class="video-tile__button video-tile__menu-trigger"
              variant="primary"
              appearance="filled"
              size="sm"
              circle
              :aria-label="$t('videoCall.participants.actionsFor', { name: tile.name })"
              @click.prevent="toggleMenu"
            >
              <template #icon>
                <os-icon :icon="icons.ellipsisV" />
              </template>
            </os-button>
          </span>
        </template>
        <template #popover="{ toggleMenu }">
          <os-menu class="video-tile__menu-popover" dropdown :routes="actions">
            <template #menuitem="item">
              <os-menu-item
                :route="item.route"
                :parents="item.parents"
                :data-test="'video-tile-menu-' + item.route.name"
                @click.stop.prevent="runFromMenu(item.route, toggleMenu)"
              >
                <os-icon :icon="item.route.icon" />
                {{ item.route.label }}
              </os-menu-item>
            </template>
          </os-menu>
        </template>
      </dropdown>
    </div>
  </div>
</template>

<script>
import { OsButton, OsIcon, OsMenu, OsMenuItem, OsSpinner } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'
import AvatarImage from '~/components/_new/generic/AvatarImage/AvatarImage'
import Dropdown from '~/components/Dropdown'

// The button that comes in the place of one that goes with its own action.
const COUNTERPART = {
  enlarge: '.video-tile__button--shrink',
  shrink: '.video-tile__button--enlarge',
}

export default {
  name: 'VideoTile',
  components: { AvatarImage, Dropdown, OsButton, OsIcon, OsMenu, OsMenuItem, OsSpinner },
  props: {
    tile: {
      type: Object,
      required: true,
    },
    sinkId: {
      type: String,
      default: null,
    },
    isActiveSpeaker: {
      type: Boolean,
      default: false,
    },
    clickable: {
      type: Boolean,
      default: false,
    },
    isSpotlighted: {
      type: Boolean,
      default: false,
    },
    cameraStarting: {
      type: Boolean,
      default: false,
    },
    micStarting: {
      type: Boolean,
      default: false,
    },
    // Why this camera's video is lower than it could be (VideoCall's qualityLimitOf): reason
    // 'cpu', 'bandwidth' or 'choice', and for our own camera what it sends (height, fps).
    // hidden: a camera on at the other end that we do not receive at all.
    qualityLimit: {
      type: Object,
      default: null,
    },
    // The viewer's own controls on the tile (enlarge, shrink, hide the video): only in a call.
    controls: {
      type: Boolean,
      default: false,
    },
    // One step up or down: parked window → large window → spotlight (VideoCall decides which).
    canEnlarge: {
      type: Boolean,
      default: false,
    },
    canShrink: {
      type: Boolean,
      default: false,
    },
    // One's own camera on, or one's own screen shared: the tile switches it off for everyone.
    canSwitchOff: {
      type: Boolean,
      default: false,
    },
    // The viewer hid this tile's video for themselves.
    videoHidden: {
      type: Boolean,
      default: false,
    },
    // A camera's picture, mirrored for the viewer alone (VideoCall's tileMirrored): one's own as
    // in a mirror, somebody else's turned round. Not a screen share, whose text would read back
    // to front.
    canMirror: {
      type: Boolean,
      default: false,
    },
    mirrored: {
      type: Boolean,
      default: false,
    },
    avatarSize: {
      // Forwarded to AvatarImage. 'small' renders the round avatar at the
      // round 40-ish px size, 'large' at the much larger one. Pass 'small'
      // for tightly-packed thumbnails so the avatar doesn't get squished.
      type: String,
      default: 'large',
      validator: (value) => !value || /^(small|large)$/.test(value),
    },
  },
  emits: ['select', 'enlarge', 'shrink', 'toggle-video', 'toggle-mirror', 'switch-off'],
  data() {
    return {
      attachedVideo: null,
      attachedAudio: null,
      videoEnded: false,
    }
  },
  created() {
    this.icons = iconRegistry
    // Non-reactive bookkeeping for the 'ended' listener — nothing renders off
    // these, so keeping them out of data() avoids needless reactivity.
    this.endedTrack = null
    this.onTrackEnded = null
  },
  computed: {
    weakConnectionLabel() {
      // Only the bad states are worth the space: a badge on every healthy
      // tile would just be noise. LiveKit rates the participant, so the own
      // tile tells whether the trouble is on this side of the call.
      if (this.tile.isScreen) return null
      const params = { name: this.tile.name }
      switch (this.tile.connectionQuality) {
        case 'poor':
          return this.$t('videoCall.connectionPoor', params)
        case 'lost':
          return this.$t('videoCall.connectionLost', params)
        default:
          return null
      }
    },
    qualityLimitSize() {
      const limit = this.qualityLimit
      if (!limit || !this.tile.isLocal || !limit.height) return null
      return limit.fps ? `${limit.height}p · ${limit.fps} fps` : `${limit.height}p`
    },
    // A camera on at the other end that we do not receive (VideoCall's qualityLimitOf).
    cameraHidden() {
      return !!(this.qualityLimit && this.qualityLimit.hidden)
    },
    qualityLimitLabel() {
      const limit = this.qualityLimit
      if (!limit) return null
      if (this.tile.isLocal) {
        switch (limit.reason) {
          case 'cpu':
            return this.$t('videoCall.qualityLimit.ownCpu')
          case 'bandwidth':
            return this.$t('videoCall.qualityLimit.ownBandwidth')
          case 'choice':
            return this.$t('videoCall.qualityLimit.ownChoice')
          default:
            return null
        }
      }
      const params = { name: this.tile.name }
      if (limit.hidden) {
        return limit.reason === 'bandwidth'
          ? this.$t('videoCall.qualityLimit.remoteHiddenBandwidth', params)
          : this.$t('videoCall.qualityLimit.remoteHiddenChoice', params)
      }
      switch (limit.reason) {
        case 'cpu':
          return this.$t('videoCall.qualityLimit.remoteCpu', params)
        case 'choice':
          return this.$t('videoCall.qualityLimit.remoteChoice', params)
        default:
          return null
      }
    },
    // One's own screen share shows live — the shared surface may hold the call itself, and with
    // it an endless mirror. Whom that bothers hides it, and gets back the placeholder. Remote
    // participants always see the actual shared screen.
    showOwnScreenPlaceholder() {
      return this.tile.isScreen && this.tile.isLocal && this.videoHidden
    },
    // The picture goes onto the tile: not while it is hidden. For remote tiles the call stops
    // receiving it as well (VideoCall), for one's own it is not shown back.
    showsVideo() {
      return !!this.tile.videoTrack && !this.videoHidden
    },
    hasVideo() {
      return this.showsVideo && !this.videoEnded
    },
    actions() {
      // key: the button's identity for Vue. Hide and show share one, so that the button holding
      // the keyboard's focus stays when it turns into the other — a new one would drop the focus,
      // and with it the bar shown for it.
      const action = (name, label, icon, callback, key = name) => ({
        name,
        label,
        icon,
        callback,
        key,
      })
      return [
        this.canEnlarge &&
          action('enlarge', this.$t('videoCall.tile.enlarge'), this.icons.expand, () =>
            this.$emit('enlarge', this.tile),
          ),
        this.canShrink &&
          action('shrink', this.$t('videoCall.tile.shrink'), this.icons.compress, () =>
            this.$emit('shrink', this.tile),
          ),
        this.videoHidden
          ? action(
              'show-video',
              this.$t('videoCall.tile.showVideo'),
              this.icons.eye,
              () => this.$emit('toggle-video', this.tile),
              'toggle-video',
            )
          : action(
              'hide-video',
              this.$t('videoCall.tile.hideVideo'),
              this.icons.eyeSlash,
              () => this.$emit('toggle-video', this.tile),
              'toggle-video',
            ),
        // One key for both, as hide and show: the button keeps the focus as it turns. Its icon
        // says what a click does, as the eye's: struck through to stop. Not while the picture is
        // gone (its track ended) and the avatar shows: there is nothing to mirror.
        this.canMirror &&
          this.hasVideo &&
          action(
            this.mirrored ? 'unmirror' : 'mirror',
            this.mirrored ? this.$t('videoCall.tile.unmirror') : this.$t('videoCall.tile.mirror'),
            this.mirrored ? this.icons.mirrorSlash : this.icons.mirror,
            () => this.$emit('toggle-mirror', this.tile),
            'toggle-mirror',
          ),
        this.canSwitchOff &&
          (this.tile.isScreen
            ? action(
                'stop-sharing',
                this.$t('videoCall.participants.stopSharing'),
                this.icons.desktopSlash,
                () => this.$emit('switch-off', this.tile),
              )
            : action(
                'camera-off',
                this.$t('videoCall.participants.cameraOffAction'),
                this.icons.videoCameraSlash,
                () => this.$emit('switch-off', this.tile),
              )),
      ].filter(Boolean)
    },
  },
  watch: {
    'tile.videoTrack': {
      immediate: true,
      handler() {
        // A new track earns a clean slate — the previous one having ended says
        // nothing about this one.
        this.videoEnded = false
        this.$nextTick(this.attachVideo)
      },
    },
    'tile.audioTrack': {
      immediate: true,
      handler() {
        this.$nextTick(this.attachAudio)
      },
    },
    sinkId() {
      this.applySinkId()
    },
    // Run before the render that takes the eye away: whether it holds the focus is still to see.
    videoHidden(hidden) {
      if (
        !hidden &&
        this.$refs.showVideoEye &&
        this.$refs.showVideoEye === document.activeElement
      ) {
        this.$nextTick(this.keepFocusAfterEye)
      }
      this.$nextTick(this.attachVideo)
    },
    // One's own camera goes off only once LiveKit is through, well after the click: the button
    // that switched it off goes then, and with it the focus it may hold.
    canSwitchOff(can) {
      const active = document.activeElement
      if (
        !can &&
        this.$el.contains(active) &&
        active.closest('.video-tile__button--camera-off, .video-tile__button--stop-sharing')
      ) {
        this.$nextTick(() => this.handFocusOn())
      }
    },
    // The picture ended: the mirror goes with it, and with it the focus it may hold. Run before
    // the render that takes it away, so whether it holds the focus is still to see.
    hasVideo(has) {
      const active = document.activeElement
      if (
        !has &&
        this.$el.contains(active) &&
        active.closest('.video-tile__button--toggle-mirror')
      ) {
        this.$nextTick(() => this.handFocusOn())
      }
    },
  },
  beforeDestroy() {
    this.detachAll()
  },
  methods: {
    // The eye went with the video it showed again: the keyboard's focus goes on within the tile.
    keepFocusAfterEye() {
      this.handFocusOn()
    },
    // The keyboard's focus goes on to the given controls first, then to what hides or shows the
    // video, else to the three dots, else to the tile — rather than back to the top of the page.
    // What is not to see (display: none) takes no focus, so the next one is tried. Found by class:
    // the production build drops data-test.
    handFocusOn(first = []) {
      const tileEl = this.$el
      if (!tileEl?.isConnected) return
      const candidates = [
        ...first,
        '.video-tile__button--toggle-video',
        '.video-tile__menu-trigger',
      ].map((selector) => tileEl.querySelector(selector))
      for (const el of candidates) {
        if (!el) continue
        el.focus()
        if (document.activeElement === el) return
      }
      // Without controls (the parked window) or not to click (chat open on a phone), the tile
      // takes the focus for the moment — not in the tab order, nor after, where a click on it would
      // keep the buttons out.
      if (tileEl.hasAttribute('tabindex')) {
        tileEl.focus()
        return
      }
      tileEl.setAttribute('tabindex', '-1')
      // Only the -1 of the moment: a tile that turned clickable meanwhile keeps its tab stop.
      tileEl.addEventListener(
        'blur',
        () => {
          if (tileEl.getAttribute('tabindex') === '-1') tileEl.removeAttribute('tabindex')
        },
        { once: true },
      )
      tileEl.focus()
    },
    // An action may take away the button that held the focus ("larger" turns into "smaller"):
    // the focus then goes on within the tile, first to the button that came in its place.
    runAction(action) {
      const held = this.$el.contains(document.activeElement)
      action.callback()
      if (held) this.$nextTick(() => this.keepFocusInTile([COUNTERPART[action.name]]))
    },
    // The menu lies outside the tile, under <body>, and closes with its entry: the focus goes back
    // to the three dots that opened it. Not after a click that gave no entry the focus, nor from
    // whatever holds it outside the menu.
    runFromMenu(action, toggleMenu) {
      const held = !!document.activeElement?.closest?.('.video-tile__menu-popover')
      toggleMenu()
      action.callback()
      if (held) this.$nextTick(() => this.keepFocusInTile(['.video-tile__menu-trigger']))
    },
    // After the render that the action brought: only if the focus was lost, or is still in the
    // menu, which closed but may stay there hidden. Not where it is still in the tile, nor where
    // the call took it on (to the bar of a call parked on a phone).
    keepFocusInTile(first) {
      if (!this.$el?.isConnected) return
      const active = document.activeElement
      const lost = !active || active === document.body
      if (!lost && !active.closest('.video-tile__menu-popover')) return
      this.handFocusOn(first.filter(Boolean))
    },
    onSelect() {
      if (!this.clickable) return
      this.$emit('select', this.tile)
    },
    onSpaceKey(event) {
      // Only swallow Space (preventing page scroll) when the tile is actually
      // acting as a button — otherwise Space should behave normally for a
      // focused but non-interactive element.
      if (!this.clickable) return
      event.preventDefault()
      this.onSelect()
    },
    async applySinkId() {
      const el = this.$refs.audioEl
      if (!el || !this.sinkId || typeof el.setSinkId !== 'function') return
      try {
        await el.setSinkId(this.sinkId)
      } catch (_e) {
        /* unsupported / no permission — fall back to default */
      }
    },
    attachVideo() {
      const el = this.$refs.videoEl
      if (!el) return
      // Also the same track, once it is hidden: it must not keep painting.
      if (this.attachedVideo && (this.attachedVideo !== this.tile.videoTrack || !this.showsVideo)) {
        try {
          this.attachedVideo.detach(el)
        } catch (_e) {
          /* noop */
        }
      }
      this.stopObservingTrackEnd()
      if (this.showsVideo) {
        try {
          this.tile.videoTrack.attach(el)
          this.attachedVideo = this.tile.videoTrack
          this.observeTrackEnd()
        } catch (_e) {
          /* noop */
        }
      } else {
        this.attachedVideo = null
      }
    },
    observeTrackEnd() {
      // Stopping a screen share from the browser's own "Stop sharing" bar ends
      // the MediaStreamTrack right away, while the unpublish message needs
      // another round trip. In that window the <video> keeps painting its last
      // decoded frame — for a share that just ended, a black rectangle. Watch
      // the underlying track so the placeholder takes over immediately.
      const track = this.attachedVideo
      const mediaTrack = track && track.mediaStreamTrack
      if (!mediaTrack || typeof mediaTrack.addEventListener !== 'function') return
      if (mediaTrack.readyState === 'ended') {
        this.videoEnded = true
        return
      }
      this.onTrackEnded = () => {
        this.videoEnded = true
      }
      this.endedTrack = mediaTrack
      mediaTrack.addEventListener('ended', this.onTrackEnded)
    },
    stopObservingTrackEnd() {
      if (this.endedTrack && this.onTrackEnded) {
        try {
          this.endedTrack.removeEventListener('ended', this.onTrackEnded)
        } catch (_e) {
          /* noop */
        }
      }
      this.endedTrack = null
      this.onTrackEnded = null
    },
    attachAudio() {
      const el = this.$refs.audioEl
      if (!el) return
      if (this.attachedAudio && this.attachedAudio !== this.tile.audioTrack) {
        try {
          this.attachedAudio.detach(el)
        } catch (_e) {
          /* noop */
        }
      }
      if (this.tile.audioTrack) {
        try {
          this.tile.audioTrack.attach(el)
          this.attachedAudio = this.tile.audioTrack
          this.applySinkId()
        } catch (_e) {
          /* noop */
        }
      } else {
        this.attachedAudio = null
      }
    },
    detachAll() {
      this.stopObservingTrackEnd()
      const v = this.$refs.videoEl
      const a = this.$refs.audioEl
      if (this.attachedVideo && v) {
        try {
          this.attachedVideo.detach(v)
        } catch (_e) {
          /* noop */
        }
      }
      if (this.attachedAudio && a) {
        try {
          this.attachedAudio.detach(a)
        } catch (_e) {
          /* noop */
        }
      }
      this.attachedVideo = null
      this.attachedAudio = null
    },
  },
}
</script>

<style scoped>
.video-tile {
  position: relative;
  /*  Its width decides between the row of buttons and the three dots (see below). */
  container-type: inline-size;
  container-name: video-tile;
  /*  Confine the speaking frame and the pin badge to this tile. Without an own */
  /*  stacking context their z-indexes compete with the call's overlays (the */
  /*  active-speaker chips), where a tie is decided by DOM order — and the tiles */
  /*  come last, so the frame would paint over the chips. */
  isolation: isolate;
  background: var(--video-surface-deep);
  overflow: hidden;
  display: flex;
  /*  Fill the flex/grid parent so a single tile occupies the full body in the */
  /*  minimized window. In a grid container, `flex` is ignored — width: 100% + */
  /*  height: 100% would not cascade reliably, so we use flex sizing here. */
  flex: 1;
  min-width: 0;
  min-height: 0;
  width: 100%;
  height: 100%;
  border-radius: var(--border-radius-base);

  video {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}

/*  The picture alone: name, badges and buttons read as ever. */
.video-tile__video--mirrored {
  transform: scaleX(-1);
}

.video-tile--screen {
  background: var(--video-surface);

  video {
    object-fit: contain;
  }
}

/*  Overlay sits above the video element (which has object-fit: cover and would */
/*  otherwise clip an inset box-shadow). Works for both the camera-on case and */
/*  the avatar fallback when the camera is off. */
.video-tile--speaking::after {
  content: '';
  position: absolute;
  inset: 0;
  border: 3px solid var(--color-primary);
  border-radius: inherit;
  pointer-events: none;
  z-index: 2;
}

.video-tile--clickable {
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid var(--color-primary);
    outline-offset: -2px;
  }
}

.video-tile__pin {
  position: absolute;
  top: calc(var(--space-xxx-small) + var(--video-tile-inset-top, 0px));
  right: var(--space-xxx-small);
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--color-primary);
  color: var(--color-primary-inverse);
  border-radius: 50%;
  z-index: 3;
  pointer-events: none;

  svg {
    width: 14px;
    height: 14px;
  }
}

/*  Hidden tiles stay in the DOM so their <audio> element keeps playing the */
/*  participant's voice while the user is in the minimized view. */
.video-tile--hidden {
  display: none;
}

.video-tile__screen-tag {
  opacity: 0.85;
  margin-left: var(--space-xxx-small);
}

.video-tile__fallback {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-x-small);
  color: var(--video-on-media-color);
  pointer-events: none;
  padding: var(--space-small);

  /*  Don't let the flex column squish the avatar into an oval when the tile is */
  /*  narrower than the avatar's intrinsic size (thumbnail strip in spotlight). */
  > .avatar-image {
    flex-shrink: 0;
  }
}

.video-tile__show-video {
  /* The fallback lets clicks through to the tile; this takes them back. */
  pointer-events: auto;
  /* Both eyes in one cell, one above the other: switching shows the other at the same size. */
  display: inline-grid;
  place-items: center;
  padding: var(--space-xx-small);
  border: none;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  cursor: pointer;

  /* Coloured as the filled primary OsButton above, the one with the same open eye. */
  &:hover,
  &:focus-visible {
    background: var(--color-primary-hover);
    color: var(--color-primary-contrast);
  }

  &:focus-visible {
    outline: 2px solid var(--color-primary);
    outline-offset: 2px;
  }

  .video-tile__hidden-icon,
  .video-tile__show-icon {
    grid-area: 1 / 1;
    display: inline-flex;
  }

  .video-tile__show-icon,
  &:hover .video-tile__hidden-icon,
  &:focus-visible .video-tile__hidden-icon {
    visibility: hidden;
  }

  &:hover .video-tile__show-icon,
  &:focus-visible .video-tile__show-icon {
    visibility: visible;
  }
}

/* No width or height of its own: OsIcon's height class outranks this CSS, and a width here alone
   only widened the box beside the icon, which then sat off centre. */
.video-tile__hidden-icon {
  opacity: 0.8;
}

.video-tile__fallback--own-screen {
  background: var(--video-surface);
  color: var(--video-text-soft);
}

.video-tile__fallback-icon {
  opacity: 0.7;
}

.video-tile__fallback-text {
  font-size: var(--font-size-small);
  opacity: 0.85;
}

.video-tile__starting {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-x-small);
  padding: var(--space-small);
  background: rgba(0, 0, 0, 0.55);
  color: var(--video-on-media-color);
  text-align: center;
  pointer-events: none;
  animation: video-tile-starting 150ms ease backwards;
}

.video-tile__starting-text {
  font-size: var(--font-size-small);
}

/*  What lies at the lower edge — the name with its status, and this — gives way to a */
/*  bar that lies over it, see-through: in the parked window by fading out (VideoCall sets */
/*  the opacity), in the maximized call on a phone and in fullscreen by moving up above the */
/*  control bar, as the pin moves down below the header (--video-tile-inset-*, #11152). */
/*  They move with the bars, which take 0.3s to come and go. */
.video-tile__label,
.video-tile__mic-starting {
  opacity: var(--video-tile-bottom-opacity, 1);
  transition:
    opacity 0.3s ease,
    bottom 0.3s ease;
}

.video-tile__pin {
  transition: top 0.3s ease;
}

/*  Top right, where the pin badge was, down below the header with it (--video-tile-inset-top). */
.video-tile__controls {
  position: absolute;
  top: calc(var(--space-x-small) / 2 + var(--video-tile-inset-top, 0px));
  right: calc(var(--space-x-small) / 2);
  z-index: 3;
  transition: top 0.3s ease;
}

/*  With a pointer: there while the tile is hovered or holds the focus, out of the way else. */
.video-tile__buttons {
  display: flex;
  gap: var(--space-xxx-small);
  opacity: 0;
  transition: opacity 0.15s ease;
}

.video-tile:hover .video-tile__buttons,
.video-tile:focus-within .video-tile__buttons {
  opacity: 1;
}

/*  After the rules it undoes: of the same weight, the later one wins. */
@media (prefers-reduced-motion: reduce) {
  .video-tile__label,
  .video-tile__mic-starting,
  .video-tile__pin,
  .video-tile__controls,
  .video-tile__buttons {
    transition: none;
  }
}

/*  On a touch screen there is nothing to hover: three dots, always there, open the same. */
.video-tile__menu {
  display: none;
}

@media (hover: none) {
  .video-tile__buttons {
    display: none;
  }

  .video-tile__menu {
    display: block;
  }

  /*  A finger is broader than the 26px dots: a tap just beside them opens the menu all the same,
      rather than reaching the tile and enlarging it. 44px in all, as far as it is the button's
      own; nothing of it to see, nor to measure (the names of who speak go by the controls). */
  .video-tile__menu ::v-deep .video-tile__button::before {
    content: '';
    position: absolute;
    inset: -9px;
  }

  /*  The small button clips what lies beyond it (OsButton's overflow-hidden), the 44px with it.
      !important: the UI library's utility classes outweigh component CSS. */
  .video-tile__menu ::v-deep .video-tile__button {
    overflow: visible !important;
  }
}

/*  With a pointer on a narrow tile, the row of up to five buttons (about 142px) would be cut off
    at its left: the three dots instead, coming and going as the row does. Open, they stay.
    Written to hold with either compiler: Vue 2.6's toolchain leaves rules inside @container
    unscoped, Vue 2.7's compiler scopes them (#11653). So plain selectors, one tile class ahead to
    outweigh the scoped rules above, and only on elements of this template. */
@media (hover: hover) {
  @container video-tile (max-width: 150px) {
    .video-tile .video-tile__buttons {
      display: none;
    }

    .video-tile .video-tile__menu {
      display: block;
    }

    .video-tile .video-tile__menu-handle {
      opacity: 0;
      transition: opacity 0.15s ease;
    }

    .video-tile:hover .video-tile__menu-handle,
    .video-tile:focus-within .video-tile__menu-handle,
    .video-tile .video-tile__menu-handle--open {
      opacity: 1;
    }
  }
}

/*  The wrapper of the dots: of the button's size, so the menu opens where it did. */
.video-tile__menu-handle {
  display: inline-flex;
}

@media (hover: hover) and (prefers-reduced-motion: reduce) {
  .video-tile .video-tile__menu-handle {
    transition: none;
  }
}

/*  Bottom right: the name sits bottom left, the pin badge top right. */
.video-tile__mic-starting {
  position: absolute;
  bottom: calc(var(--space-xxx-small) + var(--video-tile-inset-bottom, 0px));
  right: var(--space-xxx-small);
  display: flex;
  align-items: center;
  gap: var(--space-xx-small);
  padding: 2px var(--space-x-small);
  border-radius: var(--border-radius-base);
  background: rgba(0, 0, 0, 0.6);
  color: var(--video-on-media-color);
  font-family: var(--font-family-text);
  font-size: var(--font-size-small);
  white-space: nowrap;
  pointer-events: none;
  animation: video-tile-starting 150ms ease backwards;
}

/*  Into the opacity the element has of its own, not into a fixed 1: the overlays at the */
/*  lower edge are faded out at times (--video-tile-bottom-opacity). Filled backwards only, */
/*  so that the animation, once run, holds nothing against that. */
@keyframes video-tile-starting {
  from {
    opacity: 0;
  }
}

.video-tile__label {
  position: absolute;
  bottom: calc(var(--space-xxx-small) + var(--video-tile-inset-bottom, 0px));
  left: var(--space-xxx-small);
  background: rgba(0, 0, 0, 0.6);
  color: var(--video-on-media-color);
  padding: 2px var(--space-x-small);
  border-radius: var(--border-radius-base);
  font-family: var(--font-family-text);
  font-size: var(--font-size-small);
  pointer-events: none;
}

.video-tile__local-tag {
  opacity: 0.75;
  margin-left: var(--space-xxx-small);
}

.video-tile__mic-status {
  width: 12px;
  height: 12px;
  margin-left: var(--space-xxx-small);
  vertical-align: middle;
}

.video-tile__mic-status--muted {
  color: var(--color-danger);
}

.video-tile__quality {
  display: inline-flex;
  align-items: center;
  margin-left: var(--space-xxx-small);
  vertical-align: middle;
  font-size: var(--font-size-x-small);
  gap: var(--space-xxx-small);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  opacity: 0.85;
  /* Like the connection warning: the label lets clicks through, the badge takes the pointer */
  /* back so hovering it can say why. */
  pointer-events: auto;
}

.video-tile__quality-icon {
  width: 12px;
  height: 12px;
}

.video-tile__connection {
  display: inline-flex;
  margin-left: var(--space-xxx-small);
  vertical-align: middle;
  color: var(--color-warning);
  /* The label lets clicks through to the tile; the warning alone takes the */
  /* pointer back so hovering it can show what it means. */
  pointer-events: auto;
}

.video-tile__connection-icon {
  width: 12px;
  height: 12px;
}

.video-tile__connection--lost {
  color: var(--color-danger);
}
</style>
