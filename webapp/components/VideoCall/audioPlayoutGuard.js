// Watches the playout of remote audio around another participant switching their
// microphone on or off (#11083).
//
// Reported from the field: on an Apple device, listener B stops hearing speaker C
// as soon as a third participant A mutes, and hears C again the moment A unmutes.
// Everyone else keeps hearing C. Our code attaches and detaches nothing then, and
// audioWatchdog does not see it: the receiver stats it reads are taken after
// decoding, before playout — a sound lost in WebKit's playout looks fine there.
// The suspicion is WebKit's playout, which renders all remote audio elements of
// a page through one shared output, and reconfigures it when one source goes
// silent (A muted: the server stops forwarding A's packets) or comes back.
//
// Two things happen here:
// - Mitigation, in WebKit only: the other remote audio elements get their stream
//   anew and play again, which builds their playout up again.
// - Diagnosis, in every browser: right after a switch the state of every remote
//   audio element is logged, and a few seconds later how much sound each remote
//   audio track decoded meanwhile. Sound decoded for C while B hears nothing
//   pins the loss on the playout. Kept for a while, to read a recurrence in the
//   field from the console; to be removed with #11412.

// Switches this close together (a moderator muting everyone) are taken as one.
export const AUDIO_PLAYOUT_SETTLE_MS = 300
// How long after a switch the decoded sound is measured.
export const AUDIO_PLAYOUT_MEASURE_MS = 3000

// Every browser on iOS and iPadOS is WebKit, whatever it calls itself; iPadOS
// passes itself off as a Mac, with touch. On macOS, Safari (and other WebKit
// browsers) are the ones that do not name Chrome, Chromium or Edge.
export function isWebKit(nav = globalThis.navigator) {
  if (!nav) return false
  const ua = nav.userAgent || ''
  if (/iPhone|iPad|iPod/.test(ua)) return true
  if (/Macintosh/.test(ua) && nav.maxTouchPoints > 1) return true
  return /AppleWebKit/.test(ua) && !/Chrome|Chromium|Edg\//.test(ua)
}

const counter = (value) => (typeof value === 'number' ? value : null)

