import { coalescedRefresh, COALESCE_JITTER_MS, COALESCE_WAIT_MS } from './coalescedRefresh'

// A document whose visibility a test sets, and whose visibilitychange it fires.
const fakeDocument = (visibilityState = 'visible') => {
  const listeners = new Set()
  return {
    visibilityState,
    addEventListener: jest.fn((type, fn) => type === 'visibilitychange' && listeners.add(fn)),
    removeEventListener: jest.fn((type, fn) => listeners.delete(fn)),
    show() {
      this.visibilityState = 'visible'
      listeners.forEach((fn) => fn())
    },
    hide() {
      this.visibilityState = 'hidden'
      listeners.forEach((fn) => fn())
    },
    listeners,
  }
}

describe('coalescedRefresh', () => {
  let refresh, doc

  beforeEach(() => {
    jest.useFakeTimers()
    refresh = jest.fn()
    doc = fakeDocument()
  })

  afterEach(() => jest.useRealTimers())

  const create = (options = {}) =>
    coalescedRefresh(refresh, {
      wait: 1000,
      jitter: 1000,
      random: () => 0.5,
      document: doc,
      ...options,
    })

  it('reads once, after a while, for a burst of events', () => {
    const coalesced = create()

    coalesced.request()
    coalesced.request()
    jest.advanceTimersByTime(1000)
    coalesced.request()
    expect(refresh).not.toHaveBeenCalled()

    jest.advanceTimersByTime(500)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('reads again for an event after the last read', () => {
    const coalesced = create()

    coalesced.request()
    jest.advanceTimersByTime(1500)
    coalesced.request()
    jest.advanceTimersByTime(1500)

    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('waits a different time on every page, within the jitter', () => {
    create({ random: () => 0 }).request()
    jest.advanceTimersByTime(1000)
    expect(refresh).toHaveBeenCalledTimes(1)

    create({ random: () => 0.999 }).request()
    jest.advanceTimersByTime(1998)
    expect(refresh).toHaveBeenCalledTimes(1)
    jest.advanceTimersByTime(1)
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('waits by default between one and two seconds', () => {
    coalescedRefresh(refresh, { random: () => 0.999, document: doc }).request()
    jest.advanceTimersByTime(COALESCE_WAIT_MS - 1)
    expect(refresh).not.toHaveBeenCalled()
    jest.advanceTimersByTime(COALESCE_JITTER_MS)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  describe('in a tab in the background', () => {
    beforeEach(() => {
      doc.visibilityState = 'hidden'
    })

    it('reads nothing until the tab is shown, then once at once', () => {
      const coalesced = create()

      coalesced.request()
      jest.advanceTimersByTime(5000)
      coalesced.request()
      jest.advanceTimersByTime(5000)
      expect(refresh).not.toHaveBeenCalled()

      doc.hide()
      expect(refresh).not.toHaveBeenCalled()
      doc.show()
      expect(refresh).toHaveBeenCalledTimes(1)
      expect(doc.listeners.size).toBe(0)
    })

    it('reads nothing once the page is left', () => {
      const coalesced = create()
      coalesced.request()
      jest.advanceTimersByTime(5000)

      coalesced.cancel()
      doc.show()

      expect(refresh).not.toHaveBeenCalled()
      expect(doc.listeners.size).toBe(0)
    })
  })

  it('reads nothing once the page is left while it waits', () => {
    const coalesced = create()
    coalesced.request()

    coalesced.cancel()
    jest.advanceTimersByTime(5000)

    expect(refresh).not.toHaveBeenCalled()
  })

  it('reads nothing for an event after the page was left', () => {
    const coalesced = create()
    coalesced.cancel()

    coalesced.request()
    jest.advanceTimersByTime(5000)

    expect(refresh).not.toHaveBeenCalled()
  })

  it("goes by the page's own document unless given another", () => {
    coalescedRefresh(refresh, { random: () => 0 }).request()
    jest.advanceTimersByTime(COALESCE_WAIT_MS)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('reads without a document, as on the server', () => {
    coalescedRefresh(refresh, { random: () => 0, document: null }).request()
    jest.advanceTimersByTime(COALESCE_WAIT_MS)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  // An edit saved while a read is on its way may not be in what that read brings back.
  describe('an event during a read', () => {
    let finish
    const slowRefresh = () =>
      jest.fn(
        () =>
          new Promise((resolve) => {
            finish = resolve
          }),
      )

    it('reads once more after it, and only once', async () => {
      refresh = slowRefresh()
      const coalesced = create()
      coalesced.request()
      jest.advanceTimersByTime(1500)
      expect(refresh).toHaveBeenCalledTimes(1)

      coalesced.request()
      coalesced.request()
      jest.advanceTimersByTime(5000)
      expect(refresh).toHaveBeenCalledTimes(1)

      finish()
      await Promise.resolve()
      await Promise.resolve()
      jest.advanceTimersByTime(1500)
      expect(refresh).toHaveBeenCalledTimes(2)
    })

    it('reads nothing more when no event came during it', async () => {
      refresh = slowRefresh()
      const coalesced = create()
      coalesced.request()
      jest.advanceTimersByTime(1500)

      finish()
      await Promise.resolve()
      await Promise.resolve()
      jest.advanceTimersByTime(5000)

      expect(refresh).toHaveBeenCalledTimes(1)
    })

    it('reads nothing more once the page is left', async () => {
      refresh = slowRefresh()
      const coalesced = create()
      coalesced.request()
      jest.advanceTimersByTime(1500)
      coalesced.request()

      coalesced.cancel()
      finish()
      await Promise.resolve()
      await Promise.resolve()
      jest.advanceTimersByTime(5000)

      expect(refresh).toHaveBeenCalledTimes(1)
    })

    it('waits for a read the page runs itself, and reads once after it', () => {
      const coalesced = create()
      coalesced.begin()

      coalesced.request()
      coalesced.request()
      jest.advanceTimersByTime(5000)
      expect(refresh).not.toHaveBeenCalled()

      coalesced.end()
      jest.advanceTimersByTime(1500)
      expect(refresh).toHaveBeenCalledTimes(1)
    })

    it('lets a read of the page that starts while it waits go first, and reads after it', () => {
      const coalesced = create()
      coalesced.request()
      coalesced.begin()
      jest.advanceTimersByTime(5000)
      expect(refresh).not.toHaveBeenCalled()

      coalesced.end()
      jest.advanceTimersByTime(1500)
      expect(refresh).toHaveBeenCalledTimes(1)
    })

    it('reads nothing after a read of the page when no event came during it', () => {
      const coalesced = create()
      coalesced.begin()
      coalesced.end()
      jest.advanceTimersByTime(5000)

      expect(refresh).not.toHaveBeenCalled()
    })

    it('waits until the last of overlapping reads of the page is done', () => {
      const coalesced = create()
      coalesced.begin()
      coalesced.begin()
      coalesced.request()

      coalesced.end()
      jest.advanceTimersByTime(5000)
      expect(refresh).not.toHaveBeenCalled()

      coalesced.end()
      jest.advanceTimersByTime(1500)
      expect(refresh).toHaveBeenCalledTimes(1)
    })

    it('is not thrown off by an end without a begin', () => {
      const coalesced = create()
      coalesced.end()
      coalesced.begin()
      coalesced.request()
      jest.advanceTimersByTime(5000)

      expect(refresh).not.toHaveBeenCalled()
    })

    it('waits for both when its own read and one of the page overlap', async () => {
      refresh = slowRefresh()
      const coalesced = create()
      coalesced.request()
      jest.advanceTimersByTime(1500)
      coalesced.begin()
      coalesced.request()

      finish()
      await Promise.resolve()
      await Promise.resolve()
      jest.advanceTimersByTime(5000)
      expect(refresh).toHaveBeenCalledTimes(1)

      coalesced.end()
      jest.advanceTimersByTime(1500)
      expect(refresh).toHaveBeenCalledTimes(2)
    })

    it('goes on after a failed read', async () => {
      let fail
      refresh = jest.fn(
        () =>
          new Promise((resolve, reject) => {
            fail = reject
          }),
      )
      const coalesced = create()
      coalesced.request()
      jest.advanceTimersByTime(1500)
      coalesced.request()

      fail(new Error('offline'))
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
      jest.advanceTimersByTime(1500)

      expect(refresh).toHaveBeenCalledTimes(2)
    })
  })
})
