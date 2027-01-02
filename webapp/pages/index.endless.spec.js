// The feed against vue-apollo and a server with more than one page: left for a post, and come back to.
import { createLocalVue, shallowMount } from '@vue/test-utils'
import { ApolloClient } from 'apollo-client'
import { InMemoryCache } from 'apollo-cache-inmemory'
import { ApolloLink, Observable } from 'apollo-link'
import VueApollo from 'vue-apollo'
import Vuex from 'vuex'
import Feed from './index.vue'
import { REFRESH_FEED } from '~/constants/feed'
import returnToPost from '~/mixins/returnToPost'
import PostListMore from '~/components/PostList/PostListMore'

// Cut down to what the list needs: whole posts would need every field of the real query.
jest.mock('~/graphql/PostQuery.js', () => {
  const gql = jest.requireActual('graphql-tag')
  const query = gql`
    query Post($filter: _PostFilter, $first: Int, $offset: Int, $orderBy: [_PostOrdering]) {
      Post(filter: $filter, first: $first, offset: $offset, orderBy: $orderBy) {
        id
      }
    }
  `
  return { filterPosts: () => query }
})

const localVue = createLocalVue()
localVue.use(VueApollo)
localVue.use(Vuex)
localVue.directive('os-tooltip', () => {})

const slotOnly = {
  render(h) {
    return h('div', this.$slots.default)
  },
}

const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setTimeout(resolve, 0))
}
const range = (from, to) => [...Array(to - from).keys()].map((i) => `p${i + from}`)
const aPost = { name: 'post-id-slug', params: { id: 'p30' } }
const HEIGHT = 100

