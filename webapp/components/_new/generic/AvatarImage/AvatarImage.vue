<template>
  <!-- The class is what the app's styles, its tests and brands know the avatar by -->
  <os-avatar class="avatar-image" v-bind="avatar" :size="avatarSize" :loading="loading" />
</template>

<script>
import { OsAvatar } from '@ocelot-social/ui'
import { avatarProps } from '~/utils/avatarProps'

const SIZES = { small: 'sm', medium: 'lg', large: 'xl' }

export default {
  name: 'AvatarImage',
  components: { OsAvatar },
  props: {
    size: {
      type: String,
      required: false,
      validator: (value) => {
        return /^(small|medium|large)$/.test(value)
      },
    },
    profile: {
      type: Object,
      default: null,
    },
    showProfileNameTitle: {
      type: Boolean,
      default: true,
    },
    loading: {
      // 'eager' is for an avatar that starts hidden, see OsAvatar
      type: String,
      default: 'lazy',
      validator: (value) => /^(lazy|eager)$/.test(value),
    },
  },
  computed: {
    avatarSize() {
      return SIZES[this.size] || 'md'
    },
    avatar() {
      const props = avatarProps(this.profile)
      // The title belongs to the picture: initials have had none
      return this.showProfileNameTitle && props.src ? { ...props, title: props.name } : props
    },
  },
}
</script>
