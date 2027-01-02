<template>
  <div id="search-results" class="search-results">
    <div class="search-results__content">
      <!-- search text -->
      <div class="grid-total-search-results">
        <div class="ds-mb-xxx-small ds-mt-xxx-small ds-space-centered">
          <p class="ds-text total-search-results">
            {{ $t('search.for') }}
            <strong>{{ '"' + (search || '') + '"' }}</strong>
          </p>
        </div>
      </div>

      <!-- tabs -->
      <tab-navigation
        :tabs="tabOptions"
        :activeTab="activeTab"
        :aria-label="$t('search.tabsLabel')"
        panel-id="search-results-panel"
        @switch-tab="switchTab"
      />

      <!-- what the open tab shows: always there, so that the tabs never control nothing; named by
           the open tab, or as the search results while none is open (nothing found) -->
      <div
        id="search-results-panel"
        role="tabpanel"
        :aria-labelledby="activeTab ? tabId('search-results-panel', activeTab) : null"
        :aria-label="activeTab ? null : $t('search.title')"
      >
        <!-- search results -->
        <div v-if="!(!activeResourceCount || searchCount === 0)" class="search-results-body">
          <!-- posts -->
          <masonry-grid v-if="activeTab === 'Post'">
            <masonry-grid-item
              v-for="post in activeResources"
              :key="post.id"
              :imageAspectRatio="post.image && post.image.aspectRatio"
            >
              <post-teaser
                :post="post"
                :width="{ base: '100%', md: '100%', xl: '50%' }"
                :showGroupPinned="true"
                @removePostFromList="removePost(post)"
                @pinPost="pinPost(post, refetchPostList)"
                @unpinPost="unpinPost(post, refetchPostList)"
                @pinGroupPost="pinGroupPost(post, refetchPostList)"
                @unpinGroupPost="unpinGroupPost(post, refetchPostList)"
                @pushPost="pushPost(post, refetchPostList)"
                @unpushPost="unpushPost(post, refetchPostList)"
                @toggleObservePost="
                  (postId, value) => toggleObservePost(postId, value, refetchPostList)
                "
              />
            </masonry-grid-item>
          </masonry-grid>
          <!-- users -->
          <div v-if="activeTab === 'User'" class="search-results-list">
            <div v-for="user in activeResources" :key="user.id" class="search-results-list__item">
              <os-card>
                <user-avatar :user="user" />
              </os-card>
            </div>
          </div>
          <!-- groups -->
          <div v-if="activeTab === 'Group'" class="search-results-list">
            <div v-for="group in activeResources" :key="group.id" class="search-results-list__item">
              <group-teaser :group="{ ...group, name: group.groupName }" />
            </div>
          </div>
          <!-- hashtags -->
          <div v-if="activeTab === 'Hashtag'" class="search-results-list">
            <div
              v-for="hashtag in activeResources"
              :key="hashtag.id"
              class="search-results-list__item"
            >
              <os-card>
                <hc-hashtag :id="hashtag.id" />
              </os-card>
            </div>
          </div>

          <client-only>
            <post-list-more
              v-if="activeList.hasMore"
              :key="`${activeTab}-${activeList.listGeneration}`"
              spinner-class="ds-mt-large"
              :message="$t('postList.loadMoreEntriesFailed')"
              @infinite="showMore(activeTab, $event)"
            />
          </client-only>
        </div>

        <!-- no results -->
        <div v-else class="search-results-empty">
          <div class="ds-space-centered">
            <os-empty-state
              src="/img/empty/tasks.svg"
              :message="$t('search.no-results', { search })"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { OsCard, OsEmptyState } from '@ocelot-social/ui'
import postListActions from '~/mixins/postListActions'
import { searchPosts, searchUsers, searchGroups, searchHashtags } from '~/graphql/Search.js'
import MasonryGrid from '~/components/MasonryGrid/MasonryGrid'
import MasonryGridItem from '~/components/MasonryGrid/MasonryGridItem'
import PostTeaser from '~/components/PostTeaser/PostTeaser'
import TabNavigation from '~/components/_new/generic/TabNavigation/TabNavigation'
import { tabId } from '~/components/_new/generic/TabNavigation/tabIds'
import UserAvatar from '~/components/UserAvatar/UserAvatar'
import GroupTeaser from '~/components/Group/GroupTeaser'
import PostListMore from '~/components/PostList/PostListMore'
import {
  deferUntilFirstPage,
  fetchMorePage,
  noteFirstPage,
  noteFirstPageFailed,
  refetchFirstPage,
} from '~/components/utils/UpdateQuery'
import HcHashtag from '~/components/Hashtag/Hashtag'

