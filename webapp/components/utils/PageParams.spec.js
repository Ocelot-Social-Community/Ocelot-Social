import { PageParams } from './PageParams'

const external = (target) =>
  new PageParams({
    name: 'imprint',
    externalLink: { url: 'https://example.org/imprint', target },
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
    })

    it('goes to an internal page with the router', () => {
      const page = new PageParams({ name: 'faq', internalPage: { pageRoute: '/faq' } })
      const component = componentWith('idle')
      page.redirectToPage(component)
      expect(component.$router.push).toHaveBeenCalledWith('/faq')
    })

    it('opens an external page meant for a new tab in a new tab', () => {
      external('_blank').redirectToPage(componentWith('idle'))
      expect(open).toHaveBeenCalledWith('https://example.org/imprint', '_blank')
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
      // jsdom cannot navigate and only reports the attempt; what matters is that nothing else
      // happens instead.
      const error = jest.spyOn(console, 'error').mockImplementation(() => {})
      const component = componentWith('idle')
      external('_self').redirectToPage(component)
      error.mockRestore()
      expect(open).not.toHaveBeenCalled()
      expect(component.$router.back).not.toHaveBeenCalled()
    })
  })
})
