import { mount } from '@vue/test-utils'
import Vuex from 'vuex'
import Vue from 'vue'
import PostSlug from './index.vue'
import CommentForm from '~/components/CommentForm/CommentForm'
import CommentList from '~/components/CommentList/CommentList'
import { registerReloadBlocker } from '~/utils/reloadGuard'
import HcHashtag from '~/components/Hashtag/Hashtag'
import VueMeta from 'vue-meta'

const localVue = global.localVue
localVue.directive('scrollTo', jest.fn())
localVue.use(VueMeta, { keyName: 'head' })

describe('PostSlug', () => {
  let wrapper, Wrapper, backendData, mocks, stubs

  beforeEach(() => {
    const author = { id: '1stUser', slug: '1st-user' }
    backendData = {
      post: {
        id: '1',
        author,
        postType: ['Article'],
        shoutedCount: 0,
        shoutedByCurrentUser: false,
        commentsCount: 0,
        clickedCount: 0,
        viewedTeaserCount: 0,
        observingUsersCount: 0,
        isObservedByMe: false,
        comments: [
          {
            id: 'comment134',
            contentExcerpt: 'this is a comment',
            content: 'this is a comment',
            author,
          },
        ],
      },
      ready: true,
    }
  })

  describe('mount', () => {
    Wrapper = async (opts = {}) => {
      jest.useFakeTimers()
      const store = new Vuex.Store({
        getters: {
          'auth/user': () => {
            return { id: '1stUser' }
          },
          'auth/isModerator': () => false,
          'auth/isAdmin': () => false,
        },
        actions: {
          'categories/init': jest.fn(),
          'pinnedPosts/fetch': jest.fn(),
        },
      })
      const propsData = {}
      mocks = {
        $t: jest.fn((t) => t),
        // Non-moderator viewer (children now gate via $can, not auth/isModerator).
        // A normal member holds the baseline, including comment.create.
        $can: (permission) =>
          [
            'post.create',
            'comment.create',
            'group.create_public',
            'group.create_closed',
            'group.create_hidden',
            'user.invite',
          ].includes(permission),
        $filters: {
          truncate: (a) => a,
          removeHtml: (a) => a,
        },
        $route: {
          hash: '',
          params: {
            slug: 'slug',
            id: 'id',
          },
        },
        // If you are mocking the router, then don't use VueRouter with localVue: https://vue-test-utils.vuejs.org/guides/using-with-vue-router.html
        $router: {
          push: jest.fn(),
        },
        $toast: {
          success: jest.fn(),
          error: jest.fn(),
        },
        $apollo: {
          mutate: jest.fn().mockResolvedValue(),
          query: jest.fn().mockResolvedValue({ data: { PostEmotionsCountByEmotion: {} } }),
        },
        $scrollTo: jest.fn(),
      }
      stubs = {
        'client-only': true,
        'nuxt-link': true,
        'router-link': true,
        Editor: { render: () => {}, methods: { insertReply: jest.fn(() => null) } },
        ContentViewer: true,
        ...opts.stubs,
      }
      const defaults = {
        store,
        mocks,
        localVue,
        propsData,
        stubs,
      }
      const wrapper = mount(PostSlug, {
        ...defaults,
        ...opts,
        stubs,
      })
      wrapper.setData(backendData)
      await Vue.nextTick()
      return wrapper
    }

    it('has correct <head> content', async () => {
      wrapper = await Wrapper()
      expect(wrapper.vm.$metaInfo.title).toBe('loading')
    })

    describe('given author is `null`', () => {
      it('does not crash', async () => {
        backendData = {
          post: {
            id: '1',
            author: null,
            postType: ['Article'],
            shoutedCount: 0,
            shoutedByCurrentUser: false,
            commentsCount: 0,
            clickedCount: 0,
            viewedTeaserCount: 0,
            observingUsersCount: 0,
            isObservedByMe: false,
            comments: [],
          },
          ready: true,
        }
        wrapper = await Wrapper()
        expect(wrapper.find('.info.anonymous').exists()).toBe(true)
      })
    })

    describe('test Post callbacks', () => {
      describe('deletion of Post from Page by invoking "deletePostCallback()"', () => {
        beforeEach(async () => {
          wrapper = await Wrapper()
          await wrapper.vm.deletePostCallback()
        })

        describe('after timeout', () => {
          beforeEach(jest.runAllTimers)

          it('does call mutation', () => {
            expect(mocks.$apollo.mutate).toHaveBeenCalledTimes(1)
          })

          it('mutation is successful', () => {
            expect(mocks.$toast.success).toHaveBeenCalledTimes(1)
          })

          it('does go to index (main) page', () => {
            expect(mocks.$router.push).toHaveBeenCalledWith('/')
          })
        })
      })
    })

    describe('reply method called when emitted reply received', () => {
      it('CommentList', async () => {
        wrapper = await Wrapper()
        wrapper.findComponent(CommentList).vm.$emit('reply', {
          id: 'commentAuthorId',
          slug: 'ogerly',
        })
        expect(stubs.Editor.methods.insertReply).toHaveBeenCalledWith({
          id: 'commentAuthorId',
          slug: 'ogerly',
        })
      })
    })

    describe('tags shown in tag cloud', () => {
      beforeEach(async () => {
        // Create backendData with tags, not alphabetically sorted.
        backendData.post.tags = [
          { id: 'c' },
          { id: 'qw' },
          { id: 'BQ' },
          { id: '42' },
          { id: 'Bw' },
          { id: 'a' },
        ]

        wrapper = await Wrapper()
      })

      it('are present', async () => {
        // Get length from backendData and compare against number of tags present in component.
        expect(wrapper.findAllComponents(HcHashtag).length).toBe(backendData.post.tags.length)
      })

      it('are alphabetically ordered', async () => {
        // Get all HcHastag components
        const wrappers = wrapper.findAllComponents(HcHashtag).wrappers
        // Exctract ID properties (tag names) from component.
        const ids = []
        wrappers.forEach((x) => {
          ids.push({
            id: x.props().id,
          })
        })
        // Compare extracted IDs with solution.
        const idsAlphabetically = [
          { id: '42' },
          { id: 'a' },
          { id: 'BQ' },
          { id: 'Bw' },
          { id: 'c' },
          { id: 'qw' },
        ]
        expect(ids).toStrictEqual(idsAlphabetically)
      })
    })

    describe('auto-mark unread notifications', () => {
      let observe, unobserve, disconnect
      const makeIOStub = () => {
        observe = jest.fn()
        unobserve = jest.fn()
        disconnect = jest.fn()
        return jest.fn().mockImplementation((callback) => {
          makeIOStub.lastCallback = callback
          return { observe, unobserve, disconnect }
        })
      }

      let originalIO
      beforeEach(() => {
        originalIO = global.IntersectionObserver
        global.IntersectionObserver = makeIOStub()
      })
      afterEach(() => {
        global.IntersectionObserver = originalIO
      })

      it('fires markAsRead for the post when it has an unread post-level notification', async () => {
        wrapper = await Wrapper()
        await wrapper.vm.handleUnreadNotifications({
          id: 'post-42',
          unreadNotificationByCurrentUser: { id: 'mentioned_in_post/post-42/u1' },
          unreadCommentNotificationsByCurrentUser: [],
        })
        expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
          expect.objectContaining({ variables: { id: 'post-42' } }),
        )
      })

      it('does nothing when there are no unread notifications', async () => {
        wrapper = await Wrapper()
        mocks.$apollo.mutate.mockClear()
        await wrapper.vm.handleUnreadNotifications({
          id: 'post-42',
          unreadNotificationByCurrentUser: null,
          unreadCommentNotificationsByCurrentUser: [],
        })
        expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
      })

      it('is idempotent across multiple Apollo update() calls for the same post', async () => {
        wrapper = await Wrapper()
        const post = {
          id: 'post-42',
          unreadNotificationByCurrentUser: { id: 'mentioned_in_post/post-42/u1' },
          unreadCommentNotificationsByCurrentUser: [],
        }
        await wrapper.vm.handleUnreadNotifications(post)
        mocks.$apollo.mutate.mockClear()
        await wrapper.vm.handleUnreadNotifications(post)
        expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
      })

      it('still processes unread data when a prior cache-only update had none', async () => {
        // Simulates Apollo `cache-and-network`: first update from cache is missing
        // the unread fields; the subsequent network response carries them and MUST
        // still trigger markAsRead.
        wrapper = await Wrapper()
        await wrapper.vm.handleUnreadNotifications({
          id: 'post-42',
          unreadNotificationByCurrentUser: null,
          unreadCommentNotificationsByCurrentUser: [],
        })
        mocks.$apollo.mutate.mockClear()
        await wrapper.vm.handleUnreadNotifications({
          id: 'post-42',
          unreadNotificationByCurrentUser: { id: 'mentioned_in_post/post-42/u1' },
          unreadCommentNotificationsByCurrentUser: [],
        })
        expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
          expect.objectContaining({ variables: { id: 'post-42' } }),
        )
      })

      it('merges new unread comment ids across successive updates', async () => {
        wrapper = await Wrapper()
        const c1 = document.createElement('div')
        c1.id = 'commentId-c1'
        const c2 = document.createElement('div')
        c2.id = 'commentId-c2'
        document.body.appendChild(c1)
        document.body.appendChild(c2)

        await wrapper.vm.handleUnreadNotifications({
          id: 'post-42',
          unreadNotificationByCurrentUser: null,
          unreadCommentNotificationsByCurrentUser: [
            { id: 'n1', from: { __typename: 'Comment', id: 'c1' } },
          ],
        })
        await Vue.nextTick()
        expect(observe).toHaveBeenCalledWith(c1)
        observe.mockClear()

        // Second update (e.g. network after cache, or subscription) surfaces c2
        await wrapper.vm.handleUnreadNotifications({
          id: 'post-42',
          unreadNotificationByCurrentUser: null,
          unreadCommentNotificationsByCurrentUser: [
            { id: 'n1', from: { __typename: 'Comment', id: 'c1' } },
            { id: 'n2', from: { __typename: 'Comment', id: 'c2' } },
          ],
        })
        await Vue.nextTick()
        expect(observe).toHaveBeenCalledTimes(1)
        expect(observe).toHaveBeenCalledWith(c2)

        document.body.removeChild(c1)
        document.body.removeChild(c2)
      })

      it('observes elements that render after the unread data arrived', async () => {
        // Regression: if the comment DOM is not yet rendered when
        // handleUnreadNotifications runs, the id must still get observed on a
        // later sweep (e.g. when the same ids reappear in a follow-up update).
        wrapper = await Wrapper()
        await wrapper.vm.handleUnreadNotifications({
          id: 'post-42',
          unreadNotificationByCurrentUser: null,
          unreadCommentNotificationsByCurrentUser: [
            { id: 'n1', from: { __typename: 'Comment', id: 'c1' } },
          ],
        })
        await Vue.nextTick()
        // First sweep: no DOM element yet → observe not called
        expect(observe).not.toHaveBeenCalled()

        // DOM element appears later (child component finishes rendering, network
        // response lands, etc.)
        const el = document.createElement('div')
        el.id = 'commentId-c1'
        document.body.appendChild(el)

        // Subsequent update with the same ids — must trigger a fresh DOM sweep
        // that picks up the now-rendered element.
        await wrapper.vm.handleUnreadNotifications({
          id: 'post-42',
          unreadNotificationByCurrentUser: null,
          unreadCommentNotificationsByCurrentUser: [
            { id: 'n1', from: { __typename: 'Comment', id: 'c1' } },
          ],
        })
        await Vue.nextTick()
        expect(observe).toHaveBeenCalledWith(el)
        document.body.removeChild(el)
      })

      it('sets up an IntersectionObserver when there are unread comment notifications', async () => {
        wrapper = await Wrapper()
        // Render a DOM element matching one of the unread comment ids
        const el = document.createElement('div')
        el.id = 'commentId-c1'
        document.body.appendChild(el)
        await wrapper.vm.handleUnreadNotifications({
          id: 'post-42',
          unreadNotificationByCurrentUser: null,
          unreadCommentNotificationsByCurrentUser: [
            {
              id: 'mentioned_in_comment/c1/u1',
              from: { __typename: 'Comment', id: 'c1' },
            },
          ],
        })
        await Vue.nextTick()
        expect(observe).toHaveBeenCalledWith(el)
        document.body.removeChild(el)
      })

      it('fires markAsRead(commentId) when a comment enters the viewport', async () => {
        wrapper = await Wrapper()
        const el = document.createElement('div')
        el.id = 'commentId-c1'
        document.body.appendChild(el)
        await wrapper.vm.handleUnreadNotifications({
          id: 'post-42',
          unreadNotificationByCurrentUser: null,
          unreadCommentNotificationsByCurrentUser: [
            {
              id: 'mentioned_in_comment/c1/u1',
              from: { __typename: 'Comment', id: 'c1' },
            },
          ],
        })
        await Vue.nextTick()
        mocks.$apollo.mutate.mockClear()
        // Simulate the comment entering the viewport
        makeIOStub.lastCallback([{ isIntersecting: true, target: el }])
        expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
          expect.objectContaining({ variables: { id: 'c1' } }),
        )
        expect(unobserve).toHaveBeenCalledWith(el)
        document.body.removeChild(el)
      })

      it('silently swallows markNotificationAsRead errors (best-effort)', async () => {
        wrapper = await Wrapper()
        mocks.$apollo.mutate = jest.fn().mockRejectedValueOnce({ message: 'nope' })
        await wrapper.vm.markNotificationAsRead('whatever')
        expect(mocks.$toast.error).not.toHaveBeenCalled()
      })

      it('observes nothing when IntersectionObserver is not supported', async () => {
        const saved = global.IntersectionObserver
        delete global.IntersectionObserver
        wrapper = await Wrapper()
        wrapper.vm._unreadCommentIds = new Set(['c1'])
        wrapper.vm.setupUnreadCommentObserver()
        expect(wrapper.vm._unreadCommentObserver).toBeNull()
        global.IntersectionObserver = saved
      })

      it('reuses an existing observer instead of creating a new one', async () => {
        wrapper = await Wrapper()
        const existingObserver = { observe: jest.fn() }
        wrapper.vm._unreadCommentObserver = existingObserver
        wrapper.vm._unreadCommentIds = new Set(['c1'])
        const el = document.createElement('div')
        el.id = 'commentId-c1'
        document.body.appendChild(el)

        wrapper.vm.setupUnreadCommentObserver()

        // Same observer instance, observe called on THAT mock (not a freshly-created one)
        expect(wrapper.vm._unreadCommentObserver).toBe(existingObserver)
        expect(existingObserver.observe).toHaveBeenCalledWith(el)
        document.body.removeChild(el)
      })

      it('ignores entries whose element was not registered as unread', async () => {
        wrapper = await Wrapper()
        const el = document.createElement('div')
        el.id = 'commentId-c1'
        document.body.appendChild(el)
        await wrapper.vm.handleUnreadNotifications({
          id: 'post-42',
          unreadNotificationByCurrentUser: null,
          unreadCommentNotificationsByCurrentUser: [
            { id: 'n1', from: { __typename: 'Comment', id: 'c1' } },
          ],
        })
        await Vue.nextTick()
        mocks.$apollo.mutate.mockClear()
        // An unrelated element (no dataset.unreadCommentId) should be ignored
        const stranger = document.createElement('div')
        makeIOStub.lastCallback([{ isIntersecting: true, target: stranger }])
        expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
        // Non-intersecting entries also skipped
        makeIOStub.lastCallback([{ isIntersecting: false, target: el }])
        expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
        document.body.removeChild(el)
      })

      it('tolerates missing DOM elements during observer setup', async () => {
        wrapper = await Wrapper()
        // No #commentId-cX in the DOM — setupUnreadCommentObserver should not throw
        await wrapper.vm.handleUnreadNotifications({
          id: 'post-42',
          unreadNotificationByCurrentUser: null,
          unreadCommentNotificationsByCurrentUser: [
            { id: 'n1', from: { __typename: 'Comment', id: 'missing' } },
          ],
        })
        await Vue.nextTick()
        expect(observe).not.toHaveBeenCalled()
      })

      it('disconnects the observer on beforeDestroy', async () => {
        wrapper = await Wrapper()
        const el = document.createElement('div')
        el.id = 'commentId-c1'
        document.body.appendChild(el)
        await wrapper.vm.handleUnreadNotifications({
          id: 'post-42',
          unreadNotificationByCurrentUser: null,
          unreadCommentNotificationsByCurrentUser: [
            { id: 'n1', from: { __typename: 'Comment', id: 'c1' } },
          ],
        })
        await Vue.nextTick()
        wrapper.destroy()
        expect(disconnect).toHaveBeenCalled()
        document.body.removeChild(el)
      })

      it('lazy-initialises state when update() fires before lifecycle hooks ran', async () => {
        // Regression: Apollo cache-and-network can fire SmartQuery update() during
        // launch, which may precede beforeCreate/created in plugin-mixin ordering.
        // In that case _unreadCommentIds is undefined and accessing `.size` crashes.
        wrapper = await Wrapper()
        wrapper.vm._unreadCommentIds = undefined
        expect(() =>
          wrapper.vm.handleUnreadNotifications({
            id: 'post-42',
            unreadNotificationByCurrentUser: null,
            unreadCommentNotificationsByCurrentUser: [],
          }),
        ).not.toThrow()
        expect(wrapper.vm._unreadCommentIds).toBeInstanceOf(Set)
      })

      it('guards handleUnreadNotifications against a null post', async () => {
        wrapper = await Wrapper()
        mocks.$apollo.mutate.mockClear()
        wrapper.vm.handleUnreadNotifications(null)
        wrapper.vm.handleUnreadNotifications({})
        expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
      })

      it('treats missing unreadCommentNotificationsByCurrentUser as no comment notifs', async () => {
        wrapper = await Wrapper()
        mocks.$apollo.mutate.mockClear()
        await wrapper.vm.handleUnreadNotifications({
          id: 'post-without-comment-notifs',
          unreadNotificationByCurrentUser: null,
          // deliberately undefined to exercise the `|| []` fallback
        })
        expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
        expect(wrapper.vm._unreadCommentIds.size).toBe(0)
      })

      it('filters out comment notifications with no `from`', async () => {
        wrapper = await Wrapper()
        await wrapper.vm.handleUnreadNotifications({
          id: 'post-x',
          unreadNotificationByCurrentUser: null,
          unreadCommentNotificationsByCurrentUser: [
            { id: 'n-with-from', from: { __typename: 'Comment', id: 'c1' } },
            { id: 'n-missing-from' }, // no `from` → optional chain returns undefined, filtered out
            { id: 'n-null-from', from: null },
          ],
        })
        expect(Array.from(wrapper.vm._unreadCommentIds)).toEqual(['c1'])
      })
    })

    describe('computed branches', () => {
      it('ribbonText picks the event label for event posts', () => {
        // Testing the computed in isolation avoids rendering the Event-specific
        // DateTimeRange child which has its own required props.
        const ctx = {
          post: { postType: ['Event'] },
          $t: (k) => k,
        }
        expect(PostSlug.computed.ribbonText.call(ctx)).toBe('post.event')
      })

      it('ribbonText picks the article label for non-event posts, ignoring pinned state', () => {
        const ctx = {
          post: { postType: ['Article'], pinned: true },
          $t: (k) => k,
        }
        expect(PostSlug.computed.ribbonText.call(ctx)).toBe('post.article')
      })

      it('ribbonText falls back to the article label without throwing when post has no postType yet', () => {
        // apollo's update() sets `post = Post[0] || {}` — reachable before the
        // real post data has arrived.
        const ctx = {
          post: {},
          $t: (k) => k,
        }
        expect(PostSlug.computed.ribbonText.call(ctx)).toBe('post.article')
      })

      describe('isPastEvent', () => {
        beforeEach(() => {
          const noon = new Date()
          noon.setHours(12, 0, 0, 0)
          jest.useFakeTimers()
          jest.setSystemTime(noon)
        })

        afterEach(() => {
          jest.useRealTimers()
        })

        const hoursFromNow = (h) => new Date(Date.now() + h * 60 * 60 * 1000).toISOString()

        it('is true once both eventStart and eventEnd are in the past', () => {
          const ctx = { post: { eventStart: hoursFromNow(-48), eventEnd: hoursFromNow(-24) } }
          expect(PostSlug.computed.isPastEvent.call(ctx)).toBe(true)
        })

        it('is false for a still-running event (eventStart past, eventEnd future)', () => {
          const ctx = { post: { eventStart: hoursFromNow(-1), eventEnd: hoursFromNow(1) } }
          expect(PostSlug.computed.isPastEvent.call(ctx)).toBe(false)
        })

        it('is false without a post', () => {
          expect(PostSlug.computed.isPastEvent.call({ post: null })).toBe(false)
        })
      })

      describe('eventPinCoordinates', () => {
        it("prefers the post's own precise lat/lng over eventLocation's (shared, less exact) coordinates", () => {
          const ctx = {
            post: {
              lat: 48.7758,
              lng: 9.1829,
              // Deliberately different — proves the precise pin wins over
              // eventLocation, not just that both happen to agree.
              eventLocation: { lat: 48.78232, lng: 9.17702 },
            },
          }
          expect(PostSlug.computed.eventPinCoordinates.call(ctx)).toEqual({
            lat: 48.7758,
            lng: 9.1829,
          })
        })

        it("falls back to eventLocation's coordinates for events saved before Post had its own lat/lng", () => {
          const ctx = { post: { eventLocation: { lat: 48.78232, lng: 9.17702 } } }
          expect(PostSlug.computed.eventPinCoordinates.call(ctx)).toEqual({
            lat: 48.78232,
            lng: 9.17702,
          })
        })

        it('is null without either', () => {
          expect(PostSlug.computed.eventPinCoordinates.call({ post: {} })).toBeNull()
          expect(PostSlug.computed.eventPinCoordinates.call({ post: null })).toBeNull()
        })
      })

      it('commentsCount excludes deleted and disabled comments', () => {
        const ctx = {
          post: {
            comments: [
              { id: '1' },
              { id: '2', deleted: true },
              { id: '3', disabled: true },
              { id: '4' },
            ],
          },
        }
        expect(PostSlug.computed.commentsCount.call(ctx)).toBe(2)
      })

      it('commentsCount is 0 without a post or comments', () => {
        expect(PostSlug.computed.commentsCount.call({ post: null })).toBe(0)
        expect(PostSlug.computed.commentsCount.call({ post: {} })).toBe(0)
      })

      it('routes reuses ribbonText for the name (never a separately-worded type label) and re-encodes params with reserved characters', () => {
        const ctx = {
          post: { postType: ['Event'] },
          ribbonText: 'post.event',
          $t: (k) => k,
          $route: { params: { id: 'abc', slug: 'foo/bar' } },
        }
        const [top] = PostSlug.computed.routes.call(ctx)
        expect(top.name).toBe('post.event')
        expect(top.path).toBe('/post/abc/foo%2Fbar')
        expect(top.children[0].path).toBe('/post/abc/foo%2Fbar#comments')
      })

      it('heroImageStyle returns a CSS variable object when image.aspectRatio is numeric', () => {
        // Tested in isolation — rendering the hero image requires a full ResponsiveImage object.
        const ctx = { post: { image: { aspectRatio: 2 } } }
        expect(PostSlug.computed.heroImageStyle.call(ctx)).toEqual({
          '--hero-image-aspect-ratio': 0.5,
        })
      })

      it('heroImageStyle returns false without an image or with a non-numeric aspect', () => {
        expect(PostSlug.computed.heroImageStyle.call({ post: {} })).toBe(false)
        expect(
          PostSlug.computed.heroImageStyle.call({ post: { image: { aspectRatio: 'n/a' } } }),
        ).toBe(false)
      })

      it('menuModalsData passes an empty title when the post is not yet loaded', () => {
        const deletePostCallback = jest.fn()
        const ctx = {
          post: null,
          $filters: { truncate: jest.fn() },
          deletePostCallback,
        }
        const result = PostSlug.computed.menuModalsData.call(ctx)
        expect(ctx.$filters.truncate).not.toHaveBeenCalled()
        expect(result).toBeDefined()
      })

      it('commentingAllowedByGroupRole follows the group right, not the role name', async () => {
        wrapper = await Wrapper()
        expect(wrapper.vm.commentingAllowedByGroupRole).toBeFalsy()
        // A group may open commenting to applicants or close it for members, so what decides is
        // the right the viewer holds in that group.
        wrapper.setData({ group: { myGroupPermissions: ['group.comment.create'] } })
        expect(wrapper.vm.commentingAllowedByGroupRole).toBe(true)
        wrapper.setData({ group: { myGroupPermissions: ['group.content.read'] } })
        expect(wrapper.vm.commentingAllowedByGroupRole).toBe(false)
      })

      it('canComment reflects the comment.create permission (gates the comment form)', () => {
        expect(PostSlug.computed.canComment.call({ $can: () => true })).toBe(true)
        expect(PostSlug.computed.canComment.call({ $can: (p) => p !== 'comment.create' })).toBe(
          false,
        )
      })

      it('commentingDisabledMessage gives a dedicated reason when comment.create is missing', () => {
        // No group, not blocked, group-role OK → the only reason left is the permission.
        const base = {
          blockedEitherWay: false,
          post: {},
          commentingAllowedByGroupRole: true,
          $t: (key) => key,
        }
        expect(
          PostSlug.computed.commentingDisabledMessage.call({ ...base, canComment: false }),
        ).toBe('post.comment.noPermission')
        // Permission present, or another (actionable) reason → keep the generic message.
        expect(
          PostSlug.computed.commentingDisabledMessage.call({ ...base, canComment: true }),
        ).toBe('settings.blocked-users.explanation.commenting-disabled')
        expect(
          PostSlug.computed.commentingDisabledMessage.call({
            ...base,
            blockedEitherWay: true,
            canComment: false,
          }),
        ).toBe('settings.blocked-users.explanation.commenting-disabled')
      })
    })

    // `blocked` is a block in either direction, `isBlocked` one I set: only the second is mine to
    // lift, so only then may the page tell me to unblock the author.
    describe('a block between me and the author', () => {
      const withAuthor = async (block) => {
        backendData.post.author = { ...backendData.post.author, name: 'Author', ...block }
        // Someone else's post: the author is not the viewer (auth/user is 1stUser).
        backendData.post.author.id = 'author'
        return Wrapper({
          stubs: { CommentForm: true, CtaUnblockAuthor: true, CtaJoinLeaveGroup: true },
        })
      }

      // A group post whose comment right I do not hold: without a block, joining is the way in.
      const inGroupWithoutCommentRight = async (wrapper) => {
        await wrapper.setData({
          post: { ...wrapper.vm.post, group: { id: 'g1' } },
          group: { id: 'g1', myGroupPermissions: [] },
        })
      }

      it('leaves the comment form where there is none', async () => {
        wrapper = await withAuthor({ blocked: false, isBlocked: false })
        expect(wrapper.findComponent({ name: 'CommentForm' }).exists()).toBe(true)
        expect(wrapper.findComponent({ name: 'CtaUnblockAuthor' }).exists()).toBe(false)
      })

      it('takes the comment form away and offers to unblock where I blocked the author', async () => {
        wrapper = await withAuthor({ blocked: true, isBlocked: true })
        expect(wrapper.findComponent({ name: 'CommentForm' }).exists()).toBe(false)
        expect(wrapper.findComponent({ name: 'CtaUnblockAuthor' }).exists()).toBe(true)
      })

      it('takes the comment form away but offers nothing to unblock where the author blocked me', async () => {
        wrapper = await withAuthor({ blocked: true, isBlocked: false })
        expect(wrapper.findComponent({ name: 'CommentForm' }).exists()).toBe(false)
        expect(wrapper.findComponent({ name: 'CtaUnblockAuthor' }).exists()).toBe(false)
        expect(wrapper.text()).toContain('settings.blocked-users.explanation.commenting-disabled')
      })

      it('offers to join a group whose comment right I lack', async () => {
        wrapper = await withAuthor({ blocked: false, isBlocked: false })
        await inGroupWithoutCommentRight(wrapper)
        expect(wrapper.findComponent({ name: 'CtaJoinLeaveGroup' }).exists()).toBe(true)
      })

      // Joining lifts no block: where the author blocked me, it would not let me comment either.
      it('offers no group to join where the author blocked me', async () => {
        wrapper = await withAuthor({ blocked: true, isBlocked: false })
        await inGroupWithoutCommentRight(wrapper)
        expect(wrapper.findComponent({ name: 'CtaJoinLeaveGroup' }).exists()).toBe(false)
        expect(wrapper.text()).toContain('settings.blocked-users.explanation.commenting-disabled')
      })
    })

    describe('methods', () => {
      it('toggleShout optimistically updates and rolls back on failure', async () => {
        wrapper = await Wrapper()
        wrapper.vm._toggleShout = jest.fn().mockResolvedValue({ success: false })
        const beforeCount = wrapper.vm.shoutedCount
        const beforeShouted = wrapper.vm.shouted
        await wrapper.vm.toggleShout()
        expect(wrapper.vm.shoutedCount).toBe(beforeCount)
        expect(wrapper.vm.shouted).toBe(beforeShouted)
        expect(wrapper.vm.shoutLoading).toBe(false)
      })

      it('toggleShout keeps the optimistic state on success', async () => {
        wrapper = await Wrapper()
        wrapper.vm._toggleShout = jest.fn().mockResolvedValue({ success: true })
        await wrapper.vm.toggleShout()
        expect(wrapper.vm.shouted).toBe(true)
        expect(wrapper.vm.shoutedCount).toBe(1)
      })

      it('toggleShout decrements the count when un-shouting', async () => {
        wrapper = await Wrapper()
        wrapper.setData({ shouted: true, shoutedCount: 3 })
        wrapper.vm._toggleShout = jest.fn().mockResolvedValue({ success: true })
        await wrapper.vm.toggleShout()
        expect(wrapper.vm.shouted).toBe(false)
        expect(wrapper.vm.shoutedCount).toBe(2)
      })

      it('reply forwards the message to the CommentForm ref', async () => {
        wrapper = await Wrapper()
        const reply = jest.fn()
        wrapper.vm.$refs.commentForm = { reply }
        wrapper.vm.reply({ id: 'x' })
        expect(reply).toHaveBeenCalledWith({ id: 'x' })
      })

      it('reply is a no-op when the CommentForm ref is missing', async () => {
        wrapper = await Wrapper()
        wrapper.vm.$refs.commentForm = undefined
        expect(() => wrapper.vm.reply({ id: 'x' })).not.toThrow()
      })

      it('deletePostCallback reports mutation errors via $toast', async () => {
        wrapper = await Wrapper()
        mocks.$apollo.mutate = jest.fn().mockRejectedValueOnce({ message: 'boom' })
        await wrapper.vm.deletePostCallback()
        expect(mocks.$toast.error).toHaveBeenCalledWith('boom')
        expect(mocks.$router.push).not.toHaveBeenCalled()
      })

      it('createComment appends the comment and syncs observation state', async () => {
        wrapper = await Wrapper()
        const before = wrapper.vm.post.comments.length
        const newComment = {
          id: 'new',
          content: 'just posted',
          contentExcerpt: 'just posted',
          author: { id: '1stUser', slug: '1st-user' },
          isPostObservedByMe: true,
          postObservingUsersCount: 5,
        }
        const beforeCommentsCount = wrapper.vm.commentsCount
        await wrapper.vm.createComment(newComment)
        expect(wrapper.vm.post.comments).toHaveLength(before + 1)
        expect(wrapper.vm.post.isObservedByMe).toBe(true)
        expect(wrapper.vm.post.observingUsersCount).toBe(5)
        expect(wrapper.vm.commentsCount).toBe(beforeCommentsCount + 1)
      })

      it('toggleObservePost fires the mutation, refetches, and toasts success', async () => {
        wrapper = await Wrapper()
        mocks.$apollo.queries = { Post: { refetch: jest.fn().mockResolvedValue() } }
        await wrapper.vm.toggleObservePost('post-1', true)
        expect(mocks.$apollo.mutate).toHaveBeenCalled()
        expect(mocks.$toast.success).toHaveBeenCalledWith('post.menu.observedSuccessfully')
        expect(mocks.$apollo.queries.Post.refetch).toHaveBeenCalled()
        expect(wrapper.vm.observeLoading).toBe(false)
      })

      it('toggleObservePost uses the unobserve success message when value=false', async () => {
        wrapper = await Wrapper()
        mocks.$apollo.queries = { Post: { refetch: jest.fn().mockResolvedValue() } }
        await wrapper.vm.toggleObservePost('post-1', false)
        expect(mocks.$toast.success).toHaveBeenCalledWith('post.menu.unobservedSuccessfully')
      })

      it('toggleObservePost reports errors and still clears the loading flag', async () => {
        wrapper = await Wrapper()
        mocks.$apollo.mutate = jest.fn().mockRejectedValueOnce({ message: 'nope' })
        mocks.$apollo.queries = { Post: { refetch: jest.fn() } }
        await wrapper.vm.toggleObservePost('post-1', true)
        expect(mocks.$toast.error).toHaveBeenCalledWith('nope')
        expect(wrapper.vm.observeLoading).toBe(false)
      })

      it('toggleNewCommentForm toggles the visibility flag', async () => {
        wrapper = await Wrapper()
        wrapper.vm.toggleNewCommentForm(false)
        expect(wrapper.vm.showNewCommentForm).toBe(false)
        wrapper.vm.toggleNewCommentForm(true)
        expect(wrapper.vm.showNewCommentForm).toBe(true)
      })

      it('updateJoinLeave refetches the group and toasts', async () => {
        wrapper = await Wrapper()
        wrapper.setData({ post: { ...wrapper.vm.post, group: { name: 'Acme' } } })
        mocks.$apollo.queries = { Group: { refetch: jest.fn() } }
        wrapper.vm.updateJoinLeave()
        expect(mocks.$apollo.queries.Group.refetch).toHaveBeenCalled()
        expect(mocks.$toast.success).toHaveBeenCalled()
      })
    })

    describe('post edited indicator (dateTime slot)', () => {
      const userAvatarSlotStub = {
        render(h) {
          return h('div', this.$slots.dateTime)
        },
      }

      it('shows the edited indicator when createdAt !== updatedAt', async () => {
        backendData.post.createdAt = '2024-01-01T10:00:00Z'
        backendData.post.updatedAt = '2024-01-01T11:00:00Z'
        wrapper = await Wrapper({ stubs: { 'user-avatar': userAvatarSlotStub } })
        expect(wrapper.text()).toContain('post.edited')
      })

      it('does not show the edited indicator when createdAt === updatedAt', async () => {
        backendData.post.createdAt = '2024-01-01T10:00:00Z'
        backendData.post.updatedAt = '2024-01-01T10:00:00Z'
        wrapper = await Wrapper({ stubs: { 'user-avatar': userAvatarSlotStub } })
        expect(wrapper.text()).not.toContain('post.edited')
      })
    })

    describe('apollo options', () => {
      const postOpts = PostSlug.apollo.Post
      const groupOpts = PostSlug.apollo.Group

      it('Post.query returns a gql document', () => {
        expect(postOpts.query.call({ $i18n: { locale: () => 'en' } })).toBeTruthy()
      })

      it('Post.variables uses the route param id', () => {
        expect(postOpts.variables.call({ $route: { params: { id: '42' } } })).toEqual({ id: '42' })
      })

      it('Post.update hydrates component state from the response', () => {
        // Bind to a plain mock context — avoids re-rendering the component with
        // half-built image/comment objects.
        const ctx = {
          post: null,
          title: null,
          postAuthor: null,
          blurred: null,
          shouted: null,
          shoutedCount: null,
          _autoMarkedForPostId: null,
          _unreadCommentIds: new Set(),
          handleUnreadNotifications: jest.fn(),
        }
        postOpts.update.call(ctx, {
          Post: [
            {
              id: 'p1',
              title: 'hello',
              author: { id: 'a1' },
              image: { sensitive: true },
              shoutedByCurrentUser: true,
              shoutedCount: 7,
            },
          ],
        })
        expect(ctx.title).toBe('hello')
        expect(ctx.postAuthor).toEqual({ id: 'a1' })
        expect(ctx.blurred).toBe(true)
        expect(ctx.shouted).toBe(true)
        expect(ctx.shoutedCount).toBe(7)
        expect(ctx.handleUnreadNotifications).toHaveBeenCalledWith(ctx.post)
      })

      it('Post.update defaults to an empty object when the server returns no post', () => {
        const ctx = {
          post: null,
          shouted: true,
          shoutedCount: 5,
          handleUnreadNotifications: jest.fn(),
        }
        postOpts.update.call(ctx, { Post: [] })
        expect(ctx.post).toEqual({})
        expect(ctx.shouted).toBe(false)
        expect(ctx.shoutedCount).toBe(0)
      })

      it('Group.query returns a gql document', () => {
        expect(groupOpts.query.call({ $i18n: { locale: () => 'en' } })).toBeTruthy()
      })

      it('Group.variables returns the group id when the post has a group', () => {
        const ctx = { post: { group: { id: 'g1' } } }
        expect(groupOpts.variables.call(ctx)).toEqual({ id: 'g1' })
      })

      it('Group.variables returns id:null when the post has no group', () => {
        expect(groupOpts.variables.call({ post: null })).toEqual({ id: null })
        expect(groupOpts.variables.call({ post: {} })).toEqual({ id: null })
      })

      it('Group.update assigns the first returned group to state', () => {
        const ctx = { group: null }
        groupOpts.update.call(ctx, { Group: [{ id: 'g1', name: 'Acme' }] })
        expect(ctx.group).toEqual({ id: 'g1', name: 'Acme' })
      })

      it('Group.skip is true without a group and false otherwise', () => {
        expect(groupOpts.skip.call({ post: null })).toBe(true)
        expect(groupOpts.skip.call({ post: {} })).toBe(true)
        expect(groupOpts.skip.call({ post: { group: { id: 'g1' } } })).toBe(false)
      })
    })

    // #11146: editing a comment hides the form for a new one — it must not throw away what is
    // typed in it.
    describe('the form for a new comment while a comment is edited', () => {
      it('is hidden, and keeps what is typed in it', async () => {
        wrapper = await Wrapper()
        wrapper.findComponent(CommentForm).vm.updateEditorContent('Hello')

        wrapper.vm.toggleNewCommentForm(false)
        await Vue.nextTick()

        const form = wrapper.findComponent(CommentForm)
        expect(form.exists()).toBe(true)
        expect(form.isVisible()).toBe(false)
        expect(form.vm.form.content).toBe('Hello')
      })

      it('takes no reply then, which would go unseen', async () => {
        wrapper = await Wrapper()
        const reply = jest.spyOn(wrapper.findComponent(CommentForm).vm, 'reply')

        wrapper.vm.toggleNewCommentForm(false)
        wrapper.vm.reply({ id: 'u1', slug: 'u1' })

        expect(reply).not.toHaveBeenCalled()
      })
    })

    // #11146: a comment typed and not sent asks before an in-app navigation, as a form does.
    describe('leaving with a comment not sent', () => {
      const leave = (wrapper) => {
        const next = jest.fn()
        ;[]
          .concat(wrapper.vm.$options.beforeRouteLeave)
          .forEach((hook) => hook.call(wrapper.vm, {}, {}, next))
        return next
      }

      it('lets the user leave while no comment is typed', async () => {
        wrapper = await Wrapper()

        expect(leave(wrapper)).toHaveBeenCalledWith()
        expect(wrapper.vm.showLeaveConfirmModal).toBe(false)
      })

      it('asks first with a new comment typed, and leaves once that is confirmed', async () => {
        wrapper = await Wrapper()
        wrapper.findComponent(CommentForm).vm.updateEditorContent('Hello')

        const next = leave(wrapper)

        expect(next).not.toHaveBeenCalled()
        expect(wrapper.vm.showLeaveConfirmModal).toBe(true)

        wrapper.vm.resolvePendingNavigation(true)

        expect(next).toHaveBeenCalledWith(undefined)
      })

      it('stays when the user chooses to', async () => {
        wrapper = await Wrapper()
        wrapper.findComponent(CommentForm).vm.updateEditorContent('Hello')

        const next = leave(wrapper)
        wrapper.vm.resolvePendingNavigation(false)

        expect(next).toHaveBeenCalledWith(false)
      })

      // Straight to another post: the same route, so beforeRouteUpdate rather than beforeRouteLeave.
      describe('to another post', () => {
        const update = (wrapper, to, from = { params: { id: 'id', slug: 'slug' } }) => {
          const next = jest.fn()
          PostSlug.beforeRouteUpdate.call(wrapper.vm, to, from, next)
          return next
        }

        it('asks first with a comment typed', async () => {
          wrapper = await Wrapper()
          wrapper.findComponent(CommentForm).vm.updateEditorContent('Hello')

          const next = update(wrapper, { params: { id: 'other', slug: 'other' } })

          expect(next).not.toHaveBeenCalled()
          expect(wrapper.vm.showLeaveConfirmModal).toBe(true)
        })

        it('lets the user go without one', async () => {
          wrapper = await Wrapper()

          expect(update(wrapper, { params: { id: 'other', slug: 'other' } })).toHaveBeenCalledWith()
        })

        // A deep link to a comment, or the slug put right, stays on this post.
        it('does not ask while it stays on this post', async () => {
          wrapper = await Wrapper()
          wrapper.findComponent(CommentForm).vm.updateEditorContent('Hello')

          expect(
            update(wrapper, { params: { id: 'id', slug: 'new-slug' }, hash: '#c1' }),
          ).toHaveBeenCalledWith()
        })
      })

      // A running video call blocks a reload, too — but it survives the navigation.
      it('does not count any other blocker', async () => {
        wrapper = await Wrapper()
        registerReloadBlocker(wrapper.vm.$store, 'videoCall', { isBlocking: () => true })

        expect(wrapper.vm.hasUnsavedChanges()).toBe(false)
      })
    })
  })
})
