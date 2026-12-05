import { callInProgress } from '~/utils/reloadWhenIdle'
import { leaveFor, leavesSiteFor, openInNewTab } from '~/utils/externalLinks'

export class PageParams {
  constructor(pageParams) {
    this.name = pageParams.name
    this.externalLink = pageParams.externalLink
    this.internalPage = pageParams.internalPage
  }

  overwrite(assignPageParams) {
    const pageParams = this
    if (assignPageParams.name !== undefined) {
      pageParams.name = assignPageParams.name
    }
    if (assignPageParams.externalLink !== undefined) {
      pageParams.externalLink = assignPageParams.externalLink
    }
    if (assignPageParams.internalPage !== undefined) {
      pageParams.internalPage = { ...pageParams.internalPage, ...assignPageParams.internalPage }
    }
    return pageParams
  }

  noStringDefined(string) {
    return !string || string.length === 0
  }

  get isInternalPage() {
    return !(this.externalLink && !this.noStringDefined(this.externalLink.url))
  }

  get link() {
    return this.isInternalPage ? this.internalPage.pageRoute : this.externalLink.url
  }

  redirectToPage(thisComponent) {
    if (this.isInternalPage) {
      thisComponent.$router.push(this.internalPage.pageRoute)
    } else if (typeof window !== 'undefined') {
      if (this.externalLink.target === '_blank') {
        window.open(this.externalLink.url, this.externalLink.target)
      } else if (
        thisComponent.$store &&
        callInProgress(thisComponent.$store) &&
        leavesSiteFor(this.externalLink.url, window.location.origin)
      ) {
        // Leaving the site in this tab would end the running video call (#11263): the page opens
        // in a new tab, and this tab goes back to where the user came from. The same rule as for a
        // click on a link: a mailto:, tel: or a page of this site goes on as configured.
        openInNewTab(this.externalLink.url)
        thisComponent.$router.back()
      } else {
        leaveFor(this.externalLink.url)
      }
    }
  }
}
