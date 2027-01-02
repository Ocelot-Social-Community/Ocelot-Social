import Vue from 'vue'
import { ApolloClient } from 'apollo-client'
import { InMemoryCache } from 'apollo-cache-inmemory'
import { ApolloLink, Observable } from 'apollo-link'
import gql from 'graphql-tag'
import VueApollo from 'vue-apollo'
import UpdateQuery, {
  deferUntilFirstPage,
  fetchMorePage,
  noteFirstPage,
  noteFirstPageFailed,
  refetchFirstPage,
} from './UpdateQuery'

let $state
let component
let pageKey
let updateQuery
let previousResult
let fetchMoreResult

beforeEach(() => {
  component = {
    hasMore: true,
    pageSize: 1,
  }

  $state = {
    complete: jest.fn(),
    loaded: jest.fn(),
  }
  previousResult = { Post: [{ id: 1, foo: 'bar' }] }
  fetchMoreResult = { Post: [{ id: 2, foo: 'baz' }] }
  updateQuery = () => UpdateQuery(component, { $state, pageKey })
})

const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('UpdateQuery', () => {
  it('throws error because no key is given', () => {
    expect(() => {
      updateQuery()({ Post: [] }, { fetchMoreResult: { Post: [] } })
    }).toThrow(/No key given/)
  })

  describe('with a page key', () => {
    beforeEach(() => (pageKey = 'Post'))

    describe('given two arrays of things', () => {
      it('merges the arrays', () => {
        expect(updateQuery()(previousResult, { fetchMoreResult })).toEqual({
          Post: [
            { id: 1, foo: 'bar' },
            { id: 2, foo: 'baz' },
          ],
        })
      })

      it('does not create duplicates', () => {
        fetchMoreResult = { Post: [{ id: 1, foo: 'baz' }] }
        expect(updateQuery()(previousResult, { fetchMoreResult })).toEqual({
          Post: [{ id: 1, foo: 'bar' }],
        })
      })

      it('does not call $state.complete()', () => {
        updateQuery()(previousResult, { fetchMoreResult })
        expect($state.complete).not.toHaveBeenCalled()
      })

      describe('in case of fewer records than pageSize', () => {
        beforeEach(() => (component.pageSize = 10))
        it('calls $state.complete()', () => {
          updateQuery()(previousResult, { fetchMoreResult })
          expect($state.complete).toHaveBeenCalled()
        })

        it('changes component.hasMore to `false`', () => {
          expect(component.hasMore).toBe(true)
          updateQuery()(previousResult, { fetchMoreResult })
          expect(component.hasMore).toBe(false)
        })
      })
    })

    describe('given the page inside an object with more in it', () => {
      beforeEach(() => (pageKey = 'searchPosts.posts'))

      it('merges the page, and takes the rest from the new answer', () => {
        const before = { searchPosts: { postCount: 2, posts: [{ id: 1 }] } }
        const answer = { searchPosts: { postCount: 3, posts: [{ id: 2 }] } }
        expect(updateQuery()(before, { fetchMoreResult: answer })).toEqual({
          searchPosts: { postCount: 3, posts: [{ id: 1 }, { id: 2 }] },
        })
      })

      it('keeps what was there when there is no new answer', () => {
        const before = { searchPosts: { postCount: 2, posts: [{ id: 1 }] } }
        expect(updateQuery()(before, {})).toEqual(before)
      })
    })

    describe('given one array is undefined', () => {
      describe('does not crash', () => {
        it('neither if the previous data was undefined', () => {
          expect(updateQuery()(undefined, { fetchMoreResult })).toEqual({
            Post: [{ id: 2, foo: 'baz' }],
          })
        })

        it('not if the new data is undefined', () => {
          expect(updateQuery()(previousResult, {})).toEqual({ Post: [{ id: 1, foo: 'bar' }] })
        })
      })
    })
  })
})

