<template>
  <os-dropdown
    class="user-avatar"
    :offset="16"
    :delay="{ open: hoverDelay, close: 300 }"
    :before-open="prefetchUser"
  >
    <template #default="{ toggleMenu, closeMenu, hoverListeners }">
      <!--
        The picture leads to the same profile as the name: one stop on Tab and one link for screen
        readers, the name's. The picture is for the pointer.
      -->
      <user-avatar-helper
        v-if="showAvatar"
        :link-to-profile="linkToProfile"
        :show-popover="showPopover"
        :user-link="userLink"
        :hover-listeners="hoverListeners"
        tabindex="-1"
        aria-hidden="true"
        @toggle="toggleMenu"
        @close="closeMenu"
        data-test="avatarUserLink"
      >
        <avatar-image :profile="user" size="small" :show-profile-name-title="false" />
      </user-avatar-helper>
      <div class="info flex-direction-column">
        <div :class="wide ? 'flex-direction-row' : 'flex-direction-column'">
          <user-avatar-helper
            class="user-avatar__name-link"
            :link-to-profile="linkToProfile"
            :show-popover="showPopover"
            :user-link="userLink"
            :hover-listeners="hoverListeners"
            @toggle="toggleMenu"
            @close="closeMenu"
          >
            <span v-if="showSlug" class="slug">{{ nameFirst ? userName : userSlug }}</span>
            <span class="name">{{ nameFirst && showSlug ? userSlug : userName }}</span>
          </user-avatar-helper>
          <span v-if="wide">&nbsp;</span>
          <span v-if="group" class="group-info">
            <span class="text">{{ $t('group.in') }}</span>
            <os-dropdown
              placement="top-start"
              :offset="16"
              :delay="{ open: hoverDelay, close: 300 }"
              :before-open="prefetchGroup"
            >
              <template #default="{ toggleMenu: toggleGroup, hoverListeners: groupListeners }">
                <user-avatar-helper
                  :link-to-profile="true"
                  :user-link="groupLink"
                  :show-popover="true"
                  :hover-listeners="groupListeners"
                  @toggle="toggleGroup"
                >
                  <span class="group-link">{{ groupName }}</span>
                </user-avatar-helper>
              </template>
              <template #content="{ isOpen }">
                <group-avatar-popover v-if="isOpen" :group-id="group.id" :group-link="groupLink" />
              </template>
            </os-dropdown>
          </span>
          <!-- eslint-disable-next-line prettier/prettier -->
          <span>{{ injectedText }}<span v-if="injectedText && injectedDate && !userOnly && dateTime"> {{$t('notifications.reason.on_date')}} <date-time :date-time="dateTime" /></span></span>
        </div>
        <span v-if="!userOnly && !injectedDate && dateTime" class="text">
          <os-icon :icon="icons.clock" />
          <date-time :date-time="dateTime" />
          <slot name="dateTime"></slot>
        </span>
      </div>
    </template>
    <template #content="{ isOpen }" v-if="showPopover">
      <user-avatar-popover
        v-if="isOpen"
        :user-id="user.id"
        :user-link="linkToProfile ? userLink : null"
      />
    </template>
  </os-dropdown>
</template>

<script>
import { OsDropdown, OsIcon } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'

import { userTeaserQuery } from '~/graphql/User.js'
import { groupTeaserQuery } from '~/graphql/groups'
import DateTime from '~/components/DateTime'
import GroupAvatarPopover from '~/components/GroupAvatar/GroupAvatarPopover'
import AvatarImage from '~/components/_new/generic/AvatarImage/AvatarImage'
import UserAvatarPopover from './UserAvatarPopover'
import UserAvatarHelper from './UserAvatarHelper.vue'

export default {
  name: 'UserAvatarNonAnonymous',
  components: {
    DateTime,
    OsDropdown,
    GroupAvatarPopover,
    OsIcon,
    AvatarImage,
    UserAvatarHelper,
    UserAvatarPopover,
  },
  props: {
    linkToProfile: { type: Boolean, default: true },
    user: { type: Object, default: null },
    group: { type: Object, default: null },
    wide: { type: Boolean, default: false },
    showAvatar: { type: Boolean, default: true },
    showSlug: { type: Boolean, default: false },
    // With showSlug: swaps the two lines — the name on the prominent first one, the slug below.
    nameFirst: { type: Boolean, default: false },
    dateTime: { type: [Date, String], default: null },
    showPopover: { type: Boolean, default: true },
    injectedText: { type: String, default: null },
    injectedDate: { type: Boolean, default: false },
    hoverDelay: { type: Number, default: 500 },
  },
  computed: {
    itsMe() {
      return this.user.slug === this.$store.getters['auth/user'].slug
    },
    userLink() {
      const { id, slug } = this.user
      if (!(id && slug)) return null
      return { name: 'profile-id-slug', params: { slug, id } }
    },
    userSlug() {
      const { slug } = this.user || {}
      return slug && `@${slug}`
    },
    userName() {
      const { name } = this.user || {}
      return name || this.$t('profile.userAnonym')
    },
    userOnly() {
      return !this.dateTime && !this.group
    },
    groupLink() {
      const { id, slug } = this.group
      if (!(id && slug)) return null
      return { name: 'groups-id-slug', params: { slug, id } }
    },
    groupName() {
      const { name } = this.group || {}
      return name || this.$t('profile.userAnonym')
    },
  },
  created() {
    this.icons = iconRegistry
  },
  mounted() {
    if (this.group?.id) {
      this.$apollo
        .query({ query: groupTeaserQuery(this.$i18n), variables: { id: this.group.id } })
        .catch(() => {})
    }
  },
  methods: {
    // Loaded before it opens, so it does not flicker: OsDropdown opens it once this is done,
    // and not at all if it failed or the pointer left meanwhile.
    prefetchUser() {
      return this.$apollo.query({
        query: userTeaserQuery(this.$i18n),
        variables: { id: this.user.id },
      })
    },
    prefetchGroup() {
      return this.$apollo.query({
        query: groupTeaserQuery(this.$i18n),
        variables: { id: this.group.id },
      })
    },
  },
}
</script>
