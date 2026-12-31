// Unit tests for the methods/computed properties of pages/profile/_id/_slug.vue
// — we don't mount the component, we call the option object's functions
// directly with a stub `this` context. This is dramatically faster than
// rendering and lets us hit the branches that the existing snapshot-style
// spec leaves untouched.
//
// The SFC pulls in heavy dependencies (Editor, graphql files, the
// useFollowUser composable). We don't import the .vue file here; instead the
// methods/computed objects are reconstructed against a thin ctx surface that
// matches what the component actually touches. That keeps this spec
// independent of Vue mount lifecycle pitfalls (Apollo, mixins, watchers).
//
// The actual production code is exercised by importing `_slug.vue`'s
// methods/computed objects from the SFC module, which is supported in Jest
// because the file's <script> exports a default options bag.
import ProfileSlug from './_slug.vue'
import { profilePagePosts } from '~/graphql/PostQuery.js'
import { profileUserQuery } from '~/graphql/User.js'

const { methods, computed } = ProfileSlug

// The posts query as vue-apollo runs it, with the profile's own fetch policy: a refetch asks the
// network as 'network-only' (refetchFirstPage), and its answer comes when the test says so.
const runningPostsQuery = () => {
  let answer
  const options = { fetchPolicy: ProfileSlug.apollo.profilePagePosts.fetchPolicy }
  const observer = {
    options,
    setOptions: jest.fn(({ fetchPolicy }) => {
      options.fetchPolicy = fetchPolicy
      return fetchPolicy === 'network-only'
        ? new Promise((resolve) => (answer = resolve))
        : Promise.resolve()
    }),
    fetchMore: jest.fn().mockResolvedValue({}),
  }
  return {
    query: { loading: false, observer },
    answer: (posts) => answer({ data: { profilePagePosts: posts } }),
  }
}
const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('pages/profile/_id/_slug.vue — methods', () => {
  describe('handleRoomUpdated', () => {
    it('is a no-op when room or room.id is missing', () => {
      const ctx = {
        chatRoom: null,
        $apollo: { queries: { chatRoom: { refetch: jest.fn() } } },
      }
      methods.handleRoomUpdated.call(ctx, null)
      methods.handleRoomUpdated.call(ctx, {})
      expect(ctx.$apollo.queries.chatRoom.refetch).not.toHaveBeenCalled()
    })

    it('merges into the current chatRoom when ids match', () => {
      const ctx = {
        chatRoom: { id: 'r1', unreadCount: 0 },
        $apollo: { queries: { chatRoom: { refetch: jest.fn() } } },
      }
      methods.handleRoomUpdated.call(ctx, { id: 'r1', unreadCount: 5, extra: 'x' })
      expect(ctx.chatRoom).toEqual({ id: 'r1', unreadCount: 5, extra: 'x' })
      expect(ctx.$apollo.queries.chatRoom.refetch).not.toHaveBeenCalled()
    })

    it('refetches when chatRoom is null and a room update arrives', () => {
      const refetch = jest.fn()
      const ctx = { chatRoom: null, $apollo: { queries: { chatRoom: { refetch } } } }
      methods.handleRoomUpdated.call(ctx, { id: 'r1' })
      expect(refetch).toHaveBeenCalled()
    })

    it('does nothing when an unrelated room id arrives mid-flight', () => {
      const refetch = jest.fn()
      const ctx = { chatRoom: { id: 'r1' }, $apollo: { queries: { chatRoom: { refetch } } } }
      methods.handleRoomUpdated.call(ctx, { id: 'r-other' })
      expect(refetch).not.toHaveBeenCalled()
      // unchanged ref
      expect(ctx.chatRoom).toEqual({ id: 'r1' })
    })
  })

  describe('handleTab', () => {
    it('notes the tab chosen; which tab is shown is up to tabActive', () => {
      const ctx = { tabChosen: null }
      methods.handleTab.call(ctx, 'comment')
      expect(ctx.tabChosen).toBe('comment')
    })
  })

  // #11420: a tab with nothing in it is disabled, and a disabled tab is never the one shown.
  describe('tabActive', () => {
    const tabs = (post, comment, shout) =>
      [
        { type: 'post', count: post },
        { type: 'comment', count: comment },
        { type: 'shout', count: shout },
      ].map((tab) => ({ ...tab, disabled: tab.count === 0 }))
    const tabActive = (tabOptions, tabChosen = null) =>
      computed.tabActive.call({ user: {}, tabOptions, tabChosen })

    it('opens on the posts when there are any', () => {
      expect(tabActive(tabs(3, 2, 1))).toBe('post')
    })

    it('opens on the first tab with content when there are no posts', () => {
      expect(tabActive(tabs(0, 0, 1))).toBe('shout')
      expect(tabActive(tabs(0, 2, 1))).toBe('comment')
    })

    it('stays on the posts and their empty state when no tab has content', () => {
      expect(tabActive(tabs(0, 0, 0))).toBe('post')
    })

    it('shows the posts while the user has not loaded, as no tab knows its count yet', () => {
      expect(tabActive(tabs(undefined, undefined, undefined))).toBe('post')
    })

    it('reads no tab at all before there is a user to read the counts from', () => {
      const ctx = {
        user: undefined,
        tabChosen: null,
        get tabOptions() {
          throw new TypeError("Cannot read properties of undefined (reading 'contributionsCount')")
        },
      }
      expect(computed.tabActive.call(ctx)).toBe('post')
    })

    it('shows the tab chosen', () => {
      expect(tabActive(tabs(3, 2, 1), 'comment')).toBe('comment')
    })

    it('moves on from the tab chosen once it has run empty', () => {
      // The last shout taken back on one's own profile.
      expect(tabActive(tabs(3, 2, 0), 'shout')).toBe('post')
      expect(tabActive(tabs(0, 0, 0), 'shout')).toBe('post')
    })

    it('moves on from a tab that is no longer there', () => {
      // The shouts, once their owner hides them.
      expect(tabActive(tabs(0, 2, 1).slice(0, 2), 'shout')).toBe('comment')
    })
  })

  describe('postRemoved', () => {
    it('takes the post off the list and reads the counts behind the tabs again', () => {
      const refetch = jest.fn()
      const ctx = {
        posts: [{ id: 'p1' }, { id: 'p2' }],
        removePostFromList: (post, posts) => posts.filter(({ id }) => id !== post.id),
        $apollo: { queries: { User: { refetch } } },
      }
      methods.postRemoved.call(ctx, { id: 'p1' })
      expect(ctx.posts).toEqual([{ id: 'p2' }])
      expect(refetch).toHaveBeenCalled()
    })
  })

  describe('filter', () => {
    it.each([
      ['post', { author: { id: 'u1' } }],
      ['comment', { comments_some: { author: { id: 'u1' } } }],
      ['shout', { shoutedBy_some: { id: 'u1' } }],
    ])('asks for the posts of the %s tab', (tab, expected) => {
      expect(computed.filter.call({ tabActive: tab, $route: { params: { id: 'u1' } } })).toEqual(
        expected,
      )
    })
  })

  describe('watch: tabActive', () => {
    it('starts the list anew for the tab now shown', () => {
      const ctx = { resetPostList: jest.fn() }
      ProfileSlug.watch.tabActive.call(ctx)
      expect(ctx.resetPostList).toHaveBeenCalled()
    })
  })

  describe('uniq', () => {
    it('deduplicates by id by default', () => {
      const ctx = {}
      const result = methods.uniq.call(ctx, [{ id: 1 }, { id: 1 }, { id: 2 }])
      expect(result).toEqual([{ id: 1 }, { id: 2 }])
    })

    it('deduplicates by an arbitrary field', () => {
      const ctx = {}
      const result = methods.uniq.call(ctx, [{ x: 'a' }, { x: 'a' }, { x: 'b' }], 'x')
      expect(result).toEqual([{ x: 'a' }, { x: 'b' }])
    })
  })

  describe('showMoreContributions', () => {
    it('ends the list when the profilePagePosts query is undefined', () => {
      const ctx = { $apollo: { queries: {} }, offset: 0, pageSize: 6, filter: {}, hasMore: true }
      const $state = { complete: jest.fn() }
      // Should not throw on missing query (e.g. subpage scenario), and stop the spinner (#11418).
      expect(() => methods.showMoreContributions.call(ctx, $state)).not.toThrow()
      expect($state.complete).toHaveBeenCalled()
      expect(ctx.hasMore).toBe(false)
    })

    it('advances offset and triggers fetchMore on the profilePagePosts query', () => {
      const fetchMore = jest.fn().mockResolvedValue({})
      const ctx = {
        $apollo: { queries: { profilePagePosts: { fetchMore } } },
        offset: 0,
        pageSize: 6,
        filter: { author: { id: 'u1' } },
      }
      methods.showMoreContributions.call(ctx, { state: 'loaded' })
      expect(ctx.offset).toBe(6)
      expect(fetchMore).toHaveBeenCalled()
      const variables = fetchMore.mock.calls[0][0].variables
      expect(variables).toMatchObject({
        offset: 6,
        first: 6,
        orderBy: 'sortDate_desc',
        filter: { author: { id: 'u1' } },
      })
    })
  })

  describe('resetPostList', () => {
    it('clears offset / hasMore and marks the posts as not loaded (a spinner, not "no posts")', () => {
      const ctx = { offset: 42, posts: [{ id: 'p1' }], hasMore: false }
      methods.resetPostList.call(ctx)
      expect(ctx.offset).toBe(0)
      expect(ctx.posts).toBeNull()
      expect(ctx.hasMore).toBe(true)
    })
  })

  describe('refetchPostList', () => {
    it('resets the list and asks for the next page only once its first page is there', async () => {
      const posts = runningPostsQuery()
      const ctx = {
        offset: 12,
        pageSize: 6,
        filter: {},
        posts: [{ id: 'p1' }],
        hasMore: false,
        listGeneration: 0,
        $apollo: { queries: { profilePagePosts: posts.query } },
        resetPostList: methods.resetPostList,
      }
      ctx.showMoreContributions = methods.showMoreContributions.bind(ctx)
      methods.refetchPostList.call(ctx)
      expect(ctx.offset).toBe(0)
      expect(ctx.posts).toBeNull()
      expect(posts.query.observer.setOptions.mock.calls).toEqual([
        [{ fetchPolicy: 'network-only' }],
        [{ fetchPolicy: 'cache-and-network' }],
      ])

      // The new loader asks at once, while the first page is still on its way.
      ctx.showMoreContributions({ loaded: jest.fn(), complete: jest.fn(), error: jest.fn() })
      expect(posts.query.observer.fetchMore).not.toHaveBeenCalled()

      posts.answer(Array(6).fill({ id: 'p' }))
      await flushPromises()
      expect(posts.query.observer.fetchMore).toHaveBeenCalledTimes(1)
      expect(posts.query.observer.fetchMore.mock.calls[0][0].variables).toMatchObject({ offset: 6 })
    })

    // An answer the same as what the cache had reaches no update(): the spinner would stay.
    it('takes the first page from the answer, when the query brought it no more', async () => {
      const posts = runningPostsQuery()
      const ctx = {
        offset: 12,
        pageSize: 6,
        posts: [{ id: 'p1' }],
        listGeneration: 0,
        $apollo: { queries: { profilePagePosts: posts.query } },
        resetPostList: methods.resetPostList,
      }
      const refetching = methods.refetchPostList.call(ctx)
      expect(ctx.posts).toBeNull()

      posts.answer([{ id: 'p2' }])
      await refetching
      expect(ctx.posts).toEqual([{ id: 'p2' }])
    })

    // Another tab while the refetch is on its way: its late answer is not for the new list.
    it('leaves a list started anew meanwhile to its own answer', async () => {
      const posts = runningPostsQuery()
      const ctx = {
        offset: 12,
        pageSize: 6,
        posts: [{ id: 'p1' }],
        listGeneration: 0,
        $apollo: { queries: { profilePagePosts: posts.query } },
        resetPostList: methods.resetPostList,
      }
      const refetching = methods.refetchPostList.call(ctx)
      ctx.resetPostList()

      posts.answer([{ id: 'old' }])
      await refetching
      expect(ctx.posts).toBeNull()
    })
  })

  describe('muteUser / unmuteUser', () => {
    const buildMuteCtx = (mutate) => ({
      $apollo: {
        mutate,
        queries: {
          User: { refetch: jest.fn() },
          profilePagePosts: runningPostsQuery().query,
        },
      },
      $toast: { error: jest.fn(), success: jest.fn() },
      $t: (key, params) => `${key} ${JSON.stringify(params)}`,
      $toastBackendError(error) {
        this.$toast.error(error.message)
      },
      offset: 5,
      posts: [{ id: 'p1' }],
      hasMore: false,
      resetPostList: methods.resetPostList,
      refetchPostList: methods.refetchPostList,
      reloadConnections: jest.fn(),
    })

    it.each([
      ['muteUser', 'mute mutation'],
      ['unmuteUser', 'unmute mutation'],
    ])('%s — happy path triggers mutate then refetches user + post list', async (method) => {
      const mutate = jest.fn().mockResolvedValue()
      const ctx = buildMuteCtx(mutate)
      await methods[method].call(ctx, { id: 'u9' })
      expect(mutate).toHaveBeenCalled()
      expect(ctx.$apollo.queries.User.refetch).toHaveBeenCalled()
      expect(ctx.$apollo.queries.profilePagePosts.observer.setOptions).toHaveBeenCalledWith({
        fetchPolicy: 'network-only',
      })
      expect(ctx.offset).toBe(0)
    })

    it.each([['muteUser'], ['unmuteUser']])('%s surfaces errors via toast', async (method) => {
      const mutate = jest.fn().mockRejectedValue(new Error('mute-fail'))
      const ctx = buildMuteCtx(mutate)
      await methods[method].call(ctx, { id: 'u9' })
      expect(ctx.$toast.error).toHaveBeenCalledWith('mute-fail')
      expect(ctx.$toast.success).not.toHaveBeenCalled()
      expect(ctx.$apollo.queries.User.refetch).toHaveBeenCalled()
      expect(ctx.reloadConnections).not.toHaveBeenCalled()
    })
  })

  describe('reloadConnections', () => {
    it('reloads both follow lists from the start', () => {
      const followedBy = { loadConnections: jest.fn() }
      const following = { loadConnections: jest.fn() }
      methods.reloadConnections.call({
        $refs: { followListFollowedBy: followedBy, followListFollowing: following },
      })
      expect(followedBy.loadConnections).toHaveBeenCalledWith(0)
      expect(following.loadConnections).toHaveBeenCalledWith(0)
    })

    it('skips lists that are not rendered', () => {
      expect(() => methods.reloadConnections.call({ $refs: {} })).not.toThrow()
    })
  })

  // #10520: on the profile these used to confirm nothing — only an error got a toast.
  describe('blocking, unblocking, muting and unmuting confirm themselves', () => {
    const buildCtx = (mutate, user = { id: 'u9', name: 'Bob' }) => ({
      User: [user],
      get user() {
        return computed.user.call(this)
      },
      get userName() {
        return computed.userName.call(this)
      },
      $apollo: {
        mutate,
        queries: {
          User: { refetch: jest.fn() },
          profilePagePosts: runningPostsQuery().query,
        },
      },
      $toast: { error: jest.fn(), success: jest.fn() },
      $t: (key, params) => (params ? `${key} ${JSON.stringify(params)}` : key),
      $toastBackendError(error) {
        this.$toast.error(error.message)
      },
      resetPostList: jest.fn(),
      refetchPostList: jest.fn(() => Promise.resolve()),
      reloadConnections: jest.fn(),
    })

    // Blocking ends following both ways, muting ends mine: the follow lists beside it are stale.
    it.each([
      ['muteUser', true],
      ['blockUser', true],
      ['unmuteUser', false],
      ['unblockUser', false],
    ])('%s reloads the follow lists: %s', async (method, reloads) => {
      const ctx = buildCtx(jest.fn().mockResolvedValue())

      await methods[method].call(ctx, { id: 'u9', name: 'Bob' })

      expect(ctx.reloadConnections).toHaveBeenCalledTimes(reloads ? 1 : 0)
    })

    it.each([
      ['muteUser', 'settings.muted-users.muted'],
      ['unmuteUser', 'settings.muted-users.unmuted'],
      ['blockUser', 'settings.blocked-users.blocked'],
      ['unblockUser', 'settings.blocked-users.unblocked'],
    ])('%s says so, naming the user', async (method, key) => {
      const ctx = buildCtx(jest.fn().mockResolvedValue())

      await methods[method].call(ctx, { id: 'u9', name: 'Bob' })

      expect(ctx.$toast.success).toHaveBeenCalledWith(`${key} {"name":"Bob"}`)
    })

    it.each([
      ['muteUser', 'settings.muted-users.muted'],
      ['unmuteUser', 'settings.muted-users.unmuted'],
      ['blockUser', 'settings.blocked-users.blocked'],
      ['unblockUser', 'settings.blocked-users.unblocked'],
    ])('%s names a user without a name as the profile does', async (method, key) => {
      const user = { id: 'u9', name: null }
      const ctx = buildCtx(jest.fn().mockResolvedValue(), user)

      await methods[method].call(ctx, user)

      expect(ctx.$toast.success).toHaveBeenCalledWith(`${key} {"name":"profile.userAnonym"}`)
    })

    it.each([['blockUser'], ['unblockUser']])(
      '%s confirms nothing when it failed, and says why',
      async (method) => {
        const ctx = buildCtx(jest.fn().mockRejectedValue(new Error('block-fail')))

        await methods[method].call(ctx, { id: 'u9', name: 'Bob' })

        expect(ctx.$toast.success).not.toHaveBeenCalled()
        expect(ctx.$toast.error).toHaveBeenCalledWith('block-fail')
        expect(ctx.$apollo.queries.User.refetch).toHaveBeenCalled()
        expect(ctx.reloadConnections).not.toHaveBeenCalled()
      },
    )
  })

  describe('avatarUploaded', () => {
    it('puts the new avatar into the logged-in user of the store, for the avatar menu', () => {
      const avatar = { url: '/uploads/new.jpg' }
      const ctx = { setCurrentUserPartial: jest.fn() }
      methods.avatarUploaded.call(ctx, { UpdateUser: { id: 'u1', name: 'Peter', avatar } })
      expect(ctx.setCurrentUserPartial).toHaveBeenCalledWith({ avatar })
    })
  })

  describe('onFollowHover', () => {
    it('sets followHovered=true when not loading', () => {
      const ctx = { followLoading: false, followHovered: false }
      methods.onFollowHover.call(ctx)
      expect(ctx.followHovered).toBe(true)
    })

    it('leaves followHovered alone while a follow request is in-flight', () => {
      const ctx = { followLoading: true, followHovered: false }
      methods.onFollowHover.call(ctx)
      expect(ctx.followHovered).toBe(false)
    })
  })

  describe('showOrChangeChat', () => {
    it('opens chat for the user when nothing is open yet', () => {
      const showChat = jest.fn()
      const ctx = { getShowChat: { showChat: false }, showChat }
      methods.showOrChangeChat.call(ctx, 'u1')
      expect(showChat).toHaveBeenCalledWith({ showChat: true, chatUserId: 'u1', groupId: null })
    })

    it('switches to a different user chat with a single call', () => {
      const showChat = jest.fn()
      const ctx = { getShowChat: { showChat: true, chatUserId: 'u1' }, showChat }
      methods.showOrChangeChat.call(ctx, 'u2')
      expect(showChat).toHaveBeenCalledTimes(1)
      expect(showChat).toHaveBeenCalledWith({ showChat: true, chatUserId: 'u2', groupId: null })
    })

    it('closes the chat when clicking the same user again (toggle)', () => {
      const showChat = jest.fn()
      const ctx = { getShowChat: { showChat: true, chatUserId: 'u1' }, showChat }
      methods.showOrChangeChat.call(ctx, 'u1')
      expect(showChat).toHaveBeenCalledTimes(1)
      expect(showChat).toHaveBeenCalledWith({ showChat: false, chatUserId: null, groupId: null })
    })
  })

  describe('toggleFollow', () => {
    const buildCtx = ({
      followed,
      isFollowing = false,
      optimisticResult = { success: true },
    } = {}) => {
      const baseUser = {
        id: 'u9',
        followedByCount: followed ? 5 : 4,
        followedByCurrentUser: followed,
        followedBy: followed ? [{ id: 'me' }] : [],
      }
      return {
        followLoading: isFollowing,
        followHovered: true,
        user: { ...baseUser, followedBy: [...baseUser.followedBy] },
        $refs: {},
        reloadConnections: jest.fn(),
        $store: { getters: { 'auth/user': { id: 'me' } } },
        $toast: { error: jest.fn() },
        $t: (k) => k,
        _toggleFollow: jest.fn().mockResolvedValue(optimisticResult),
      }
    }

    it('returns early when followLoading is already true', async () => {
      const ctx = buildCtx({ followed: false, isFollowing: true })
      await methods.toggleFollow.call(ctx)
      expect(ctx._toggleFollow).not.toHaveBeenCalled()
    })

    it('follows: optimistic update + server confirmation', async () => {
      const ctx = buildCtx({
        followed: false,
        optimisticResult: {
          success: true,
          data: {
            followedByCount: 5,
            followedByCurrentUser: true,
          },
        },
      })
      await methods.toggleFollow.call(ctx)
      expect(ctx.user.followedByCurrentUser).toBe(true)
      expect(ctx.user.followedByCount).toBe(5)
      expect(ctx.followLoading).toBe(false)
      expect(ctx.followHovered).toBe(false)
    })

    it('unfollows: optimistic update + server confirmation', async () => {
      const ctx = buildCtx({
        followed: true,
        optimisticResult: {
          success: true,
          data: {
            followedByCount: 4,
            followedByCurrentUser: false,
          },
        },
      })
      await methods.toggleFollow.call(ctx)
      expect(ctx.user.followedByCurrentUser).toBe(false)
      expect(ctx.user.followedByCount).toBe(4)
    })

    it('rolls back the optimistic update on server failure (follow path)', async () => {
      const ctx = buildCtx({ followed: false, optimisticResult: { success: false } })
      const startCount = ctx.user.followedByCount
      await methods.toggleFollow.call(ctx)
      expect(ctx.user.followedByCurrentUser).toBe(false)
      expect(ctx.user.followedByCount).toBe(startCount)
      expect(ctx.$toast.error).toHaveBeenCalledWith('followButton.error')
    })

    it('rolls back the optimistic update on server failure (unfollow path)', async () => {
      const ctx = buildCtx({ followed: true, optimisticResult: { success: false } })
      const startCount = ctx.user.followedByCount
      await methods.toggleFollow.call(ctx)
      expect(ctx.user.followedByCurrentUser).toBe(true)
      expect(ctx.user.followedByCount).toBe(startCount)
    })
  })
})

