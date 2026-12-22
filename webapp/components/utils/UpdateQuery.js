import unionBy from 'lodash/unionBy'

// `generation` is the list the page was asked for (see fetchMorePage): a page of a list started
// anew meanwhile has nothing to say about the new one, neither its end nor its posts.
export default function UpdateQuery(component, { $state, pageKey, generation }) {
  if (!pageKey) throw new Error('No key given for the graphql query { data } object')
  return (previousResult, { fetchMoreResult }) => {
    if (generation !== undefined && component.listGeneration !== generation) return previousResult
    const oldData = (previousResult && previousResult[pageKey]) || []
    const newData = (fetchMoreResult && fetchMoreResult[pageKey]) || []
    if (newData.length < component.pageSize) {
      component.hasMore = false
      $state.complete()
    }
    const result = {}
    result[pageKey] = unionBy(oldData, newData, (item) => item.id)
    $state.loaded()
    return result
  }
}

// The list has ended: no more pages, and no spinner waiting for one.
const endOfList = (component, $state) => {
  component.hasMore = false
  $state.complete()
}

// Loads the next page of a list into its query, and always settles `$state`: a page asked for that
// never settles leaves the list's spinner turning for good (#11418).
//
// - No query to page through (not there, or not running: vue-apollo's fetchMore then answers
//   nothing at all) is the end of the list.
// - Its answer can arrive after the page was left: vue-apollo has then stopped the query, and
//   apollo-client 2 rejects with "ObservableQuery with this id doesn't exist" while applying it
//   (#10799) — leaving right after muting a user, whose reset list asks for a page at once, did
//   that. The answer has nowhere to go then and is dropped.
// - Any other failure (the network, the server) offers to try again, from the page that failed,
//   with the query no longer marked as loading.
//
// A list started anew meanwhile (`listGeneration`, counted up by the page's reset) is another
// list, even at the same offset: an old failure neither rewinds it nor reaches its loader.
export function fetchMorePage(component, query, { variables, $state, pageKey }) {
  const generation = component.listGeneration
  const request =
    query &&
    query.fetchMore({
      variables,
      updateQuery: UpdateQuery(component, { $state, pageKey, generation }),
    })
  if (!request) {
    endOfList(component, $state)
    return Promise.resolve()
  }
  return request.catch((error) => {
    if (component._isDestroyed || component.listGeneration !== generation) return
    // vue-apollo's fetchMore marks the query as loading and takes that back on success only. Left
    // so, the next try would take it for the first page of a list started anew, wait for that page
    // (deferUntilFirstPage), and its spinner turn for good. Not for a list started anew: its first
    // page is on its way, and takes it back itself.
    if (query.loadingDone) query.loadingDone(error)
    // The next try asks for this page again.
    if (component.offset === variables.offset) component.offset -= component.pageSize
    // eslint-disable-next-line no-console
    console.warn('Loading the next page failed:', error)
    // The error goes along, so the list can say what went wrong.
    $state.error(error)
  })
}

// A list started anew reads its first page again, and its loader — new with the list — asks for
// the next page as soon as it is in view, which with an emptied list is at once. Asked before the
// first page is there, the second page can arrive first and the first then replaces it, with the
// offset already past it: those posts are skipped. So the loader's ask waits for the first page
// (noteFirstPage takes it up again), and only for the list it was made for.
export function deferUntilFirstPage(component, query, retry) {
  if (!query || !query.loading) return false
  const generation = component.listGeneration
  component._afterFirstPage = () => {
    if (component.listGeneration === generation) retry()
  }
  return true
}

// The answer to a list's first page tells whether there is a second: fewer than a page, and the
// list has ended. Without this, ending it was left to the second page, asked for by the infinite
// loader — whose spinner stayed when that request never settled. Only answers from the network
// count: one from the cache can be an older, shorter list.
export function noteFirstPage(component, { data, loading }, pageKey) {
  const page = data && data[pageKey]
  if (!loading && page && page.length < component.pageSize) component.hasMore = false
  // The first page is there: a next page asked for meanwhile can be read now, if there is one.
  if (!loading && component._afterFirstPage) {
    const resume = component._afterFirstPage
    component._afterFirstPage = null
    if (component.hasMore) resume()
  }
}
