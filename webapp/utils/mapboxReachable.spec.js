import { MAPBOX_HOST, isMapboxReachable } from './mapboxReachable.js'

describe('isMapboxReachable', () => {
  it('asks the Mapbox host without cors', async () => {
    const fetchFn = jest.fn().mockResolvedValue({ type: 'opaque' })
    await isMapboxReachable(fetchFn)
    expect(fetchFn).toHaveBeenCalledWith(`https://${MAPBOX_HOST}/`, {
      mode: 'no-cors',
      cache: 'no-store',
    })
  })

  it('is reachable when the host answers', async () => {
    await expect(isMapboxReachable(jest.fn().mockResolvedValue({}))).resolves.toBe(true)
  })

  it('is blocked when the request is refused', async () => {
    const fetchFn = jest.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(isMapboxReachable(fetchFn)).resolves.toBe(false)
  })

  it('does not call a browser without fetch blocked', async () => {
    await expect(isMapboxReachable(undefined)).resolves.toBe(true)
  })
})
