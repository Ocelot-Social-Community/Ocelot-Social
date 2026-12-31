<template>
  <os-dropdown ref="menu" :placement="placement" :offset="Number(offset)" class="filter-menu">
    <template #default="{ toggleMenu }">
      <os-button
        variant="primary"
        :appearance="filterActive ? 'filled' : 'ghost'"
        circle
        :aria-label="$t('common.filter')"
        v-os-tooltip="{
          content: $t('common.filter'),
          placement: 'bottom-start',
        }"
        @click.prevent="toggleMenu()"
      >
        <template #icon>
          <os-icon :icon="icons.filter" />
        </template>
      </os-button>
    </template>
    <template #content>
      <filter-menu-component />
    </template>
  </os-dropdown>
</template>

<script>
import { OsButton, OsDropdown, OsIcon } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'
import { mapGetters } from 'vuex'
import FilterMenuComponent from './FilterMenuComponent'

export default {
  components: {
    OsDropdown,
    FilterMenuComponent,
    OsButton,
    OsIcon,
  },
  props: {
    placement: { type: String, default: 'top-start' },
    offset: { type: [String, Number], default: 8 },
  },
  computed: {
    ...mapGetters({
      filterActive: 'posts/isActive',
    }),
  },
  created() {
    this.icons = iconRegistry
  },
}
</script>
