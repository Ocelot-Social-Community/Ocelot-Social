import { callInProgress } from '~/utils/callInProgress'
import { externalHrefOf, openInNewTab } from '~/utils/externalLinks'

/**
 * While a video call runs, a link to another site opens in a new tab (#11263).
 *
 * The call lives in this tab: leaving the site in it ends the call. A brand may have its links
 * open in the same tab (header menu, custom button, logo, page links), and nobody who clicks one
 * during a call means to leave the call. Without a call, links behave as configured.
 *
 * One listener on the document instead of a rule at every link: it covers the links of today and
 * those still to come. It listens in the bubbling phase, so a handler that took care of the click
 * itself (preventDefault) is left alone.
 */

export default ({ store }) => {
  document.addEventListener('click', (event) => {
    if (!callInProgress(store)) return
    const href = externalHrefOf(event, window.location.origin)
    if (!href) return
    event.preventDefault()
    openInNewTab(href)
  })
}