describe('fetchMorePage', () => {
  let query

  beforeEach(() => {
    $state = { complete: jest.fn(), loaded: jest.fn(), error: jest.fn() }
  })

  it('asks for the page and merges it into the list under the page key', async () => {
    query = { fetchMore: jest.fn().mockResolvedValue({ data: {} }) }
    await fetchMorePage(component, query, { variables: { offset: 6 }, $state, pageKey: 'Post' })

    const [{ variables, updateQuery }] = query.fetchMore.mock.calls[0]
    expect(variables).toEqual({ offset: 6 })
    expect(updateQuery(previousResult, { fetchMoreResult })).toEqual({
      Post: [
        { id: 1, foo: 'bar' },
        { id: 2, foo: 'baz' },
      ],
    })
  })

  // A page asked for by the old list arrives after the list was started anew (a filter changed):
  // a short one ended the new list, and its posts went into it.
  it('leaves a list started anew alone when a page of the old one arrives', () => {
    component = { hasMore: true, pageSize: 6, listGeneration: 1 }
    query = { fetchMore: jest.fn(() => new Promise(() => {})) }
    fetchMorePage(component, query, { variables: { offset: 6 }, $state, pageKey: 'Post' })
    const [{ updateQuery }] = query.fetchMore.mock.calls[0]
    component.listGeneration = 2
    const newList = { Post: [{ id: 'new' }] }

    expect(updateQuery(newList, { fetchMoreResult: { Post: [{ id: 'old' }] } })).toBe(newList)
    expect(component.hasMore).toBe(true)
    expect($state.complete).not.toHaveBeenCalled()
    expect($state.loaded).not.toHaveBeenCalled()
  })

  // vue-apollo's fetchMore marks the whole list as loading, also while its first page is long there.
  it('pages through the query of a running vue-apollo query', async () => {
    query = { fetchMore: jest.fn(), observer: { fetchMore: jest.fn().mockResolvedValue({}) } }
    await fetchMorePage(component, query, { variables: { offset: 6 }, $state, pageKey: 'Post' })

    expect(query.observer.fetchMore).toHaveBeenCalledTimes(1)
    expect(query.fetchMore).not.toHaveBeenCalled()
  })

  // Against apollo-client itself: the next page is asked for, the list's query is stopped while
  // the answer is on its way (vue-apollo does that when the page is left), then the answer comes.
  describe('when the answer comes after its query was stopped', () => {
    const PAGE = gql`
      query ($offset: Int) {
        Post(offset: $offset) {
          id
        }
      }
    `
    let answer
    let observable

    beforeEach(async () => {
      let pending = 0
      const link = new ApolloLink(
        (operation) =>
          new Observable((observer) => {
            const respond = () => {
              observer.next({
                data: { Post: [{ __typename: 'Post', id: `p${operation.variables.offset}` }] },
              })
              observer.complete()
            }
            // The first page comes at once, the next one when the test says so.
            if (pending++ === 0) respond()
            else answer = respond
          }),
      )
      const client = new ApolloClient({ link, cache: new InMemoryCache() })
      observable = client.watchQuery({ query: PAGE, variables: { offset: 0 } })
      await new Promise((resolve) => {
        const subscription = observable.subscribe(() => resolve())
        observable.stop = () => subscription.unsubscribe()
      })
      component = { hasMore: true, pageSize: 1 }
    })

    const nextPage = (page) =>
      fetchMorePage(page, observable, { variables: { offset: 1 }, $state, pageKey: 'Post' })

    it('makes apollo-client reject, unguarded', async () => {
      const unguarded = observable.fetchMore({
        variables: { offset: 1 },
        updateQuery: UpdateQuery(component, { $state, pageKey: 'Post' }),
      })
      observable.stop()
      answer()

      await expect(unguarded).rejects.toThrow("ObservableQuery with this id doesn't exist")
    })

    it('drops the answer once the page was left', async () => {
      const page = new Vue()
      const loading = nextPage(page)
      page.$destroy()
      observable.stop()
      answer()

      await expect(loading).resolves.toBeUndefined()
    })

    // The list is still there and waits for this page: it must hear that it failed, or its
    // spinner turns for good (#11418).
    it('tells the list it failed while the page is shown', async () => {
      jest.spyOn(console, 'warn').mockImplementation(() => {})
      const page = new Vue()
      page.offset = 1
      page.pageSize = 1
      const loading = nextPage(page)
      observable.stop()
      answer()

      await expect(loading).resolves.toBeUndefined()
      expect($state.error).toHaveBeenCalled()
      // eslint-disable-next-line no-console
      console.warn.mockRestore()
    })
  })

  // #11418: whatever happens, the infinite loader is told, so its spinner stops.
  describe('settles the list in every case', () => {
    let warn

    beforeEach(() => {
      component = { hasMore: true, pageSize: 6, offset: 12 }
      warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    })

    afterEach(() => warn.mockRestore())

    it.each([
      ['there is no query', undefined],
      ['the query is not running, and fetchMore answers nothing', { fetchMore: () => undefined }],
    ])('ends the list when %s', async (_case, missing) => {
      await fetchMorePage(component, missing, {
        variables: { offset: 12 },
        $state,
        pageKey: 'Post',
      })

      expect($state.complete).toHaveBeenCalled()
      expect(component.hasMore).toBe(false)
    })

    describe('when the page fails to load', () => {
      const failing = () => ({ fetchMore: jest.fn().mockRejectedValue(new Error('offline')) })

      it('offers to try again, for the same page', async () => {
        await fetchMorePage(component, failing(), {
          variables: { offset: 12 },
          $state,
          pageKey: 'Post',
        })

        expect($state.error).toHaveBeenCalledWith(new Error('offline'))
        expect($state.complete).not.toHaveBeenCalled()
        expect(component.hasMore).toBe(true)
        // The next try asks for offset 12 again, not for the page after it.
        expect(component.offset).toBe(6)
        expect(warn).toHaveBeenCalledWith('Loading the next page failed:', expect.any(Error))
      })

      it('goes back a page by the offset it is told, whatever the variables say', async () => {
        await fetchMorePage(component, failing(), {
          variables: { postsOffset: 11 },
          offset: 12,
          $state,
          pageKey: 'Post',
        })
        expect(component.offset).toBe(6)
      })

      it('leaves the offset of a list started anew meanwhile alone', async () => {
        component.offset = 0
        await fetchMorePage(component, failing(), {
          variables: { offset: 12 },
          $state,
          pageKey: 'Post',
        })

        expect(component.offset).toBe(0)
        expect($state.error).toHaveBeenCalled()
      })

      // vue-apollo's fetchMore marked the query as loading and took that back on success only:
      // after a failed page the retry took that for the first page of a list started anew, waited
      // for it (deferUntilFirstPage), and its spinner turned for good.
      it('lets the retry through, against vue-apollo', async () => {
        const localVue = Vue.extend()
        Vue.use(VueApollo)
        let requests = 0
        const link = new ApolloLink(
          (operation) =>
            new Observable((observer) => {
              if (requests++ === 0) {
                observer.next({ data: { Post: [{ __typename: 'Post', id: 'p0' }] } })
                observer.complete()
              } else observer.error(new Error('Failed to fetch'))
            }),
        )
        const apolloProvider = new VueApollo({
          defaultClient: new ApolloClient({ link, cache: new InMemoryCache() }),
        })
        const page = new localVue({
          apolloProvider,
          data: () => ({ Post: [], offset: 0, pageSize: 1, hasMore: true, listGeneration: 0 }),
          apollo: {
            Post: {
              query: gql`
                query ($offset: Int) {
                  Post(offset: $offset) {
                    id
                  }
                }
              `,
              variables: () => ({ offset: 0 }),
            },
          },
          render: (h) => h('div'),
        }).$mount()
        const query = page.$apollo.queries.Post
        await query.observer.result()
        expect(query.loading).toBe(false)

        page.offset = 1
        await fetchMorePage(page, query, { variables: { offset: 1 }, $state, pageKey: 'Post' })

        expect($state.error).toHaveBeenCalled()
        expect(query.loading).toBe(false)
        expect(deferUntilFirstPage(page, query, { retry: jest.fn() })).toBe(false)
        page.$destroy()
      })

      // Started anew and grown back to the same offset: another list all the same.
      it('neither rewinds nor troubles a list started anew at the same offset', async () => {
        component.listGeneration = 1
        let fail
        const pending = fetchMorePage(
          component,
          { fetchMore: () => new Promise((resolve, reject) => (fail = reject)) },
          { variables: { offset: 12 }, $state, pageKey: 'Post' },
        )
        component.listGeneration = 2
        fail(new Error('offline'))
        await pending

        expect(component.offset).toBe(12)
        expect($state.error).not.toHaveBeenCalled()
      })
    })
  })
})

