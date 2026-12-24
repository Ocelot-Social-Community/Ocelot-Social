import { PageParams } from './PageParams'
import { leaveFor } from '~/utils/externalLinks'

// The navigation in this tab, seen through its own function: jsdom cannot replace window.location.
jest.mock('~/utils/externalLinks', () => ({
  ...jest.requireActual('~/utils/externalLinks'),
  leaveFor: jest.fn(),
}))

const external = (target, url = 'https://example.org/imprint') =>
  new PageParams({
    name: 'imprint',
    externalLink: { url, target },
    internalPage: { pageRoute: '/imprint' },
  })

const componentWith = (phase) => ({
  $store: { getters: { 'videoCall/phase': phase } },
  $router: { push: jest.fn(), back: jest.fn() },
})

describe('PageParams', () => {
  describe('redirectToPage', () => {
    let open

    beforeEach(() => {
      open = jest.spyOn(window, 'open').mockImplementation(() => null)
    })

    afterEach(() => {
      open.mockRestore()
      leaveFor.mockClear()
    })

    it('goes to an internal page with the router', () => {
      const page = new PageParams({ name: 'faq', internalPage: { pageRoute: '/faq' } })
      const component = componentWith('idle')
      page.redirectToPage(component)
      expect(component.$router.push).toHaveBeenCalledWith('/faq')
    })

    it('opens an external page meant for a new tab in a new tab', () => {
      external('_blank').redirectToPage(componentWith('idle'))
      expect(open).toHaveBeenCalledWith(
        'https://example.org/imprint',
        '_blank',
        'noopener,noreferrer',
      )
    })

    it.each(['connecting', 'in-call'])(
      'while the call is %s, opens an external page meant for this tab in a new tab and goes back',
      (phase) => {
        const component = componentWith(phase)
        external('_self').redirectToPage(component)
        expect(open).toHaveBeenCalledWith(
          'https://example.org/imprint',
          '_blank',
          'noopener,noreferrer',
        )
        expect(component.$router.back).toHaveBeenCalled()
      },
    )

    it('without a call, leaves for an external page meant for this tab in this tab', () => {
      const component = componentWith('idle')
      external('_self').redirectToPage(component)
      expect(leaveFor).toHaveBeenCalledWith('https://example.org/imprint')
      expect(open).not.toHaveBeenCalled()
      expect(component.$router.back).not.toHaveBeenCalled()
    })

    it.each(['mailto:support@example.org', 'tel:+4912345', `${window.location.origin}/support`])(
      'during a call, goes on as configured for "%s", which is no page of another site',
      (url) => {
        const component = componentWith('in-call')
        external('_self', url).redirectToPage(component)
        expect(leaveFor).toHaveBeenCalledWith(url)
        expect(open).not.toHaveBeenCalled()
        expect(component.$router.back).not.toHaveBeenCalled()
      },
    )
  })
})