describe('the feed, left and come back to', () => {
  let wrapper, client, asked, server, answer, store, query, scrollY

  const shown = () => wrapper.vm.posts.map(({ id }) => id)
  const topOf = (id) => 20 + shown().indexOf(id) * HEIGHT - scrollY
  const grid = () => wrapper.find('[data-dock-anchor]')
  const laidOut = () => grid().vm.$emit('layout')
  const marked = () =>
    wrapper.findAll('.returned-to').wrappers.map((w) => w.attributes('data-post-id'))
  const more = async () => {
    const $state = { loaded: jest.fn(), complete: jest.fn(), error: jest.fn() }
    wrapper.findComponent(PostListMore).vm.$emit('infinite', $state)
    await settle()
  }

  const Wrapper = (component = Feed) =>
    shallowMount(component, {
      localVue,
      store,
      apolloProvider: new VueApollo({ defaultClient: client }),
      mocks: {
        $t: (key) => key,
        $route: { query },
        $policy: { get: () => false },
        $can: () => true,
      },
      stubs: {
        'client-only': slotOnly,
        'nuxt-link': true,
        MasonryGrid: slotOnly,
        MasonryGridItem: slotOnly,
      },
    })

  const leave = (to = aPost) => {
    const next = jest.fn()
    returnToPost.beforeRouteLeave.call(wrapper.vm, to, {}, next)
    expect(next).toHaveBeenCalledWith()
    wrapper.destroy()
    window.scrollTo.mockClear()
    asked = []
  }

  // A page opened by navigation: its root is mounted already, unlike that of a test's wrapper.
  const comeBack = async (params) => {
    const page = { $root: { _isMounted: true }, $route: { params } }
    const recallReturn = (key) => returnToPost.methods.recallReturn.call(page, key)
    wrapper = Wrapper({ ...Feed, methods: { ...Feed.methods, recallReturn } })
    await localVue.nextTick()
  }

  beforeEach(async () => {
    asked = []
    answer = null
    server = range(0, 50)
    query = {}
    scrollY = 0
    const link = new ApolloLink(
      ({ operationName, variables: { first, offset } }) =>
        new Observable((observer) => {
          if (operationName !== 'Post') {
            observer.next({ data: { Donations: null } })
            return observer.complete()
          }
          asked.push({ first, offset })
          const send = () => {
            const Post = server
              .slice(offset, offset + first)
              .map((id) => ({ __typename: 'Post', id }))
            observer.next({ data: { Post } })
            observer.complete()
          }
          if (answer) answer.then(send)
          else send()
        }),
    )
    client = new ApolloClient({ link, cache: new InMemoryCache() })
    store = new Vuex.Store({
      state: { filter: {} },
      mutations: {
        filter: (state, filter) => {
          state.filter = filter
        },
        'posts/RESET_CATEGORIES': jest.fn(),
        'posts/TOGGLE_CATEGORY': jest.fn(),
      },
      getters: {
        'posts/filter': (state) => state.filter,
        'posts/filteredPostTypes': () => [],
        'posts/orderBy': () => 'sortDate_desc',
        'auth/user': () => ({ id: 'u1' }),
        'categories/categories': () => [],
        'categories/isInitialized': () => true,
        'categories/categoriesActive': () => false,
      },
      actions: { 'categories/init': jest.fn() },
    })
    Object.defineProperty(window, 'pageYOffset', { configurable: true, get: () => scrollY })
    window.scrollTo = jest.fn((x, y) => {
      scrollY = y
    })
    // The posts lie below each other in a parent that starts 20px down the page.
    jest.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function () {
      const { postId } = this.dataset
      return postId ? shown().indexOf(postId) * HEIGHT : 20
    })
    jest.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function () {
      return this.dataset.postId ? this.parentElement : null
    })
    window.history.replaceState({ key: 'feed' }, '')
    wrapper = Wrapper()
    await settle()
    await more()
    await more()
    scrollY = 2900
  })

  afterEach(() => {
    wrapper.destroy()
    jest.restoreAllMocks()
  })

  it('has the post at the same height again, marked, in one request', async () => {
    expect(topOf('p30')).toBe(120)
    leave()
    scrollY = 0
    await comeBack()
    await settle()
    laidOut()
    await settle()
    expect(asked).toEqual([{ first: 48, offset: 0 }])
    expect(shown()).toEqual(range(0, 48))
    expect(topOf('p30')).toBe(120)
    expect(marked()).toEqual(['p30'])
  })

  it('shows what it had at once, and stays with the post when new ones come in above', async () => {
    leave()
    server = [...range(100, 103), ...server]
    let send
    answer = new Promise((resolve) => {
      send = resolve
    })
    await comeBack()
    await settle()
    laidOut()
    expect(shown()).toEqual(range(0, 36))
    expect(topOf('p30')).toBe(120)
    send()
    await settle()
    laidOut()
    expect(shown()).toHaveLength(48)
    expect(shown()[0]).toBe('p100')
    expect(topOf('p30')).toBe(120)
  })

  it('goes on from there page by page', async () => {
    leave()
    await comeBack()
    await settle()
    await more()
    expect(asked).toEqual([
      { first: 48, offset: 0 },
      { first: 12, offset: 48 },
    ])
    expect(shown()).toEqual(range(0, 50))
  })

  it('does not pull back a reader who went on', async () => {
    leave()
    await comeBack()
    await settle()
    laidOut()
    window.scrollTo.mockClear()
    window.dispatchEvent(new Event('wheel'))
    laidOut()
    expect(window.scrollTo).not.toHaveBeenCalled()
  })

  it('is where it was without the post, which is gone', async () => {
    leave()
    server = server.filter((id) => id !== 'p30')
    await comeBack()
    await settle()
    scrollY = 0
    laidOut()
    await settle()
    expect(scrollY).toBe(2900)
    expect(marked()).toEqual([])
  })

  it('left for another page, is at the first post on the screen, and marks none', async () => {
    scrollY = 2850
    leave({ name: 'settings', params: {} })
    server = ['new', ...server]
    await comeBack()
    await settle()
    laidOut()
    await settle()
    expect(topOf('p29')).toBe(70)
    expect(marked()).toEqual([])
  })

  it('left from within its last post, is at the same height of it', async () => {
    scrollY = 20 + 35 * HEIGHT + 30
    leave({ name: 'settings', params: {} })
    scrollY = 0
    await comeBack()
    await settle()
    laidOut()
    await settle()
    expect(topOf('p35')).toBe(-30)
    expect(marked()).toEqual([])
  })

  it('left from its top for another page, starts with what is new', async () => {
    scrollY = 0
    leave({ name: 'settings', params: {} })
    await comeBack()
    await settle()
    laidOut()
    expect(asked).toEqual([{ first: 12, offset: 0 }])
    expect(window.scrollTo).not.toHaveBeenCalled()
  })

  it('left while it has no posts, keeps nothing', async () => {
    wrapper.vm.resetPostList()
    await localVue.nextTick()
    leave({ name: 'settings', params: {} })
    expect(window.history.state).toEqual({ key: 'feed', listPosition: null })
  })

  it('starts anew when another filter was set meanwhile', async () => {
    leave()
    store.commit('filter', { postsInMyGroups: true })
    await comeBack()
    await settle()
    laidOut()
    expect(asked).toEqual([{ first: 12, offset: 0 }])
    expect(window.scrollTo).not.toHaveBeenCalled()
  })

  it('asks the server when the cache has nothing any more', async () => {
    leave()
    await client.cache.reset()
    await comeBack()
    await settle()
    laidOut()
    expect(shown()).toEqual(range(0, 48))
    expect(topOf('p30')).toBe(120)
  })

  it('keeps the category it has already', async () => {
    query = { categoryId: 'cat1' }
    leave()
    const commit = jest.spyOn(store, 'commit')
    await comeBack()
    expect(commit).not.toHaveBeenCalled()
  })

  describe('come back to', () => {
    beforeEach(async () => {
      leave()
      await comeBack()
      await settle()
      laidOut()
      await settle()
      asked = []
      window.scrollTo.mockClear()
    })

    it('can be left and come back to again, without growing each time', async () => {
      leave()
      await comeBack()
      await settle()
      expect(asked).toEqual([{ first: 48, offset: 0 }])
    })

    it('and left from its top, forgets where it was before', async () => {
      scrollY = 0
      leave({ name: 'settings', params: {} })
      await comeBack()
      await settle()
      expect(asked).toEqual([{ first: 12, offset: 0 }])
    })

    it('starts anew with another filter: a first page, no mark, no scrolling', async () => {
      store.commit('filter', { postsInMyGroups: true })
      await settle()
      laidOut()
      expect(asked).toEqual([{ first: 12, offset: 0 }])
      expect(shown()).toEqual(range(0, 12))
      expect(marked()).toEqual([])
      expect(window.scrollTo).not.toHaveBeenCalled()
    })

    it('keeps its length when it is read again (a post pinned)', async () => {
      await wrapper.vm.refetchPostList()
      expect(asked).toEqual([{ first: 48, offset: 0 }])
      expect(shown()).toEqual(range(0, 48))
    })
  })

  describe('opened by the logo', () => {
    const open = async (returnTo) => {
      window.history.pushState({ key: 'opened by the logo' }, '')
      await comeBack({ returnTo })
      await settle()
      laidOut()
      await settle()
    }

    it('from the post, is back at it', async () => {
      leave()
      await open('p30')
      expect(topOf('p30')).toBe(120)
      expect(marked()).toEqual(['p30'])
    })

    it('from another post, starts at its top', async () => {
      leave()
      await open('p31')
      expect(asked).toEqual([{ first: 12, offset: 0 }])
      expect(window.scrollTo).not.toHaveBeenCalled()
    })
  })

  it('reads what is new when the logo is clicked on it', async () => {
    server = ['new', ...server]
    asked = []
    wrapper.vm.$root.$emit(REFRESH_FEED)
    await settle()
    expect(asked).toEqual([{ first: 12, offset: 0 }])
    expect(shown()).toEqual(['new', ...range(0, 11)])
  })

  it('belongs to another entry of the history with another query', async () => {
    window.history.pushState({ key: 'hashtag' }, '')
    returnToPost.watch.$route.call(wrapper.vm)
    leave()
    expect(window.history.state).toMatchObject({ key: 'hashtag', listPosition: { post: 'p30' } })
  })
})
