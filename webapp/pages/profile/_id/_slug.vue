<template>
  <div>
    <div class="ds-mb-large"></div>
    <div v-if="user" class="ds-flex ds-flex-gap-base profile-layout">
      <div class="profile-layout__sidebar">
        <os-card
          :class="{ 'disabled-content': user.disabled }"
          style="position: relative; height: auto; overflow: visible"
        >
          <avatar-uploader
            v-if="myProfile"
            :profile="user"
            :updateMutation="updateUserMutation"
            @uploaded="avatarUploaded"
          >
            <os-avatar v-bind="avatarProps(user)" class="profile-page-avatar" size="xl" />
          </avatar-uploader>
          <os-avatar v-else v-bind="avatarProps(user)" class="profile-page-avatar" size="xl" />
          <!-- Menu -->
          <client-only>
            <content-menu
              placement="bottom-end"
              resource-type="user"
              :resource="user"
              :is-owner="myProfile"
              class="user-content-menu"
              @mute="muteUser"
              @unmute="unmuteUser"
              @block="blockUser"
              @unblock="unblockUser"
              @delete="deleteUser"
            />
          </client-only>
          <div class="ds-my-small">
            <h3 class="ds-heading ds-heading-h3 ds-heading-align-center ds-heading-no-margin">
              {{ userName }}
            </h3>
            <p class="ds-text ds-text-center ds-text-soft">
              {{ `@${userSlug}` }}
            </p>
            <!-- user location — clickable when the map below exists, to jump
                 straight to it instead of making people scroll and hunt for
                 it themselves. Mirrors the group profile page's own pattern. -->
            <button
              v-if="user.location"
              type="button"
              class="location-info-button"
              :title="$t('common.scrollToLocationMap')"
              @click="scrollToLocationMap"
            >
              <location-info :location-data="user.location" :is-owner="myProfile" size="small" />
            </button>
            <p class="ds-text ds-text-center ds-text-soft ds-text-size-small">
              {{ $t('profile.memberSince') }} {{ user.createdAt | date('monthYear') }}
            </p>
          </div>
          <div v-if="userBadges && userBadges.length" class="ds-my-x-small">
            <a v-if="myProfile" href="/settings/badges" class="badge-edit-link">
              <hc-badges :badges="userBadges" />
            </a>
            <hc-badges v-if="!myProfile" :badges="userBadges" />
          </div>
          <div class="ds-flex">
            <div class="ds-flex-item">
              <os-number
                :count="user.followedByCount"
                :label="$t('profile.followers')"
                :animated="true"
              />
            </div>
            <div class="ds-flex-item">
              <os-number
                :count="user.followingCount"
                :label="$t('profile.following')"
                :animated="true"
              />
            </div>
          </div>
          <div v-if="!myProfile" class="action-buttons">
            <os-button
              v-if="user.isBlocked"
              variant="primary"
              appearance="outline"
              full-width
              @click="unblockUser(user)"
            >
              {{ $t('settings.blocked-users.unblock') }}
            </os-button>
            <os-button
              v-if="user.isMuted"
              variant="primary"
              appearance="outline"
              full-width
              @click="unmuteUser(user)"
            >
              {{ $t('settings.muted-users.unmute') }}
            </os-button>
            <!-- Not across a block, in either direction: the backend refuses to follow then. -->
            <os-button
              v-if="!user.isMuted && !user.blocked"
              data-test="follow-btn"
              :variant="user.followedByCurrentUser && followHovered ? 'danger' : 'primary'"
              :appearance="user.followedByCurrentUser && !followHovered ? 'filled' : 'outline'"
              :disabled="!user.id"
              :loading="followLoading"
              :aria-pressed="user.followedByCurrentUser"
              full-width
              @mouseenter="onFollowHover"
              @mouseleave="followHovered = false"
              @focus="onFollowHover"
              @blur="followHovered = false"
              @click.prevent="toggleFollow"
            >
              <template #icon>
                <os-icon :icon="followIcon" />
              </template>
              {{ followLabel }}
            </os-button>
            <os-button
              data-test="chat-btn"
              variant="primary"
              appearance="outline"
              full-width
              v-os-tooltip="{
                content: $t('chat.userProfileButton.tooltip', { name: userName }),
                placement: 'bottom-start',
              }"
              @click="showOrChangeChat(user.id)"
            >
              <template #icon>
                <os-counter-icon
                  :icon="icons.chatBubble"
                  :count="chatRoomUnreadCount"
                  variant="danger"
                />
              </template>
              {{ $t('chat.userProfileButton.label') }}
            </os-button>
          </div>
          <template v-if="user.about">
            <hr />
            <div class="ds-mt-small ds-mb-small">
              <p class="ds-text ds-text-center ds-text-soft ds-text-size-small hyphenate-text">
                {{ user.about }}
              </p>
            </div>
          </template>
        </os-card>
        <template v-if="user.location">
          <div class="ds-mb-large"></div>
          <os-card ref="locationMapCard" class="profile-location-map">
            <location-picker-map
              :location="user.location"
              :editable="false"
              :user-id="user.id"
              :marker-color-token="
                myProfile ? '--color-map-marker-current-user' : '--color-map-marker-user'
              "
              height="307px"
            />
          </os-card>
        </template>
        <div class="ds-mb-large"></div>
        <h3 class="ds-heading ds-heading-h3 ds-heading-soft ds-text-center ds-mb-x-small">
          {{ $t('profile.network.title') }}
        </h3>
        <follow-list
          ref="followListFollowedBy"
          v-if="user && user.id"
          :user-id="user.id"
          :user-name="userName"
          type="followedBy"
        />
        <div class="ds-mb-large"></div>
        <follow-list
          ref="followListFollowing"
          v-if="user && user.id"
          :user-id="user.id"
          :user-name="userName"
          type="following"
        />
        <div class="ds-mb-large"></div>
        <group-member-list
          v-if="user.id && $policy.get('groupsEnabled')"
          :user-id="user.id"
          :user-name="userName"
          :my-profile="myProfile"
        />
        <social-media :user-name="userName" :user="user" />
      </div>

      <div class="profile-layout__main">
        <tab-navigation
          :tabs="tabOptions"
          :activeTab="tabActive"
          :aria-label="$t('profile.tabsLabel')"
          class="ds-mb-large"
          panel-id="profile-panel"
          @switch-tab="handleTab"
        />

        <!-- what the open tab shows -->
        <div
          id="profile-panel"
          role="tabpanel"
          :aria-labelledby="tabId('profile-panel', tabActive)"
        >
          <div v-if="myProfile" class="profile-post-add-button-container">
            <os-button
              :as="$can('post.create') ? 'nuxt-link' : 'button'"
              :to="{ name: 'post-create-type' }"
              :class="{ 'permission-denied': !$can('post.create') }"
              :aria-disabled="!$can('post.create')"
              v-os-tooltip="{
                content: $can('post.create')
                  ? $t('contribution.newPost')
                  : $t('permissions.deniedHint'),
                placement: 'left',
              }"
              class="profile-post-add-button"
              variant="primary"
              appearance="filled"
              circle
              :aria-label="$t('contribution.newPost')"
            >
              <template #icon>
                <os-icon :icon="icons.plus" />
              </template>
            </os-button>
          </div>

          <masonry-grid>
            <template v-if="posts && posts.length">
              <masonry-grid-item
                v-for="post in posts"
                :key="post.id"
                :imageAspectRatio="post.image && post.image.aspectRatio"
              >
                <post-teaser
                  :post="post"
                  :width="{ base: '100%', md: '100%', xl: '50%' }"
                  @removePostFromList="postRemoved(post)"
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
            </template>
            <!-- Not loaded yet — not "any query of this page is loading": the server has every
                 result when it renders, while on the client other queries can still be running
                 when it hydrates, and a spinner where the server rendered "no posts" made Vue
                 throw the whole page away (#6442). -->
            <template v-else-if="posts === null">
              <div style="grid-row-end: span 4; grid-column: 1 / -1">
                <div style="text-align: center; padding: 48px 0">
                  <os-spinner size="lg" :aria-label="$t('client-only.loading')" />
                </div>
              </div>
            </template>
            <template v-else>
              <div style="grid-row-end: span 4; grid-column: 1 / -1">
                <hc-empty margin="xx-large" icon="file" />
              </div>
            </template>
          </masonry-grid>
          <client-only>
            <post-list-more
              :key="listGeneration"
              v-if="hasMore"
              @infinite="showMoreContributions"
            />
          </client-only>
        </div>
      </div>
    </div>

    <os-confirm-dialog
      v-if="deleteUserData"
      :open="showDeleteModal"
      :title="$t('settings.deleteUserAccount.accountWarningIsAdmin')"
      :confirm-label="$t('settings.deleteUserAccount.name')"
      :cancel-label="$t('actions.cancel')"
      :close-label="$t('actions.close')"
      :confirm-icon="icons.exclamationCircle"
      variant="danger"
      :loading="deleteLoading"
      @confirm="confirmDeleteUser"
      @cancel="cancelDeleteUser"
    >
      <p>{{ $t('settings.deleteUserAccount.infoAdmin') }}</p>
      <div class="ds-flex" style="margin-top: 0.75rem">
        <div style="flex: 0 0 50%; width: 50%">
          <user-avatar :user="deleteUserData" :link-to-profile="false" :show-popover="false" />
        </div>
        <div style="flex: 0 0 20%; width: 20%">
          <p class="ds-text ds-text-size-small">
            <strong>{{ $t('modals.deleteUser.created') }}</strong>
            <br />
            <date-time :date-time="deleteUserData.createdAt" />
          </p>
        </div>
        <div style="flex: 0 0 15%; width: 15%">
          <p class="ds-text ds-text-size-small">
            <strong>{{ $t('common.post', null, deleteUserData.contributionsCount) }}</strong>
            <br />
            {{ deleteUserData.contributionsCount }}
          </p>
        </div>
        <div style="flex: 0 0 15%; width: 15%">
          <p class="ds-text ds-text-size-small">
            <strong>{{ $t('common.comment', null, deleteUserData.commentsCount) }}</strong>
            <br />
            {{ deleteUserData.commentsCount }}
          </p>
        </div>
      </div>
    </os-confirm-dialog>
  </div>
</template>

<script>
import {
  OsAvatar,
  OsButton,
  OsCard,
  OsConfirmDialog,
  OsCounterIcon,
  OsIcon,
  OsNumber,
  OsSpinner,
} from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'
import gql from 'graphql-tag'
import uniqBy from 'lodash/uniqBy'
import { mapGetters, mapMutations } from 'vuex'
import postListActions from '~/mixins/postListActions'
import PostTeaser from '~/components/PostTeaser/PostTeaser.vue'
import { useFollowUser } from '~/composables/useFollowUser'
import HcBadges from '~/components/Badges.vue'
import FollowList from '~/components/features/ProfileList/FollowList'
import GroupMemberList from '~/components/features/ProfileList/GroupMemberList'
import HcEmpty from '~/components/Empty/Empty'
import ContentMenu from '~/components/ContentMenu/ContentMenu'
import AvatarUploader from '~/components/Uploader/AvatarUploader'
import { avatarProps } from '~/utils/avatarProps'
import MasonryGrid from '~/components/MasonryGrid/MasonryGrid.vue'
import MasonryGridItem from '~/components/MasonryGrid/MasonryGridItem.vue'
import TabNavigation from '~/components/_new/generic/TabNavigation/TabNavigation'
import { tabId } from '~/components/_new/generic/TabNavigation/tabIds'
import { profilePagePosts } from '~/graphql/PostQuery'
import { roomUnreadQuery, roomUpdated } from '~/graphql/Rooms'
import { profileUserQuery, updateUserMutation } from '~/graphql/User'
import { muteUser, unmuteUser } from '~/graphql/settings/MutedUsers'
import { blockUser, unblockUser } from '~/graphql/settings/BlockedUsers'
import {
  deferUntilFirstPage,
  fetchMorePage,
  noteFirstPage,
  noteFirstPageFailed,
  refetchFirstPage,
} from '~/components/utils/UpdateQuery'
import PostListMore from '~/components/PostList/PostListMore'
import SocialMedia from '~/components/SocialMedia/SocialMedia'
import DateTime from '~/components/DateTime'
import UserAvatar from '~/components/UserAvatar/UserAvatar'
import LocationInfo from '~/components/LocationInfo/LocationInfo.vue'
import LocationPickerMap from '~/components/Map/LocationPickerMap'

const tabToFilterMapping = ({ tab, id }) => {
  return {
    post: { author: { id } },
    comment: { comments_some: { author: { id } } },
    shout: { shoutedBy_some: { id } },
  }[tab]
}

export default {
  components: {
    OsCard,
    PostListMore,
    OsButton,
    OsCounterIcon,
    OsIcon,
    OsConfirmDialog,
    OsNumber,
    OsSpinner,
    SocialMedia,
    PostTeaser,
    HcBadges,
    HcEmpty,
    OsAvatar,
    ContentMenu,
    AvatarUploader,
    DateTime,
    UserAvatar,
    MasonryGrid,
    MasonryGridItem,
    FollowList,
    GroupMemberList,
    TabNavigation,
    LocationInfo,
    LocationPickerMap,
  },
  created() {
    this.icons = iconRegistry
    const { toggleFollow } = useFollowUser({ apollo: this.$apollo, i18n: this.$i18n })
    this._toggleFollow = toggleFollow
  },
  mounted() {
    this._roomUpdatedSub = null
    if (this.myProfile) return
    const observer = this.$apollo.subscribe({
      query: roomUpdated(),
      fetchPolicy: 'no-cache',
    })
    this._roomUpdatedSub = observer.subscribe({
      next: ({ data }) => this.handleRoomUpdated(data?.roomUpdated),
    })
  },
  beforeDestroy() {
    this._roomUpdatedSub?.unsubscribe()
  },
  mixins: [postListActions],
  transition: {
    name: 'slide-up',
    mode: 'out-in',
  },
  head() {
    return {
      title: this.userName,
    }
  },
  data() {
    return {
      User: [],
      // null until the first result: a spinner then, "no posts" only for an empty result.
      posts: null,
      hasMore: true,
      offset: 0,
      // Counted up whenever the list starts anew: its loader and its pages belong to one list.
      listGeneration: 0,
      pageSize: 6,
      // The tab clicked last; which tab is shown is tabActive's call.
      tabChosen: null,
      updateUserMutation,
      showDeleteModal: false,
      deleteUserData: null,
      deleteLoading: false,
      followHovered: false,
      followLoading: false,
      chatRoom: null,
    }
  },
  computed: {
    ...mapGetters({
      getShowChat: 'chat/showChat',
    }),
    chatRoomUnreadCount() {
      return (this.chatRoom && this.chatRoom.unreadCount) || 0
    },
    myProfile() {
      return this.$route.params.id === this.$store.getters['auth/user'].id
    },
    followIcon() {
      if (this.user.followedByCurrentUser && this.followHovered) return this.icons.close
      return this.user.followedByCurrentUser ? this.icons.check : this.icons.plus
    },
    followLabel() {
      if (this.user.followedByCurrentUser && this.followHovered) {
        return this.$t('followButton.unfollow')
      }
      return this.user.followedByCurrentUser
        ? this.$t('followButton.following')
        : this.$t('followButton.follow')
    },
    user() {
      return this.User ? this.User[0] : {}
    },
    userBadges() {
      if (!this.$policy.get('badgesEnabled')) return null
      return [this.user.badgeVerification, ...(this.user.badgeTrophiesSelected || [])]
    },
    userName() {
      const { name } = this.user || {}
      return name || this.$t('profile.userAnonym')
    },
    userSlug() {
      const { slug } = this.user || {}
      return slug
    },
    // Somebody else's shouts only when they show them (public unless switched off, the same rule
    // the backend applies); one's own always.
    showsShouts() {
      return this.myProfile || this.user.showShoutsPublicly !== false
    },
    tabOptions() {
      return [
        {
          type: 'post',
          title: this.$t('common.post', null, this.user.contributionsCount),
          count: this.user.contributionsCount,
          disabled: this.user.contributionsCount === 0,
        },
        {
          type: 'comment',
          title: this.$t('profile.commented'),
          count: this.user.commentedCount,
          disabled: this.user.commentedCount === 0,
        },
        ...(this.showsShouts
          ? [
              {
                type: 'shout',
                title: this.$t('profile.shouted'),
                count: this.user.shoutedCount,
                disabled: this.user.shoutedCount === 0,
              },
            ]
          : []),
      ]
    },
    // A tab with nothing in it is disabled, so it is never the one shown either: once left, it
    // could not be chosen again (#11420). The tab chosen last, as long as it has something in it;
    // otherwise the first tab that has (the profile opens there, and moves on when the last post
    // is deleted or the last shout taken back); with nothing anywhere the posts and their empty
    // state. Until the user has loaded, no tab knows its count: the posts, as before.
    tabActive() {
      // The tabs read the user's counts; before the user has loaded (`User` is still `[]`) there
      // is nobody to read them from.
      if (!this.user) return 'post'
      const chosen = this.tabOptions.find(({ type }) => type === this.tabChosen)
      if (chosen && !chosen.disabled) return chosen.type
      const withContent = this.tabOptions.find(({ count }) => count > 0)
      return withContent ? withContent.type : 'post'
    },
    filter() {
      return tabToFilterMapping({ tab: this.tabActive, id: this.$route.params.id })
    },
  },
  watch: {
    tabActive() {
      this.resetPostList()
    },
  },
  methods: {
    avatarProps,
    tabId,
    ...mapMutations({
      showChat: 'chat/SET_OPEN_CHAT',
      setCurrentUserPartial: 'auth/SET_USER_PARTIAL',
    }),
    // The header's avatar menu shows the logged-in user from the store, not from Apollo's cache,
    // which the upload updates on its own (#5585).
    avatarUploaded({ UpdateUser: { avatar } }) {
      this.setCurrentUserPartial({ avatar })
    },
    handleRoomUpdated(room) {
      if (!room || !room.id) return
      if (this.chatRoom && this.chatRoom.id === room.id) {
        this.chatRoom = { ...this.chatRoom, ...room }
      } else if (!this.chatRoom) {
        this.$apollo.queries.chatRoom.refetch()
      }
    },
    handleTab(tab) {
      this.tabChosen = tab
    },
    uniq(items, field = 'id') {
      return uniqBy(items, field)
    },
    showMoreContributions($state) {
      const { profilePagePosts: PostQuery } = this.$apollo.queries
      const retry = () => this.showMoreContributions($state)
      if (deferUntilFirstPage(this, PostQuery, { retry, $state, pageKey: 'profilePagePosts' }))
        return
      this.offset += this.pageSize

      fetchMorePage(this, PostQuery, {
        variables: {
          offset: this.offset,
          filter: this.filter,
          first: this.pageSize,
          orderBy: 'sortDate_desc',
        },
        $state,
        pageKey: 'profilePagePosts',
      })
    },
    resetPostList() {
      this.listGeneration += 1
      this.offset = 0
      this.posts = null
      this.hasMore = true
    },
    // A post deleted here: off the list, and the counts behind the tabs read again — the last
    // post gone, the posts tab is empty and the profile moves on to one with content (#11420).
    postRemoved(post) {
      this.posts = this.removePostFromList(post, this.posts)
      this.$apollo.queries.User.refetch()
    },
    // Started anew, the list waits (`null`, a spinner) for its first page; the answer takes its
    // place here too, as one the same as what the cache had reaches no update().
    refetchPostList() {
      this.resetPostList()
      const generation = this.listGeneration
      return refetchFirstPage(this, this.$apollo.queries.profilePagePosts, 'profilePagePosts').then(
        (page) => {
          // The list was started anew meanwhile (another tab): the answer is not for it.
          if (generation !== this.listGeneration) return
          if (page && this.posts === null) this.posts = page
        },
      )
    },
    // Each confirms itself (#10520), like unmuting/unblocking in the settings and muting a group:
    // the profile changes as well, but a toast says what happened, and to whom — by the name
    // the profile shows, so one without a name is not confirmed as "undefined".
    async muteUser(user) {
      try {
        await this.$apollo.mutate({ mutation: muteUser(), variables: { id: user.id } })
        this.$toast.success(this.$t('settings.muted-users.muted', { name: this.userName }))
        // Muting ends my following them (users.ts muteUser).
        this.reloadConnections()
      } catch (error) {
        this.$toastBackendError(error)
      } finally {
        this.$apollo.queries.User.refetch()
        this.refetchPostList()
      }
    },
    async unmuteUser(user) {
      try {
        await this.$apollo.mutate({ mutation: unmuteUser(), variables: { id: user.id } })
        this.$toast.success(this.$t('settings.muted-users.unmuted', { name: this.userName }))
      } catch (error) {
        this.$toastBackendError(error)
      } finally {
        this.$apollo.queries.User.refetch()
        this.refetchPostList()
      }
    },
    async blockUser(user) {
      try {
        await this.$apollo.mutate({ mutation: blockUser(), variables: { id: user.id } })
        this.$toast.success(this.$t('settings.blocked-users.blocked', { name: this.userName }))
        // Blocking ends following in both directions (users.ts blockUser).
        this.reloadConnections()
      } catch (error) {
        this.$toastBackendError(error)
      } finally {
        this.$apollo.queries.User.refetch()
      }
    },
    async unblockUser(user) {
      try {
        await this.$apollo.mutate({ mutation: unblockUser(), variables: { id: user.id } })
        this.$toast.success(this.$t('settings.blocked-users.unblocked', { name: this.userName }))
      } catch (error) {
        this.$toastBackendError(error)
      } finally {
        this.$apollo.queries.User.refetch()
      }
    },
    deleteUser(userdata) {
      this.deleteUserData = userdata
      this.showDeleteModal = true
    },
    cancelDeleteUser() {
      this.showDeleteModal = false
      this.deleteUserData = null
    },
    async confirmDeleteUser() {
      this.deleteLoading = true
      try {
        await this.$apollo.mutate({
          mutation: gql`
            mutation ($id: ID!, $resource: [Deletable]) {
              DeleteUser(id: $id, resource: $resource) {
                id
              }
            }
          `,
          variables: { id: this.deleteUserData.id, resource: ['Post', 'Comment'] },
        })
        this.$toast.success(this.$t('settings.deleteUserAccount.success'))
        this.showDeleteModal = false
        this.$router.replace('/')
      } catch (err) {
        // The dialog stays for another try; cancel closes it.
        this.$toastBackendError(err)
      } finally {
        this.deleteLoading = false
      }
    },
    onFollowHover() {
      if (!this.followLoading) this.followHovered = true
    },
    // The follow lists load themselves once; whatever changes who follows whom reloads them.
    reloadConnections() {
      this.$refs.followListFollowedBy?.loadConnections(0)
      this.$refs.followListFollowing?.loadConnections(0)
    },
    async toggleFollow() {
      if (this.followLoading) return
      const follow = !this.user.followedByCurrentUser
      this.followHovered = false
      this.followLoading = true

      // optimistic update — only fields loaded by profileUserQuery
      if (follow) {
        this.user.followedByCount++
      } else {
        this.user.followedByCount--
      }
      this.user.followedByCurrentUser = follow

      const { success, data } = await this._toggleFollow({
        id: this.user.id,
        isCurrentlyFollowed: !follow,
      })
      if (success) {
        this.user.followedByCount = data.followedByCount
        this.user.followedByCurrentUser = data.followedByCurrentUser
        this.reloadConnections()
      } else {
        // rollback optimistic update
        this.$toast.error(this.$t('followButton.error'))
        this.user.followedByCurrentUser = !follow
        if (follow) {
          this.user.followedByCount--
        } else {
          this.user.followedByCount++
        }
      }
      this.followLoading = false
    },
    scrollToLocationMap() {
      this.$refs.locationMapCard?.$el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    },
    showOrChangeChat(userId) {
      if (this.getShowChat.showChat && this.getShowChat.chatUserId === userId) {
        this.showChat({ showChat: false, chatUserId: null, groupId: null })
      } else {
        this.showChat({ showChat: true, chatUserId: userId, groupId: null })
      }
    },
  },
  apollo: {
    profilePagePosts: {
      query() {
        return profilePagePosts(this.$i18n)
      },
      variables() {
        return {
          filter: this.filter,
          first: this.pageSize,
          offset: 0,
          orderBy: 'sortDate_desc',
        }
      },
      update({ profilePagePosts }) {
        this.posts = profilePagePosts
      },
      result(result) {
        noteFirstPage(this, result, 'profilePagePosts')
      },
      // A failed load — the first one or a refetch, from wherever it was started — calls no
      // update(): without this the list would wait for posts that never come, spinning forever.
      // And its loader, waiting for the first page, offers to try again.
      error(error) {
        if (this.posts === null) this.posts = []
        noteFirstPageFailed(this, error)
      },
      fetchPolicy: 'cache-and-network',
    },
    User: {
      query() {
        // The delete-user dialog states how many comments go with the account; only who may
        // delete it reads that number (and asking for it without the right fails the query).
        return profileUserQuery(this.$i18n, { withCommentsCount: this.$can('user.delete.any') })
      },
      variables() {
        return {
          id: this.$route.params.id,
        }
      },
      // The route was checked when the page was opened (pages/profile/_id.vue). A user deleted
      // meanwhile is no longer found when the query is asked again (a refetch, coming back to
      // the page): the page says so, as it does for any profile that does not exist, instead
      // of standing empty (#3330). Only the server's answer counts, not one from the cache.
      result({ data, loading }) {
        if (!loading && data && Array.isArray(data.User) && data.User.length === 0) {
          this.$nuxt.error({ statusCode: 404, key: 'error-pages.profile-not-found' })
        }
      },
      fetchPolicy: 'cache-and-network',
    },
    chatRoom: {
      query() {
        return roomUnreadQuery()
      },
      variables() {
        return { userId: this.$route.params.id }
      },
      update({ Room }) {
        return Room && Room.length > 0 ? Room[0] : null
      },
      skip() {
        return this.myProfile || !this.$route.params.id
      },
      fetchPolicy: 'cache-first',
    },
  },
}
</script>

<style scoped>
.location-info-button {
  display: block;
  width: 100%;
  padding: 0;
  border: none;
  background: none;
  cursor: pointer;
  font: inherit;
  color: inherit;
}
.location-info-button:hover,
.location-info-button:focus-visible {
  opacity: 0.8;
}
::v-deep .profile-page-avatar.os-avatar {
  margin: auto;
  margin-top: -60px;
}
@media (--vp-mobile) {
  .profile-layout {
    padding-top: var(--space-large);
  }
}
.badge-edit-link {
  transition: all 0.2s ease-out;
  &:hover {
    opacity: 0.7;
  }
}
.profile-layout__sidebar ::v-deep .content-menu {
  position: absolute;
  top: var(--space-x-small);
  right: var(--space-x-small);
}
.profile-layout__sidebar,
.profile-layout__main {
  flex: 0 0 100%;
  width: 100%;
  min-width: 0;
}
@media (--vp-small-up) {
  .profile-layout__sidebar {
    flex: 2 0 0;
  }
  .profile-layout__main {
    flex: 3 0 0;
  }
}
@media (--vp-tablet-up) {
  .profile-layout__sidebar {
    flex: 2 0 0;
  }
  .profile-layout__main {
    flex: 5 0 0;
  }
}
@media (--vp-desktop-up) {
  .profile-layout__sidebar {
    flex: 1 0 0;
  }
  .profile-layout__main {
    flex: 3 0 0;
  }
}
.profile-post-add-button-container {
  display: flex;
  justify-content: center;
  margin: var(--space-small) 0;
}
::v-deep .profile-post-add-button {
  box-shadow: var(--box-shadow-x-large);
}
.action-buttons {
  display: flex;
  flex-direction: column;
  gap: var(--space-x-small);
  margin: var(--space-small) 0;
}
</style>