// The list of each tab: its query, where that has the page, and what it calls its variables.
const LISTS = {
  Post: { query: 'searchPosts', items: 'posts', first: 'firstPosts', offset: 'postsOffset' },
  User: { query: 'searchUsers', items: 'users', first: 'firstUsers', offset: 'usersOffset' },
  Group: { query: 'searchGroups', items: 'groups', first: 'firstGroups', offset: 'groupsOffset' },
  Hashtag: {
    query: 'searchHashtags',
    items: 'hashtags',
    first: 'firstHashtags',
    offset: 'hashtagsOffset',
  },
}
const TABS = Object.keys(LISTS)
// The search without the symbol in front of it, which the server does not get.
const searchText = (search) => (search || '').replace(/^([!@#&])/, '')
const pageKey = (tab) => `${LISTS[tab].query}.${LISTS[tab].items}`

// The hooks that tell a tab's list how its first page went.
const firstPageHooks = (tab) => ({
  result(result) {
    noteFirstPage(this.lists[tab], result, pageKey(tab))
  },
  error(error) {
    noteFirstPageFailed(this.lists[tab], error)
  },
})

export default {
  name: 'SearchResults',
  components: {
    OsEmptyState,
    OsCard,
    TabNavigation,
    MasonryGrid,
    MasonryGridItem,
    PostTeaser,
    PostListMore,
    UserAvatar,
    GroupTeaser,
    HcHashtag,
  },
  mixins: [postListActions],
  props: {
    search: {
      type: String,
    },
    pageSize: {
      type: Number,
      default: 12,
    },
  },
  data() {
    return {
      posts: [],
      users: [],
      groups: [],
      hashtags: [],
      // Deleted here, see removePost.
      removedPostIds: [],

      postCount: 0,
      userCount: 0,
      groupCount: 0,
      hashtagCount: 0,

      // How far each tab's list is read: what UpdateQuery's helpers page through.
      lists: Object.fromEntries(
        TABS.map((tab) => [
          tab,
          { pageSize: this.pageSize, offset: 0, hasMore: true, listGeneration: 0, removed: 0 },
        ]),
      ),

      activeTab: null,
      tabManuallySet: false,
    }
  },
  watch: {
    search(search, previous) {
      // The same for the server, the queries do not run again and would not fill emptied lists.
      if (searchText(search) === searchText(previous) && !search === !previous) return
      this.activeTab = null
      this.tabManuallySet = false
      TABS.forEach(this.resetList)
      this.postCount = 0
      this.userCount = 0
      this.groupCount = 0
      this.hashtagCount = 0
    },
  },
  beforeDestroy() {
    // A page still on its way has nowhere to go then (fetchMorePage).
    TABS.forEach((tab) => {
      this.lists[tab]._isDestroyed = true
    })
  },
  computed: {
    activeResources() {
      if (this.activeTab === 'Post') return this.posts
      if (this.activeTab === 'User') return this.users
      if (this.activeTab === 'Group') return this.groups
      if (this.activeTab === 'Hashtag') return this.hashtags
      return []
    },
    activeResourceCount() {
      if (this.activeTab === 'Post') return this.postCount
      if (this.activeTab === 'User') return this.userCount
      if (this.activeTab === 'Group') return this.groupCount
      if (this.activeTab === 'Hashtag') return this.hashtagCount
      return 0
    },
    activeList() {
      return this.lists[this.activeTab]
    },
    tabOptions() {
      const groupsEnabled = this.$policy.get('groupsEnabled') === true
      return [
        {
          type: 'Post',
          title: this.$t('search.heading.Post', {}, this.postCount),
          count: this.postCount,
          disabled: this.postCount === 0,
        },
        {
          type: 'User',
          title: this.$t('search.heading.User', {}, this.userCount),
          count: this.userCount,
          disabled: this.userCount === 0,
        },
        groupsEnabled && {
          type: 'Group',
          title: this.$t('search.heading.Group', {}, this.groupCount),
          count: this.groupCount,
          disabled: this.groupCount === 0,
        },
        {
          type: 'Hashtag',
          title: this.$t('search.heading.Tag', {}, this.hashtagCount),
          count: this.hashtagCount,
          disabled: this.hashtagCount === 0,
        },
      ].filter(Boolean)
    },
    searchCount() {
      return this.postCount + this.userCount + this.groupCount + this.hashtagCount
    },
  },
  methods: {
    tabId,
    switchTab(tabType) {
      if (this.activeTab !== tabType) {
        this.activeTab = tabType
        this.tabManuallySet = true
      }
    },
    searchVariables(tab, offset = 0) {
      return {
        query: searchText(this.search),
        [LISTS[tab].first]: this.pageSize,
        // With many posts deleted, a list can count back to before its start.
        [LISTS[tab].offset]: Math.max(0, offset),
      }
    },
    resetList(tab) {
      const list = this.lists[tab]
      list.listGeneration += 1
      list.offset = 0
      list.hasMore = true
      list.removed = 0
      this[LISTS[tab].items] = []
    },
    async showMore(tab, $state) {
      const list = this.lists[tab]
      const query = this.$apollo.queries[LISTS[tab].query]
      const retry = () => this.showMore(tab, $state)
      if (deferUntilFirstPage(list, query, { retry, $state, pageKey: pageKey(tab) })) return
      // Left for another tab and back while a page was on its way, the tab has a new loader: its
      // ask waits for that page, so the pages arrive in their order.
      if (list.nextPage) {
        const generation = list.listGeneration
        await list.nextPage
        if (list.listGeneration !== generation) return
        if (!list.hasMore) return $state.complete()
        return retry()
      }
      list.offset += list.pageSize
      list.nextPage = this.readPage(tab, query, $state)
      await list.nextPage
      list.nextPage = null
    },
    async readPage(tab, query, $state) {
      const list = this.lists[tab]
      const { offset, listGeneration } = list
      const isCurrent = () => list.listGeneration === listGeneration
      // The loader hears how the page went only when nothing is missing before it.
      const answers = []
      await fetchMorePage(list, query, {
        variables: this.searchVariables(tab, offset),
        offset,
        $state: {
          loaded: () => answers.push('loaded'),
          complete: () => answers.push('complete'),
          error: (error) => $state.error(error),
        },
        pageKey: pageKey(tab),
      })
      // Started anew, or failed and to be asked for again: there is no page to complete.
      if (!isCurrent() || list.offset !== offset) return this.applyRemoved(list)
      while (list.removed && isCurrent()) {
        this.applyRemoved(list)
        const error = await this.readMovedUp(tab, query, offset)
        if (error) {
          // The next try starts with them, also after what was the last page.
          list.offset -= list.pageSize
          list.hasMore = true
          this.applyRemoved(list)
          return $state.error(error)
        }
      }
      answers.forEach((answer) => $state[answer]())
    },
    // Posts were deleted while the page at `pageOffset` was on its way. If the server read that page
    // after the deletion, as many posts had moved up before it and are in no page: they are read
    // here. If it read it before, these are posts the list has already. Settles with the error, if
    // it fails.
    async readMovedUp(tab, query, pageOffset) {
      const list = this.lists[tab]
      const { offset } = list
      let failure = null
      // Not the list itself: these few posts are no page, and say nothing about its end.
      const posts = {
        pageSize: 0,
        get listGeneration() {
          return list.listGeneration
        },
        get _isDestroyed() {
          return list._isDestroyed
        },
      }
      await fetchMorePage(posts, query, {
        variables: {
          ...this.searchVariables(tab, offset),
          [LISTS[tab].first]: pageOffset - Math.max(0, offset),
        },
        $state: {
          loaded: () => {},
          complete: () => {},
          error: (error) => {
            failure = error
          },
        },
        offset,
        pageKey: pageKey(tab),
      })
      return failure
    },
    applyRemoved(list) {
      list.offset -= list.removed
      list.removed = 0
    },
    // A deleted post is still in the query's answer, which the next page is merged into: update()
    // leaves it out. The server's list is one shorter, so the next page starts one earlier. With a
    // page on its way, that page applies it when it settles (showMore): after a failed one went back
    // by its own offset, and before an ask waiting for it goes on to the next page.
    removePost(post) {
      const list = this.lists.Post
      this.removedPostIds.push(post.id)
      this.posts = this.removePostFromList(post, this.posts)
      list.removed += 1
      if (!list.nextPage) this.applyRemoved(list)
    },
    // Started anew, the list is empty until its first page is there. The answer takes its place
    // here too, as one the same as what the cache had reaches no update().
    async refetchPostList() {
      this.resetList('Post')
      const { listGeneration } = this.lists.Post
      const page = await refetchFirstPage(
        this.lists.Post,
        this.$apollo.queries.searchPosts,
        pageKey('Post'),
      )
      if (this.lists.Post.listGeneration !== listGeneration) return
      if (page && this.posts.length === 0) this.posts = page
    },
  },
  apollo: {
    searchHashtags: {
      query() {
        return searchHashtags
      },
      variables() {
        return this.searchVariables('Hashtag')
      },
      skip() {
        return !this.search
      },
      update({ searchHashtags }) {
        if (!searchHashtags) return
        this.hashtags = searchHashtags.hashtags
        this.hashtagCount = searchHashtags.hashtagCount
        if (
          this.activeTab === null &&
          this.postCount === 0 &&
          this.userCount === 0 &&
          this.groupCount === 0 &&
          this.hashtagCount > 0
        )
          this.activeTab = 'Hashtag'
      },
      ...firstPageHooks('Hashtag'),
      fetchPolicy: 'cache-and-network',
    },
    searchUsers: {
      query() {
        return searchUsers
      },
      variables() {
        return this.searchVariables('User')
      },
      skip() {
        return !this.search
      },
      update({ searchUsers }) {
        if (!searchUsers) return
        this.users = searchUsers.users
        this.userCount = searchUsers.userCount
        if (this.activeTab === null && this.postCount === 0 && this.userCount > 0)
          this.activeTab = 'User'
      },
      ...firstPageHooks('User'),
      fetchPolicy: 'cache-and-network',
    },
    searchPosts: {
      query() {
        return searchPosts
      },
      variables() {
        return this.searchVariables('Post')
      },
      skip() {
        return !this.search
      },
      update({ searchPosts }) {
        if (!searchPosts) return
        this.posts = searchPosts.posts.filter(({ id }) => !this.removedPostIds.includes(id))
        this.postCount = searchPosts.postCount
        if (this.postCount > 0 && !this.tabManuallySet) this.activeTab = 'Post'
      },
      ...firstPageHooks('Post'),
      fetchPolicy: 'cache-and-network',
    },
    searchGroups: {
      query() {
        return searchGroups(this.$i18n)
      },
      variables() {
        return this.searchVariables('Group')
      },
      skip() {
        // With groups switched off the server refuses the query — and during server-side
        // rendering that refusal is the whole page failing, not an empty tab.
        return !this.search || this.$policy.get('groupsEnabled') !== true
      },
      update({ searchGroups }) {
        if (!searchGroups) return
        this.groups = searchGroups.groups
        this.groupCount = searchGroups.groupCount
        if (
          this.activeTab === null &&
          this.postCount === 0 &&
          this.userCount === 0 &&
          this.groupCount > 0
        )
          this.activeTab = 'Group'
      },
      ...firstPageHooks('Group'),
      fetchPolicy: 'cache-and-network',
    },
  },
}
</script>

<style>
.search-results__content {
  flex: 0 0 100%;
  width: 100%;
}
@media (--vp-small-up) {
  .search-results__content {
    flex: 3 0 0;
  }
}
@media (--vp-tablet-up) {
  .search-results__content {
    flex: 5 0 0;
  }
}
@media (--vp-desktop-up) {
  .search-results__content {
    flex: 3 0 0;
  }
}
.search-results {
  > .results {
    padding: var(--space-small);
    background-color: var(--background-color-muted);
    border-radius: 0 var(--border-radius-base) var(--border-radius-base) var(--border-radius-base);

    &.--user {
      width: 100%;
      max-width: 600px;
    }

    &.--empty {
      width: 100%;
      max-width: 600px;
      background-color: transparent;
      border: var(--border-size-base) solid var(--border-color-softer);
    }
  }

  .user-list > .item {
    transition: opacity 0.1s;

    &:not(:last-child) {
      margin-bottom: var(--space-small);
    }

    &:hover {
      opacity: 0.8;
    }
  }

  .group-teaser-card-wrapper {
    padding: 0;
  }
}

.grid-total-search-results {
  padding: 0;
  margin: 0;
}

.search-results-empty {
  padding-top: var(--space-small);

  @media (--vp-mobile) {
    padding-top: var(--space-x-small);
  }
}

.search-results-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr));
  gap: var(--space-small);
  padding-top: var(--space-small);

  @media (--vp-mobile) {
    gap: var(--space-x-small);
    padding-top: var(--space-x-small);
  }
}
</style>
