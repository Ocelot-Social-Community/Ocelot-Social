import { currentEntry, recallPosition, rememberPosition } from './listPosition'

const navigated = { $root: { _isMounted: true } }

describe('listPosition', () => {
  beforeEach(() => window.history.replaceState({ key: 'list', other: 1 }, ''))

  it('gives the position back to the entry it was kept for', () => {
    rememberPosition(currentEntry(), { loaded: 24 })
    expect(recallPosition(navigated)).toEqual({ loaded: 24 })
    // What vue-router keeps there stays.
    expect(window.history.state).toMatchObject({ key: 'list', other: 1 })
  })

  it('has none for an entry that is new', () => {
    rememberPosition(currentEntry(), { loaded: 24 })
    window.history.pushState({ key: 'new' }, '')
    expect(recallPosition(navigated)).toBeNull()
  })

  it('has none without any state', () => {
    window.history.replaceState(null, '')
    expect(currentEntry()).toBeUndefined()
    expect(recallPosition(navigated)).toBeNull()
  })

  it('left by the back or forward button, leaves the entry of the other page alone', () => {
    const entry = currentEntry()
    rememberPosition(entry, { loaded: 24 })
    window.history.replaceState({ key: 'other page' }, '')
    rememberPosition(entry, { loaded: 36 })
    expect(window.history.state).toEqual({ key: 'other page' })
    expect(recallPosition(navigated)).toBeNull()
    // Come back to, the list is as it was left last.
    window.history.replaceState({ key: 'list', listPosition: { loaded: 24 } }, '')
    expect(recallPosition(navigated)).toEqual({ loaded: 36 })
  })

  it('takes what the entry keeps after a reload', () => {
    window.history.replaceState({ key: 'before', listPosition: { loaded: 24 } }, '')
    expect(recallPosition(navigated)).toEqual({ loaded: 24 })
  })

  it('keeps nothing when the page knew no entry', () => {
    window.history.replaceState(null, '')
    rememberPosition(undefined, { loaded: 24 })
    expect(window.history.state).toBeNull()
  })

  it('has none for a page the server rendered', () => {
    rememberPosition(currentEntry(), { loaded: 24 })
    expect(recallPosition({ $root: { _isMounted: false } })).toBeNull()
  })

  it('has none on the server', () => {
    process.server = true
    expect(recallPosition(navigated)).toBeNull()
    delete process.server
  })
})
