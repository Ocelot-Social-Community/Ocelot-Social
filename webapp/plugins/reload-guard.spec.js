import reloadGuardPlugin from './reload-guard'
import { listenBeforeUnload, registerCallBlocker } from '~/utils/reloadGuard'

jest.mock('~/utils/reloadGuard', () => ({
  listenBeforeUnload: jest.fn(),
  registerCallBlocker: jest.fn(),
}))

describe('plugins/reload-guard', () => {
  const store = {}

  beforeAll(() => {
    reloadGuardPlugin({ store })
  })

  it('registers the video call as a blocker of reloads', () => {
    expect(registerCallBlocker).toHaveBeenCalledWith(store)
  })

  it('lets the browser ask before the page is left while anything blocks', () => {
    expect(listenBeforeUnload).toHaveBeenCalledWith(store)
  })
})
