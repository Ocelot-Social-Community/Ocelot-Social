import Vue from 'vue'
import mapboxBlocked from './mapboxBlocked.js'
import { isMapboxReachable } from '~/utils/mapboxReachable'

jest.mock('~/utils/mapboxReachable', () => ({
  MAPBOX_HOST: 'api.mapbox.com',
  isMapboxReachable: jest.fn(),
}))

const flush = () => new Promise((resolve) => setTimeout(resolve))

const makeVm = ({ token = 'pk.test' } = {}) =>
  new Vue({
    mixins: [mapboxBlocked],
    render(h) {
      return h('div')
    },
    beforeCreate() {
      this.$env = { MAPBOX_TOKEN: token }
      this.$t = (key, params) => `${key}:${params && params.domain}`
    },
  }).$mount()

describe('mapboxBlocked mixin', () => {
  beforeEach(() => {
    isMapboxReachable.mockReset()
  })

  it('is not blocked when Mapbox answers', async () => {
    isMapboxReachable.mockResolvedValue(true)
    const vm = makeVm()
    await flush()
    expect(vm.mapboxBlocked).toBe(false)
  })

  it('is not blocked while Mapbox has not answered yet', async () => {
    isMapboxReachable.mockReturnValue(new Promise(() => {}))
    const vm = makeVm()
    await flush()
    expect(vm.mapboxBlocked).toBe(false)
  })

  it('is blocked when the request is refused', async () => {
    isMapboxReachable.mockResolvedValue(false)
    const vm = makeVm()
    await flush()
    expect(vm.mapboxBlocked).toBe(true)
  })

  it('names the blocked domain in the message', async () => {
    const vm = makeVm()
    await flush()
    expect(vm.mapboxBlockedMessage).toBe('map.blockedMessage:api.mapbox.com')
  })

  it('does not ask without a token', async () => {
    const vm = makeVm({ token: '' })
    await flush()
    expect(isMapboxReachable).not.toHaveBeenCalled()
    expect(vm.mapboxBlocked).toBe(false)
  })
})
