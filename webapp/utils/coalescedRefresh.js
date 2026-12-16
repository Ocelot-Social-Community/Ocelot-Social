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

  const hidden = () => !!doc && doc.visibilityState === 'hidden'

  const onShown = () => {
    if (hidden()) return
    doc.removeEventListener('visibilitychange', onShown)
    waitingUntilShown = false
    refresh()
  }

  const run = () => {
    timer = null
    if (!hidden()) {
      refresh()
      return
    }
    if (waitingUntilShown) return
    waitingUntilShown = true
    doc.addEventListener('visibilitychange', onShown)
  }

  return {
    // An event arrived: read again soon, once for however many arrive until then.
    request() {
      if (timer || waitingUntilShown) return
      timer = setTimeout(run, wait + Math.floor(random() * jitter))
    },
    // The page is left: nothing is read any more.
    cancel() {
      clearTimeout(timer)
      timer = null
      if (waitingUntilShown) doc.removeEventListener('visibilitychange', onShown)
      waitingUntilShown = false
    },
  }
}
