/**
 * Links that leave the site, for keeping a running video call in this tab (#11263).
 */

const SAME_TAB_TARGETS = ['', '_self', '_top', '_parent']

// The URL a click would leave the site for in this tab, or null when the click is no such case:
// not a plain left click, not on a link, a download, a link that opens elsewhere already, or one
// to this site or to something other than a web page (mailto:, tel:, …).
export function externalHrefOf(event, origin) {
  if (event.defaultPrevented || event.button !== 0) return null
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null
  // composedPath reaches into shadow roots (the chat is a web component); event.target would be
  // the host there.
  const path = typeof event.composedPath === 'function' ? event.composedPath() : [event.target]
  const link = path.find(
    (node) => node && node.nodeType === 1 && node.tagName === 'A' && node.hasAttribute('href'),
  )
  if (!link || link.hasAttribute('download')) return null
  const target = (link.getAttribute('target') || '').trim().toLowerCase()
  if (!SAME_TAB_TARGETS.includes(target)) return null
  let url
  try {
    url = new URL(link.getAttribute('href'), link.baseURI || origin)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (url.origin === origin) return null
  return url.href
}

export const openInNewTab = (href) => window.open(href, '_blank', 'noopener,noreferrer')
