import Vuex from 'vuex'
import { storiesOf } from '@storybook/vue'
import VideoCall from '~/components/VideoCall/VideoCall.vue'
import StoryRouter from '~/storybook/storyRouter'
import helpers from '~/storybook/helpers'
import * as videoCall from '~/store/videoCall'
import * as chat from '~/store/chat'

helpers.init()

// The call's own store, as the app has it: the shared story store has no videoCall or chat.
const callStore = ({ minimized = true } = {}) => {
  const store = new Vuex.Store({
    modules: {
      videoCall: { namespaced: true, ...videoCall },
      chat: { namespaced: true, ...chat },
      auth: {
        namespaced: true,
        getters: { user: () => ({ id: 'u1', name: 'Peter Lustig' }) },
      },
    },
  })
  // Without a group id the call asks no server for a token: the story stays offline.
  store.commit('videoCall/OPEN', { groupId: null, groupName: 'Yoga Practice' })
  store.commit('videoCall/SET_MINIMIZED', minimized)
  return store
}

// The one tile the parked window shows: a participant without a picture, so the screenshot does
// not depend on a camera. The name lies at its lower edge, where the control bar comes in.
const tile = {
  key: 'u2/main',
  identity: 'u2',
  name: 'Jenny Rostock',
  profile: { id: 'u2', name: 'Jenny Rostock' },
  videoTrack: null,
  audioTrack: null,
  isLocal: false,
  isScreen: false,
  micEnabled: true,
  connectionQuality: 'excellent',
  cameraHidden: false,
}

// The call starts in pre-join and only then is taken into the call: PreJoin mounts on the first
// render and asks for the devices. These answer it without a permission prompt or a capture.
const fakeMediaDevices = {
  getUserMedia: async () => new MediaStream(),
  enumerateDevices: async () => [],
  addEventListener() {},
  removeEventListener() {},
}
const fakePermissions = {
  query: async () => ({ state: 'granted', addEventListener() {}, removeEventListener() {} }),
}
const fakeDevices = () => {
  Object.defineProperty(navigator, 'mediaDevices', { value: fakeMediaDevices, configurable: true })
  Object.defineProperty(navigator, 'permissions', { value: fakePermissions, configurable: true })
}

// The call parked in the corner of a desktop window, taken past joining straight into the call,
// over the page beneath. The page gives the story its height: the call is fixed and has none in
// the flow. See VideoCall.visual.spec.js.
const parkedCall = () => ({
  components: { VideoCall },
  store: callStore(),
  // Before the call mounts PreJoin, which asks for the devices during its own mount.
  beforeCreate: fakeDevices,
  mounted() {
    Object.assign(this.$refs.call, { phase: 'in-call', tiles: [tile] })
  },
  template: `
    <div style="min-height: 100vh">
      <main style="padding: 16px">
        <h2>A post on the page beneath</h2>
        <p>The call waits in the corner while the page stays in reach.</p>
      </main>
      <video-call ref="call" />
    </div>`,
})

// A page as a phone shows it: the page header, the bar of the minimized call right below it, and
// the page beneath, moved down by the bar (layouts/default.vue, --call-dock-height). The call is
// taken past joining straight into the call; with no room there are no tiles, which the bar does
// not show anyway. See VideoCall.visual.spec.js.
const dockedCall = (data = {}) => ({
  components: { VideoCall },
  store: callStore(),
  // Before the call mounts PreJoin, which asks for the devices during its own mount.
  beforeCreate: fakeDevices,
  mounted() {
    Object.assign(this.$refs.call, { phase: 'in-call', ...data })
  },
  template: `
    <div style="--header-height: 56px; --call-dock-height: 48px">
      <div
        style="position: fixed; top: 0; left: 0; right: 0; height: 56px; z-index: 2600;
          background: var(--color-header-background); box-shadow: var(--box-shadow-base)"
      />
      <main style="padding: calc(56px + 48px + 16px) 16px 16px">
        <h2>A post on the page beneath</h2>
        <p>The page stays in reach while the call goes on: it starts below the call's bar.</p>
      </main>
      <video-call ref="call" />
    </div>`,
})

// The call maximized on a phone: two participants, one above the other, and the bars lying on
// them — the page's and the call's header at the top, the call's control bar and the page's
// footer at the bottom (#11152). `barsHidden` takes them out of the way, as they go by
// themselves after a while.
const secondTile = {
  ...tile,
  key: 'u3/main',
  identity: 'u3',
  name: 'Bob der Baumeister',
  profile: { id: 'u3', name: 'Bob der Baumeister' },
}
const maximizedOnAPhone = (data = {}) => ({
  components: { VideoCall },
  store: callStore({ minimized: false }),
  beforeCreate: fakeDevices,
  mounted() {
    const call = this.$refs.call
    // A still of the bars shown: by themselves they would go after a few seconds, possibly
    // before the screenshot is taken.
    if (!data.barsHidden) call.hideBarsUnlessInUse = () => {}
    Object.assign(call, { phase: 'in-call', tiles: [tile, secondTile], ...data })
  },
  template: `
    <div style="--header-height: 56px; --footer-height: 45px; min-height: 100vh">
      <video-call ref="call" />
    </div>`,
})

storiesOf('VideoCall', module)
  .addDecorator(StoryRouter())
  .add('parked', () => parkedCall())
  .add('maximized on a phone', () => maximizedOnAPhone())
  .add('maximized on a phone, bars away', () => maximizedOnAPhone({ barsHidden: true }))
  .add('docked on a phone', () => dockedCall())
  .add('docked on a phone, muted, with a notice', () =>
    dockedCall({ micEnabled: false, audioBlocked: true }),
  )
  // Minimized to the bar while leaving waited for the server: the question who moderates on
  // comes over the whole page all the same.
  .add('docked on a phone, asked who moderates on', () =>
    dockedCall({ handover: { suggested: null, choice: 'everyone', busy: false } }),
  )