describe('pages/profile/_id/_slug.vue — computed', () => {
  describe('chatRoomUnreadCount', () => {
    it('falls back to 0 when no chatRoom is set', () => {
      expect(computed.chatRoomUnreadCount.call({ chatRoom: null })).toBe(0)
    })

    it('returns the unread counter from the chatRoom', () => {
      expect(computed.chatRoomUnreadCount.call({ chatRoom: { unreadCount: 4 } })).toBe(4)
    })

    it('falls back to 0 when unreadCount is missing', () => {
      expect(computed.chatRoomUnreadCount.call({ chatRoom: {} })).toBe(0)
    })
  })

  describe('user', () => {
    it('returns the first element of the User array', () => {
      expect(computed.user.call({ User: [{ id: 'u1' }] })).toEqual({ id: 'u1' })
    })

    it('returns {} when User is empty', () => {
      expect(computed.user.call({ User: null })).toEqual({})
    })
  })

  describe('userName', () => {
    it('returns the user name when set', () => {
      expect(computed.userName.call({ user: { name: 'Alice' }, $t: (k) => k })).toBe('Alice')
    })

    it('falls back to the anonym placeholder when no name', () => {
      expect(computed.userName.call({ user: {}, $t: () => 'placeholder' })).toBe('placeholder')
    })
  })

  describe('userSlug', () => {
    it('returns the slug when set', () => {
      expect(computed.userSlug.call({ user: { slug: 's' } })).toBe('s')
    })
    it('returns undefined when slug missing', () => {
      expect(computed.userSlug.call({ user: {} })).toBeUndefined()
    })
  })

  describe('userBadges', () => {
    const policyMock = (badgesEnabled) => ({
      get: (key) => key === 'badgesEnabled' && badgesEnabled,
    })

    it('is null when the badges policy is off', () => {
      const ctx = { $policy: policyMock(false), user: {} }
      expect(computed.userBadges.call(ctx)).toBeNull()
    })

    it('combines badgeVerification with badgeTrophiesSelected when enabled', () => {
      const ctx = {
        $policy: policyMock(true),
        user: { badgeVerification: 'V', badgeTrophiesSelected: ['A', 'B'] },
      }
      expect(computed.userBadges.call(ctx)).toEqual(['V', 'A', 'B'])
    })

    it('handles a missing badgeTrophiesSelected list', () => {
      const ctx = {
        $policy: policyMock(true),
        user: { badgeVerification: 'V' },
      }
      expect(computed.userBadges.call(ctx)).toEqual(['V'])
    })
  })

  describe('myProfile', () => {
    it('returns true when route id matches the logged-in user', () => {
      const ctx = {
        $route: { params: { id: 'me' } },
        $store: { getters: { 'auth/user': { id: 'me' } } },
      }
      expect(computed.myProfile.call(ctx)).toBe(true)
    })

    it('returns false otherwise', () => {
      const ctx = {
        $route: { params: { id: 'someone-else' } },
        $store: { getters: { 'auth/user': { id: 'me' } } },
      }
      expect(computed.myProfile.call(ctx)).toBe(false)
    })
  })

  describe('followIcon / followLabel', () => {
    const icons = { plus: 'plus', check: 'check', close: 'close' }
    const makeCtx = (followedByCurrentUser, followHovered) => ({
      user: { followedByCurrentUser },
      followHovered,
      icons,
      $t: (k) => k,
    })

    it('shows the plus icon and "follow" label when not followed', () => {
      const ctx = makeCtx(false, false)
      expect(computed.followIcon.call(ctx)).toBe('plus')
      expect(computed.followLabel.call(ctx)).toBe('followButton.follow')
    })

    it('shows the check icon and "following" label when followed (not hovered)', () => {
      const ctx = makeCtx(true, false)
      expect(computed.followIcon.call(ctx)).toBe('check')
      expect(computed.followLabel.call(ctx)).toBe('followButton.following')
    })

    it('switches to the close icon and "unfollow" label when followed AND hovered', () => {
      const ctx = makeCtx(true, true)
      expect(computed.followIcon.call(ctx)).toBe('close')
      expect(computed.followLabel.call(ctx)).toBe('followButton.unfollow')
    })
  })

  describe('tabOptions', () => {
    it('builds 3 tabs with counts and disables tabs at count 0', () => {
      const ctx = {
        user: { contributionsCount: 0, commentedCount: 3, shoutedCount: 0 },
        showsShouts: true,
        $t: (k) => k,
      }
      const result = computed.tabOptions.call(ctx)
      expect(result).toHaveLength(3)
      expect(result[0]).toMatchObject({ type: 'post', count: 0, disabled: true })
      expect(result[1]).toMatchObject({ type: 'comment', count: 3, disabled: false })
      expect(result[2]).toMatchObject({ type: 'shout', count: 0, disabled: true })
    })

    it('leaves out the shouts of somebody who keeps them private', () => {
      const ctx = { user: { shoutedCount: 0 }, showsShouts: false, $t: (k) => k }

      expect(computed.tabOptions.call(ctx).map((tab) => tab.type)).toEqual(['post', 'comment'])
    })
  })

  describe('showsShouts', () => {
    // Public unless switched off — an unset setting counts as public, like on the server.
    it.each([
      [false, true, true],
      [false, undefined, true],
      [false, false, false],
      [true, false, true],
    ])('myProfile %s, showShoutsPublicly %s → %s', (myProfile, showShoutsPublicly, shown) => {
      expect(computed.showsShouts.call({ myProfile, user: { showShoutsPublicly } })).toBe(shown)
    })
  })
})

