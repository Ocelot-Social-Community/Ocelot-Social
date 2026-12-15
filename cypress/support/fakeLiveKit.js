// A stand-in for the LiveKit client library, for the end-to-end tests of a running call: the e2e
// stack runs no LiveKit server (cypress/e2e/videoCall/README.md). Put on the page's window as
// `__fakeLiveKit`, the webapp takes it instead of the real library (webapp: loadLiveKit.js).
//
// It knows as much of the library as joining a call and showing it takes: a room that connects
// at once, a local participant whose devices switch without media, and remote participants as
// the test names them. What the server would change in the room — its metadata, who is there —
// the test changes through `fake.room`, which emits the events the webapp listens to.

const DisconnectReason = {
  CLIENT_INITIATED: 1,
  PARTICIPANT_REMOVED: 4,
}

const RoomEvent = {
  ParticipantConnected: 'participantConnected',
  ParticipantDisconnected: 'participantDisconnected',
  TrackSubscribed: 'trackSubscribed',
  TrackUnsubscribed: 'trackUnsubscribed',
  TrackPublished: 'trackPublished',
  TrackUnpublished: 'trackUnpublished',
  TrackMuted: 'trackMuted',
  TrackUnmuted: 'trackUnmuted',
  ParticipantMetadataChanged: 'participantMetadataChanged',
  ActiveSpeakersChanged: 'activeSpeakersChanged',
  LocalTrackPublished: 'localTrackPublished',
  LocalTrackUnpublished: 'localTrackUnpublished',
  Disconnected: 'disconnected',
  AudioPlaybackStatusChanged: 'audioPlaybackChanged',
  Reconnecting: 'reconnecting',
  Reconnected: 'reconnected',
  MediaDevicesChanged: 'mediaDevicesChanged',
  ActiveDeviceChanged: 'activeDeviceChanged',
  ConnectionQualityChanged: 'connectionQualityChanged',
  RoomMetadataChanged: 'roomMetadataChanged',
  DataReceived: 'dataReceived',
}

const Track = {
  Source: {
    Microphone: 'microphone',
    Camera: 'camera',
    ScreenShare: 'screen_share',
    ScreenShareAudio: 'screen_share_audio',
  },
}

class Emitter {
  constructor() {
    this.handlers = {}
  }

  on(event, handler) {
    ;(this.handlers[event] = this.handlers[event] || []).push(handler)
    return this
  }

  off(event, handler) {
    this.handlers[event] = (this.handlers[event] || []).filter((h) => h !== handler)
    return this
  }

  emit(event, ...args) {
    ;(this.handlers[event] || []).forEach((handler) => handler(...args))
  }
}

class Participant extends Emitter {
  constructor({ identity, name, metadata = '', micOn = false }) {
    super()
    this.identity = identity
    this.name = name
    this.metadata = metadata
    this.isMicrophoneEnabled = micOn
    this.isCameraEnabled = false
    this.isScreenShareEnabled = false
    this.isSpeaking = false
    this.connectionQuality = 'excellent'
    this.audioTrackPublications = new Map()
    this.videoTrackPublications = new Map()
  }

  getTrackPublication() {
    return undefined
  }
}

class LocalParticipant extends Participant {
  setMicrophoneEnabled(on) {
    this.isMicrophoneEnabled = !!on
    return Promise.resolve()
  }

  setCameraEnabled(on) {
    this.isCameraEnabled = !!on
    return Promise.resolve()
  }

  setScreenShareEnabled(on) {
    this.isScreenShareEnabled = !!on
    return Promise.resolve()
  }

  publishTrack() {
    return Promise.resolve()
  }

  unpublishTrack() {
    return Promise.resolve()
  }
}

// `remotes`: [{ userId, name, micOn }]. `fake.metadata` is the room's, as the backend writes it:
// what the room says on joining, and, once joined, changed through `fake.setMetadata`.
export const createFakeLiveKit = ({ remotes = [] } = {}) => {
  const fake = {
    room: null,
    metadata: '',
    setMetadata(metadata) {
      fake.metadata = metadata
      if (fake.room && fake.room.connected) fake.room.setMetadata(metadata)
    },
  }

  class Room extends Emitter {
    constructor(options) {
      super()
      this.options = options
      this.metadata = ''
      this.canPlaybackAudio = true
      this.localParticipant = new LocalParticipant({ identity: 'local', name: 'local' })
      this.remoteParticipants = new Map()
      fake.room = this
    }

    connect() {
      this.connected = true
      this.metadata = fake.metadata
      remotes.forEach(({ userId, name, micOn }) => {
        const identity = `${userId}-device`
        this.remoteParticipants.set(
          identity,
          new Participant({ identity, name, micOn, metadata: JSON.stringify({ userId }) }),
        )
      })
      return Promise.resolve()
    }

    // As the library does: once, and naming the client as the cause, so the webapp's handler
    // knows the leave is its own and does not leave again.
    disconnect() {
      if (this.connected) {
        this.connected = false
        this.emit(RoomEvent.Disconnected, DisconnectReason.CLIENT_INITIATED)
      }
      return Promise.resolve()
    }

    startAudio() {
      return Promise.resolve()
    }

    switchActiveDevice() {
      return Promise.resolve(true)
    }

    // What the server does to the room, as the test plays it.
    setMetadata(next) {
      this.metadata = next
      this.emit(RoomEvent.RoomMetadataChanged, next)
    }
  }

  return Object.assign(fake, {
    Room,
    RoomEvent,
    Track,
    TrackEvent: {
      UpstreamPaused: 'upstreamPaused',
      UpstreamResumed: 'upstreamResumed',
      AudioSilenceDetected: 'audioSilenceDetected',
    },
    ParticipantEvent: { LocalTrackCpuConstrained: 'localTrackCpuConstrained' },
    VideoQuality: { LOW: 0, MEDIUM: 1, HIGH: 2 },
    DisconnectReason,
  })
}

// The room's metadata as the backend writes it (backend: publishModeration).
export const moderationMetadata = ({ moderators = [], everyone = false, speakers = [] }) =>
  JSON.stringify({ moderation: { moderators, everyone, speakers } })
