<template>
  <div :class="['avatar-image', size && `--${size}`, !imageLoaded && '--no-image']">
    <!-- '--no-image' (the dark background the initials are legible against) stays until the image has actually loaded: one that hangs never errors for minutes. Once loaded, it goes, or images with white backgrounds get a dark rim. -->
    <span class="initials">{{ profileInitials }}</span>
    <os-icon v-if="isAnonymous" :icon="icons.eyeSlash" />
    <!-- Keyed by the URL: a reused <img> keeps showing the previous picture until the new one has
         loaded, and for a host that never answers that is the previous person's face. -->
    <responsive-image
      v-if="showImage"
      :key="profile.avatar.url"
      :image="profile.avatar"
      class="image"
      :alt="profile.name"
      :title="showProfileNameTitle ? profile.name : ''"
      :loading="loading"
      @loaded="imageLoaded = true"
      @error="imageFailed = true"
      sizes="320px"
    />
  </div>
</template>

<script>
import { OsIcon } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'
import ResponsiveImage from '~/components/ResponsiveImage/ResponsiveImage.vue'

export default {
  name: 'AvatarImage',
  components: {
    OsIcon,
    ResponsiveImage,
  },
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
      // Forwarded to ResponsiveImage — see its prop docs for when 'eager' is
      // the right call.
      type: String,
      default: 'lazy',
      validator: (value) => /^(lazy|eager)$/.test(value),
    },
  },
  data() {
    return {
      imageFailed: false,
      imageLoaded: false,
    }
  },
  watch: {
    'profile.avatar.url'() {
      // A new URL deserves a fresh attempt — otherwise one broken avatar would
      // permanently pin this instance to the initials fallback even after the
      // component is reused for a different profile.
      this.imageFailed = false
      this.imageLoaded = false
    },
  },
  computed: {
    isAnonymous() {
      if (!this.profile || !this.profile.name) return true
      // The name only marks an anonymous author; a group may simply be called that.
      return this.profile.__typename !== 'Group' && this.profile.name.toLowerCase() === 'anonymous'
    },
    isAvatar() {
      return this.profile && this.profile.avatar
    },
    showImage() {
      // An unreachable avatar URL must fall back to the initials treatment.
      // Dropping only the <img> is not enough: '--no-image' also supplies the
      // dark background the initials are legible against, so without this the
      // avatar renders as light-on-light and reads as broken.
      return !!this.isAvatar && !this.imageFailed
    },
    profileInitials() {
      if (this.isAnonymous) return ''

      // The first letter or digit of each word, in any script (`Éric team` → ÉT, `東京` → 東,
      // `राम कुमार` → रक); a name of only punctuation, such as `---`, has none. Combining marks
      // (\p{M}, e.g. Devanagari vowel signs) belong to their word, but never are its initial.
      return this.profile.name
        .normalize('NFC')
        .split(/[^\p{L}\p{M}\p{N}]+/u)
        .map((word) => word.match(/[\p{L}\p{N}]/u))
        .filter(Boolean)
        .map(([initial]) => initial)
        .slice(0, 3)
        .join('')
        .toUpperCase()
    },
  },
  created() {
    this.icons = iconRegistry
  },
}
</script>

<style>
.avatar-image {
  position: relative;
  height: var(--size-avatar-base);
  width: var(--size-avatar-base);
  border-radius: 50%;
  overflow: hidden;
  background-color: var(--background-color-base);
  color: var(--text-color-primary-inverse);

  &.--small {
    width: var(--size-avatar-small);
    height: var(--size-avatar-small);
  }

  &.--medium {
    width: var(--size-avatar-medium);
    height: var(--size-avatar-medium);
  }

  &.--large {
    width: var(--size-avatar-large);
    height: var(--size-avatar-large);
    font-size: var(--font-size-xx-large);
  }

  &.--no-image {
    background-color: var(--color-primary-dark);
  }

  > .initials,
  > .os-icon {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
  }

  > .image {
    position: relative;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center;
    background-color: var(--background-color-base);
  }
}
</style>
