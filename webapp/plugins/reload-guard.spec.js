import reloadGuardPlugin from './reload-guard'
import { registerCallBlocker } from '~/utils/reloadGuard'

jest.mock('~/utils/reloadGuard', () => ({ registerCallBlocker: jest.fn() }))

describe('plugins/reload-guard', () => {
  it('registers the video call as a blocker of reloads', () => {
    const store = {}
    reloadGuardPlugin({ store })
    expect(registerCallBlocker).toHaveBeenCalledWith(store)
  })
})