describe('noteFirstPage', () => {
  beforeEach(() => {
    component = { hasMore: true, pageSize: 3 }
  })

  it('ends the list when the first page is shorter than a page', () => {
    noteFirstPage(component, { data: { Post: [{ id: 1 }] }, loading: false }, 'Post')
    expect(component.hasMore).toBe(false)
  })

  it('ends an empty list', () => {
    noteFirstPage(component, { data: { Post: [] }, loading: false }, 'Post')
    expect(component.hasMore).toBe(false)
  })

  it('keeps the list going after a full page', () => {
    noteFirstPage(component, { data: { Post: [{ id: 1 }, { id: 2 }, { id: 3 }] } }, 'Post')
    expect(component.hasMore).toBe(true)
  })

  it('does not go by an answer from the cache, which can be an older, shorter list', () => {
    noteFirstPage(component, { data: { Post: [{ id: 1 }] }, loading: true }, 'Post')
    expect(component.hasMore).toBe(true)
  })

  it('does not go by an answer without the list', () => {
    noteFirstPage(component, { data: undefined, loading: false }, 'Post')
    noteFirstPage(component, { data: {}, loading: false }, 'Post')
    expect(component.hasMore).toBe(true)
  })
})

// A list started anew: its new loader asks for the next page while the first is still on its way.
// Read then, the second page could arrive first, the first replace it, and its posts be skipped.
describe('deferUntilFirstPage', () => {
  let component, retry

  beforeEach(() => {
    component = { pageSize: 6, hasMore: true, listGeneration: 1 }
    retry = jest.fn()
  })

  it('lets the ask through while no first page is loading', () => {
    expect(deferUntilFirstPage(component, { loading: false }, { retry })).toBe(false)
    expect(deferUntilFirstPage(component, undefined, { retry })).toBe(false)
    expect(retry).not.toHaveBeenCalled()
  })

  it('holds the ask until the first page is there, then asks again', () => {
    expect(deferUntilFirstPage(component, { loading: true }, { retry })).toBe(true)

    noteFirstPage(component, { data: { Post: [] }, loading: true }, 'Post')
    expect(retry).not.toHaveBeenCalled()

    noteFirstPage(component, { data: { Post: Array(6).fill({}) }, loading: false }, 'Post')
    expect(retry).toHaveBeenCalledTimes(1)

    noteFirstPage(component, { data: { Post: Array(6).fill({}) }, loading: false }, 'Post')
    expect(retry).toHaveBeenCalledTimes(1)
  })

  // vue-apollo calls result() after a failed request too, without data: no first page.
  it('keeps holding the ask on an answer without the list', () => {
    deferUntilFirstPage(component, { loading: true }, { retry })

    noteFirstPage(component, { data: undefined, loading: false, networkStatus: 8 }, 'Post')

    expect(retry).not.toHaveBeenCalled()
  })

  it('drops the ask when the first page ends the list', () => {
    deferUntilFirstPage(component, { loading: true }, { retry })

    noteFirstPage(component, { data: { Post: [{}] }, loading: false }, 'Post')

    expect(component.hasMore).toBe(false)
    expect(retry).not.toHaveBeenCalled()
  })

  it('drops the ask of a list started anew meanwhile', () => {
    deferUntilFirstPage(component, { loading: true }, { retry })
    component.listGeneration = 2

    noteFirstPage(component, { data: { Post: Array(6).fill({}) }, loading: false }, 'Post')

    expect(retry).not.toHaveBeenCalled()
  })

  // A failed first page reaches result() only as an answer without data (vue-apollo, errorPolicy
  // 'none'): without being told, the held ask would wait for good, and its spinner turn (#11418).
  describe('when the first page fails', () => {
    const error = new Error('offline')
    let $state

    beforeEach(() => {
      $state = { error: jest.fn() }
    })

    it('tells the held ask, so its loader offers to try again', () => {
      deferUntilFirstPage(component, { loading: true }, { retry, $state })

      noteFirstPageFailed(component, error)

      expect($state.error).toHaveBeenCalledWith(error)
      expect(retry).not.toHaveBeenCalled()
    })

    it('leaves the ask of a list started anew meanwhile alone', () => {
      deferUntilFirstPage(component, { loading: true }, { retry, $state })
      component.listGeneration = 2

      noteFirstPageFailed(component, error)

      expect($state.error).not.toHaveBeenCalled()
    })

    it('is no failure for a list that never failed, without a generation', () => {
      delete component.listGeneration
      const query = { loading: false, observer: { options: {}, refetch: jest.fn() } }
      expect(deferUntilFirstPage(component, query, { retry, $state })).toBe(false)
      expect(query.observer.refetch).not.toHaveBeenCalled()
    })

    describe('the next ask', () => {
      let query

      beforeEach(() => {
        query = { loading: false, observer: { options: {}, refetch: jest.fn() } }
        query.observer.refetch.mockResolvedValue({ data: { Post: Array(6).fill({}) } })
        noteFirstPageFailed(component, error)
      })

      it('asks for the first page again, not for the page after it', async () => {
        expect(deferUntilFirstPage(component, query, { retry, $state, pageKey: 'Post' })).toBe(true)
        expect(query.observer.refetch).toHaveBeenCalledTimes(1)

        await flushPromises()
        expect(retry).toHaveBeenCalledTimes(1)
        // The first page is there: from now on the asks go on as usual.
        expect(deferUntilFirstPage(component, query, { retry, $state })).toBe(false)
      })

      it('hears of a failed try through the query, not through refetch', async () => {
        query.observer.refetch.mockRejectedValue(error)
        deferUntilFirstPage(component, query, { retry, $state })
        await Promise.resolve()

        noteFirstPageFailed(component, error)
        expect($state.error).toHaveBeenCalledWith(error)
      })

      it('goes on as usual for a list started anew', () => {
        component.listGeneration = 2
        expect(deferUntilFirstPage(component, query, { retry, $state })).toBe(false)
        expect(query.observer.refetch).not.toHaveBeenCalled()
      })
    })
  })
})

