import get from 'lodash/get'
import unionBy from 'lodash/unionBy'

// `pageKey` says where an answer has its page: 'Post', or 'searchPosts.posts' for one inside an
// object with more in it. That goes into the list as the new answer has it (a count, say).
const withPage = (answer, pageKey, page) => {
  const [key, ...rest] = pageKey.split('.')
  const inner = rest.length ? withPage(get(answer, key), rest.join('.'), page) : page
  return { ...answer, [key]: inner }
}

// `generation` is the list the page was asked for (see fetchMorePage): a page of a list started
// anew meanwhile has nothing to say about the new one, neither its end nor its posts.
export default function UpdateQuery(component, { $state, pageKey, generation }) {
  if (!pageKey) throw new Error('No key given for the graphql query { data } object')
  return (previousResult, { fetchMoreResult }) => {
    if (generation !== undefined && component.listGeneration !== generation) return previousResult
    const oldData = get(previousResult, pageKey) || []
    const newData = get(fetchMoreResult, pageKey) || []
    if (newData.length < component.pageSize) {
      component.hasMore = false
      $state.complete()
    }
    $state.loaded()
    return withPage(
      fetchMoreResult || previousResult,
      pageKey,
      unionBy(oldData, newData, (item) => item.id),
    )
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
// - A running vue-apollo query pages through its apollo-client query (`observer`) itself, not
//   through vue-apollo's fetchMore: that one marks the whole query as loading, and takes that back
//   when its page is there — also while a first page asked for anew is still loading
//   (refetchPostList), whose ask then went through early (deferUntilFirstPage); and after a
//   failed page not at all, so the next try waited for good. `query.loading` so says only whether
//   the first page is loading.
// - Its answer can arrive after the page was left: vue-apollo has then stopped the query, and
//   apollo-client 2 rejects with "ObservableQuery with this id doesn't exist" while applying it
//   (#10799) — leaving right after muting a user, whose reset list asks for a page at once, did
//   that. The answer has nowhere to go then and is dropped.
// - Any other failure (the network, the server) offers to try again, from the page that failed.
//
// A list started anew meanwhile (`listGeneration`, counted up by the page's reset) is another
// list, even at the same offset: an old failure neither rewinds it nor reaches its loader.
//
// `offset` is the component's offset for this page, when the query's variables have another one or
// call it something else.
export function fetchMorePage(
  component,
  query,
  { variables, offset = variables.offset, $state, pageKey },
) {
  const generation = component.listGeneration
  const pager = query && (query.observer || query)
  const request =
    pager &&
    pager.fetchMore({
      variables,
      updateQuery: UpdateQuery(component, { $state, pageKey, generation }),
    })
  if (!request) {
    endOfList(component, $state)
    return Promise.resolve()
  }
  return request.catch((error) => {
    if (component._isDestroyed || component.listGeneration !== generation) return
    // The next try asks for this page again.
    if (component.offset === offset) component.offset -= component.pageSize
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
// (noteFirstPage takes it up again, noteFirstPageFailed tells its `$state` when it failed), and
// only for the list it was made for.
//
// The first page is loading while vue-apollo says so (the first load, and a query restarted with
// new variables), or while refetchFirstPage waits for it: a refetch of a query with data in the
// cache is not loading for vue-apollo.
//
// After a failed first page, the next ask — a try again — asks for that first page again, and
// waits for it, instead of for the page after it.
export function deferUntilFirstPage(component, query, { retry, $state, pageKey }) {
  if (!query) return false
  const generation = component.listGeneration
  const failed = component._firstPageFailed
  if (failed && failed.generation === generation) {
    component._firstPageFailed = null
    refetchFirstPage(component, query, pageKey)
  } else if (!query.loading && !refetching(component)) return false
  component._afterFirstPage = { generation, retry, $state }
  return true
}

// Whether refetchFirstPage waits for the first page of the list that is shown.
const refetching = (component) =>
  Boolean(component._refetching) && component._refetching.generation === component.listGeneration

// Asks for the first page of a list started anew again, on the query it already has (a post
// pinned, a user muted, …). Until its answer is there, the first page counts as loading: vue-apollo
// says it is not (the query has data in the cache), and apollo-client even answers "ready", with
// the old list, when a page of the old list arrives meanwhile. Taken for the first page, the next
// page was asked for along with it, and when that arrived first, the first page replaced it, with
// the offset already past it: up to a page of posts was skipped (#11418).
//
// It settles with that first page, when it is the list's that is shown, and with nothing otherwise.
// Its list takes it from there when it still waits: an answer the same as what the cache had reaches
// no update() of the query, and the list would wait, spinning, for good.
export function refetchFirstPage(component, query, pageKey) {
  const pending = { generation: component.listGeneration }
  component._refetching = pending
  // Whether the answer is still the one waited for: no later refetch took over, and the list was
  // not started anew meanwhile (a filter changed: its first page is the query's, not this one).
  const done = () => {
    if (component._refetching !== pending) return false
    component._refetching = null
    return pending.generation === component.listGeneration
  }
  const request = askNetwork(query)
  if (!request) {
    done()
    return Promise.resolve()
  }
  return request.then(
    ({ data }) => {
      if (!done()) return undefined
      noteFirstPage(component, { data, loading: false }, pageKey)
      return get(data, pageKey) || undefined
    },
    // A failed first page reaches the query's error hook, and with it noteFirstPageFailed.
    () => {
      done()
    },
  )
}

// Asks the network for the query again; the answer goes through the query as any other (its
// result and error hooks), and the promise settles once it is there. apollo-client 2 settles a
// refetch of a 'cache-and-network' query with what the cache has, at once, while the network is
// still being asked: that one is asked as 'network-only', and the query keeps its own policy for
// all else. Not running (vue-apollo has no observer then), there is nothing to ask.
const askNetwork = (query) => {
  const observer = query && query.observer
  if (!observer) return undefined
  const { fetchPolicy } = observer.options
  if (fetchPolicy !== 'cache-and-network') return observer.refetch()
  const request = observer.setOptions({ fetchPolicy: 'network-only' })
  observer.setOptions({ fetchPolicy })
  return request
}

// The ask held for the first page, if it was made for the list that is shown; taken, either way.
const takeHeldAsk = (component) => {
  const ask = component._afterFirstPage
  component._afterFirstPage = null
  return ask && ask.generation === component.listGeneration ? ask : null
}

// The answer to a list's first page tells whether there is a second: fewer than a page, and the
// list has ended. Without this, ending it was left to the second page, asked for by the infinite
// loader — whose spinner stayed when that request never settled. Only answers from the network
// count: one from the cache can be an older, shorter list.
export function noteFirstPage(component, { data, loading }, pageKey) {
  // While refetchFirstPage waits, an answer is not yet the first page asked for: it goes by that.
  if (refetching(component)) return
  const page = get(data, pageKey)
  if (!loading && page && page.length < component.pageSize) component.hasMore = false
  // vue-apollo also calls result() after a failed request, with no data (networkStatus 8): that is
  // no first page, and taken for one, the next page was read with the first one missing.
  if (loading || !page) return
  // The first page is there: a next page asked for meanwhile can be read now, if there is one.
  component._firstPageFailed = null
  const ask = takeHeldAsk(component)
  if (ask && component.hasMore) ask.retry()
}

// A failed first page reaches result() only as an answer without data (vue-apollo, with
// errorPolicy 'none'), which noteFirstPage does not take for a first page: the page's query error
// hook calls this instead. The ask held for the first
// page hears that it failed, so its loader offers to try again instead of spinning for good; and
// the next ask asks for the first page again (deferUntilFirstPage).
export function noteFirstPageFailed(component, error) {
  component._firstPageFailed = { generation: component.listGeneration }
  const ask = takeHeldAsk(component)
  if (ask && ask.$state) ask.$state.error(error)
}
