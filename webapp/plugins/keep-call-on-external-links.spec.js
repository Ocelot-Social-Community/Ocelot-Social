import keepCallOnExternalLinks from './keep-call-on-external-links'

// One plugin run for the whole file: its listener stays on the document, as in the app. The phase
// is read on every click.
const store = { getters: { 'videoCall/phase': 'idle' } }
keepCallOnExternalLinks({ store })

const click = (href, attributes = {}) => {
  const link = document.createElement('a')
  link.setAttribute('href', href)
  Object.entries(attributes).forEach(([name, value]) => link.setAttribute(name, value))
  document.body.appendChild(link)
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
  link.dispatchEvent(event)
  link.remove()
  return event
}

describe('keep-call-on-external-links plugin', () => {
  let open

  beforeEach(() => {
    open = jest.spyOn(window, 'open').mockImplementation(() => null)
  })

  afterEach(() => {
    open.mockRestore()
  })

  it.each(['connecting', 'in-call'])(
    'opens a link to another site in a new tab while the call is %s',
    (phase) => {
      store.getters['videoCall/phase'] = phase
      const event = click('https://example.org/', { target: '_self' })
      expect(open).toHaveBeenCalledWith('https://example.org/', '_blank', 'noopener,noreferrer')
      expect(event.defaultPrevented).toBe(true)
    },
  )

  it.each(['idle', 'prejoin'])('leaves links as they are while the call is %s', (phase) => {
    store.getters['videoCall/phase'] = phase
    const event = click('https://example.org/')
    expect(open).not.toHaveBeenCalled()
    // jsdom does not navigate; the click was not taken over.
    expect(event.defaultPrevented).toBe(false)
  })

  it('leaves links to this site during a call', () => {
    store.getters['videoCall/phase'] = 'in-call'
    const event = click('/groups')
    expect(open).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
  })
})
