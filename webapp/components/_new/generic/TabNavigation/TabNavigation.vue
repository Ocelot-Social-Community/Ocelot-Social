<template>
  <div class="tab-navigation">
    <os-card class="ds-tab-nav">
      <!-- Rendered on the server too: the titles are there at once, the numbers count up from 0
           once the page runs (OsNumber starts at 0 in both places, so hydrating finds the same). -->
      <os-tabs
        :options="options"
        :model-value="activeTab"
        :aria-label="ariaLabel"
        animated
        @update:modelValue="switchTab"
      />
    </os-card>
  </div>
</template>

<script>
import { OsCard, OsTabs } from '@ocelot-social/ui'

import { tabId } from './tabIds'

// The large tabs of a page, on OsTabs: keyboard as the WAI-ARIA tabs pattern (one tab stop, the
// arrow keys and Home/End), a disabled tab reached but not opened. The sticky card around them is
// the page's layout and stays here. What the open tab shows is the page's: a `tabpanel` with the
// id `panelId`, named by the open tab (`tabId(panelId, activeTab)` from `./tabIds`).
export default {
  components: {
    OsCard,
    OsTabs,
  },
  props: {
    // `{ type, title, count, disabled }` each
    tabs: {
      type: Array,
      required: true,
    },
    activeTab: {
      type: String,
      default: null,
    },
    // What the row chooses, e.g. "Choose content": its accessible name
    ariaLabel: {
      type: String,
      required: true,
    },
    // The id of the page's `tabpanel` below the row, which every tab controls
    panelId: {
      type: String,
      required: true,
    },
  },
  computed: {
    options() {
      return this.tabs.map((tab) => ({
        value: tab.type,
        label: tab.title,
        count: tab.count,
        disabled: tab.disabled,
        attrs: {
          id: tabId(this.panelId, tab.type),
          'aria-controls': this.panelId,
          'data-test': `${tab.type}-tab`,
        },
      }))
    },
  },
  methods: {
    // OsTabs opens no disabled tab, so each one here can be.
    switchTab(type) {
      this.$emit('switch-tab', type)
    },
  },
}
</script>

<style>
.tab-navigation {
  position: sticky;
  top: calc(var(--header-height) + var(--call-dock-height));
  z-index: var(--z-index-sticky);
  transition: top 0.15s ease;

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
}
.ds-tab-nav.os-card {
  padding: 0;
}
@supports (container-type: scroll-state) {
  .tab-navigation {
    container-type: scroll-state;
    container-name: tab-nav;
  }
  .ds-tab-nav.os-card {
    border-radius: var(--border-radius-x-large) var(--border-radius-x-large) 0 0;
    transition: border-radius 0.15s ease;

    @media (prefers-reduced-motion: reduce) {
      transition: none;
    }
  }
  @container tab-nav scroll-state(stuck: top) {
    .ds-tab-nav.os-card {
      border-radius: 0;
    }
  }
}
</style>
