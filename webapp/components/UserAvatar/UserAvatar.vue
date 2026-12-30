<template>
  <div class="user-avatar" v-if="displayAnonymous">
    <avatar-image v-if="showAvatar" size="small" />
    <span class="info anonymous">{{ $t('profile.userAnonym') }}</span>
  </div>
  <div v-else :class="[{ 'disabled-content': user.disabled }]" placement="top-start">
    <!-- isTouchDevice only supported on client-->
    <client-only>
      <user-avatar-non-anonymous
        v-if="user"
        :link-to-profile="linkToProfile"
        :user="user"
        :group="group"
        :wide="wide"
        :show-avatar="showAvatar"
        :show-slug="showSlug"
        :name-first="nameFirst"
        :date-time="dateTime"
        :show-popover="showPopover"
        :injected-text="injectedText"
        :injected-date="injectedDate"
        :hover-delay="hoverDelay"
        @close="closeMenu"
      >
        <template v-if="$slots.dateTime" #dateTime>
          <slot name="dateTime"></slot>
        </template>
      </user-avatar-non-anonymous>
    </client-only>
  </div>
</template>

<script>
import AvatarImage from '~/components/_new/generic/AvatarImage/AvatarImage'
import UserAvatarNonAnonymous from './UserAvatarNonAnonymous'

export default {
  name: 'UserAvatar',
  components: {
    AvatarImage,
    UserAvatarNonAnonymous,
  },
  props: {
    linkToProfile: { type: Boolean, default: true },
    user: { type: Object, default: null },
    group: { type: Object, default: null },
    wide: { type: Boolean, default: false },
    showAvatar: { type: Boolean, default: true },
    showSlug: { type: Boolean, default: false },
    nameFirst: { type: Boolean, default: false },
    dateTime: { type: [Date, String], default: null },
    showPopover: { type: Boolean, default: true },
    injectedText: { type: String, default: null },
    injectedDate: { type: Boolean, default: false },
    hoverDelay: { type: Number, default: 500 },
  },
  computed: {
    displayAnonymous() {
      const { user } = this
      return !user || user.deleted || (user.disabled && !this.$can('content.moderate'))
    },
  },
  methods: {
    closeMenu() {
      this.$emit('close')
    },
  },
}
</script>

<style>
.user-avatar {
  display: flex;
  flex-wrap: nowrap;

  /* Direct child only — a plain ".os-popover__trigger" descendant selector would also
     match the group-link's own nested Dropdown trigger further down the
     tree, forcing a max-width onto it that (combined with inherited
     overflow-wrap: break-word) breaks the group name mid-word despite its
     white-space: nowrap. */
  > .os-popover__trigger {
    max-width: 100%;
    display: flex !important;
    justify-content: center;
    align-items: center;
  }

  .avatar-image {
    flex-shrink: 0;
  }

  .info {
    flex: 1;
    min-width: 0;
    padding-left: 10px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: break-spaces;

    &.anonymous {
      font-size: var(--font-size-base);
    }

    .slug {
      color: var(--color-primary);
      font-size: calc(1.15 * var(--font-size-base));
    }

    .name {
      color: var(--text-color-soft);
      font-size: var(--font-size-base);
    }
  }

  .flex-direction-column {
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: flex-start;

    > span:not(.group-info):not(.text) {
      display: contents;
    }

    /* The link (the button on a touch device) lays out its name and slug as the column would:
       with display: contents it would have no box of its own, and Chrome and Firefox would skip
       it on Tab. */
    > a,
    > button {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      max-width: 100%;
    }

    > button {
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
  }

  .flex-direction-row {
    display: flex;
    flex-direction: row;
    padding-left: 2px;
  }

  .text {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;

    > .ds-text {
      display: inline;
    }
  }

  .group-info {
    display: flex;
    align-self: stretch;
    align-items: baseline;
    gap: 4px;
    min-width: 0;
    overflow: hidden;

    > .text {
      flex-shrink: 0;
    }
  }

  .group-link {
    color: var(--text-color-soft);
    font-size: var(--font-size-base);
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
}

/* The name's link is the user's one stop on Tab: its ring goes round the whole avatar, picture
   and name. Without :has, the link keeps its own ring. */
@supports selector(:has(a)) {
  .user-avatar:has(.user-avatar__name-link:focus-visible) {
    outline: 2px solid var(--color-primary);
    outline-offset: 2px;
    border-radius: var(--border-radius-base);
  }

  .user-avatar__name-link:focus-visible {
    outline: none;
  }
}
</style>
