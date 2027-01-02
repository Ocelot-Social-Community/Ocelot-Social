// The endless lists of the search, against vue-apollo and a server with more than one page.
import { createLocalVue, shallowMount } from '@vue/test-utils'
import { ApolloClient } from 'apollo-client'
import { InMemoryCache } from 'apollo-cache-inmemory'
import { ApolloLink, Observable } from 'apollo-link'
import VueApollo from 'vue-apollo'
import Vuex from 'vuex'
import SearchResults from './SearchResults'
import PostListMore from '~/components/PostList/PostListMore'

// Cut down to what the lists need: whole posts would need every field of the real queries.
jest.mock('~/graphql/Search.js', () => {
  const gql = jest.requireActual('graphql-tag')
  return {
    searchPosts: gql`
      query ($query: String!, $firstPosts: Int, $postsOffset: Int) {
        searchPosts(query: $query, firstPosts: $firstPosts, postsOffset: $postsOffset) {
          postCount
          posts {
            id
          }
        }
      }
    `,
    searchUsers: gql`
      query ($query: String!, $firstUsers: Int, $usersOffset: Int) {
        searchUsers(query: $query, firstUsers: $firstUsers, usersOffset: $usersOffset) {
          userCount
          users {
            id
          }
        }
      }
    `,
    searchGroups: () => gql`
      query ($query: String!, $firstGroups: Int, $groupsOffset: Int) {
        searchGroups(query: $query, firstGroups: $firstGroups, groupsOffset: $groupsOffset) {
          groupCount
          groups {
            id
          }
        }
      }
    `,
    searchHashtags: gql`
      query ($query: String!, $firstHashtags: Int, $hashtagsOffset: Int) {
        searchHashtags(
          query: $query
          firstHashtags: $firstHashtags
          hashtagsOffset: $hashtagsOffset
        ) {
          hashtagCount
          hashtags {
            id
          }
        }
      }
    `,
  }
})

const localVue = createLocalVue()
localVue.use(Vuex)
localVue.use(VueApollo)

