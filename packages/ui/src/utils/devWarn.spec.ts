import { afterEach, describe, expect, it, vi } from 'vitest'

import { devWarn } from './devWarn'

describe(devWarn, () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('warns with the package and component name in development', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    devWarn('OsX', 'needs a label')

    expect(warn).toHaveBeenCalledWith('[@ocelot-social/ui] OsX: needs a label')
  })

  it('is silent in production', () => {
    vi.stubEnv('NODE_ENV', 'production')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    devWarn('OsX', 'needs a label')

    expect(warn).not.toHaveBeenCalled()
  })
})
