<template>
  <div>
    <!-- hashtag filter -->
    <div v-if="hashtag" class="hashtag-filter-bar">
      <hashtags-filter :hashtag="hashtag" @clearSearch="clearSearch" />
    </div>

    <!-- feed top row: filter (left) + create post (right) -->
    <div class="feed-top-row">
      <div
        v-if="SHOW_CONTENT_FILTER_MASONRY_GRID"
        class="filterButtonMenu"
        :class="{ 'hide-filter': hideByScroll }"
      >
        <os-button
          class="my-filter-button"
          v-if="
            !postsFilter['postType_in'] &&
            !postsFilter['categories_some'] &&
            !postsFilter['author'] &&
            !postsFilter['postsInMyGroups']
          "
          variant="primary"
          appearance="filled"
          size="sm"
          @click="showFilter = !showFilter"
        >
          <template #suffix>
            <os-icon :icon="filterButtonIcon" />
          </template>
          {{ $t('contribution.filterMasonryGrid.noFilter') }}
        </os-button>

        <header-button
          v-if="filteredPostTypes.includes('Article')"
          :title="$t('contribution.filterMasonryGrid.onlyArticles')"
          :clickButton="openFilterMenu"
          :titleRemove="$t('filter-menu.deleteFilter')"
          :clickRemove="resetPostType"
        />

        <header-button
          v-if="filteredPostTypes.includes('Event')"
          :title="$t('contribution.filterMasonryGrid.onlyEvents')"
          :clickButton="openFilterMenu"
          :titleRemove="$t('filter-menu.deleteFilter')"
          :clickRemove="resetPostType"
        />

        <header-button
          v-if="postsFilter['categories_some']"
          :title="$t('contribution.filterMasonryGrid.myTopics')"
          :clickButton="openFilterMenu"
          :titleRemove="$t('filter-menu.deleteFilter')"
          :clickRemove="resetCategories"
        />

        <header-button
          v-if="postsFilter['author']"
          :title="$t('contribution.filterMasonryGrid.myFriends')"
          :clickButton="openFilterMenu"
          :titleRemove="$t('filter-menu.deleteFilter')"
          :clickRemove="resetByFollowed"
        />

        <header-button
          v-if="postsFilter['postsInMyGroups']"
          :title="$t('contribution.filterMasonryGrid.myGroups')"
          :clickButton="openFilterMenu"
          :titleRemove="$t('filter-menu.deleteFilter')"
          :clickRemove="resetByGroups"
        />
        <div v-if="showDonations" class="donation-mobile-only">
          <donation-info :goal="goal" :progress="progress" />
        </div>
        <layout-toggle v-model="singleColumn" />
        <div id="my-filter" v-if="showFilter">
          <div @mouseleave="mouseLeaveFilterMenu">
            <filter-menu-component @showFilterMenu="showFilterMenu" />
          </div>
        </div>
      </div>
      <layout-toggle v-if="!SHOW_CONTENT_FILTER_MASONRY_GRID" v-model="singleColumn" />
      <div v-if="showDonations && !SHOW_CONTENT_FILTER_MASONRY_GRID" class="donation-mobile-only">
        <donation-info :goal="goal" :progress="progress" />
      </div>
      <client-only>
        <os-button
          :as="$can('post.create') ? 'nuxt-link' : 'button'"
          :to="{ name: 'post-create-type' }"
          :class="{ 'permission-denied': !$can('post.create') }"
          :aria-disabled="!$can('post.create')"
          :aria-label="$t('contribution.newPost')"
          v-os-tooltip="{
            content: $can('post.create')
              ? $t('contribution.newPost')
              : $t('permissions.deniedHint'),
            placement: 'left',
          }"
          class="post-add-button"
          variant="primary"
          appearance="filled"
          circle
          size="xl"
        >
          <template #icon>
            <os-icon :icon="icons.plus" size="lg" />
          </template>
        </os-button>
      </client-only>
    </div>

    <div
      v-if="showDonations"
      class="newsfeed-controls"
      :class="{ 'newsfeed-controls--no-filter': !SHOW_CONTENT_FILTER_MASONRY_GRID }"
    >
      <div class="top-info-bar donation-desktop-only">
        <donation-info :goal="goal" :progress="progress" />
      </div>
    </div>
    <!-- content grid -->
    <!-- data-dock-anchor: the dock lines its content up with the first card of the grid -->
    <masonry-grid
      data-dock-anchor=".os-card"
      :single-column="singleColumn"
      :class="[
        !showDonations ? 'grid-margin-top' : '',
        !isMobile && !singleColumn && posts.length <= 2 ? 'grid-column-helper' : '',
      ]"
    >
      <!-- skeleton placeholders while loading -->
      <template v-if="$apollo.loading && posts.length === 0">
        <masonry-grid-item v-for="n in 6" :key="'skeleton-' + n" :imageAspectRatio="1.5">
          <post-teaser-skeleton />
        </masonry-grid-item>
      </template>
      <!-- Started anew on the client (a post pinned, …): its first page is on the way. Not on the
           server, which renders the list it has, and a spinner there made Vue throw the page
           away when it hydrates (#6442). -->
      <template v-else-if="refetchingPosts">
        <div style="grid-row-end: span 2; grid-column: 1 / -1">
          <div style="text-align: center; padding: 48px 0">
            <os-spinner size="lg" :aria-label="$t('client-only.loading')" />
          </div>
        </div>
      </template>
      <!-- news feed -->
      <template v-else-if="hasResults">
        <masonry-grid-item
          v-for="post in posts"
          :key="post.id"
          :imageAspectRatio="post.image && post.image.aspectRatio"
        >
          <post-teaser
            :post="post"
            :single-column="singleColumn"
            :postsFilter="postsFilter['categories_some']"
            @removePostFromList="posts = removePostFromList(post, posts)"
            @pinPost="pinPost(post, refetchPostList)"
            @unpinPost="unpinPost(post, refetchPostList)"
            @pinGroupPost="pinGroupPost(post, refetchPostList)"
            @unpinGroupPost="unpinGroupPost(post, refetchPostList)"
            @removeFromGroup="removePostFromGroup(post, refetchPostList)"
            @pushPost="pushPost(post, refetchPostList)"
            @unpushPost="unpushPost(post, refetchPostList)"
            @toggleObservePost="
              (postId, value) => toggleObservePost(postId, value, refetchPostList)
            "
          />
        </masonry-grid-item>
      </template>
      <template v-else>
        <div style="grid-row-end: span 2; grid-column: 1 / -1">
          <hc-empty icon="docs" />
          <p class="ds-text ds-text-center">{{ $t('index.no-results') }}</p>
          <p class="ds-text ds-text-center">{{ $t('index.change-filter-settings') }}</p>
        </div>
      </template>
    </masonry-grid>

    <!-- infinite loading -->
    <client-only>
      <post-list-more
        :key="listGeneration"
        v-if="hasMore"
        spinner-class="ds-mt-large"
        @infinite="showMoreContributions"
      />
    </client-only>
  </div>
</template>

<script>
import { OsButton, OsIcon, OsSpinner } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'
import postListActions from '~/mixins/postListActions'
import mobile from '~/mixins/mobile'
import DonationInfo from '~/components/DonationInfo/DonationInfo.vue'
import HashtagsFilter from '~/components/HashtagsFilter/HashtagsFilter.vue'
import HcEmpty from '~/components/Empty/Empty'
import PostTeaser from '~/components/PostTeaser/PostTeaser.vue'
import PostTeaserSkeleton from '~/components/PostTeaser/PostTeaserSkeleton.vue'
import MasonryGrid from '~/components/MasonryGrid/MasonryGrid.vue'
import MasonryGridItem from '~/components/MasonryGrid/MasonryGridItem.vue'
import HeaderButton from '~/components/FilterMenu/HeaderButton'
import LayoutToggle from '~/components/LayoutToggle/LayoutToggle'
import { mapGetters, mapMutations } from 'vuex'
import { DonationsQuery } from '~/graphql/Donations'
import { filterPosts } from '~/graphql/PostQuery.js'
import {
  deferUntilFirstPage,
  fetchMorePage,
  noteFirstPage,
  noteFirstPageFailed,
  refetchFirstPage,
} from '~/components/utils/UpdateQuery'
import PostListMore from '~/components/PostList/PostListMore'
import FilterMenuComponent from '~/components/FilterMenu/FilterMenuComponent'
import GetCategories from '~/mixins/getCategoriesMixin.js'

export default {
  components: {
    DonationInfo,
    PostListMore,
    HashtagsFilter,
    OsButton,
    OsIcon,
    OsSpinner,
    PostTeaser,
    PostTeaserSkeleton,
    HcEmpty,
    MasonryGrid,
    MasonryGridItem,
    FilterMenuComponent,
    HeaderButton,
    LayoutToggle,
  },
  mixins: [postListActions, mobile(), GetCategories],
  data() {
    const { hashtag = null } = this.$route.query
    return {
      hideByScroll: false,
      prevScrollpos: 0,
      showFilter: false,
      developerNoAutoClosingFilterMenu: false, // stops automatic closing of filter menu for developer purposes: default is 'false'
      showDonations: false,
      goal: 15000,
      progress: 7000,
      posts: [],
      // What refetchPostList waits for, while it does: its first page, with a spinner meanwhile.
      refetchingPosts: null,
      hasMore: true,
      // initialize your apollo data
      offset: 0,
      // Counted up whenever the list starts anew: its loader and its pages belong to one list.
      listGeneration: 0,
      pageSize: 12,
      hashtag,
      singleColumn: false,
    }
  },
  computed: {
    ...mapGetters({
      filteredPostTypes: 'posts/filteredPostTypes',
      postsFilter: 'posts/filter',
      orderBy: 'posts/orderBy',
    }),
    // Layout toggle served by the network policy (formerly a branding constant).
    SHOW_CONTENT_FILTER_MASONRY_GRID() {
      return this.$policy.get('showContentFilterMasonryGrid') === true
    },
    filterButtonIcon() {
      return this.showFilter ? this.icons.angleUp : this.icons.angleDown
    },
    finalFilters() {
      let filter = this.postsFilter
      if (this.hashtag) {
        filter = {
          ...filter,
          tags_some: { id: this.hashtag },
        }
      }
      return filter
    },
    hasResults() {
      return this.$apollo.loading || (this.posts && this.posts.length > 0)
    },
    categoryId() {
      return this.$route.query && this.$route.query.categoryId ? this.$route.query.categoryId : null
    },
  },
  watch: {
    '$route.query.hashtag'(value) {
      this.hashtag = value || null
      this.resetPostList()
    },
    postsFilter() {
      this.resetPostList()
    },
  },
  created() {
    this.icons = iconRegistry
  },
  mounted() {
    try {
      const stored = localStorage.getItem('ocelot-layout-single-column')
      if (stored !== null) {
        this.singleColumn = stored === 'true'
      }
    } catch (e) {
      // localStorage not available
    }
    if (this.categoryId) {
      this.resetCategories()
      this.toggleCategory(this.categoryId)
    }
    document.addEventListener('click', this.showFilterMenu)
    window.addEventListener('scroll', this.handleScroll)
  },
  beforeDestroy() {
    document.removeEventListener('click', this.showFilterMenu)
    window.removeEventListener('scroll', this.handleScroll)
  },
  methods: {
    ...mapMutations({
      resetPostType: 'posts/RESET_POST_TYPE',
      resetByFollowed: 'posts/TOGGLE_FILTER_BY_FOLLOWED',
      resetByGroups: 'posts/TOGGLE_FILTER_BY_MY_GROUPS',
      resetCategories: 'posts/RESET_CATEGORIES',
      toggleCategory: 'posts/TOGGLE_CATEGORY',
    }),
    openFilterMenu() {
      this.showFilter = !this.showFilter
    },
    mouseLeaveFilterMenu() {
      if (this.developerNoAutoClosingFilterMenu) return
      this.showFilter = false
    },
    showFilterMenu(e) {
      if (!e || (!e.target.closest('#my-filter') && !e.target.closest('.my-filter-button'))) {
        if (!this.showFilter) return
        this.showFilter = false
      }
    },
    handleScroll() {
      const currentScrollPos = window.pageYOffset
      if (this.prevScrollpos > 50) {
        if (this.prevScrollpos > currentScrollPos) {
          this.hideByScroll = false
        } else {
          if (!this.showFilter) {
            this.hideByScroll = true
          }
        }
      }
      this.prevScrollpos = currentScrollPos
    },
    clearSearch() {
      this.hashtag = null
      const query = { ...this.$route.query }
      delete query.hashtag
      this.$router.replace({ query })
    },
    href(post) {
      return this.$router.resolve({
        name: 'post-id-slug',
        params: { id: post.id, slug: post.slug },
      }).href
    },
    showMoreContributions($state) {
      const { Post: PostQuery } = this.$apollo.queries
      const retry = () => this.showMoreContributions($state)
      if (deferUntilFirstPage(this, PostQuery, { retry, $state, pageKey: 'Post' })) return
      this.offset += this.pageSize
      fetchMorePage(this, PostQuery, {
        variables: {
          offset: this.offset,
          filter: this.finalFilters,
          first: this.pageSize,
          orderBy: ['pinned_asc', this.orderBy],
        },
        $state,
        pageKey: 'Post',
      })
    },
    resetPostList() {
      this.listGeneration += 1
      this.offset = 0
      this.posts = []
      this.hasMore = true
      // A refetch still on its way is for the list before: no spinner over the new one.
      this.refetchingPosts = null
    },
    // Started anew, the list is empty until its first page is there: a spinner meanwhile, not
    // "no posts". The answer takes its place here too, as one the same as what the cache had
    // reaches no update().
    refetchPostList() {
      this.resetPostList()
      const refetching = {}
      this.refetchingPosts = refetching
      return refetchFirstPage(this, this.$apollo.queries.Post, 'Post').then((page) => {
        // The list was started anew meanwhile (another filter): the answer is not for it.
        if (this.refetchingPosts !== refetching) return
        this.refetchingPosts = null
        if (page && this.posts.length === 0) this.posts = page
      })
    },
  },
  apollo: {
    Donations: {
      query() {
        return DonationsQuery()
      },
      update({ Donations }) {
        if (!Donations) return
        const { showDonations, goal, progress } = Donations
        this.showDonations = showDonations
        this.goal = goal
        this.progress = progress < goal ? progress : goal
      },
    },
    Post: {
      query() {
        return filterPosts()
      },
      variables() {
        return {
          filter: this.finalFilters,
          first: this.pageSize,
          orderBy: ['pinned_asc', this.orderBy],
          offset: 0,
        }
      },
      update({ Post }) {
        // Keep `posts` an array even on a null/partial Apollo response — the
        // template reads `posts.length` unguarded (skeleton + grid class).
        this.posts = Post || []
      },
      result(result) {
        noteFirstPage(this, result, 'Post')
      },
      // A failed first page: its loader, waiting for it, offers to try again.
      error(error) {
        noteFirstPageFailed(this, error)
      },
      fetchPolicy: 'cache-and-network',
    },
  },
}
</script>

<style>
.hide-filter {
  display: none;
}

@media (--vp-mobile) {
  .feed-top-row {
    padding-top: var(--space-small);
  }
}

.hashtag-filter-bar {
  margin-top: calc(-1 * var(--space-x-small));
  margin-bottom: var(--space-small);
}

.feed-top-row {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-top: -8px;
}

.filterButtonMenu {
  flex: 1 1 auto;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.post-add-button.os-button {
  height: 54px;
  width: 54px;
  min-height: 54px;
  min-width: 54px;
  box-shadow: var(--box-shadow-x-large);
  z-index: var(--z-index-sticky-float);
  position: fixed;
  right: max(20px, calc((100vw - var(--container-max-width-x-large)) / 2 + 52px));
  top: 88px;
  transition: top 0.3s ease;
}

.hashtag-filter-bar + .feed-top-row .post-add-button.os-button {
  top: 146px;
}

.main-navigation:has(.hide-navbar) ~ .ds-container .post-add-button.os-button {
  top: 20px;
}

.top-info-bar {
  display: flex;
  align-items: center;
}
.newsfeed-controls {
  margin-top: 0;

  .donation-info {
    margin-top: 4px;
  }

  .top-info-bar {
    padding-right: 70px;
  }
}
.main-container .grid-column-helper {
  grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 357px)) !important;
}

