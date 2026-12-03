import { externalHrefOf, leavesSiteFor, openInNewTab } from './externalLinks'

const ORIGIN = window.location.origin

// Clicks a link built from `attributes` and returns what externalHrefOf made of the click.
const hrefOfClickOn = (attributes, init = {}) => {
  const link = document.createElement('a')
  Object.entries(attributes).forEach(([name, value]) => link.setAttribute(name, value))
  link.appendChild(document.createElement('span'))
  document.body.appendChild(link)
  let result
  const listener = (event) => {
    result = externalHrefOf(event, ORIGIN)
    event.preventDefault()
  }
  document.addEventListener('click', listener)
  link.firstChild.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init }),
  )
  document.removeEventListener('click', listener)
  link.remove()
  return result
}

describe('externalHrefOf', () => {
  it('gives the URL of a link to another site that opens in this tab', () => {
    expect(hrefOfClickOn({ href: 'https://example.org/page' })).toBe('https://example.org/page')
  })

  it.each(['_self', '_top', '_parent', '_SELF'])('counts target "%s" as this tab', (target) => {
    expect(hrefOfClickOn({ href: 'https://example.org/', target })).toBe('https://example.org/')
  })

  it('leaves links that open in a new tab or another window already', () => {
    expect(hrefOfClickOn({ href: 'https://example.org/', target: '_blank' })).toBeNull()
    expect(hrefOfClickOn({ href: 'https://example.org/', target: 'help' })).toBeNull()
  })

  it('leaves links to this site', () => {
    expect(hrefOfClickOn({ href: '/groups' })).toBeNull()
    expect(hrefOfClickOn({ href: `${ORIGIN}/groups` })).toBeNull()
  })

  it.each(['mailto:someone@example.org', 'tel:+4912345', 'javascript:void(0)'])(
    'leaves "%s"',
    (href) => {
      expect(hrefOfClickOn({ href })).toBeNull()
    },
  )

  it('leaves downloads', () => {
    expect(hrefOfClickOn({ href: 'https://example.org/file.pdf', download: '' })).toBeNull()
  })

  it.each([
    ['ctrl', { ctrlKey: true }],
    ['meta', { metaKey: true }],
    ['shift', { shiftKey: true }],
    ['alt', { altKey: true }],
    ['middle button', { button: 1 }],
  ])('leaves a click with %s', (_, init) => {
    expect(hrefOfClickOn({ href: 'https://example.org/' }, init)).toBeNull()
  })

  it('leaves a click another handler took care of', () => {
    const link = document.createElement('a')
    link.setAttribute('href', 'https://example.org/')
    link.addEventListener('click', (event) => event.preventDefault())
    document.body.appendChild(link)
    let result
    const listener = (event) => {
      result = externalHrefOf(event, ORIGIN)
    }
    document.addEventListener('click', listener)
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    document.removeEventListener('click', listener)
    link.remove()
    expect(result).toBeNull()
  })

  it('leaves clicks beside links and links without href', () => {
    expect(hrefOfClickOn({})).toBeNull()
  })
})

describe('leavesSiteFor', () => {
  it('gives the absolute URL of a web page on another site', () => {
    expect(leavesSiteFor('https://example.org/a?b=c', ORIGIN)).toBe('https://example.org/a?b=c')
    expect(leavesSiteFor('http://example.org', ORIGIN)).toBe('http://example.org/')
  })

  it('reads a relative address against the base', () => {
    expect(leavesSiteFor('page', ORIGIN, 'https://example.org/dir/')).toBe(
      'https://example.org/dir/page',
    )
    expect(leavesSiteFor('/groups', ORIGIN)).toBeNull()
  })

  it.each([
    `${ORIGIN}/groups`,
    'mailto:someone@example.org',
    'tel:+4912345',
    'javascript:void(0)',
    'http://[not a host',
  ])('gives null for "%s"', (href) => {
    expect(leavesSiteFor(href, ORIGIN)).toBeNull()
  })
})

describe('openInNewTab', () => {
  it('opens the URL in a new tab without a way back to this one', () => {
    const open = jest.spyOn(window, 'open').mockImplementation(() => null)
    openInNewTab('https://example.org/')
    expect(open).toHaveBeenCalledWith('https://example.org/', '_blank', 'noopener,noreferrer')
    open.mockRestore()
  })
})