// The whole round against vue-apollo and apollo-client: the loader asks while the first page is
// loading, the first page fails, and a try again asks for it again before the page after it.
describe('refetchFirstPage', () => {
  let component, retry, answers, query

  const page = (length) => ({ data: { Post: Array(length).fill({}) } })
  const refetch = () => refetchFirstPage(component, query, 'Post')
  const ask = () => deferUntilFirstPage(component, { loading: false }, { retry, pageKey: 'Post' })

  beforeEach(() => {
    component = { pageSize: 6, hasMore: true, listGeneration: 1 }
    retry = jest.fn()
    answers = []
    const request = () => new Promise((resolve, reject) => answers.push({ resolve, reject }))
    query = {
      loading: false,
      observer: {
        options: { fetchPolicy: 'cache-and-network' },
        setOptions: jest.fn(({ fetchPolicy }) =>
          fetchPolicy === 'network-only' ? request() : Promise.resolve(),
        ),
        refetch: jest.fn(request),
      },
    }
  })

  // apollo-client 2 settles a refetch of a 'cache-and-network' query from the cache, at once.
  it('asks the network for the first page, and leaves the query its policy', () => {
    refetch()

    expect(query.observer.setOptions.mock.calls).toEqual([
      [{ fetchPolicy: 'network-only' }],
      [{ fetchPolicy: 'cache-and-network' }],
    ])
    expect(query.observer.refetch).not.toHaveBeenCalled()
  })

  it('refetches a query of any other policy', () => {
    query.observer.options.fetchPolicy = 'network-only'
    refetch()

    expect(query.observer.refetch).toHaveBeenCalledTimes(1)
    expect(query.observer.setOptions).not.toHaveBeenCalled()
  })

  it('holds the next ask until its own answer is there, not until any answer', async () => {
    refetch()
    expect(ask()).toBe(true)

    // A page of the old list arriving meanwhile: apollo-client answers "ready", with the old list.
    noteFirstPage(component, { ...page(6), loading: false }, 'Post')
    expect(retry).not.toHaveBeenCalled()

    answers[0].resolve(page(6))
    await flushPromises()
    expect(retry).toHaveBeenCalledTimes(1)
    expect(ask()).toBe(false)
  })

  it('ends the list when the first page is short', async () => {
    refetch()
    ask()

    answers[0].resolve(page(2))
    await flushPromises()

    expect(component.hasMore).toBe(false)
    expect(retry).not.toHaveBeenCalled()
  })

  // The failure reaches the query's error hook, and with it noteFirstPageFailed: the held ask
  // hears of it there (see "against vue-apollo" below), not here, and only once.
  it('stops waiting when the first page fails, and leaves telling the held ask to the query', async () => {
    const $state = { error: jest.fn() }
    const error = new Error('offline')
    refetch()
    deferUntilFirstPage(component, { loading: false }, { retry, $state, pageKey: 'Post' })

    answers[0].reject(error)
    await flushPromises()
    expect($state.error).not.toHaveBeenCalled()

    noteFirstPageFailed(component, error)
    expect($state.error).toHaveBeenCalledWith(error)
    expect(retry).not.toHaveBeenCalled()
  })

  it('waits for the answer of the last refetch only', async () => {
    refetch()
    refetch()
    ask()

    answers[0].resolve(page(2))
    await flushPromises()
    expect(component.hasMore).toBe(true)
    expect(ask()).toBe(true)

    answers[1].resolve(page(6))
    await flushPromises()
    expect(retry).toHaveBeenCalled()
  })

  // A filter changed meanwhile: the query restarted, and its first page is noted as it comes.
  it('has nothing to say about a list started anew meanwhile', async () => {
    refetch()
    component.listGeneration = 2
    expect(ask()).toBe(false)
    // The new list's ask, held while the restarted query loads its first page.
    expect(deferUntilFirstPage(component, { loading: true }, { retry, pageKey: 'Post' })).toBe(true)

    answers[0].resolve(page(2))
    await flushPromises()

    expect(component.hasMore).toBe(true)
    expect(retry).not.toHaveBeenCalled()
  })

  // Its list takes it from there: an answer the same as the cache had reaches no update().
  it('settles with the first page of the list that is shown', async () => {
    const refetching = refetch()
    answers[0].resolve(page(2))
    expect(await refetching).toHaveLength(2)
  })

  it('settles with nothing for a list left, overtaken or failed', async () => {
    const left = refetch()
    component.listGeneration = 2
    answers[0].resolve(page(2))
    expect(await left).toBeUndefined()

    const overtaken = refetch()
    const last = refetch()
    answers[1].resolve(page(2))
    expect(await overtaken).toBeUndefined()

    answers[2].reject(new Error('offline'))
    expect(await last).toBeUndefined()
  })

  // vue-apollo has no observer for a query not running (skipped, or its page left).
  it('has nothing to wait for without a running query', async () => {
    await refetchFirstPage(component, {}, 'Post')
    expect(ask()).toBe(false)
    await refetchFirstPage(component, undefined, 'Post')
    expect(ask()).toBe(false)
  })
})

