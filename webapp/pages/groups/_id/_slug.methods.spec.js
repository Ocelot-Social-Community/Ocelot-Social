// Unit tests for the methods of pages/groups/_id/_slug.vue
// — we call the option object's functions directly with a stub `this` context.
// See pages/profile/_id/_slug.methods.spec.js for the same pattern.
import GroupsSlug from './_slug.vue'

const { methods, apollo } = GroupsSlug

describe('pages/groups/_id/_slug.vue — methods', () => {
  describe('showOrChangeGroupChat', () => {
    it('opens the group chat when nothing is open yet', () => {
      const showChat = jest.fn()
      const ctx = { getShowChat: { showChat: false, groupId: null }, showChat }
      methods.showOrChangeGroupChat.call(ctx, 'g1')
      expect(showChat).toHaveBeenCalledTimes(1)
      expect(showChat).toHaveBeenCalledWith({ showChat: true, chatUserId: null, groupId: 'g1' })
    })

    it('switches to a different group chat with a single call', () => {
      const showChat = jest.fn()
      const ctx = { getShowChat: { showChat: true, groupId: 'g1' }, showChat }
      methods.showOrChangeGroupChat.call(ctx, 'g2')
      expect(showChat).toHaveBeenCalledTimes(1)
      expect(showChat).toHaveBeenCalledWith({ showChat: true, chatUserId: null, groupId: 'g2' })
    })

    it('closes the group chat when clicking the same group again (toggle)', () => {
      const showChat = jest.fn()
      const ctx = { getShowChat: { showChat: true, groupId: 'g1' }, showChat }
      methods.showOrChangeGroupChat.call(ctx, 'g1')
      expect(showChat).toHaveBeenCalledTimes(1)
      expect(showChat).toHaveBeenCalledWith({ showChat: false, chatUserId: null, groupId: null })
    })
  })

  describe('onElevationChanged', () => {
    it('reloads the group and then its posts, which follow the elevation (#10506)', async () => {
      const order = []
      const ctx = {
        reloadGroup: jest.fn(async () => order.push('group')),
        refetchPostList: jest.fn(() => order.push('posts')),
      }
      await methods.onElevationChanged.call(ctx)
      expect(order).toEqual(['group', 'posts'])
    })
  })

  describe('whether the viewer was removed from the call running now', () => {
    it('is taken from the first answer', () => {
      const ctx = { videoCallRemoved: false }
      apollo.videoCallParticipantCount.result.call(ctx, { data: { videoCallRemoved: true } })
      expect(ctx.videoCallRemoved).toBe(true)
      apollo.videoCallParticipantCount.result.call(ctx, { data: null })
      expect(ctx.videoCallRemoved).toBe(false)
    })

    it('asks again once loaded when a push arrived while the first answer was on its way', () => {
      let next
      const query = { loading: true }
      const ctx = {
        $route: { params: { id: 'g1' } },
        $apollo: {
          queries: { videoCallParticipantCount: query },
          subscribe: () => ({
            subscribe: (handlers) => {
              next = handlers.next
              return { unsubscribe: jest.fn() }
            },
          }),
        },
        refetchVideoCallParticipantCount: jest.fn(),
        reloadVideoCallCountAfterLoad: false,
        videoCallParticipantCount: 0,
        videoCallRemoved: false,
      }
      methods.setupVideoCallCountSubscription.call(ctx)
      next({
        data: { videoCallParticipantCountChanged: { groupId: 'g1', count: 2, removed: true } },
      })
      // The first answer, older than the push, arrives after it: vue-apollo takes its count
      // through update, then calls result.
      query.loading = false
      const stale = { videoCallParticipantCount: 0, videoCallRemoved: false }
      ctx.videoCallParticipantCount = apollo.videoCallParticipantCount.update.call(ctx, stale)
      apollo.videoCallParticipantCount.result.call(ctx, { data: stale })
      expect(ctx.refetchVideoCallParticipantCount).toHaveBeenCalledTimes(1)
      expect(ctx.reloadVideoCallCountAfterLoad).toBe(false)
      // The pushed state stays while asking again — and so if that fails.
      expect(ctx).toMatchObject({ videoCallParticipantCount: 2, videoCallRemoved: true })
      // That second answer includes the push, is taken, and asks for nothing more.
      const fresh = { videoCallParticipantCount: 3, videoCallRemoved: true }
      ctx.videoCallParticipantCount = apollo.videoCallParticipantCount.update.call(ctx, fresh)
      apollo.videoCallParticipantCount.result.call(ctx, { data: fresh })
      expect(ctx.refetchVideoCallParticipantCount).toHaveBeenCalledTimes(1)
      expect(ctx).toMatchObject({ videoCallParticipantCount: 3, videoCallRemoved: true })
    })

    it('follows every count pushed, and is forgotten with the subscription', () => {
      let next
      const unsubscribe = jest.fn()
      const ctx = {
        $route: { params: { id: 'g1' } },
        $apollo: {
          queries: {},
          subscribe: () => ({
            subscribe: (handlers) => {
              next = handlers.next
              return { unsubscribe }
            },
          }),
        },
        videoCallParticipantCount: 0,
        videoCallRemoved: false,
      }
      methods.setupVideoCallCountSubscription.call(ctx)
      next({
        data: { videoCallParticipantCountChanged: { groupId: 'g1', count: 2, removed: true } },
      })
      expect(ctx).toMatchObject({ videoCallParticipantCount: 2, videoCallRemoved: true })
      // The count of a call that is over frees them again.
      next({
        data: { videoCallParticipantCountChanged: { groupId: 'g1', count: 0, removed: false } },
      })
      expect(ctx).toMatchObject({ videoCallParticipantCount: 0, videoCallRemoved: false })
      next({
        data: { videoCallParticipantCountChanged: { groupId: 'g1', count: 1, removed: true } },
      })
      methods.teardownVideoCallCountSubscription.call(ctx)
      expect(unsubscribe).toHaveBeenCalled()
      expect(ctx).toMatchObject({ videoCallParticipantCount: 0, videoCallRemoved: false })
    })
  })

  describe('apollo.profilePagePosts.error', () => {
    it('ends the spinner of a list that never loaded with "no posts"', () => {
      const ctx = { posts: null }
      apollo.profilePagePosts.error.call(ctx, new Error('network'))
      expect(ctx.posts).toEqual([])
    })

    it('keeps posts that are already shown', () => {
      const ctx = { posts: [{ id: 'p1' }] }
      apollo.profilePagePosts.error.call(ctx, new Error('network'))
      expect(ctx.posts).toEqual([{ id: 'p1' }])
    })
  })
})

// #11418: the first page ends a list shorter than a page, so its infinite loader goes away instead
// of waiting for a second page.
describe('the posts query', () => {
  it('ends the list after a first page shorter than a page', () => {
    const ctx = { hasMore: true, pageSize: 6 }
    GroupsSlug.apollo.profilePagePosts.result.call(ctx, {
      data: { profilePagePosts: [] },
      loading: false,
    })
    expect(ctx.hasMore).toBe(false)
  })

  // The loader asked while the first page was loading, and waits for it: a failed first page
  // calls no update(), so without this its spinner turned for good.
  it('tells the loader waiting for the first page that it failed', () => {
    const ctx = { hasMore: true, pageSize: 6, listGeneration: 1, posts: null }
    const $state = { error: jest.fn() }
    ctx._afterFirstPage = { generation: 1, retry: jest.fn(), $state }
    const error = new Error('Failed to fetch')
    GroupsSlug.apollo.profilePagePosts.error.call(ctx, error)
    expect($state.error).toHaveBeenCalledWith(error)
  })
})
