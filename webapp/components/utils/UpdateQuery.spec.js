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

      // A failed page leaves vue-apollo's query marked as loading: its fetchMore takes that back on
      // success only. The retry then took that for the first page of a list started anew, waited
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
        expect(deferUntilFirstPage(page, query, jest.fn())).toBe(false)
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
    expect(deferUntilFirstPage(component, { loading: false }, retry)).toBe(false)
    expect(deferUntilFirstPage(component, undefined, retry)).toBe(false)
    expect(retry).not.toHaveBeenCalled()
  })

  it('holds the ask until the first page is there, then asks again', () => {
    expect(deferUntilFirstPage(component, { loading: true }, retry)).toBe(true)

    noteFirstPage(component, { data: { Post: [] }, loading: true }, 'Post')
    expect(retry).not.toHaveBeenCalled()

    noteFirstPage(component, { data: { Post: Array(6).fill({}) }, loading: false }, 'Post')
    expect(retry).toHaveBeenCalledTimes(1)

    noteFirstPage(component, { data: { Post: Array(6).fill({}) }, loading: false }, 'Post')
    expect(retry).toHaveBeenCalledTimes(1)
  })

  // vue-apollo calls result() after a failed request too, without data: no first page.
  it('keeps holding the ask on an answer without the list', () => {
    deferUntilFirstPage(component, { loading: true }, retry)

    noteFirstPage(component, { data: undefined, loading: false, networkStatus: 8 }, 'Post')

    expect(retry).not.toHaveBeenCalled()
  })

  it('drops the ask when the first page ends the list', () => {
    deferUntilFirstPage(component, { loading: true }, retry)

    noteFirstPage(component, { data: { Post: [{}] }, loading: false }, 'Post')

    expect(component.hasMore).toBe(false)
    expect(retry).not.toHaveBeenCalled()
  })

  it('drops the ask of a list started anew meanwhile', () => {
    deferUntilFirstPage(component, { loading: true }, retry)
    component.listGeneration = 2

    noteFirstPage(component, { data: { Post: Array(6).fill({}) }, loading: false }, 'Post')

    expect(retry).not.toHaveBeenCalled()
  })

  // A failed first page calls no result() (vue-apollo, errorPolicy 'none'): the held ask would
  // wait for good, and its spinner turn (#11418).
  describe('when the first page fails', () => {
    const error = new Error('offline')
    let $state

    beforeEach(() => {
      $state = { error: jest.fn() }
    })

    it('tells the held ask, so its loader offers to try again', () => {
      deferUntilFirstPage(component, { loading: true }, retry, $state)

      noteFirstPageFailed(component, error)

      expect($state.error).toHaveBeenCalledWith(error)
      expect(retry).not.toHaveBeenCalled()
    })

    it('leaves the ask of a list started anew meanwhile alone', () => {
      deferUntilFirstPage(component, { loading: true }, retry, $state)
      component.listGeneration = 2

      noteFirstPageFailed(component, error)

      expect($state.error).not.toHaveBeenCalled()
    })

    it('is no failure for a list that never failed, without a generation', () => {
      delete component.listGeneration
      const query = { loading: false, refetch: jest.fn() }
      expect(deferUntilFirstPage(component, query, retry, $state)).toBe(false)
      expect(query.refetch).not.toHaveBeenCalled()
    })

    describe('the next ask', () => {
      let query

      beforeEach(() => {
        query = { loading: false, refetch: jest.fn().mockResolvedValue({}) }
        noteFirstPageFailed(component, error)
      })

      it('asks for the first page again, not for the page after it', () => {
        expect(deferUntilFirstPage(component, query, retry, $state)).toBe(true)
        expect(query.refetch).toHaveBeenCalledTimes(1)

        noteFirstPage(component, { data: { Post: Array(6).fill({}) }, loading: false }, 'Post')
        expect(retry).toHaveBeenCalledTimes(1)
        // The first page is there: from now on the asks go on as usual.
        expect(deferUntilFirstPage(component, query, retry, $state)).toBe(false)
      })

      it('hears of a failed try through the query, not through refetch', async () => {
        query.refetch.mockRejectedValue(error)
        deferUntilFirstPage(component, query, retry, $state)
        await Promise.resolve()

        noteFirstPageFailed(component, error)
        expect($state.error).toHaveBeenCalledWith(error)
      })

      it('goes on as usual for a list started anew', () => {
        component.listGeneration = 2
        expect(deferUntilFirstPage(component, query, retry, $state)).toBe(false)
        expect(query.refetch).not.toHaveBeenCalled()
      })
    })
  })
})

// The whole round against vue-apollo and apollo-client: the loader asks while the first page is
// loading, the first page fails, and a try again asks for it again before the page after it.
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
    if (deferUntilFirstPage(page, query, () => showMore($state), $state)) return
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