describe('a list whose first page fails, against vue-apollo', () => {
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
  let page, offsets, consoleError

  beforeEach(async () => {
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => {})
    Vue.use(VueApollo)
    offsets = []
    const link = new ApolloLink(
      (operation) =>
        new Observable((observer) => {
          const { offset } = operation.variables
          offsets.push(offset)
          setTimeout(() => {
            // The first request fails, every later one is answered.
            if (offsets.length === 1) return observer.error(new Error('Failed to fetch'))
            observer.next({ data: { Post: [{ __typename: 'Post', id: `p${offset}` }] } })
            observer.complete()
          })
        }),
    )
    const apolloProvider = new VueApollo({
      defaultClient: new ApolloClient({ link, cache: new InMemoryCache() }),
    })
    page = new (Vue.extend())({
      apolloProvider,
      data: () => ({ Post: [], offset: 0, pageSize: 1, hasMore: true, listGeneration: 0 }),
      apollo: {
        Post: {
          query: gql`
            query ($offset: Int) {
              Post(offset: $offset) {
                id
              }
            }
          `,
          variables: () => ({ offset: 0 }),
          result(result) {
            noteFirstPage(this, result, 'Post')
          },
          error(error) {
            noteFirstPageFailed(this, error)
          },
          fetchPolicy: 'cache-and-network',
        },
      },
      render: (h) => h('div'),
    }).$mount()
  })

  afterEach(() => {
    page.$destroy()
    consoleError.mockRestore()
  })

  // What a page's showMoreContributions does.
  const showMore = ($state) => {
    const query = page.$apollo.queries.Post
    if (
      deferUntilFirstPage(page, query, { retry: () => showMore($state), $state, pageKey: 'Post' })
    )
      return
    page.offset += page.pageSize
    fetchMorePage(page, query, { variables: { offset: page.offset }, $state, pageKey: 'Post' })
  }
  const newState = () => ({ loaded: jest.fn(), complete: jest.fn(), error: jest.fn() })

  it('offers to try again, and then loads the first page before the next', async () => {
    const asked = newState()
    showMore(asked)
    await flush()
    await flush()
    expect(asked.error).toHaveBeenCalled()

    const retried = newState()
    showMore(retried)
    for (let i = 0; i < 5; i++) await flush()

    expect(offsets).toEqual([0, 0, 1])
    expect(page.Post.map(({ id }) => id)).toEqual(['p0', 'p1'])
    expect(retried.loaded).toHaveBeenCalled()
  })
})