describe('pages/profile/_id/_slug.vue — apollo', () => {
  const { apollo } = ProfileSlug

  describe('User query', () => {
    const i18n = { locale: () => 'en' }

    // User.commentsCount is refused to anybody but the user and user administrators, and a
    // refused field fails the whole profile — so only who may delete the account asks for it.
    it.each([
      [true, true],
      [false, false],
    ])('asks for the comments count when user.delete.any is %s', (canDelete, withCommentsCount) => {
      const ctx = {
        $i18n: i18n,
        $can: (permission) => permission === 'user.delete.any' && canDelete,
      }
      expect(apollo.User.query.call(ctx)).toBe(profileUserQuery(i18n, { withCommentsCount }))
    })
  })

  describe('profilePagePosts query', () => {
    it('wires the query to the profilePagePosts builder, threading the active locale', () => {
      // Non-default locale ('de') so this also proves the live $i18n locale is
      // injected — profilePagePosts('de') is a distinct cached document.
      const i18n = { locale: () => 'de' }
      expect(apollo.profilePagePosts.query.call({ $i18n: i18n })).toBe(profilePagePosts(i18n))
    })

    it('derives variables from the active filter, page size and date ordering', () => {
      const ctx = { filter: { author: { id: 'u1' } }, pageSize: 6 }
      expect(apollo.profilePagePosts.variables.call(ctx)).toEqual({
        filter: { author: { id: 'u1' } },
        first: 6,
        offset: 0,
        orderBy: 'sortDate_desc',
      })
    })

    it('update() writes the returned posts into component state', () => {
      const ctx = { posts: [] }
      apollo.profilePagePosts.update.call(ctx, { profilePagePosts: [{ id: 'p1' }] })
      expect(ctx.posts).toEqual([{ id: 'p1' }])
    })

    it('error() ends the spinner of a list that never loaded with "no posts"', () => {
      const ctx = { posts: null }
      apollo.profilePagePosts.error.call(ctx, new Error('network'))
      expect(ctx.posts).toEqual([])
    })

    it('error() keeps posts that are already shown', () => {
      const ctx = { posts: [{ id: 'p1' }] }
      apollo.profilePagePosts.error.call(ctx, new Error('network'))
      expect(ctx.posts).toEqual([{ id: 'p1' }])
    })
  })
})

