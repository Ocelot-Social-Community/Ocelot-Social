import { callInProgress } from './callInProgress'

const storeIn = (phase) => ({ getters: { 'videoCall/phase': phase } })

describe('callInProgress', () => {
  it.each(['connecting', 'in-call'])('is true while the call is %s', (phase) => {
    expect(callInProgress(storeIn(phase))).toBe(true)
  })

  it.each(['idle', 'prejoin', 'error'])('is false while the call is %s', (phase) => {
    expect(callInProgress(storeIn(phase))).toBe(false)
  })
})