const KINDS = {
  searchPosts: ['posts', 'postCount', 'firstPosts', 'postsOffset', 'Post'],
  searchUsers: ['users', 'userCount', 'firstUsers', 'usersOffset', 'User'],
  searchGroups: ['groups', 'groupCount', 'firstGroups', 'groupsOffset', 'Group'],
  searchHashtags: ['hashtags', 'hashtagCount', 'firstHashtags', 'hashtagsOffset', 'Tag'],
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
const ids = (prefix, count) => Array.from({ length: count }, (_, i) => `${prefix}${i}`)

describe('SearchResults, endless', () => {
  let wrapper, server, asked, failNext, hold

  const answer = (operation) => {
    const field = operation.query.definitions[0].selectionSet.selections[0].name.value
    const [items, count, first, offset, typename] = KINDS[field]
    const { variables } = operation
    asked.push([field, variables.query, variables[offset]])
    const all = server[field]
    const page = all.slice(variables[offset], variables[offset] + variables[first])
    return {
      [field]: {
        __typename: `${typename}Results`,
        [count]: all.length,
        [items]: page.map((id) => ({ __typename: typename, id })),
      },
    }
  }

  beforeEach(async () => {
    asked = []
    failNext = false
    hold = null
    server = {
      searchPosts: ids('p', 5),
      searchUsers: ids('u', 3),
      searchGroups: [],
      searchHashtags: [],
    }
    const link = new ApolloLink(
      (operation) =>
        new Observable((observer) => {
          const data = answer(operation)
          const fail = failNext
          failNext = false
          const send = (error) => {
            if (fail || error) return observer.error(error || new Error('offline'))
            observer.next({ data })
            observer.complete()
          }
          if (hold) hold.push(send)
          else send()
        }),
    )
    wrapper = shallowMount(SearchResults, {
      localVue,
      store: new Vuex.Store({}),
      apolloProvider: new VueApollo({
        defaultClient: new ApolloClient({ link, cache: new InMemoryCache() }),
      }),
      propsData: { search: 'find', pageSize: 2 },
      mocks: {
        $t: (key) => key,
        $policy: { get: () => true },
        $i18n: { locale: () => 'en' },
      },
      stubs: { 'client-only': { render: (h) => h('div') }, MasonryGrid: true },
    })
    await settle()
    asked = []
  })

  afterEach(() => wrapper.destroy())

  const loaderState = () => ({ loaded: jest.fn(), complete: jest.fn(), error: jest.fn() })
  const more = async (tab = 'Post', $state = loaderState()) => {
    wrapper.vm.showMore(tab, $state)
    await settle()
    return $state
  }
  const shown = (items = 'posts') => wrapper.vm[items].map(({ id }) => id)

  it('starts with one page, and knows there is more', () => {
    expect(shown()).toEqual(['p0', 'p1'])
    expect(wrapper.vm.lists.Post.hasMore).toBe(true)
  })

  it('appends page after page, up to the end', async () => {
    await more()
    expect(shown()).toEqual(['p0', 'p1', 'p2', 'p3'])
    const $state = await more()
    expect(shown()).toEqual(ids('p', 5))
    expect($state.complete).toHaveBeenCalled()
    expect(wrapper.vm.lists.Post.hasMore).toBe(false)
    expect(wrapper.vm.postCount).toBe(5)
  })

  it('pages each tab on its own', async () => {
    await more('User')
    expect(shown('users')).toEqual(ids('u', 3))
    expect(wrapper.vm.lists.User.hasMore).toBe(false)
    expect(shown()).toEqual(['p0', 'p1'])
    expect(wrapper.vm.lists.Post.hasMore).toBe(true)
  })

  it.each([
    ['Group', 'searchGroups', 'group-teaser-stub'],
    ['Hashtag', 'searchHashtags', 'hc-hashtag-stub'],
  ])('pages the %s tab too', async (tab, field, teaser) => {
    server = { ...server, searchPosts: [], searchUsers: [], [field]: ids('x', 3) }
    await wrapper.setProps({ search: 'other' })
    await settle()
    expect(wrapper.vm.activeTab).toBe(tab)
    await more(tab)
    expect(wrapper.vm.activeResources.map(({ id }) => id)).toEqual(ids('x', 3))
    expect(wrapper.findAll(teaser)).toHaveLength(3)
  })

  it('offers a failed page again', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    failNext = true
    const $state = await more()
    expect($state.error).toHaveBeenCalled()
    expect(shown()).toEqual(['p0', 'p1'])
    await more()
    expect(shown()).toEqual(['p0', 'p1', 'p2', 'p3'])
    warn.mockRestore()
  })

  it('starts all lists anew for another search', async () => {
    await more()
    await wrapper.setProps({ search: '#other' })
    await settle()
    expect(shown()).toEqual(['p0', 'p1'])
    expect(wrapper.vm.lists.Post).toMatchObject({ offset: 0, hasMore: true })
    await more()
    expect(asked).toContainEqual(['searchPosts', 'other', 2])
  })

  it('keeps the results when only the symbol before the search changes', async () => {
    await more()
    await wrapper.setProps({ search: '#find' })
    await settle()
    expect(shown()).toEqual(['p0', 'p1', 'p2', 'p3'])
    expect(wrapper.vm.postCount).toBe(5)
    await more()
    expect(shown()).toEqual(ids('p', 5))
  })

  describe('left for another tab and back while a page is on its way', () => {
    beforeEach(() => (hold = []))

    it('asks for the page after it only once it is there', async () => {
      await more()
      const second = await more()
      expect(asked).toEqual([['searchPosts', 'find', 2]])
      hold.shift()()
      await settle()
      expect(asked).toEqual([
        ['searchPosts', 'find', 2],
        ['searchPosts', 'find', 4],
      ])
      hold.shift()()
      await settle()
      expect(shown()).toEqual(ids('p', 5))
      expect(second.complete).toHaveBeenCalled()
    })

    it('asks for no more when it was the last', async () => {
      await more('User')
      const second = await more('User')
      hold.shift()()
      await settle()
      expect(asked).toHaveLength(1)
      expect(second.complete).toHaveBeenCalled()
    })

    it('drops the waiting ask when another search starts', async () => {
      await more()
      const second = await more()
      await wrapper.setProps({ search: 'other' })
      hold.splice(0).forEach((send) => send())
      await settle()
      expect(asked).not.toContainEqual(['searchPosts', 'find', 4])
      expect(second.loaded).not.toHaveBeenCalled()
    })
  })

  describe('removePost', () => {
    it('keeps a deleted post away when the next page comes, and skips none', async () => {
      server.searchPosts.splice(0, 1)
      await wrapper.vm.removePost({ id: 'p0' })
      expect(shown()).toEqual(['p1'])
      await more()
      expect(shown()).toEqual(['p1', 'p2', 'p3'])
    })

    it('leaves the offset of another search alone', async () => {
      hold = []
      await more()
      wrapper.vm.removePost({ id: 'p0' })
      await wrapper.setProps({ search: 'other' })
      hold.splice(0).forEach((send) => send())
      await settle()
      expect(wrapper.vm.lists.Post.offset).toBe(0)
    })

    describe('while a page is on its way and another ask waits for it', () => {
      beforeEach(async () => {
        server.searchPosts = ids('p', 9)
        hold = []
        await more()
        await more()
        server.searchPosts.splice(0, 1)
        wrapper.vm.removePost({ id: 'p0' })
      })

      it('has the waiting ask start one earlier', async () => {
        hold.shift()()
        await settle()
        // What may have moved up before that page, and then the page after it.
        hold.shift()()
        await settle()
        expect(asked).toEqual([
          ['searchPosts', 'find', 2],
          ['searchPosts', 'find', 1],
          ['searchPosts', 'find', 3],
        ])
        hold.shift()()
        await settle()
        expect(shown()).toEqual(['p1', 'p2', 'p3', 'p4', 'p5'])
      })

      it('does so too when that page fails', async () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
        // Answered as failed: the request is asked for again, from one earlier.
        hold.shift()(new Error('offline'))
        await settle()
        expect(asked[1]).toEqual(['searchPosts', 'find', 1])
        hold.shift()()
        await settle()
        expect(shown()).toEqual(['p1', 'p2', 'p3'])
        warn.mockRestore()
      })
    })
  })

  describe('removePost, when the server read the page on its way after the deletion', () => {
    const asksAndRemoves = async (...removed) => {
      hold = []
      server.searchPosts = server.searchPosts.filter((id) => !removed.includes(id))
      const $state = await more()
      removed.forEach((id) => wrapper.vm.removePost({ id }))
      return $state
    }
    const arrives = async () => {
      hold.shift()()
      await settle()
    }

    it('reads the post that moved up before that page', async () => {
      server.searchPosts = ids('p', 9)
      await asksAndRemoves('p0')
      await arrives()
      expect(shown()).toEqual(['p1', 'p3', 'p4'])
      await arrives()
      expect(shown().sort()).toEqual(['p1', 'p2', 'p3', 'p4'])
      hold = null
      await more()
      await more()
      await more()
      expect(shown().sort()).toEqual(ids('p', 9).slice(1))
    })

    it('does so when that page was the last', async () => {
      const $state = await asksAndRemoves('p0', 'p1')
      await arrives()
      expect($state.complete).not.toHaveBeenCalled()
      await arrives()
      expect($state.complete).toHaveBeenCalled()
      expect(shown().sort()).toEqual(['p2', 'p3', 'p4'])
      expect(wrapper.vm.lists.Post.hasMore).toBe(false)
    })

    it('reads further back when another post is deleted meanwhile', async () => {
      server.searchPosts = ids('p', 9)
      await asksAndRemoves('p0')
      await arrives()
      server.searchPosts.splice(0, 1)
      wrapper.vm.removePost({ id: 'p1' })
      await arrives()
      await arrives()
      expect(asked.map(([, , offset]) => offset)).toEqual([2, 1, 0])
      hold = null
      await more()
      await more()
      await more()
      expect(shown().sort()).toEqual(ids('p', 9).slice(2))
    })

    it('never asks from before the start, however many are deleted', async () => {
      server.searchPosts = ids('p', 9)
      await asksAndRemoves('p0')
      await arrives()
      server.searchPosts = server.searchPosts.filter((id) => !['p1', 'p3'].includes(id))
      wrapper.vm.removePost({ id: 'p1' })
      wrapper.vm.removePost({ id: 'p3' })
      await arrives()
      await arrives()
      expect(asked.map(([, , offset]) => offset)).toEqual([2, 1, 0])
      hold = null
      await more()
      await more()
      await more()
      await more()
      expect(Math.min(...asked.map(([, , offset]) => offset))).toBe(0)
      expect(shown().sort()).toEqual(['p2', 'p4', 'p5', 'p6', 'p7', 'p8'])
    })

    it('leaves it to the next page when that fails', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
      server.searchPosts = ids('p', 9)
      await asksAndRemoves('p0')
      await arrives()
      hold.shift()(new Error('offline'))
      await settle()
      hold = null
      await more()
      expect(shown().sort()).toEqual(['p1', 'p2', 'p3', 'p4'])
      warn.mockRestore()
    })

    it('offers it again when that fails after the last page', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
      const $state = await asksAndRemoves('p0', 'p1')
      await arrives()
      const offline = new Error('offline')
      hold.shift()(offline)
      await settle()
      expect($state.error).toHaveBeenCalledWith(expect.objectContaining({ networkError: offline }))
      expect($state.complete).not.toHaveBeenCalled()
      expect(wrapper.vm.lists.Post.hasMore).toBe(true)
      hold = null
      await more()
      await more()
      expect(shown().sort()).toEqual(['p2', 'p3', 'p4'])
      expect(wrapper.vm.lists.Post.hasMore).toBe(false)
      warn.mockRestore()
    })

    it('reads nothing more for a search that is over', async () => {
      await asksAndRemoves('p0')
      await wrapper.setProps({ search: 'other' })
      await settle()
      asked = []
      hold.splice(0).forEach((send) => send())
      await settle()
      expect(asked).toEqual([])
      expect(wrapper.vm.lists.Post.offset).toBe(0)
    })
  })

  describe('refetchPostList', () => {
    it('reads the posts from their start again', async () => {
      await more()
      server.searchPosts.unshift('pinned')
      await wrapper.vm.refetchPostList()
      expect(shown()).toEqual(['pinned', 'p0'])
      await more()
      expect(shown()).toEqual(['pinned', 'p0', 'p1', 'p2'])
    })

    it('shows them when the answer is the same as before', async () => {
      await wrapper.vm.refetchPostList()
      expect(shown()).toEqual(['p0', 'p1'])
    })

    it('leaves the posts of a search started meanwhile alone', async () => {
      const refetching = wrapper.vm.refetchPostList()
      server.searchPosts = ['q0']
      await wrapper.setProps({ search: 'other' })
      await refetching
      await settle()
      expect(shown()).toEqual(['q0'])
    })

    it('tells the waiting loader when it failed', async () => {
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {})
      hold = []
      failNext = true
      const refetching = wrapper.vm.refetchPostList()
      const $state = await more()
      hold.shift()()
      await refetching
      await settle()
      expect($state.error).toHaveBeenCalled()
      consoleError.mockRestore()
    })
  })

  it('marks its lists when it is left, so a late page is dropped', () => {
    const { lists } = wrapper.vm
    wrapper.destroy()
    expect(Object.values(lists).every((list) => list._isDestroyed)).toBe(true)
  })

  it('has the loader ask for the active tab', async () => {
    wrapper.destroy()
    const showMore = jest.fn()
    wrapper = shallowMount(
      { ...SearchResults, methods: { ...SearchResults.methods, showMore }, apollo: {} },
      {
        localVue,
        store: new Vuex.Store({}),
        propsData: { search: 'find' },
        mocks: { $t: (key) => key, $policy: { get: () => true } },
        stubs: {
          'client-only': {
            render(h) {
              return h('div', this.$slots.default)
            },
          },
        },
      },
    )
    await wrapper.setData({ users: [{ id: 'u1' }], userCount: 1, activeTab: 'User' })
    wrapper.findComponent(PostListMore).vm.$emit('infinite', 'state')
    expect(showMore).toHaveBeenCalledWith('User', 'state')
  })
})