// #3330: a user deleted while the profile is open is no longer found when it is asked again.
describe('the user query', () => {
  const result = (answer) => {
    const ctx = { $nuxt: { error: jest.fn() } }
    ProfileSlug.apollo.User.result.call(ctx, answer)
    return ctx.$nuxt.error
  }

  it('shows "profile not found" when the server finds no user any more', () => {
    expect(result({ data: { User: [] }, loading: false })).toHaveBeenCalledWith({
      statusCode: 404,
      key: 'error-pages.profile-not-found',
    })
  })

  it.each([
    ['the user is found', { data: { User: [{ id: 'u1' }] }, loading: false }],
    ['the answer comes from the cache', { data: { User: [] }, loading: true }],
    ['there is no data', { data: undefined, loading: false }],
  ])('shows the profile when %s', (_case, answer) => {
    expect(result(answer)).not.toHaveBeenCalled()
  })
})

// #11418: the first page ends a list shorter than a page, so its infinite loader goes away instead
// of waiting for a second page.
describe('the posts query', () => {
  it('ends the list after a first page shorter than a page', () => {
    const ctx = { hasMore: true, pageSize: 6 }
    ProfileSlug.apollo.profilePagePosts.result.call(ctx, {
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
    ProfileSlug.apollo.profilePagePosts.error.call(ctx, error)
    expect($state.error).toHaveBeenCalledWith(error)
  })
})