#my-filter {
  max-width: 1028px;
  background-color: var(--background-color-base);
  box-shadow: var(--shadow-color-raised) 1px 9px 15px 1px;
  max-height: 950px;
  overflow: auto;
  padding-bottom: 0px;
  z-index: var(--z-index-page-submenu);
}
.grid-margin-top {
  margin-top: 4px;
}
@media screen and (min-height: 401px) {
  #my-filter {
    max-height: 330px;
  }
}
@media screen and (min-height: 501px) {
  #my-filter {
    max-height: 440px;
  }
}
@media screen and (min-height: 601px) {
  #my-filter {
    max-height: 550px;
  }
}
@media screen and (min-height: 701px) {
  #my-filter {
    max-height: 640px;
  }
}
@media screen and (min-height: 801px) {
  #my-filter {
    max-height: 750px;
  }
}
@media screen and (min-height: 950px) {
  #my-filter {
    max-height: 830px;
  }
}
@media screen and (min-height: 1025px) {
  #my-filter {
    max-height: 870px;
  }
}
@media screen and (min-width: 800px) and (min-height: 500px) {
  #my-filter {
    padding-bottom: 80px;
  }
}
.donation-mobile-only {
  display: none;

  .donation-info {
    margin: 0;
  }

  .progress-bar-component {
    top: 0;
  }
}

@media (max-width: 639px) {
  .donation-mobile-only {
    display: block;
  }

  .donation-desktop-only {
    display: none;
  }

  .post-add-button.os-button {
    top: 67px;
  }

  .hashtag-filter-bar + .feed-top-row .post-add-button.os-button {
    top: 125px;
  }

  .newsfeed-controls {
    margin-top: 8px;
  }
}
</style>
