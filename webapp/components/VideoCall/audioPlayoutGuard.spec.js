import {
  createAudioPlayoutGuard,
  isWebKit,
  AUDIO_PLAYOUT_SETTLE_MS,
  AUDIO_PLAYOUT_MEASURE_MS,
} from './audioPlayoutGuard'

const Track = {
  Source: {
    Microphone: 'microphone',
    ScreenShareAudio: 'screen_share_audio',
    Camera: 'camera',
  },
}

// An <audio> element as far as the guard looks at it.
const audioElement = (stream = { getTracks: () => [{}] }) => {
  const el = {
    paused: false,
    readyState: 4,
    muted: false,
    volume: 1,
    assigned: [],
    play: jest.fn(() => Promise.resolve()),
  }
  let src = stream
  Object.defineProperty(el, 'srcObject', {
    get: () => src,
    set: (value) => {
      el.assigned.push(value)
      src = value
    },
  })
  return el
}

const audioTrack = (elements = [audioElement()]) => {
  const track = {
    energy: 0,
    attachedElements: elements,
    mediaStreamTrack: { muted: false, readyState: 'live' },
    getReceiverStats: jest.fn(async () => ({ totalAudioEnergy: track.energy })),
  }
  return track
}

const publication = (source = Track.Source.Microphone, track = audioTrack()) => ({
  source,
  track,
  isSubscribed: true,
  isMuted: false,
})

const participant = (identity, pubs) => ({
  identity,
  isSpeaking: false,
  audioTrackPublications: new Map(pubs.map((pub, i) => [`${identity}-${i}`, pub])),
})

// A has muted (or not yet), C keeps talking: the call of #11083, seen by B.
const setup = (opts = {}) => {
  const aMic = publication()
  const cMic = publication()
  const a = participant('a', [aMic])
  const c = participant('c', [cMic])
  const room = {
    canPlaybackAudio: true,
    localParticipant: { identity: 'b' },
    remoteParticipants: new Map([
      ['a', a],
      ['c', c],
    ]),
  }
  const logger = { info: jest.fn() }
  const guard = createAudioPlayoutGuard({
    room,
    Track,
    replay: opts.replay !== undefined ? opts.replay : true,
    isPaused: opts.isPaused,
    onPlaybackBlocked: opts.onPlaybackBlocked,
    logger,
  })
  return { a, c, aMic, cMic, room, logger, guard }
}

const muteA = ({ guard, a, aMic }) => {
  aMic.isMuted = true
  guard.onMuteChanged(aMic, a, true)
}

const settle = async () => {
  jest.advanceTimersByTime(AUDIO_PLAYOUT_SETTLE_MS)
  await Promise.resolve()
}

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

const logged = (logger, text) => logger.info.mock.calls.filter(([msg]) => msg.includes(text))