// A list started anew while a page of the old one is on its way. vue-apollo's fetchMore marked the
// shared query as loading and, its page arrived, as done — while the new first page of a list
// refetched was still loading. The new loader's ask then went through, before that first page.
describe('a page of the old list arriving while the new first page loads, against vue-apollo', () => {
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
  let page, requests, consoleError

  beforeEach(async () => {
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => {})
    Vue.use(VueApollo)
    requests = []
    const link = new ApolloLink(
      (operation) =>
        new Observable((observer) => {
          const { offset, filter } = operation.variables
          // Each request is answered when the test says so.
          requests.push({
            offset,
            filter,
            answer: () => {
              observer.next({
                data: { Post: [{ __typename: 'Post', id: `${filter}${offset}` }] },
              })
              observer.complete()
            },
            fail: () => observer.error(new Error('offline')),
          })
        }),
    )
    const apolloProvider = new VueApollo({
      defaultClient: new ApolloClient({ link, cache: new InMemoryCache() }),
    })
    page = new (Vue.extend())({
      apolloProvider,
      data: () => ({
        Post: [],
        filter: 'a',
        offset: 0,
        pageSize: 1,
        hasMore: true,
        listGeneration: 0,
      }),
      apollo: {
        Post: {
          query: gql`
            query ($offset: Int, $filter: String) {
              Post(offset: $offset, filter: $filter) {
                id
              }
            }
          `,
          variables() {
            return { offset: 0, filter: this.filter }
          },
          result(result) {
            noteFirstPage(this, result, 'Post')
          },
          error(error) {
            noteFirstPageFailed(this, error)
          },
          fetchPolicy: 'cache-and-network',
        },
      },
      render: (h) => h('div'),
    }).$mount()
    await flush()
    requests[0].answer()
    await flush()
  })

  afterEach(() => {
    page.$destroy()
    consoleError.mockRestore()
  })

  const showMore = ($state) => {
    const query = page.$apollo.queries.Post
    if (
      deferUntilFirstPage(page, query, { retry: () => showMore($state), $state, pageKey: 'Post' })
    )
      return
    page.offset += page.pageSize
    fetchMorePage(page, query, {
      variables: { offset: page.offset, filter: page.filter },
      $state,
      pageKey: 'Post',
    })
  }
  const newState = () => ({ loaded: jest.fn(), complete: jest.fn(), error: jest.fn() })

  it('holds the ask of the new list until its first page is there', async () => {
    showMore(newState())
    await flush()
    const oldPage = requests[1]
    expect(oldPage).toMatchObject({ offset: 1, filter: 'a' })

    // The filter changes: the list starts anew, and its first page is asked for.
    page.listGeneration += 1
    page.offset = 0
    page.filter = 'b'
    await flush()
    expect(requests[2]).toMatchObject({ offset: 0, filter: 'b' })

    oldPage.answer()
    await flush()
    showMore(newState())
    await flush()
    expect(requests).toHaveLength(3)

    requests[2].answer()
    await flush()
    await flush()
    expect(requests[3]).toMatchObject({ offset: 1, filter: 'b' })
  })

  // The same list asked for again (refetchPostList, e.g. after pinning a post): the same query,
  // which the old page reaches. A filter changed restarts the query: there it never did.
  it('holds the ask of a list refetched until its first page is there', async () => {
    showMore(newState())
    await flush()
    const oldPage = requests[1]

    page.listGeneration += 1
    page.offset = 0
    refetchFirstPage(page, page.$apollo.queries.Post, 'Post')
    await flush()
    expect(requests[2]).toMatchObject({ offset: 0, filter: 'a' })

    oldPage.answer()
    await flush()
    showMore(newState())
    await flush()
    expect(requests).toHaveLength(3)

    requests[2].answer()
    await flush()
    await flush()
    expect(requests[3]).toMatchObject({ offset: 1, filter: 'a' })
  })
  it('tells the ask held for a refetched first page that it failed, and asks for it again', async () => {
    page.listGeneration += 1
    page.offset = 0
    refetchFirstPage(page, page.$apollo.queries.Post, 'Post')
    const $state = newState()
    showMore($state)
    await flush()
    expect(requests).toHaveLength(2)

    requests[1].fail()
    await flush()
    await flush()
    expect($state.error).toHaveBeenCalledTimes(1)
    expect(requests).toHaveLength(2)

    // Try again: the first page, not the one after it.
    showMore($state)
    await flush()
    expect(requests[2]).toMatchObject({ offset: 0, filter: 'a' })
    requests[2].answer()
    await flush()
    await flush()
    expect(requests[3]).toMatchObject({ offset: 1, filter: 'a' })
  })
})
