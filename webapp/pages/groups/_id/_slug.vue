<template>
  <div class="group-profile" v-if="isGroupVisible">
    <!-- Where a moderator or admin LANDS when a report points them at a group they are not in.
         Picking the network rights up is a decision, and this is where it is offered — the
         settings pages are behind the very rights it unlocks. -->
    <group-elevation :group="group" @changed="onElevationChanged" />
    <div v-if="group" class="ds-flex ds-flex-gap-base group-layout">
      <div class="group-layout__sidebar">
        <os-card
          :class="{ 'disabled-content': group.disabled }"
          style="position: relative; height: auto; overflow: visible"
        >
          <avatar-uploader
            v-if="canManageGroup"
            :profile="group"
            :updateMutation="updateGroupMutation"
          >
            <os-avatar v-bind="avatarProps(group)" class="profile-page-avatar" size="xl" />
          </avatar-uploader>
          <os-avatar v-else v-bind="avatarProps(group)" class="profile-page-avatar" size="xl" />
          <!-- Menu -->
          <client-only>
            <!-- Shown to whoever finds something in it — a member, or a network admin acting in
                 the group (an elevation) who is not one. -->
            <group-content-menu
              class="group-profile-content-menu"
              :usage="'groupProfile'"
              :group="group || {}"
              placement="bottom-end"
              @mute="muteGroup"
              @unmute="unmuteGroup"
            />
          </client-only>
          <div class="ds-my-small">
            <!-- group name -->
            <h3
              class="ds-heading ds-heading-h3 ds-heading-align-center ds-heading-no-margin word-break-all"
            >
              {{ groupName }}
            </h3>
            <!-- group slug -->
            <p class="ds-text ds-text-center ds-text-soft word-break-all">
              {{ `&${groupSlug}` }}
            </p>
            <!-- group location — clickable when the map below exists, to
                 jump straight to it instead of making people scroll and
                 hunt for it themselves. -->
            <button
              v-if="group.location"
              type="button"
              class="location-info-button"
              :title="$t('common.scrollToLocationMap')"
              @click="scrollToLocationMap"
            >
              <location-info :location-data="group.location" :is-owner="false" size="small" />
            </button>
            <!-- group created at -->
            <p class="ds-text ds-text-center ds-text-soft ds-text-size-small">
              {{ $t('group.foundation') }} {{ group.createdAt | date('monthYear') }}
            </p>
          </div>
          <div class="ds-flex" v-if="isAllowedSeeingGroupMembers">
            <!-- group members count -->
            <div class="ds-flex-item" v-if="isAllowedSeeingGroupMembers">
              <os-number
                :count="group.membersCount"
                :label="$t('group.membersCount', {}, group.membersCount)"
                :animated="true"
              />
            </div>
          </div>
          <div class="action-buttons">
            <os-button
              variant="danger"
              appearance="outline"
              v-if="group.isMutedByMe"
              @click="unmuteGroup"
            >
              <template #icon><os-icon :icon="icons.volumeUp" /></template>
              {{ $t('group.unmute') }}
            </os-button>
            <!-- Group join / leave -->
            <join-leave-button
              :group="group"
              :userId="currentUser.id"
              :isMember="hasGroupMembership"
              :isNonePendingMember="isGroupMemberNonePending"
              :disabled="hasGroupMembership && !canInGroup('group.leave', group)"
              :loading="hydrated && $apollo.loading"
              @update="updateJoinLeave"
            />
            <!-- Group chat -->
            <os-button
              v-if="canParticipateInChat"
              data-test="chat-btn"
              variant="primary"
              appearance="outline"
              full-width
              v-os-tooltip="{
                content: $t('chat.groupChatButton.tooltip', { name: groupName }),
                placement: 'bottom-start',
              }"
              @click="showOrChangeGroupChat(group.id)"
            >
              <template #icon>
                <os-counter-icon
                  :icon="icons.chatBubble"
                  :count="chatRoomUnreadCount"
                  variant="danger"
                />
              </template>
              {{ $t('chat.groupChatButton.label') }}
            </os-button>
            <!-- Group video call -->
            <os-button
              v-if="canShowVideoCallButton"
              data-test="video-call-btn"
              variant="primary"
              appearance="outline"
              full-width
              :class="{ 'permission-denied': videoCallOpenDenied || videoCallRemoved }"
              :aria-disabled="videoCallOpenDenied || videoCallRemoved"
              v-os-tooltip="{
                content: videoCallRemoved
                  ? $t('backendErrors.VIDEO_CALL_REMOVED_FROM_CALL')
                  : videoCallOpenDenied
                    ? $t('permissions.deniedHint')
                    : $t('videoCall.groupVideoCallButton.tooltip', { name: groupName }),
                placement: 'bottom-start',
              }"
              @click="openGroupVideoCall(group.id)"
            >
              <template #icon>
                <os-counter-icon :icon="icons.videoCamera" :count="videoCallParticipantCount" />
              </template>
              <!-- Removed from the call running now: said on the button, not only on hover. -->
              {{
                videoCallRemoved
                  ? $t('videoCall.groupVideoCallButton.removed')
                  : $t('videoCall.groupVideoCallButton.label')
              }}
            </os-button>
          </div>
          <hr />
          <div class="ds-mt-small ds-mb-small">
            <!-- group my role in group -->
            <template v-if="hasGroupMembership">
              <p class="ds-text ds-text-soft ds-text-size-small centered-text hyphenate-text">
                {{ $t('group.role') }}
              </p>
              <div class="chip" align="center">
                <os-badge variant="primary">
                  {{ roleLabel(group && group.myGroupRole) }}
                </os-badge>
              </div>
            </template>
            <!-- group type -->
            <p class="ds-text ds-text-soft ds-text-size-small centered-text hyphenate-text">
              {{ $t('group.type') }}
            </p>
            <div class="chip" align="center">
              <os-badge variant="primary">
                {{ group && group.visibility ? $t('group.types.' + group.visibility) : '' }}
              </os-badge>
            </div>
            <!-- group action radius -->
            <p class="ds-text ds-text-soft ds-text-size-small centered-text hyphenate-text">
              {{ $t('group.actionRadius') }}
            </p>
            <div class="chip" align="center">
              <os-badge variant="primary">
                {{
                  group && group.actionRadius ? $t('group.actionRadii.' + group.actionRadius) : ''
                }}
              </os-badge>
            </div>
            <div class="ds-my-x-small"></div>
          </div>
          <!-- group categories -->
          <template
            v-if="categoriesActive && group && group.categories && group.categories.length > 0"
          >
            <hr />
            <div class="ds-mt-small ds-mb-small">
              <p class="ds-text ds-text-soft ds-text-size-small centered-text hyphenate-text">
                {{
                  $t(
                    'group.categories',
                    {},
                    group && group.categories ? group.categories.length : 0,
                  )
                }}
              </p>
              <div class="ds-my-xx-small"></div>
              <div class="categories">
                <div
                  v-for="(category, index) in sortCategories(
                    group && group.categories ? group.categories : [],
                  )"
                  :key="category.id"
                  align="center"
                >
                  <category
                    :icon="category.icon"
                    :name="$t(`contribution.category.name.${category.slug}`)"
                    v-os-tooltip="{
                      content: $t(`contribution.category.description.${category.slug}`),
                      placement: 'bottom-start',
                    }"
                  />
                  <div v-if="index < group.categories.length - 1" class="ds-my-xxx-small"></div>
                </div>
              </div>
            </div>
          </template>
          <!-- group goal -->
          <template v-if="group && group.about">
            <hr />
            <div class="ds-mt-small ds-mb-small">
              <p class="ds-text ds-text-soft ds-text-size-small centered-text hyphenate-text">
                {{ $t('group.goal') }}
              </p>
              <div class="ds-my-xx-small"></div>
              <div class="chip" align="center">
                <os-badge class="word-break-all">{{ group.about }}</os-badge>
              </div>
            </div>
          </template>
        </os-card>
        <template v-if="group.location">
          <div class="ds-mb-large"></div>
          <os-card ref="locationMapCard" class="group-location-map">
            <location-picker-map
              :location="group.location"
              :editable="false"
              :group-id="group.id"
              marker-color-token="--color-map-marker-group"
              height="307px"
            />
          </os-card>
        </template>
        <div class="ds-mb-large"></div>
        <h3
          class="ds-heading ds-heading-h3 ds-heading-soft"
          style="text-align: center; margin-bottom: 10px"
        >
          {{ $t('profile.network.title') }}
        </h3>
        <!-- Group members list -->
        <group-page-member-list
          v-if="group.id"
          ref="memberList"
          :group-id="group.id"
          :members-count="group.membersCount || null"
          :subtitle="membersListSubtitle"
          :allowed-to-see="isAllowedSeeingGroupMembers"
        />
        <!-- <social-media :user-name="groupName" :user="user" /> -->
      </div>

      <div class="group-layout__main">
        <!-- Group description -->
        <div class="ds-mb-large">
          <group-description :description="group.description" />
        </div>
        <div v-if="isGroupMemberNonePending" class="ds-mt-small ds-mb-small ds-space-centered">
          <os-button
            :as="canPostInGroup ? 'nuxt-link' : 'button'"
            :to="{
              name: 'post-create-type',
              query: { groupId: group.id },
            }"
            :class="{ 'permission-denied': !canPostInGroup }"
            :aria-disabled="!canPostInGroup"
            class="profile-post-add-button"
            variant="primary"
            appearance="filled"
            circle
            :aria-label="$t('contribution.newPost')"
            v-os-tooltip="{
              content: canPostInGroup ? $t('contribution.newPost') : $t('permissions.deniedHint'),
              placement: 'left',
            }"
          >
            <template #icon>
              <os-icon :icon="icons.plus" />
            </template>
          </os-button>
        </div>
        <masonry-grid class="ds-mt-small">
          <!-- Group post feed -->
          <template v-if="posts && posts.length">
            <masonry-grid-item
              v-for="post in posts"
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
                @removeFromGroup="removePostFromGroup(post, refetchPostList)"
                @pushPost="pushPost(post, refetchPostList)"
                @unpushPost="unpushPost(post, refetchPostList)"
                @toggleObservePost="
                  (postId, value) => toggleObservePost(postId, value, refetchPostList)
                "
              />
            </masonry-grid-item>
          </template>
          <!-- Not loaded yet — not "any query of this page is loading": the server has every
               result when it renders, while on the client other queries (the video call's
               participant count) are still running when it hydrates, and a spinner where the
               server rendered "no posts" made Vue throw the whole page away (#6442). -->
          <template v-else-if="posts === null">
            <div style="grid-row-end: span 4; grid-column: 1 / -1">
              <div style="text-align: center; padding: 48px 0">
                <os-spinner size="lg" :aria-label="$t('client-only.loading')" />
              </div>
            </div>
          </template>
          <template v-else>
            <div style="grid-row-end: span 4; grid-column: 1 / -1">
              <empty margin="xx-large" icon="file" data-test="icon-empty" />
            </div>
          </template>
        </masonry-grid>
        <client-only>
          <post-list-more :key="listGeneration" v-if="hasMore" @infinite="showMoreContributions" />
        </client-only>
      </div>
    </div>
  </div>
</template>

<script>
import {
  OsAvatar,
  OsBadge,
  OsButton,
  OsCard,
  OsCounterIcon,
  OsIcon,
  OsNumber,
  OsSpinner,
} from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'
import uniqBy from 'lodash/uniqBy'
import { profilePagePosts } from '~/graphql/PostQuery'
import {
  updateGroupMutation,
  groupQuery,
  groupMembersChangedSubscription,
  groupShowMembersChangedSubscription,
  groupUpdatedSubscription,
} from '~/graphql/groups'
import { coalescedRefresh } from '~/utils/coalescedRefresh'
import { groupPermissionsChangedSubscription } from '~/graphql/groupRoles'
import { roomUnreadQuery, roomUpdated } from '~/graphql/Rooms'
import {
  videoCallParticipantCountQuery,
  videoCallParticipantCountChangedSubscription,
} from '~/graphql/VideoCalls'
import { muteGroup, unmuteGroup } from '~/graphql/settings/MutedGroups'
import {
  deferUntilFirstPage,
  fetchMorePage,
  noteFirstPage,
  noteFirstPageFailed,
  refetchFirstPage,
} from '~/components/utils/UpdateQuery'
import PostListMore from '~/components/PostList/PostListMore'
import postListActions from '~/mixins/postListActions'
import AvatarUploader from '~/components/Uploader/AvatarUploader'
import Category from '~/components/Category'
import Empty from '~/components/Empty/Empty'
import GroupContentMenu from '~/components/ContentMenu/GroupContentMenu'
import GroupDescription from '~/components/Group/GroupDescription'
import GroupElevation from '~/components/Group/GroupElevation'
import JoinLeaveButton from '~/components/Button/JoinLeaveButton'
import LocationInfo from '~/components/LocationInfo/LocationInfo.vue'
import LocationPickerMap from '~/components/Map/LocationPickerMap'
import MasonryGrid from '~/components/MasonryGrid/MasonryGrid.vue'
import MasonryGridItem from '~/components/MasonryGrid/MasonryGridItem.vue'
import PostTeaser from '~/components/PostTeaser/PostTeaser.vue'
import { avatarProps } from '~/utils/avatarProps'
import GroupPageMemberList from '~/components/features/ProfileList/GroupPageMemberList'
import SortCategories from '~/mixins/sortCategoriesMixin.js'
import { mapGetters, mapMutations } from 'vuex'
import GetCategories from '~/mixins/getCategoriesMixin.js'
import groupRights from '~/mixins/groupRights'
// import SocialMedia from '~/components/SocialMedia/SocialMedia'
// import TabNavigation from '~/components/_new/generic/TabNavigation/TabNavigation'

// const tabToFilterMapping = ({ tab, id }) => {
//   return {
//     post: { author: { id } },
//     comment: { comments_some: { author: { id } } },
//     shout: { shoutedBy_some: { id } },
//   }[tab]
// }

export default {
  components: {
    OsBadge,
    PostListMore,
    OsCard,
    OsButton,
    OsCounterIcon,
    OsIcon,
    OsNumber,
    OsSpinner,
    AvatarUploader,
    Category,
    Empty,
    GroupContentMenu,
    GroupDescription,
    GroupElevation,
    JoinLeaveButton,
    LocationInfo,
    LocationPickerMap,
    PostTeaser,
    OsAvatar,
    GroupPageMemberList,
    MasonryGrid,
    MasonryGridItem,
    // SocialMedia,
    // TabNavigation,
  },
  mixins: [postListActions, SortCategories, GetCategories, groupRights],
  transition: {
    name: 'slide-up',
    mode: 'out-in',
  },
  head() {
    return {
      title: this.groupName,
    }
  },
  data() {
    // const filter = tabToFilterMapping({ tab: 'post', id: this.$route.params.id })
    const filter = { group: { id: this.$route.params.id } }
    return {
      // null until the first result: a spinner then, "no posts" only for an empty result.
      posts: null,
      hasMore: true,
      offset: 0,
      // Counted up whenever the list starts anew: its loader and its pages belong to one list.
      listGeneration: 0,
      pageSize: 6,
      // tabActive: 'post',
      filter,
      updateGroupMutation,
      group: {},
      chatRoom: null,
      hydrated: false,
      videoCallParticipantCount: 0,
      // Removed from the call running now: no joining it until it is over.
      videoCallRemoved: false,
      // A count pushed while the count query was still loading: its answer may predate the push.
      reloadVideoCallCountAfterLoad: false,
    }
  },
  computed: {
    ...mapGetters({
      currentUser: 'auth/user',
      networkPermissions: 'auth/permissions',
      getShowChat: 'chat/showChat',
      videoCallEnabled: 'videoCall/enabled',
      videoCallOpen: 'videoCall/showVideoCall',
    }),
    chatRoomUnreadCount() {
      return (this.chatRoom && this.chatRoom.unreadCount) || 0
    },
    // The viewer's network rights as one value, so a watcher fires on a real change only:
    // the store replaces the list on every "permissions may have changed" signal, which is
    // sent for any role of the network, mostly ones the viewer does not hold.
    networkPermissionKeys() {
      return (this.networkPermissions || [])
        .map((permission) => permission.key)
        .sort()
        .join(',')
    },
    canShowVideoCallButton() {
      return this.videoCallEnabled && this.canInGroup('group.videoCall.join', this.group)
    },
    canOpenVideoCall() {
      // Opening a call is its own group right, capped server-side by the network
      // videoCall.create_<door> — whether a stranger could walk into this group — where this
      // used to ask for a per-visibility right directly.
      return this.canInGroup('group.videoCall.create', this.group)
    },
    videoCallOpenDenied() {
      return this.videoCallParticipantCount === 0 && !this.canOpenVideoCall
    },
    groupName() {
      const { name } = this.group || {}
      return name || this.$t('profile.userAnonym')
    },
    groupSlug() {
      const { slug } = this.group || {}
      return slug
    },
    // "May I administer this group" rather than "am I the owner": the rights are granted
    // independently now, so an admin can hold the settings right without being an owner.
    canManageGroup() {
      return this.canInGroup('group.settings.manage', this.group)
    },
    hasGroupMembership() {
      return !!this.group?.myGroupRole
    },
    // Chat, calls and posting are rights now, not consequences of being a member: a group may
    // close its chat for members or open a channel's posting to nobody. The backend decides on
    // exactly these keys, so the button that triggers it has to ask the same question —
    // otherwise the only feedback is the shield's error toast.
    // Reading is enough to open it: a member who may only read gets the conversation without
    // the input field (see Chat.vue).
    canParticipateInChat() {
      return this.canInGroup('group.chat.read', this.group)
    },
    canPostInGroup() {
      // No separate $can('post.create'): myGroupPermissions is already capped by the viewer's
      // network rights, so the group key cannot be held without the network one.
      return this.canInGroup('group.post.create', this.group)
    },
    isGroupMemberNonePending() {
      return this.isGroupMember(this.group)
    },
    isGroupVisible() {
      // The one right that governs the profile, rather than the visibility/membership cascade
      // this used to be. It holds for a member, for a stranger to a listed group, and for a
      // moderator whose network right reaches in — the last of which the cascade got wrong,
      // leaving them on an empty page. An applicant to an unlisted group still sees nothing
      // but their own status: `pending` there grants no `group.read`.
      return Boolean(this.group?.id) && this.canInGroup('group.read', this.group)
    },
    isAllowedSeeingGroupMembers() {
      // The right alone, no fallback on the visibility or the membership: without it the
      // backend answers neither the member list nor the count (null), whatever the group is.
      return this.canInGroup('group.members.read', this.group)
    },
    membersListSubtitle() {
      if (!this.group || !this.isGroupMemberNonePending) return null
      // A public group may keep its member list to itself too, so the visibility says nothing.
      if (this.group.showMembers === true) {
        return this.$t('group.membersListVisibleToNonMembers')
      }
      return this.$t('group.membersListNotVisibleToNonMembers')
    },
    // tabOptions() {
    //   return [
    //     {
    //       type: 'post',
    //       title: this.$t('common.post', null, this.user.contributionsCount),
    //       count: this.user.contributionsCount,
    //       disabled: this.user.contributionsCount === 0,
    //     },
    //     {
    //       type: 'comment',
    //       title: this.$t('profile.commented'),
    //       count: this.user.commentedCount,
    //       disabled: this.user.commentedCount === 0,
    //     },
    //     {
    //       type: 'shout',
    //       title: this.$t('profile.shouted'),
    //       count: this.user.shoutedCount,
    //       disabled: this.user.shoutedCount === 0,
    //     },
    //   ]
    // },
  },
  beforeCreate() {
    // As early as this: vue-apollo starts the group's first read in a global `created` hook, before
    // the page's own `created`, and that read must already be told to the bundling (watchLoading).
    // Bundled: several saves in a row are one read of the group (coalescedRefresh).
    this._groupRefresh = coalescedRefresh(() => this.reloadGroup())
  },
  created() {
    this.icons = iconRegistry
  },
  mounted() {
    this.$nextTick(() => {
      this.hydrated = true
    })
    this._roomUpdatedSub = null
    this._videoCallCountSub = null
    this._groupShowMembersSub = null
    this._groupPermissionsSub = null
    this._groupMembersSub = null
    this._groupUpdatedSub = null
    if (this.canParticipateInChat) this.setupRoomUpdatedSubscription()
    if (this.canShowVideoCallButton) this.setupVideoCallCountSubscription()
    if (this.group?.myGroupRole) this.setupGroupShowMembersSubscription()
    this.setupGroupPermissionsSubscription()
    this.setupGroupMembersSubscription()
    this.setupGroupUpdatedSubscription()
  },
  beforeDestroy() {
    // A read still on its way settles after this: its failure is no news on the next page.
    this._pageLeft = true
    this._roomUpdatedSub?.unsubscribe()
    this._videoCallCountSub?.unsubscribe()
    this._groupShowMembersSub?.unsubscribe()
    this._groupPermissionsSub?.unsubscribe()
    this._groupMembersSub?.unsubscribe()
    this._membersRefresh?.cancel()
    this._groupUpdatedSub?.unsubscribe()
    this._groupRefresh?.cancel()
  },
  watch: {
    // What the viewer may do in this group comes with the group, already capped by their
    // network rights (opening a video call, for one). The group signals changes to its own
    // roles (setupGroupPermissionsSubscription); a change to the viewer's NETWORK role arrives
    // through the store only, and without this the page kept showing what was true before —
    // a call button that stayed disabled until the page was loaded anew.
    networkPermissionKeys() {
      this.reloadGroup()
    },
    canParticipateInChat(mayChat) {
      // The right is derived from the Apollo-populated group.myGroupPermissions, which isn't
      // available synchronously on first visits (no SSR cache). Set up the subscription
      // reactively once the answer is known.
      if (mayChat) this.setupRoomUpdatedSubscription()
    },
    canShowVideoCallButton(can) {
      if (can) this.setupVideoCallCountSubscription()
      else this.teardownVideoCallCountSubscription()
    },
    videoCallOpen(open, wasOpen) {
      // The viewer just hung up. Leaving a call brings them here BEFORE it
      // disconnects, so the count this page fetched on arrival still included
      // them — and nothing is bound to correct it: the backend only pushes the
      // changes it has noticed itself, and a short call can pass it by.
      if (wasOpen && !open) this.refetchVideoCallParticipantCount()
    },
    'group.myGroupRole'(myGroupRole) {
      if (myGroupRole) this.setupGroupShowMembersSubscription()
    },
  },
  methods: {
    avatarProps,
    /**
     * After picking the network rights up (or putting them down) everything on this page that
     * depends on them has to be asked again — the smart query is the source, and
     * `$nuxt.refresh()` does not touch it, which is why only a browser reload showed the change.
     */
    async reloadGroup() {
      // Straight from the server, not `refetch()`: under `cache-and-network` that resolves from
      // the cache while its network answer is still on its way, and so would the bundling's wait
      // for it (#11450 review). The answer lands in the cache, and the Group query shows it.
      this._groupRefresh?.begin()
      // After a failed read Apollo keeps the error on the Group query, and hands it every answer
      // reaching the cache as that error again; cleared, it shows the answer of this read.
      if (this._groupFailed) this.$apollo.queries.Group.observer?.resetQueryStoreErrors()
      try {
        await this.$apollo.query({
          query: groupQuery(this.$i18n),
          variables: { id: this.$route.params.id },
          fetchPolicy: 'network-only',
        })
      } catch (error) {
        if (!this._pageLeft) this.$toastBackendError(error)
      } finally {
        this._groupRefresh?.end()
      }
    },
    // Reading a group's content on a network right waits for the elevation (#10506): starting
    // it opens the posts, ending it — or its running out — closes them again. The member list
    // follows the group's rights on its own.
    async onElevationChanged() {
      await this.reloadGroup()
      this.refetchPostList()
    },
    ...mapMutations({
      showChat: 'chat/SET_OPEN_CHAT',
      openVideoCall: 'videoCall/OPEN',
    }),
    scrollToLocationMap() {
      this.$refs.locationMapCard?.$el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    },
    setupGroupShowMembersSubscription() {
      if (this._groupShowMembersSub) return
      const groupId = this.$route.params.id
      if (!groupId) return
      const observer = this.$apollo.subscribe({
        query: groupShowMembersChangedSubscription(),
        variables: { groupId },
        fetchPolicy: 'no-cache',
      })
      this._groupShowMembersSub = observer.subscribe({
        next: () => {
          this.reloadGroup()
        },
        error: (err) => {
          // eslint-disable-next-line no-console
          console.error('groupShowMembersChanged subscription error:', err)
        },
      })
    },
    /**
     * Every button, tab and menu entry on this page is drawn from `myGroupPermissions`, so a
     * right that changes while somebody is looking has to reach them — an owner editing the
     * roles, a visibility switch, or a member being promoted. No membership guard: a
     * NON-member's rights live in the group's `none` role and change with it, which is exactly
     * the case (a group opening or closing its door) where a stale page is wrong about what the
     * viewer may do.
     */
    setupGroupPermissionsSubscription() {
      if (this._groupPermissionsSub) return
      const groupId = this.$route.params.id
      if (!groupId) return
      const observer = this.$apollo.subscribe({
        query: groupPermissionsChangedSubscription(),
        variables: { groupId },
        fetchPolicy: 'no-cache',
      })
      this._groupPermissionsSub = observer.subscribe({
        next: () => {
          this.reloadGroup()
        },
        error: (err) => {
          // eslint-disable-next-line no-console
          console.error('groupPermissionsChanged subscription error:', err)
        },
      })
    },
    /**
     * Somebody joined, left, was removed or changed role (#10483): the member list reads itself
     * again. The count and this viewer's own rights come with the group, which
     * groupPermissionsChanged — sent for each of these too — already reloads. The server tells
     * only viewers who may read the list.
     */
    setupGroupMembersSubscription() {
      if (this._groupMembersSub) return
      const groupId = this.$route.params.id
      if (!groupId) return
      const observer = this.$apollo.subscribe({
        query: groupMembersChangedSubscription(),
        variables: { groupId },
        fetchPolicy: 'no-cache',
      })
      // Bundled: a wave of joins is one read of the list, not one per join (coalescedRefresh).
      this._membersRefresh = coalescedRefresh(() => this.$refs.memberList?.refresh())
      this._groupMembersSub = observer.subscribe({
        next: () => {
          this._membersRefresh.request()
        },
        error: (err) => {
          // eslint-disable-next-line no-console
          console.error('groupMembersChanged subscription error:', err)
        },
      })
    },
    /**
     * Somebody edited the group — a new picture, name, description, location (#10681): the page
     * reads it again, instead of showing what it looked like when it was opened. The server
     * tells only viewers who may see the group.
     */
    setupGroupUpdatedSubscription() {
      if (this._groupUpdatedSub) return
      const groupId = this.$route.params.id
      if (!groupId) return
      const observer = this.$apollo.subscribe({
        query: groupUpdatedSubscription(),
        variables: { groupId },
        fetchPolicy: 'no-cache',
      })
      this._groupUpdatedSub = observer.subscribe({
        next: () => {
          this._groupRefresh.request()
        },
        error: (err) => {
          // eslint-disable-next-line no-console
          console.error('groupUpdated subscription error:', err)
        },
      })
    },
    setupVideoCallCountSubscription() {
      if (this._videoCallCountSub) return
      const groupId = this.$route.params.id
      if (!groupId) return
      const observer = this.$apollo.subscribe({
        query: videoCallParticipantCountChangedSubscription(),
        variables: { groupId },
        fetchPolicy: 'no-cache',
      })
      this._videoCallCountSub = observer.subscribe({
        next: ({ data }) => {
          const update = data?.videoCallParticipantCountChanged
          if (update && update.groupId === groupId) {
            if (this.$apollo.queries.videoCallParticipantCount?.loading) {
              // The count query is still on its way, and its answer may predate this push —
              // applied after it, it would undo it. Asked again once it is there, the answer
              // includes it.
              this.reloadVideoCallCountAfterLoad = true
            }
            this.videoCallParticipantCount = update.count
            // Answered for this viewer: the count of a call that is over frees them again.
            this.videoCallRemoved = !!update.removed
          }
        },
        error: (err) => {
          // eslint-disable-next-line no-console
          console.error('videoCallParticipantCountChanged subscription error:', err)
        },
      })
    },
    teardownVideoCallCountSubscription() {
      this._videoCallCountSub?.unsubscribe()
      this._videoCallCountSub = null
      this.videoCallParticipantCount = 0
      this.videoCallRemoved = false
    },
    async refetchVideoCallParticipantCount() {
      try {
        await this.$apollo.queries.videoCallParticipantCount?.refetch()
      } catch (err) {
        // The count we have stays; the subscription may still correct it.
        // eslint-disable-next-line no-console
        console.error('videoCallParticipantCount refetch failed:', err)
      }
    },
    async openGroupVideoCall(groupId) {
      // Button stays clickable (so the tooltip works); give feedback instead of a
      // silent no-op / raw backend error when the viewer may not start a call here.
      // The deny rests on the live participant count, so refetch before blocking: a
      // stale snapshot (subscription lag / load race) must not reject a JOIN that the
      // backend would allow once a call is actually running.
      if (this.videoCallOpenDenied || this.videoCallRemoved) {
        try {
          await this.$apollo.queries.videoCallParticipantCount?.refetch()
        } catch (err) {
          // Refetch failed → fall through and decide on the count we already have.
          // eslint-disable-next-line no-console
          console.error('videoCallParticipantCount refetch failed:', err)
        }
      }
      if (this.videoCallRemoved) {
        this.$toast.error(this.$t('backendErrors.VIDEO_CALL_REMOVED_FROM_CALL'))
        return
      }
      if (this.videoCallOpenDenied) {
        this.$toast.error(this.$t('permissions.deniedHint'))
        return
      }
      this.openVideoCall({
        groupId,
        groupName: this.groupName,
        groupSlug: this.groupSlug,
        groupAvatar: this.group && this.group.avatar,
      })
    },
    setupRoomUpdatedSubscription() {
      if (this._roomUpdatedSub) return
      const observer = this.$apollo.subscribe({
        query: roomUpdated(),
        fetchPolicy: 'no-cache',
      })
      this._roomUpdatedSub = observer.subscribe({
        next: ({ data }) => this.handleRoomUpdated(data?.roomUpdated),
      })
    },
    handleRoomUpdated(room) {
      if (!room || !room.id) return
      if (this.chatRoom && this.chatRoom.id === room.id) {
        this.chatRoom = { ...this.chatRoom, ...room }
      } else if (!this.chatRoom) {
        this.$apollo.queries.chatRoom.refetch()
      }
    },
    showOrChangeGroupChat(groupId) {
      if (this.getShowChat.showChat && this.getShowChat.groupId === groupId) {
        this.showChat({ showChat: false, chatUserId: null, groupId: null })
      } else {
        this.showChat({ showChat: true, chatUserId: null, groupId })
      }
    },
    // handleTab(tab) {
    //   if (this.tabActive !== tab) {
    //     this.tabActive = tab
    //     this.filter = tabToFilterMapping({ tab, id: this.$route.params.id })
    //     this.resetPostList()
    //   }
    // },
    async muteGroup() {
      try {
        await this.$apollo.mutate({
          mutation: muteGroup(),
          variables: {
            groupId: this.group.id,
          },
        })
        this.$toast.success(this.$t('group.muted'))
      } catch (error) {
        this.$toastBackendError(error)
      }
    },
    async unmuteGroup() {
      try {
        await this.$apollo.mutate({
          mutation: unmuteGroup(),
          variables: {
            groupId: this.group.id,
          },
        })
        this.$toast.success(this.$t('group.unmuted'))
      } catch (error) {
        this.$toastBackendError(error)
      }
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
          orderBy: ['groupPinned_asc', 'sortDate_desc'],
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
    // Started anew, the list waits (`null`, a spinner) for its first page; the answer takes its
    // place here too, as one the same as what the cache had reaches no update().
    refetchPostList() {
      this.resetPostList()
      return refetchFirstPage(this, this.$apollo.queries.profilePagePosts, 'profilePagePosts').then(
        (page) => {
          if (page && this.posts === null) this.posts = page
        },
      )
    },
    // async muteUser(user) {
    //   try {
    //     await this.$apollo.mutate({ mutation: muteUser(), variables: { id: user.id } })
    //   } catch (error) {
    //     this.$toast.error(error.message)
    //   } finally {
    //     this.$apollo.queries.User.refetch()
    //     this.resetPostList()
    //     this.$apollo.queries.profilePagePosts.refetch()
    //   }
    // },
    // async unmuteUser(user) {
    //   try {
    //     this.$apollo.mutate({ mutation: unmuteUser(), variables: { id: user.id } })
    //   } catch (error) {
    //     this.$toast.error(error.message)
    //   } finally {
    //     this.$apollo.queries.User.refetch()
    //     this.resetPostList()
    //     this.$apollo.queries.profilePagePosts.refetch()
    //   }
    // },
    // async blockUser(user) {
    //   try {
    //     await this.$apollo.mutate({ mutation: blockUser(), variables: { id: user.id } })
    //   } catch (error) {
    //     this.$toast.error(error.message)
    //   } finally {
    //     this.$apollo.queries.User.refetch()
    //   }
    // },
    // async unblockUser(user) {
    //   try {
    //     this.$apollo.mutate({ mutation: unblockUser(), variables: { id: user.id } })
    //   } catch (error) {
    //     this.$toast.error(error.message)
    //   } finally {
    //     this.$apollo.queries.User.refetch()
    //   }
    // },
    // async deleteUser(userdata) {
    //   this.$store.commit('modal/SET_OPEN', {
    //     name: 'delete',
    //     data: {
    //       userdata: userdata,
    //     },
    //   })
    // },
    // optimisticFollow({ followedByCurrentUser }) {
    //   /*
    //    * Note: followedByCountStartValue is updated to avoid counting from 0 when follow/unfollow
    //    */
    //   this.followedByCountStartValue = this.user.followedByCount
    //   const currentUser = this.$store.getters['auth/user']
    //   if (followedByCurrentUser) {
    //     this.user.followedByCount++
    //     this.user.followedBy = [currentUser, ...this.user.followedBy]
    //   } else {
    //     this.user.followedByCount--
    //     this.user.followedBy = this.user.followedBy.filter((user) => user.id !== currentUser.id)
    //   }
    //   this.user.followedByCurrentUser = followedByCurrentUser
    // },
    // updateFollow({ followedByCurrentUser, followedBy, followedByCount }) {
    //   this.followedByCountStartValue = this.user.followedByCount
    //   this.user.followedByCount = followedByCount
    //   this.user.followedByCurrentUser = followedByCurrentUser
    //   this.user.followedBy = followedBy
    // },
    async updateJoinLeave() {
      await this.reloadGroup()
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
          orderBy: ['groupPinned_asc', 'sortDate_desc'],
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
    Group: {
      query() {
        return groupQuery(this.$i18n)
      },
      variables() {
        return {
          id: this.$route.params.id,
        }
      },
      update({ Group }) {
        this._groupFailed = false
        this.group = Group && Group[0] ? Group[0] : {}
      },
      error(error) {
        this._groupFailed = true
        this.$toastBackendError(error)
      },
      fetchPolicy: 'cache-and-network',
      // The query's own reads, its first one above all, are told to the bundling: an edit arriving
      // meanwhile is read once they are done. Asked again while an answer is on its way, Apollo
      // hands back that same one, from before the edit (#11450 review).
      watchLoading(isLoading) {
        if (isLoading) this._groupRefresh?.begin()
        else this._groupRefresh?.end()
      },
    },
    chatRoom: {
      query() {
        return roomUnreadQuery()
      },
      variables() {
        return { groupId: this.$route.params.id }
      },
      update({ Room }) {
        return Room && Room.length > 0 ? Room[0] : null
      },
      skip() {
        return !this.isGroupMemberNonePending || !this.$route.params.id
      },
      fetchPolicy: 'cache-first',
    },
    videoCallParticipantCount: {
      query() {
        return videoCallParticipantCountQuery()
      },
      variables() {
        return { groupId: this.$route.params.id }
      },
      update({ videoCallParticipantCount }) {
        // An answer older than a count pushed meanwhile is not taken (see result).
        if (this.reloadVideoCallCountAfterLoad) return this.videoCallParticipantCount
        return videoCallParticipantCount || 0
      },
      result({ data }) {
        if (this.reloadVideoCallCountAfterLoad) {
          // Older than the push: neither its count nor its removal is taken, the pushed ones
          // stay — also should asking again fail.
          this.reloadVideoCallCountAfterLoad = false
          this.refetchVideoCallParticipantCount()
          return
        }
        this.videoCallRemoved = !!(data && data.videoCallRemoved)
      },
      skip() {
        return !this.canShowVideoCallButton || !this.$route.params.id
      },
      fetchPolicy: 'network-only',
    },
  },
}
</script>

<style scoped>
/* Reset to look exactly like the plain LocationInfo it wraps (no button
   chrome) — only the pointer cursor and hover/focus hint that it's
   clickable, scrolling down to the location map below. */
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
/* Room for the avatar, which sticks out of its card upwards. It belongs to the layout, not to the
   page: with the elevation banner shown first, the banner sits where any first card does and the
   avatar keeps its distance from the banner instead. Padding, not an empty spacer, so it does not
   collapse into the banner's margin. */
.group-layout {
  padding-top: var(--space-large);
}
/* The page layout leaves no gap below the header on mobile; the page brings its own. */
@media (--vp-mobile) {
  .group-profile {
    padding-top: var(--space-small);
  }
  .group-layout {
    padding-top: calc(var(--space-large) + var(--space-small));
  }
}
.group-layout__sidebar ::v-deep .group-profile-content-menu {
  position: absolute;
  top: var(--space-x-small);
  right: var(--space-x-small);
}
.group-layout__sidebar,
.group-layout__main {
  flex: 0 0 100%;
  width: 100%;
  min-width: 0;
}
@media (--vp-small-up) {
  .group-layout__sidebar {
    flex: 2 0 0;
  }
  .group-layout__main {
    flex: 3 0 0;
  }
}
@media (--vp-tablet-up) {
  .group-layout__sidebar {
    flex: 2 0 0;
  }
  .group-layout__main {
    flex: 5 0 0;
  }
}
@media (--vp-desktop-up) {
  .group-layout__sidebar {
    flex: 1 0 0;
  }
  .group-layout__main {
    flex: 3 0 0;
  }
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
.centered-text {
  text-align: center;
  margin-bottom: var(--space-xxx-small);
}
.chip {
  margin-bottom: var(--space-x-small);
}
.word-break-all {
  overflow-wrap: anywhere;
}
.member-teaser {
  display: flex;
  align-items: center;
  gap: var(--space-x-small);
  width: 100%;

  .member-teaser__user {
    flex: 1;
    min-width: 0;
  }
}
.collaps-button {
  align-self: flex-end;
}
</style>
