// A live event ("the members changed", "the group was edited") reaches every page that has the
// group open at the same moment, and each of them reads it again. Asked for at once, a wave of
// joins becomes a wave of identical queries from every viewer. So the reading waits a little
// and takes what arrived meanwhile along — one read for a burst of events — and every page waits
// a different time, so they do not all ask in the same instant. A page nobody looks at (a tab in
// the background) does not read at all until it is shown again.
export const COALESCE_WAIT_MS = 1000
export const COALESCE_JITTER_MS = 1000

export function coalescedRefresh(
  refresh,
  {
    wait = COALESCE_WAIT_MS,
    jitter = COALESCE_JITTER_MS,
    random = Math.random,
    document: doc = typeof document === 'undefined' ? null : document,
  } = {},
) {
  let timer = null
  let waitingUntilShown = false
  // A read under way, and whether an event arrived during it: that event may not be in what the
  // read brings back (Apollo hands a second identical query the answer of the first one still
  // on its way), so another read follows once it is done.
  let reading = false
  let changedWhileReading = false
  let cancelled = false

  const hidden = () => !!doc && doc.visibilityState === 'hidden'

  const read = () => {
    const result = refresh()
    // A read that is done at once (no promise) leaves nothing to wait for.
    if (!result || typeof result.then !== 'function') return
    reading = true
    result
      .catch(() => {
        // The page reports a failed read itself; here it only must not stop the next one.
      })
      .then(() => {
        reading = false
        if (changedWhileReading && !cancelled) {
          changedWhileReading = false
          request()
        }
      })
  }

  const onShown = () => {
    if (hidden()) return
    doc.removeEventListener('visibilitychange', onShown)
    waitingUntilShown = false
    read()
  }

  const run = () => {
    timer = null
    if (!hidden()) {
      read()
      return
    }
    waitingUntilShown = true
    doc.addEventListener('visibilitychange', onShown)
  }

  // An event arrived: read again soon, once for however many arrive until then.
  function request() {
    if (cancelled) return
    if (reading) {
      changedWhileReading = true
      return
    }
    if (timer || waitingUntilShown) return
    timer = setTimeout(run, wait + Math.floor(random() * jitter))
  }

  return {
    request,
    // The page is left: nothing is read any more.
    cancel() {
      cancelled = true
      changedWhileReading = false
      clearTimeout(timer)
      timer = null
      if (waitingUntilShown) doc.removeEventListener('visibilitychange', onShown)
      waitingUntilShown = false
    },
  }
}
