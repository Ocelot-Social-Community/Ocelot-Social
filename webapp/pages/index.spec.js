import { shallowMount, mount } from '@vue/test-utils'
import PostIndex from './index.vue'
import Vuex from 'vuex'
import HashtagsFilter from '~/components/HashtagsFilter/HashtagsFilter'
import { filterPosts } from '~/graphql/PostQuery.js'

const localVue = global.localVue

const stubs = {
  'client-only': true,
  'router-link': true,
  'nuxt-link': true,
  'infinite-loading': true,
}

describe('PostIndex', () => {
  let wrapper
  let Wrapper
  let store
  let mocks
  let mutations

  beforeEach(() => {
    mutations = {
      'posts/TOGGLE_ORDER': jest.fn(),
      'posts/RESET_CATEGORIES': jest.fn(),
      'posts/TOGGLE_CATEGORY': jest.fn(),
    }
    store = new Vuex.Store({
      getters: {
        'posts/filter': () => ({}),
        'posts/filteredPostTypes': () => [],
        'posts/articleSetInPostTypeFilter': () => false,
        'posts/eventSetInPostTypeFilter': () => false,
        'posts/eventsEnded': () => '',
        'posts/orderBy': () => 'sortDate_desc',
        'auth/user': () => {
          return { id: 'u23' }
        },
        'categories/categories': () => ['cat1', 'cat2', 'cat3'],
      },
      mutations,
      actions: {
        'categories/init': jest.fn(),
      },
    })
    mocks = {
      $t: (key) => key,
      $filters: {
        truncate: (a) => a,
        removeLinks: jest.fn(),
      },
      $i18n: {
        locale: () => 'de',
      },
      // If you are mocking router, than don't use VueRouter with localVue: https://vue-test-utils.vuejs.org/guides/using-with-vue-router.html
      $router: {
        history: {
          push: jest.fn(),
        },
        push: jest.fn(),
        replace: jest.fn(),
      },
      $toast: {
        success: jest.fn(),
        error: jest.fn(),
      },
      $apollo: {
        mutate: jest.fn().mockResolvedValue(),
        queries: {
          Post: {
            refetch: jest.fn(),
            fetchMore: jest.fn().mockResolvedValue([
              {
                id: 'p23',
                name: 'It is a post',
                author: {
                  id: 'u1',
                },
              },
            ]),
          },
        },
      },
      $route: {
        query: {},
      },
    }
  })

  describe('shallowMount', () => {
    Wrapper = () => {
      return shallowMount(PostIndex, {
        store,
        mocks,
        localVue,
      })
    }

    beforeEach(() => {
      wrapper = Wrapper()
    })

    it('clears the search when the filter menu emits clearSearch', () => {
      mocks.$route.query.hashtag = '#samplehashtag'
      wrapper = Wrapper()
      wrapper.findComponent(HashtagsFilter).vm.$emit('clearSearch')
      expect(wrapper.vm.hashtag).toBeNull()
    })

    describe('category filter', () => {
      beforeEach(() => {
        mocks.$route.query = {
          categoryId: 'cat3',
        }
        wrapper = Wrapper()
      })

      it('resets the category filter', () => {
        expect(mutations['posts/RESET_CATEGORIES']).toHaveBeenCalled()
      })

      it('sets the category', () => {
        expect(mutations['posts/TOGGLE_CATEGORY']).toHaveBeenCalledWith({}, 'cat3')
      })
    })
  })

  describe('mount', () => {
    Wrapper = () => {
      return mount(PostIndex, {
        store,
        mocks,
        localVue,
        stubs,
      })
    }

    beforeEach(() => {
      wrapper = Wrapper()
    })

    // A list started anew (a filter changed, say) gets a loader of its own: the old one may
    // still show that loading its next page failed.
    it('starts a new list with a new loader', async () => {
      wrapper = mount(PostIndex, {
        store,
        mocks,
        localVue,
        stubs: {
          ...stubs,
          'client-only': { template: '<div><slot /></div>' },
          'post-list-more': { name: 'PostListMore', template: '<div class="loader" />' },
        },
      })
      const loader = () => wrapper.findComponent({ name: 'PostListMore' }).vm
      const before = loader()

      wrapper.vm.resetPostList()
      await wrapper.vm.$nextTick()

      expect(wrapper.vm.listGeneration).toBe(1)
      expect(loader()).not.toBe(before)
    })

    // The new loader of a list started anew asks at once; the next page waits for the first.
    it('asks for the next page only once the first page of the list is there', () => {
      const fetchMore = jest.fn().mockResolvedValue()
      const ctx = {
        offset: 0,
        pageSize: 12,
        listGeneration: 1,
        hasMore: true,
        finalFilters: {},
        orderBy: 'createdAt_desc',
        $apollo: { queries: { Post: { loading: true, fetchMore } } },
      }
      ctx.showMoreContributions = (state) =>
        PostIndex.methods.showMoreContributions.call(ctx, state)

      ctx.showMoreContributions({ loaded: jest.fn(), complete: jest.fn(), error: jest.fn() })
      expect(fetchMore).not.toHaveBeenCalled()
      expect(ctx.offset).toBe(0)

      ctx.$apollo.queries.Post.loading = false
      PostIndex.apollo.Post.result.call(ctx, {
        data: { Post: Array(12).fill({ id: 'p' }) },
        loading: false,
      })

      expect(fetchMore).toHaveBeenCalledWith(
        expect.objectContaining({ variables: expect.objectContaining({ offset: 12 }) }),
      )
    })

    // A post pinned, …: the list starts anew and waits for its first page. vue-apollo has it in
    // the cache and says it is not loading, so the list showed "no posts" meanwhile.
    it('shows a spinner, not "no posts", while its first page is refetched', async () => {
      let answer
      mocks.$apollo.queries.Post.observer = {
        options: { fetchPolicy: 'cache-and-network' },
        setOptions: ({ fetchPolicy }) =>
          fetchPolicy === 'network-only'
            ? new Promise((resolve) => (answer = resolve))
            : Promise.resolve(),
      }
      wrapper = mount(PostIndex, {
        store,
        mocks,
        localVue,
        stubs: { ...stubs, 'post-teaser': true },
      })
      await wrapper.setData({ posts: [{ id: 'p1' }] })

      const refetching = wrapper.vm.refetchPostList()
      await wrapper.vm.$nextTick()
      expect(wrapper.find('.os-spinner').exists()).toBe(true)
      expect(wrapper.text()).not.toContain('index.no-results')

      // The same as the cache had: no update() takes it, the list does.
      answer({ data: { Post: [{ id: 'p1' }] } })
      await refetching
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.posts).toEqual([{ id: 'p1' }])
      expect(wrapper.find('.os-spinner').exists()).toBe(false)
    })

    // Another filter while the refetch is on its way: the new list is not held behind its
    // spinner, nor given the old list's page when that comes late.
    it('leaves a list started anew meanwhile to its own answer', async () => {
      let answer
      mocks.$apollo.queries.Post.observer = {
        options: { fetchPolicy: 'cache-and-network' },
        setOptions: ({ fetchPolicy }) =>
          fetchPolicy === 'network-only'
            ? new Promise((resolve) => (answer = resolve))
            : Promise.resolve(),
      }
      wrapper = mount(PostIndex, {
        store,
        mocks,
        localVue,
        stubs: { ...stubs, 'post-teaser': true },
      })
      await wrapper.setData({ posts: [{ id: 'p1' }] })

      const refetching = wrapper.vm.refetchPostList()
      await wrapper.vm.$nextTick()
      // The list's spinner, beside the one of the loader for further pages.
      const spinners = wrapper.findAll('.os-spinner').length
      wrapper.vm.resetPostList()
      await wrapper.vm.$nextTick()
      expect(wrapper.findAll('.os-spinner')).toHaveLength(spinners - 1)

      answer({ data: { Post: [{ id: 'old' }] } })
      await refetching
      expect(wrapper.vm.posts).toEqual([])
    })

    describe('donation-info', () => {
      it('hides donation-info on default', () => {
        wrapper = Wrapper()
        expect(wrapper.find('.top-info-bar').exists()).toBe(false)
      })

      it('shows donation-info if "showDonations"', async () => {
        wrapper = Wrapper()
        await wrapper.setData({ showDonations: true })
        expect(wrapper.find('.top-info-bar').exists()).toBe(true)
      })
    })
  })

  describe('Post apollo query (filterPosts wiring)', () => {
    const { apollo } = PostIndex

    it('wires the Post query to the filterPosts builder', () => {
      expect(apollo.Post.query()).toBe(filterPosts())
    })

    it('derives variables from the final filters, page size and ordering (pinned first)', () => {
      const ctx = { finalFilters: { categoryId: 'cat1' }, pageSize: 12, orderBy: 'sortDate_desc' }
      expect(apollo.Post.variables.call(ctx)).toEqual({
        filter: { categoryId: 'cat1' },
        first: 12,
        orderBy: ['pinned_asc', 'sortDate_desc'],
        offset: 0,
      })
    })

    it('update() stores the returned posts', () => {
      const ctx = { posts: [] }
      apollo.Post.update.call(ctx, { Post: [{ id: 'p1' }] })
      expect(ctx.posts).toEqual([{ id: 'p1' }])
    })

    // The template reads `posts.length` unguarded, so update() must always
    // leave an array behind even when Apollo yields a null/partial response.
    it.each([
      ['null', { Post: null }],
      ['undefined', { Post: undefined }],
      ['an empty response', {}],
    ])('update() falls back to an empty array when Post is %s', (_label, data) => {
      const ctx = { posts: [{ id: 'stale' }] }
      apollo.Post.update.call(ctx, data)
      expect(ctx.posts).toEqual([])
    })
  })

  describe('finalFilters computed (feeds the Post query variables)', () => {
    const { finalFilters } = PostIndex.computed

    it('passes the store filter through unchanged when no hashtag is active', () => {
      const ctx = { postsFilter: { categories_some: { id: 'cat1' } }, hashtag: null }
      expect(finalFilters.call(ctx)).toEqual({ categories_some: { id: 'cat1' } })
    })

    it('merges a tags_some filter for the active hashtag', () => {
      const ctx = { postsFilter: { categories_some: { id: 'cat1' } }, hashtag: 'h1' }
      expect(finalFilters.call(ctx)).toEqual({
        categories_some: { id: 'cat1' },
        tags_some: { id: 'h1' },
      })
    })
  })
})

// #11418: the first page ends a list shorter than a page, so its infinite loader goes away instead
// of waiting for a second page.
describe('the posts query', () => {
  it('ends the list after a first page shorter than a page', () => {
    const ctx = { hasMore: true, pageSize: 6 }
    PostIndex.apollo.Post.result.call(ctx, { data: { Post: [] }, loading: false })
    expect(ctx.hasMore).toBe(false)
  })

  // The loader asked while the first page was loading, and waits for it: a failed first page
  // calls no update(), so without this its spinner turned for good.
  it('tells the loader waiting for the first page that it failed', () => {
    const ctx = { hasMore: true, pageSize: 6, listGeneration: 1, posts: null }
    const $state = { error: jest.fn() }
    ctx._afterFirstPage = { generation: 1, retry: jest.fn(), $state }
    const error = new Error('Failed to fetch')
    PostIndex.apollo.Post.error.call(ctx, error)
    expect($state.error).toHaveBeenCalledWith(error)
  })
})
