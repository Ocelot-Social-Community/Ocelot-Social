<template>
  <os-dropdown
    class="group-avatar"
    placement="top-start"
    :offset="16"
    :delay="{ open: hoverDelay, close: 300 }"
  >
    <template #default="{ toggleMenu, closeMenu, hoverListeners }">
      <user-avatar-helper
        :link-to-profile="true"
        :user-link="groupLink"
        :show-popover="showPopover"
        :hover-listeners="hoverListeners"
        @toggle="toggleMenu"
        @close="closeMenu"
      >
        <os-avatar v-bind="avatarProps(group)" size="sm" class="group-avatar__avatar" />
        <span class="group-avatar__name">{{ group.name }}</span>
      </user-avatar-helper>
    </template>
    <template #content>
      <group-avatar-popover :group="group" :group-link="groupLink" />
    </template>
  </os-dropdown>
</template>

<script>
import { OsAvatar, OsDropdown } from '@ocelot-social/ui'
import { avatarProps } from '~/utils/avatarProps'
import UserAvatarHelper from '~/components/UserAvatar/UserAvatarHelper'
import GroupAvatarPopover from './GroupAvatarPopover'

export default {
  name: 'GroupAvatar',
  components: {
    OsDropdown,
    GroupAvatarPopover,
    OsAvatar,
    UserAvatarHelper,
  },
  props: {
    group: { type: Object, required: true },
    showPopover: { type: Boolean, default: true },
    hoverDelay: { type: Number, default: 500 },
  },
  computed: {
    groupLink() {
      const { id, slug } = this.group || {}
      if (!(id && slug)) return null
      return { name: 'groups-id-slug', params: { id, slug } }
    },
  },
  methods: { avatarProps },
}
</script>

<style>
.group-avatar {
  display: flex;
  align-items: center;
  min-width: 0;

  .os-popover__trigger {
    display: flex !important;
    align-items: center;
    min-width: 0;
    overflow: hidden;

    > a,
    > button,
    > span {
      display: flex !important;
      align-items: center;
      gap: var(--space-x-small);
      min-width: 0;
      overflow: hidden;
    }
  }
}

/* The link's own ring would be cut off by overflow: hidden around it: while it has the keyboard's
   focus, the ring goes round the whole avatar, picture and name. Without :has, as before. */
@supports selector(:has(a)) {
  .group-avatar:has(.os-popover__trigger > a:focus-visible) {
    outline: 2px solid var(--color-primary);
    outline-offset: 2px;
    border-radius: var(--border-radius-base);
  }

  .group-avatar .os-popover__trigger > a:focus-visible {
    outline: none;
  }
}

.group-avatar__avatar {
  flex-shrink: 0;
}

.group-avatar__name {
  font-size: var(--font-size-base);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--text-color-soft);
}
</style>
