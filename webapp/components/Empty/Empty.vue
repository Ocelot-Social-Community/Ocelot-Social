<template>
  <div>
    <div class="hc-empty ds-space-centered" :class="'ds-my-' + margin">
      <p class="ds-text">
        <!-- Shown when there is no connection: it comes with the page's code, as an image
             it would have to be loaded over the very connection that is missing. Wider than the
             others, as a cloud is wide and flat: at their width it would be lower than they are. -->
        <offline-icon
          v-if="icon === 'offline'"
          width="116"
          class="hc-empty-icon"
          style="margin-bottom: 5px"
          aria-hidden="true"
        />
        <img
          v-else
          :src="iconPath"
          width="80"
          class="hc-empty-icon"
          style="margin-bottom: 5px"
          alt=""
        />
        <br />
        <span class="ds-text-softer hc-empty-message" v-show="message">
          {{ message }}
        </span>
      </p>
    </div>
    <slot />
  </div>
</template>

<script>
// With the other icons, but imported: rendered inline, see the template.
import OfflineIcon from '~/static/img/empty/offline.svg'

export default {
  name: 'HcEmpty',
  components: { OfflineIcon },
  props: {
    /**
     * Icon that should be shown
     * @options messages|events|alert|tasks|docs|file|offline
     */
    icon: {
      type: String,
      default: 'alert',
      validator: (value) => {
        return value.match(/(messages|events|alert|tasks|docs|file|offline)/)
      },
    },
    /**
     * Message that appears under the icon
     */
    message: {
      type: String,
      default: null,
    },
    /**
     * Vertical spacing
     */
    margin: {
      type: String,
      default: 'x-large',
    },
  },
  computed: {
    iconPath() {
      return `/img/empty/${this.icon}.svg`
    },
  },
}
</script>

<style>
.hc-empty-icon {
  padding-bottom: var(--font-space-large);
}
</style>