export function createAudioPlayoutGuard({
  room,
  Track,
  replay = isWebKit(),
  isPaused = () => false,
  // Whether the last replay was refused by the browser: true, the call is to offer the
  // gesture that unblocks it, as for any other blocked playback; false, once a later replay
  // played again, it may take its notice back.
  onPlaybackBlocked = () => {},
  logger = console,
}) {
  const audioSources = [Track.Source.Microphone, Track.Source.ScreenShareAudio]
  // The switches waiting for the burst to settle: "identity source on|off".
  let pending = []
  let settleTimer = null
  const measureTimers = new Set()
  let stopped = false

  const remoteAudio = () => {
    const list = []
    for (const participant of room.remoteParticipants.values()) {
      for (const pub of participant.audioTrackPublications.values()) {
        if (!audioSources.includes(pub.source)) continue
        list.push({ participant, pub, track: pub.track || null })
      }
    }
    return list
  }

  const describe = ({ participant, pub, track }) => {
    const media = track && track.mediaStreamTrack
    return {
      identity: participant.identity,
      source: pub.source,
      subscribed: !!pub.isSubscribed,
      muted: !!pub.isMuted,
      trackMuted: media ? media.muted : null,
      trackState: media ? media.readyState : null,
      elements: ((track && track.attachedElements) || []).map((el) => ({
        paused: el.paused,
        readyState: el.readyState,
        muted: el.muted,
        volume: el.volume,
        tracks: el.srcObject && el.srcObject.getTracks ? el.srcObject.getTracks().length : 0,
      })),
    }
  }

  const energyOf = async (track) => {
    try {
      const stats = await track.getReceiverStats()
      return stats ? counter(stats.totalAudioEnergy) : null
    } catch (_e) {
      return null
    }
  }

  // play() after a replay runs from a timer, outside any gesture: WebKit may refuse it
  // (NotAllowedError), and LiveKit does not learn of that, so canPlaybackAudio stays true.
  // Anything else (AbortError: the element got its stream anew once more) is no block.
  const outcomeOf = (el) =>
    el.play().then(
      () => 'played',
      (error) => (error && error.name === 'NotAllowedError' ? 'blocked' : 'other'),
    )

  // Only the latest replay counts: what an earlier one reports comes too late.
  let round = 0
  // What we told the call last: only a block of ours is ours to take back.
  let reportedBlocked = false

  const report = async (thisRound, plays) => {
    const outcomes = await Promise.all(plays.map(({ el }) => outcomeOf(el)))
    if (stopped || thisRound !== round) return
    const blocked = plays.filter((_play, i) => outcomes[i] === 'blocked').map(({ name }) => name)
    if (blocked.length) {
      logger.info(
        `[video-call] remote audio not played after the switch, blocked: ${blocked.join(', ')}`,
      )
      reportedBlocked = true
      onPlaybackBlocked(true)
    } else if (reportedBlocked && outcomes.includes('played')) {
      logger.info('[video-call] remote audio plays again after the switch')
      reportedBlocked = false
      onPlaybackBlocked(false)
    }
  }

  // Each element gets its stream anew: in WebKit that builds the playout of the
  // element up again. A muted track has nothing to play.
  const replayAudio = (audio) => {
    const replayed = []
    const plays = []
    for (const { participant, pub, track } of audio) {
      if (!track || pub.isMuted) continue
      for (const el of track.attachedElements || []) {
        const stream = el.srcObject
        if (!stream) continue
        el.srcObject = null
        el.srcObject = stream
        const name = `${participant.identity} ${pub.source}`
        if (room.canPlaybackAudio) plays.push({ el, name })
        replayed.push(name)
      }
    }
    round += 1
    if (plays.length) report(round, plays)
    return replayed
  }

  const measure = async (audio) => {
    const tracks = audio.filter(({ track, pub }) => track && !pub.isMuted)
    const before = await Promise.all(tracks.map(({ track }) => energyOf(track)))
    if (stopped) return
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        measureTimers.delete(timer)
        resolve()
      }, AUDIO_PLAYOUT_MEASURE_MS)
      measureTimers.add(timer)
    })
    // stop() clears the timer, so whoever gets here still runs.
    const after = await Promise.all(tracks.map(({ track }) => energyOf(track)))
    if (stopped) return
    const decoded = tracks.map(({ participant, pub }, i) => ({
      identity: participant.identity,
      source: pub.source,
      speaking: !!participant.isSpeaking,
      // Decoded sound over the last seconds; null where the browser reports none.
      energy: before[i] !== null && after[i] !== null ? after[i] - before[i] : null,
    }))
    logger.info('[video-call] remote audio decoded since the microphone switch', decoded)
  }

  const settle = () => {
    settleTimer = null
    const switches = pending
    pending = []
    if (stopped || isPaused()) return
    const audio = remoteAudio()
    logger.info(
      `[video-call] microphone switched (${switches.join(', ')}), remote audio here` +
        ` (replay ${replay ? 'on' : 'off'})`,
      audio.map(describe),
    )
    if (replay) {
      const replayed = replayAudio(audio)
      if (replayed.length) {
        logger.info(`[video-call] remote audio replayed after the switch: ${replayed.join(', ')}`)
      }
    }
    measure(audio)
  }

  return {
    // TrackMuted / TrackUnmuted of the room: only somebody else's audio counts.
    onMuteChanged(pub, participant, muted) {
      if (stopped || !pub || !participant) return
      if (participant === room.localParticipant) return
      if (!audioSources.includes(pub.source)) return
      pending.push(`${participant.identity} ${pub.source} ${muted ? 'off' : 'on'}`)
      if (!settleTimer) settleTimer = setTimeout(settle, AUDIO_PLAYOUT_SETTLE_MS)
    },
    stop() {
      stopped = true
      if (settleTimer) clearTimeout(settleTimer)
      settleTimer = null
      for (const timer of measureTimers) clearTimeout(timer)
      measureTimers.clear()
      pending = []
    },
  }
}