describe('audioPlayoutGuard', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  describe('isWebKit', () => {
    const nav = (userAgent, maxTouchPoints = 0) => ({ userAgent, maxTouchPoints })

    it('knows Safari on a Mac', () => {
      expect(
        isWebKit(
          nav(
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
          ),
        ),
      ).toBe(true)
    })

    it('knows every browser on an iPhone, Chrome included', () => {
      expect(
        isWebKit(
          nav(
            'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1',
          ),
        ),
      ).toBe(true)
    })

    it('knows an iPad passing itself off as a Mac', () => {
      expect(
        isWebKit(
          nav(
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
            5,
          ),
        ),
      ).toBe(true)
    })

    it('does not take Chrome or Edge on a Mac for WebKit', () => {
      expect(
        isWebKit(
          nav(
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
          ),
        ),
      ).toBe(false)
      expect(
        isWebKit(
          nav(
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0',
          ),
        ),
      ).toBe(false)
    })

    it('does not take Firefox for WebKit', () => {
      expect(
        isWebKit(nav('Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0')),
      ).toBe(false)
    })

    it('says no without a navigator', () => {
      expect(isWebKit(null)).toBe(false)
      expect(isWebKit({})).toBe(false)
    })

    it('reads the navigator of the page by default', () => {
      expect(typeof isWebKit()).toBe('boolean')
    })
  })

  describe('the replay by default', () => {
    const userAgent = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent')
    const setUserAgent = (value) =>
      Object.defineProperty(window.navigator, 'userAgent', { value, configurable: true })

    afterEach(() => {
      if (userAgent) Object.defineProperty(window.navigator, 'userAgent', userAgent)
      else delete window.navigator.userAgent
    })

    const guardOf = () => {
      const call = setup()
      const logger = { info: jest.fn() }
      const guard = createAudioPlayoutGuard({ room: call.room, Track, logger })
      return { ...call, guard, logger }
    }

    it('is on in WebKit', async () => {
      setUserAgent(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
      )
      const call = guardOf()
      muteA(call)
      await settle()
      expect(logged(call.logger, '(replay on)')).toHaveLength(1)
      expect(logged(call.logger, 'replayed after the switch: c microphone')).toHaveLength(1)
    })

    it('is off outside WebKit', async () => {
      setUserAgent(
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
      )
      const call = guardOf()
      muteA(call)
      await settle()
      expect(logged(call.logger, '(replay off)')).toHaveLength(1)
      expect(logged(call.logger, 'replayed')).toHaveLength(0)
    })
  })

  describe('with the replay on (WebKit), when A mutes', () => {
    it('replays the audio of the others, not that of A', async () => {
      const call = setup()
      const cEl = call.cMic.track.attachedElements[0]
      const aEl = call.aMic.track.attachedElements[0]
      const stream = cEl.srcObject
      muteA(call)
      expect(cEl.assigned).toEqual([])
      await settle()
      // The stream anew: dropped, then the same one again — and played.
      expect(cEl.assigned).toEqual([null, stream])
      expect(cEl.play).toHaveBeenCalled()
      expect(aEl.assigned).toEqual([])
      expect(logged(call.logger, 'replayed after the switch: c microphone')).toHaveLength(1)
    })

    it('replays the sound of a shared screen as well', async () => {
      const call = setup()
      const share = publication(Track.Source.ScreenShareAudio)
      call.c.audioTrackPublications.set('c-share', share)
      muteA(call)
      await settle()
      expect(share.track.attachedElements[0].assigned).toHaveLength(2)
    })

    it('does not call play() while the browser blocks the playback', async () => {
      const call = setup()
      call.room.canPlaybackAudio = false
      muteA(call)
      await settle()
      const cEl = call.cMic.track.attachedElements[0]
      expect(cEl.assigned).toHaveLength(2)
      expect(cEl.play).not.toHaveBeenCalled()
    })

    const refusal = (name) => Object.assign(new Error(name), { name })

    it('reports a play() the browser refuses, so the call offers to unblock it', async () => {
      const onPlaybackBlocked = jest.fn()
      const call = setup({ onPlaybackBlocked })
      call.cMic.track.attachedElements[0].play.mockReturnValue(
        Promise.reject(refusal('NotAllowedError')),
      )
      muteA(call)
      await settle()
      await flush()
      expect(onPlaybackBlocked).toHaveBeenCalledTimes(1)
      expect(onPlaybackBlocked).toHaveBeenCalledWith(true)
      expect(
        logged(call.logger, 'not played after the switch, blocked: c microphone'),
      ).toHaveLength(1)
    })

    const unmuteA = ({ guard, a, aMic }) => {
      aMic.isMuted = false
      guard.onMuteChanged(aMic, a, false)
    }

    it('takes its block back once a later replay plays again', async () => {
      const onPlaybackBlocked = jest.fn()
      const call = setup({ onPlaybackBlocked })
      const cEl = call.cMic.track.attachedElements[0]
      cEl.play.mockReturnValueOnce(Promise.reject(refusal('NotAllowedError')))
      muteA(call)
      await settle()
      await flush()
      unmuteA(call)
      await settle()
      await flush()
      expect(onPlaybackBlocked.mock.calls).toEqual([[true], [false]])
      expect(logged(call.logger, 'plays again after the switch')).toHaveLength(1)
    })

    it('reports nothing for a replay that plays without an earlier block', async () => {
      const onPlaybackBlocked = jest.fn()
      const call = setup({ onPlaybackBlocked })
      muteA(call)
      await settle()
      await flush()
      expect(onPlaybackBlocked).not.toHaveBeenCalled()
    })

    it('keeps the block while one element still is refused', async () => {
      const onPlaybackBlocked = jest.fn()
      const call = setup({ onPlaybackBlocked })
      const played = audioElement()
      const refused = audioElement()
      refused.play.mockReturnValue(Promise.reject(refusal('NotAllowedError')))
      call.cMic.track.attachedElements = [played, refused]
      muteA(call)
      await settle()
      await flush()
      unmuteA(call)
      await settle()
      await flush()
      expect(onPlaybackBlocked.mock.calls).toEqual([[true], [true]])
      expect(logged(call.logger, 'plays again')).toHaveLength(0)
    })

    it('takes no block back on a replay that played nothing', async () => {
      const onPlaybackBlocked = jest.fn()
      const call = setup({ onPlaybackBlocked })
      const cEl = call.cMic.track.attachedElements[0]
      cEl.play.mockReturnValueOnce(Promise.reject(refusal('NotAllowedError')))
      muteA(call)
      await settle()
      await flush()
      cEl.play.mockReturnValueOnce(Promise.reject(refusal('AbortError')))
      // A switching once more, still muted: only C is replayed, and plays nothing.
      muteA(call)
      await settle()
      await flush()
      expect(cEl.play).toHaveBeenCalledTimes(2)
      expect(onPlaybackBlocked.mock.calls).toEqual([[true]])
    })

    it('goes by the latest replay, not by an earlier one settling late', async () => {
      const onPlaybackBlocked = jest.fn()
      const call = setup({ onPlaybackBlocked })
      const cEl = call.cMic.track.attachedElements[0]
      let refuse
      cEl.play.mockReturnValueOnce(
        new Promise((_resolve, reject) => {
          refuse = reject
        }),
      )
      muteA(call)
      await settle()
      unmuteA(call)
      await settle()
      await flush()
      refuse(refusal('NotAllowedError'))
      await flush()
      expect(onPlaybackBlocked).not.toHaveBeenCalled()
    })

    it('takes any other rejection of play() for no block', async () => {
      const onPlaybackBlocked = jest.fn()
      const call = setup({ onPlaybackBlocked })
      const cEl = call.cMic.track.attachedElements[0]
      cEl.play.mockReturnValueOnce(Promise.reject(refusal('AbortError')))
      muteA(call)
      await settle()
      await flush()
      cEl.play.mockReturnValueOnce(Promise.reject(undefined))
      call.aMic.isMuted = false
      call.guard.onMuteChanged(call.aMic, call.a, false)
      await settle()
      await flush()
      expect(cEl.play).toHaveBeenCalledTimes(2)
      expect(onPlaybackBlocked).not.toHaveBeenCalled()
    })

    it('reports no refusal that comes in after the guard stopped', async () => {
      const onPlaybackBlocked = jest.fn()
      const call = setup({ onPlaybackBlocked })
      let refuse
      call.cMic.track.attachedElements[0].play.mockReturnValue(
        new Promise((_resolve, reject) => {
          refuse = reject
        }),
      )
      muteA(call)
      await settle()
      call.guard.stop()
      refuse(refusal('NotAllowedError'))
      await flush()
      expect(onPlaybackBlocked).not.toHaveBeenCalled()
    })

    it('does without a report of a refused play()', async () => {
      const call = setup()
      call.cMic.track.attachedElements[0].play.mockReturnValue(
        Promise.reject(refusal('NotAllowedError')),
      )
      muteA(call)
      await settle()
      await flush()
      expect(logged(call.logger, 'blocked')).toHaveLength(1)
    })

    it('leaves elements without a stream and tracks not subscribed alone', async () => {
      const call = setup()
      const empty = audioElement(null)
      call.cMic.track.attachedElements = [empty]
      call.c.audioTrackPublications.set('c-none', { ...publication(), track: undefined })
      muteA(call)
      await settle()
      expect(empty.assigned).toEqual([])
      expect(empty.play).not.toHaveBeenCalled()
      expect(logged(call.logger, 'replayed')).toHaveLength(0)
    })

    it('copes with a track that lists no elements', async () => {
      const call = setup()
      delete call.cMic.track.attachedElements
      muteA(call)
      await settle()
      expect(logged(call.logger, 'replayed')).toHaveLength(0)
    })

    it('replays once for a burst of switches, as from muting everyone', async () => {
      const call = setup()
      muteA(call)
      jest.advanceTimersByTime(AUDIO_PLAYOUT_SETTLE_MS / 2)
      const dMic = publication()
      const d = participant('d', [dMic])
      call.room.remoteParticipants.set('d', d)
      dMic.isMuted = true
      call.guard.onMuteChanged(dMic, d, true)
      await settle()
      expect(call.cMic.track.attachedElements[0].assigned).toHaveLength(2)
      const [switched] = logged(call.logger, 'microphone switched')
      expect(switched[0]).toContain('a microphone off, d microphone off')
    })

    it('replays again when A unmutes', async () => {
      const call = setup()
      muteA(call)
      await settle()
      call.aMic.isMuted = false
      call.guard.onMuteChanged(call.aMic, call.a, false)
      await settle()
      expect(call.cMic.track.attachedElements[0].assigned).toHaveLength(4)
      expect(call.aMic.track.attachedElements[0].assigned).toHaveLength(2)
      expect(logged(call.logger, 'a microphone on')).toHaveLength(1)
    })
  })

  describe('with the replay off (outside WebKit)', () => {
    it('only looks, it does not replay', async () => {
      const call = setup({ replay: false })
      muteA(call)
      await settle()
      expect(call.cMic.track.attachedElements[0].assigned).toEqual([])
      expect(logged(call.logger, '(replay off)')).toHaveLength(1)
    })
  })

  describe('what is logged', () => {
    it('is the state of every remote audio element right after the switch', async () => {
      const call = setup({ replay: false })
      call.cMic.track.attachedElements[0].paused = true
      muteA(call)
      await settle()
      const [[, state]] = logged(call.logger, 'microphone switched')
      expect(state).toEqual([
        expect.objectContaining({ identity: 'a', muted: true }),
        {
          identity: 'c',
          source: 'microphone',
          subscribed: true,
          muted: false,
          trackMuted: false,
          trackState: 'live',
          elements: [{ paused: true, readyState: 4, muted: false, volume: 1, tracks: 1 }],
        },
      ])
    })

    it('copes with tracks and elements lacking what it looks at', async () => {
      const call = setup({ replay: false })
      call.cMic.track = undefined
      call.aMic.track.mediaStreamTrack = undefined
      call.aMic.track.attachedElements = [audioElement({})]
      muteA(call)
      await settle()
      const [[, state]] = logged(call.logger, 'microphone switched')
      expect(state[0]).toMatchObject({ trackMuted: null, trackState: null })
      expect(state[0].elements[0].tracks).toBe(0)
      expect(state[1]).toMatchObject({ trackMuted: null, elements: [] })
    })

    it('is, a few seconds later, the sound decoded meanwhile of everyone not muted', async () => {
      const call = setup({ replay: false })
      call.c.isSpeaking = true
      call.cMic.track.energy = 1
      muteA(call)
      await settle()
      await flush()
      call.cMic.track.energy = 1.5
      jest.advanceTimersByTime(AUDIO_PLAYOUT_MEASURE_MS)
      await flush()
      const [[, decoded]] = logged(call.logger, 'decoded since')
      expect(decoded).toEqual([
        { identity: 'c', source: 'microphone', speaking: true, energy: 0.5 },
      ])
    })

    it('leaves out audio of an unknown source', async () => {
      const call = setup({ replay: false })
      call.c.audioTrackPublications.set('c-odd', publication('unknown'))
      muteA(call)
      await settle()
      const [[, state]] = logged(call.logger, 'microphone switched')
      expect(state.map((s) => s.source)).toEqual(['microphone', 'microphone'])
    })

    it('says null where the browser reports no energy', async () => {
      const call = setup({ replay: false })
      call.cMic.track.getReceiverStats.mockRejectedValueOnce(new Error('gone'))
      muteA(call)
      await settle()
      await flush()
      jest.advanceTimersByTime(AUDIO_PLAYOUT_MEASURE_MS)
      await flush()
      const [[, decoded]] = logged(call.logger, 'decoded since')
      expect(decoded[0].energy).toBeNull()
    })

    it('says null where the stats carry no energy, or none at all', async () => {
      const call = setup({ replay: false })
      call.cMic.track.getReceiverStats.mockResolvedValueOnce({})
      muteA(call)
      await settle()
      await flush()
      call.cMic.track.getReceiverStats.mockResolvedValueOnce(undefined)
      jest.advanceTimersByTime(AUDIO_PLAYOUT_MEASURE_MS)
      await flush()
      const [[, decoded]] = logged(call.logger, 'decoded since')
      expect(decoded[0].energy).toBeNull()
    })
  })

  describe('switches that do not count', () => {
    it('are our own, of a camera, or without a publication or participant', async () => {
      const call = setup()
      call.guard.onMuteChanged(publication(), call.room.localParticipant, true)
      call.guard.onMuteChanged({ source: Track.Source.Camera }, call.a, true)
      call.guard.onMuteChanged(null, call.a, true)
      call.guard.onMuteChanged(call.aMic, null, true)
      await settle()
      expect(call.logger.info).not.toHaveBeenCalled()
    })

    it('are those while reconnecting', async () => {
      const call = setup({ isPaused: () => true })
      muteA(call)
      await settle()
      expect(call.logger.info).not.toHaveBeenCalled()
      expect(call.cMic.track.attachedElements[0].assigned).toEqual([])
    })
  })

  describe('once stopped', () => {
    it('drops a switch still settling', async () => {
      const call = setup()
      muteA(call)
      call.guard.stop()
      await settle()
      expect(call.logger.info).not.toHaveBeenCalled()
    })

    it('takes no further switches', async () => {
      const call = setup()
      call.guard.stop()
      muteA(call)
      await settle()
      expect(call.logger.info).not.toHaveBeenCalled()
    })

    it('measures nothing more', async () => {
      const call = setup({ replay: false })
      muteA(call)
      await settle()
      await flush()
      call.guard.stop()
      jest.advanceTimersByTime(AUDIO_PLAYOUT_MEASURE_MS)
      await flush()
      expect(logged(call.logger, 'decoded since')).toHaveLength(0)
    })

    it('measures nothing when stopped while the first stats come in', async () => {
      const call = setup({ replay: false })
      muteA(call)
      await settle()
      call.guard.stop()
      await flush()
      jest.advanceTimersByTime(AUDIO_PLAYOUT_MEASURE_MS)
      await flush()
      expect(logged(call.logger, 'decoded since')).toHaveLength(0)
    })

    it('measures nothing when stopped while the last stats come in', async () => {
      const call = setup({ replay: false })
      muteA(call)
      await settle()
      await flush()
      let release
      call.cMic.track.getReceiverStats.mockImplementationOnce(
        () => new Promise((resolve) => (release = resolve)),
      )
      jest.advanceTimersByTime(AUDIO_PLAYOUT_MEASURE_MS)
      await flush()
      call.guard.stop()
      release({ totalAudioEnergy: 1 })
      await flush()
      expect(logged(call.logger, 'decoded since')).toHaveLength(0)
    })

    it('can be stopped twice', () => {
      const call = setup()
      call.guard.stop()
      expect(() => call.guard.stop()).not.toThrow()
    })
  })
})
