import Vuex from 'vuex'
import { storiesOf } from '@storybook/vue'
import VideoCall from '~/components/VideoCall/VideoCall.vue'
import StoryRouter from '~/storybook/storyRouter'
import helpers from '~/storybook/helpers'
import * as videoCall from '~/store/videoCall'
import * as chat from '~/store/chat'

helpers.init()

// The call's own store, as the app has it: the shared story store has no videoCall or chat.
const callStore = () => {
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
  store.commit('videoCall/SET_MINIMIZED', true)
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

// The call parked in the corner of a desktop window, taken past joining straight into the call,
// over the page beneath. The page gives the story its height: the call is fixed and has none in
// the flow. See VideoCall.visual.spec.js.
const parkedCall = () => ({
  components: { VideoCall },
  store: callStore(),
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

storiesOf('VideoCall', module)
  .addDecorator(StoryRouter())
  .add('parked', () => parkedCall())
