<template>
  <button v-if="showPopover && isTouchDevice" @click.prevent="$emit('toggle')">
    <slot />
  </button>
  <span v-else-if="!linkToProfile || !userLink" v-on="showPopover ? hoverListeners || {} : {}">
    <slot />
  </span>
  <nuxt-link
    v-else
    :to="userLink"
    @mouseenter.native="hover('mouseenter', $event)"
    @mouseleave.native="hover('mouseleave', $event)"
    @focusin.native="hover('focusin', $event)"
    @focusout.native="hover('focusout', $event)"
  >
    <slot />
  </nuxt-link>
</template>

<script>
import touchDevice from '~/mixins/touchDevice'

/**
 * The trigger of a user's or group's popover: a link, a plain `<span>`, or on a touch device a
 * button that toggles it. The dropdown around it opens and closes it: bind its `hoverListeners`.
 */
export default {
  name: 'UserAvatarHelper',
  mixins: [touchDevice],
  props: {
    userLink: { type: Object, default: null },
    linkToProfile: { type: Boolean, default: true },
    showPopover: { type: Boolean, default: false },
    // From the slot of OsDropdown: they open it after its delay and close it on leaving.
    hoverListeners: { type: Object, default: null },
  },
  watch: {
    showPopover(enabled) {
      if (!enabled) {
        this.$emit('close')
      }
    },
  },
  methods: {
    hover(type, event) {
      if (this.showPopover) {
        this.hoverListeners?.[type]?.(event)
      }
    },
  },
}
</script>
