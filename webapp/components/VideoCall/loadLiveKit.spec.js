import { loadLiveKit } from './loadLiveKit'

jest.mock('livekit-client', () => ({ __esModule: true, real: true }))

describe('loadLiveKit', () => {
  afterEach(() => {
    delete window.Cypress
    delete window.__fakeLiveKit
  })

  it('loads the real library', async () => {
    expect((await loadLiveKit()).real).toBe(true)
  })

  it('takes the stand-in an end-to-end test put on the window', async () => {
    const fake = { fake: true }
    window.Cypress = {}
    window.__fakeLiveKit = fake
    expect(await loadLiveKit()).toBe(fake)
  })

  it('ignores a stand-in outside Cypress', async () => {
    window.__fakeLiveKit = { fake: true }
    expect((await loadLiveKit()).real).toBe(true)
  })
})
