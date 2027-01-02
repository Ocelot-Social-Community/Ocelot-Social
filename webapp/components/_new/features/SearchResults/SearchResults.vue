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
          <!-- pagination buttons -->
          <div v-if="activeResourceCount > pageSize" class="search-results-pagination">
            <pagination-buttons
              :hasNext="hasNext"
              :showPageCounter="true"
              :hasPrevious="hasPrevious"
              :activePage="activePage"
              :activeResourceCount="activeResourceCount"
              :key="'Top'"
              :pageSize="pageSize"
              @back="previousResults"
              @next="nextResults"
            />
          </div>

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
                @removePostFromList="posts = removePostFromList(post, posts)"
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

          <!-- pagination buttons -->
          <div v-if="activeResourceCount > pageSize" class="search-results-pagination">
            <pagination-buttons
              :hasNext="hasNext"
              :hasPrevious="hasPrevious"
              :activePage="activePage"
              :showPageCounter="true"
              :activeResourceCount="activeResourceCount"
              :key="'Bottom'"
              :pageSize="pageSize"
              :srollTo="'#search-results'"
              @back="previousResults"
              @next="nextResults"
            />
          </div>
        </div>

        <!-- no results -->
        <div v-else class="search-results-empty">
          <div class="ds-space-centered">
            <hc-empty icon="tasks" :message="$t('search.no-results', { search })" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { OsCard } from '@ocelot-social/ui'
import postListActions from '~/mixins/postListActions'
import { searchPosts, searchUsers, searchGroups, searchHashtags } from '~/graphql/Search.js'
import HcEmpty from '~/components/Empty/Empty'
import MasonryGrid from '~/components/MasonryGrid/MasonryGrid'
import MasonryGridItem from '~/components/MasonryGrid/MasonryGridItem'
import PostTeaser from '~/components/PostTeaser/PostTeaser'
import TabNavigation from '~/components/_new/generic/TabNavigation/TabNavigation'
import { tabId } from '~/components/_new/generic/TabNavigation/tabIds'
import UserAvatar from '~/components/UserAvatar/UserAvatar'
import GroupTeaser from '~/components/Group/GroupTeaser'
import PaginationButtons from '~/components/_new/generic/PaginationButtons/PaginationButtons'
import HcHashtag from '~/components/Hashtag/Hashtag'

export default {
  name: 'SearchResults',
  components: {
    OsCard,
    TabNavigation,
    HcEmpty,
    MasonryGrid,
    MasonryGridItem,
    PostTeaser,
    PaginationButtons,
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

      postCount: 0,
      userCount: 0,
      groupCount: 0,
      hashtagCount: 0,

      postPage: 0,
      userPage: 0,
      groupPage: 0,
      hashtagPage: 0,

      activeTab: null,
      tabManuallySet: false,

      firstPosts: this.pageSize,
      firstUsers: this.pageSize,
      firstGroups: this.pageSize,
      firstHashtags: this.pageSize,

      postsOffset: 0,
      usersOffset: 0,
      groupsOffset: 0,
      hashtagsOffset: 0,
    }
  },
  watch: {
    search() {
      this.activeTab = null
      this.tabManuallySet = false
      this.clearPage()
      this.postsOffset = 0
      this.usersOffset = 0
      this.groupsOffset = 0
      this.hashtagsOffset = 0
      this.postCount = 0
      this.userCount = 0
      this.groupCount = 0
      this.hashtagCount = 0
      this.posts = []
      this.users = []
      this.groups = []
      this.hashtags = []
    },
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
    activePage() {
      if (this.activeTab === 'Post') return this.postPage
      if (this.activeTab === 'User') return this.userPage
      if (this.activeTab === 'Group') return this.groupPage
      if (this.activeTab === 'Hashtag') return this.hashtagPage
      return 0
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
    hasPrevious() {
      if (this.activeTab === 'Post') return this.postsOffset > 0
      if (this.activeTab === 'User') return this.usersOffset > 0
      if (this.activeTab === 'Group') return this.groupsOffset > 0
      if (this.activeTab === 'Hashtag') return this.hashtagsOffset > 0
      return false
    },
    hasNext() {
      if (this.activeTab === 'Post') return (this.postPage + 1) * this.pageSize < this.postCount
      if (this.activeTab === 'User') return (this.userPage + 1) * this.pageSize < this.userCount
      if (this.activeTab === 'Group') return (this.groupPage + 1) * this.pageSize < this.groupCount
      if (this.activeTab === 'Hashtag')
        return (this.hashtagPage + 1) * this.pageSize < this.hashtagCount
      return false
    },
    searchCount() {
      return this.postCount + this.userCount + this.groupCount + this.hashtagCount
    },
  },
  methods: {
    tabId,
    clearPage() {
      this.postPage = 0
      this.userPage = 0
      this.groupPage = 0
      this.hashtagPage = 0
    },
    switchTab(tabType) {
      if (this.activeTab !== tabType) {
        this.activeTab = tabType
        this.tabManuallySet = true
      }
    },
    previousResults() {
      switch (this.activeTab) {
        case 'Post':
          this.postPage--
          this.postsOffset = this.postPage * this.pageSize
          break
        case 'User':
          this.userPage--
          this.usersOffset = this.userPage * this.pageSize
          break
        case 'Group':
          this.groupPage--
          this.groupsOffset = this.groupPage * this.pageSize
          break
        case 'Hashtag':
          this.hashtagPage--
          this.hashtagsOffset = this.hashtagPage * this.pageSize
          break
      }
    },
    nextResults() {
      // scroll to top??
      switch (this.activeTab) {
        case 'Post':
          this.postPage++
          this.postsOffset += this.pageSize
          break
        case 'User':
          this.userPage++
          this.usersOffset += this.pageSize
          break
        case 'Group':
          this.groupPage++
          this.groupsOffset += this.pageSize
          break
        case 'Hashtag':
          this.hashtagPage++
          this.hashtagsOffset += this.pageSize
          break
      }
    },
    refetchPostList() {
      this.$apollo.queries.searchPosts.refetch()
    },
  },
  apollo: {
    searchHashtags: {
      query() {
        return searchHashtags
      },
      variables() {
        const { firstHashtags, hashtagsOffset, search } = this
        return {
          query: search.replace(/^([!@#&])/, ''),
          firstHashtags,
          hashtagsOffset,
        }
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
      fetchPolicy: 'cache-and-network',
    },
    searchUsers: {
      query() {
        return searchUsers
      },
      variables() {
        const { firstUsers, usersOffset, search } = this
        return {
          query: search.replace(/^([!@#&])/, ''),
          firstUsers,
          usersOffset,
        }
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
      fetchPolicy: 'cache-and-network',
    },
    searchPosts: {
      query() {
        return searchPosts
      },
      variables() {
        const { firstPosts, postsOffset, search } = this
        return {
          query: search.replace(/^([!@#&])/, ''),
          firstPosts,
          postsOffset,
        }
      },
      skip() {
        return !this.search
      },
      update({ searchPosts }) {
        if (!searchPosts) return
        this.posts = searchPosts.posts
        this.postCount = searchPosts.postCount
        if (this.postCount > 0 && !this.tabManuallySet) this.activeTab = 'Post'
      },
      fetchPolicy: 'cache-and-network',
    },
    searchGroups: {
      query() {
        return searchGroups(this.$i18n)
      },
      variables() {
        const { firstGroups, groupsOffset, search } = this
        return {
          query: search.replace(/^([!@#&])/, ''),
          firstGroups,
          groupsOffset,
        }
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

.search-results-pagination {
  padding-top: var(--space-small);
  display: flex;
  justify-content: center;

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
