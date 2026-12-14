# Video Call

The group video call of the webapp, built on [LiveKit](https://livekit.io/): the prejoin dialog (`PreJoin.vue`), the call itself (`VideoCall.vue`) with its tiles, controls, device settings, participant list and conference chat.

The end-to-end tests of the prejoin are described in [cypress/e2e/videoCall/README.md](../../../cypress/e2e/videoCall/README.md).

## Testing

### Devices that are missing or busy

A camera or microphone that is not there, or there but busy (used by another application) or broken, is hard to bring about on a machine that has working ones. This snippet makes the browser behave as if it were so, without changing any code.

Paste it into the browser console of the app's tab **before** opening the prejoin. Set the camera and the microphone each to `'ok'`, `'none'` or `'busy'`. It lasts until the page is reloaded; navigating inside the app keeps it. For another combination, reload, change the two values and paste it again.

LiveKit takes the devices through `navigator.mediaDevices.getUserMedia` too, so it holds for the prejoin and for the call alike.

```js
;(() => {
  // Per device: 'ok' = as it is, 'none' = not there, 'busy' = there, but busy or broken
  const camera = 'busy'
  const mic = 'none'

  const modes = { video: camera, audio: mic }
  const kinds = { video: 'videoinput', audio: 'audioinput' }
  const md = navigator.mediaDevices
  const enumerate = md.enumerateDevices.bind(md)
  const getUserMedia = md.getUserMedia.bind(md)

  md.enumerateDevices = async () => {
    const list = await enumerate()
    return list.filter((d) =>
      Object.keys(kinds).every((k) => !(modes[k] === 'none' && d.kind === kinds[k])),
    )
  }

  md.getUserMedia = async (constraints = {}) => {
    // As the browser does: one device asked for that fails, fails the whole request.
    for (const k of ['video', 'audio']) {
      if (!constraints[k]) continue
      if (modes[k] === 'none') {
        throw new DOMException('Requested device not found', 'NotFoundError')
      }
      if (modes[k] === 'busy') {
        throw new DOMException(`Could not start ${k} source`, 'NotReadableError')
      }
    }
    return getUserMedia(constraints)
  }

  console.log(`Device mock active: camera ${camera}, microphone ${mic}`)
})()
```

What to expect:

- **`none`:** the device's field shows "No device detected", its badge "Not found" and the line below it says so; its toggle is off. Joining works with the other device.
- **`busy`:** the device is listed; its badge says "Busy", the line below its field that another application uses it, and its toggle is off.
- **In the call:** the device settings name a device that did not start, in the prejoin or in the call, and offer a retry. Switched on in the call, it fails again with a toast.
- **No second self:** a person in the call with more than one connection shows "2 devices" (or more) in their row of the participant list (the list has one row per person, so the mark is what tells a second connection). After a join that failed — a LiveKit URL wrong for a moment, say — then "Change settings" and joining again, you are listed once, without that mark. Two attempts at once cannot be brought about reliably by hand; `VideoCall.spec.js` covers a join that begins while an earlier room is still being left ("keeps the room of the later of two clicks on retry", "leaves no second room behind when a join begins while another one runs") and going back from a failed join to the prejoin ("backToPrejoin leaves the room the failed attempt had joined"). A join overtaken after its own room was joined has no test of its own.

### A third person going silent when somebody mutes (#11083)

Reported from the field: listener **B**, on an Apple device, stopped hearing speaker **C** as soon as a third participant **A** muted their own microphone, and heard C again the moment A unmuted. Everyone else kept hearing C. Everything points to WebKit's playout of remote audio. `audioWatchdog.js` cannot see this case: the receiver stats it reads are taken after decoding, before playout.

`audioPlayoutGuard.js` acts on every microphone switch of somebody else (switches within 300 ms, as from muting everyone, count as one):

- **In WebKit** (Safari, every browser on iOS and iPadOS) it gives the other remote audio elements their stream anew and plays them again. That builds their playout up again, and C stays audible, perhaps with a short gap right after the switch.
- **In every browser** it logs what it saw, for reading a recurrence from the console. The logging is to be removed with #11412.

To check it by hand, only B needs to be an Apple device. A and C can be two Chrome instances on another machine, logged in as two different users. C needs sound that runs without anybody talking, and A needs a microphone it can mute:

```sh
# C: a speech recording as microphone, looped; A: Chrome's fake microphone
google-chrome --user-data-dir=/tmp/call-c --use-fake-ui-for-media-stream \
  --use-fake-device-for-media-stream --use-file-for-fake-audio-capture=/path/to/speech.wav
google-chrome --user-data-dir=/tmp/call-a --use-fake-ui-for-media-stream \
  --use-fake-device-for-media-stream
```

B listens with headphones, so that the sound of the other machine does not mix in. All three join, B hears C, then **A mutes and unmutes a few times, ten seconds apart**: B keeps hearing C. The console of B is read with Safari's Web Inspector (on iPhone and iPad: a Mac with Safari, connected by cable, "Develop" menu).

In B's console, per switch:

- `[video-call] microphone switched (… off), remote audio here (replay on|off)`: the state of every remote audio element right after the switch (`paused`, `readyState`, `trackMuted` and more). `on` in WebKit, `off` elsewhere.
- `[video-call] remote audio replayed after the switch: …`: WebKit only.
- `[video-call] remote audio decoded since the microphone switch`, three seconds later: the sound decoded per track meanwhile. An `energy` above zero for C while B hears nothing places the loss in the playout, after decoding. An `energy` of zero only says that no decoded sound was measured for C: either nothing arrives, or what arrives decodes to silence; the watchdog's cause (below) and `bytesReceived` tell which.
- `[video-call] remote audio not played after the switch, blocked: …`: WebKit refused to play a replayed element (autoplay policy). The call shows its "enable audio" notice; a click on it plays every element again.
- `[video-call] remote audio plays again after the switch`: a later replay played where the one before was refused; the notice goes, unless LiveKit itself still reports blocked playback.
- `[video-call] audio of … does not reach us (no-packets|no-sound), resubscribing`: the watchdog. `no-packets`: the server stopped forwarding C's sound. `no-sound`: bytes arrive, but decode to silence. Either way the loss lies before the playout, a different fault.

If B loses C again all the same, note what else was going on: Bluetooth headphones, many participants, a moderator muting A, a screen share running.
