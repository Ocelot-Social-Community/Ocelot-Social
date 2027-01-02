<template>
  <os-dropdown :offset="8">
    <template #default="{ toggleMenu }">
      <a
        :v-model="selected"
        name="dropdown"
        class="dropdown-filter"
        href="#"
        @click.prevent="toggleMenu()"
      >
        <os-icon :icon="icons.filter" />
        <label class="label" for="dropdown">{{ selected }}</label>
        <os-icon class="dropdown-arrow" :icon="icons.angleDown" />
      </a>
    </template>
    <template #content>
      <os-menu :matcher="isSelected" :routes="filterOptions" @select="$emit('filter', $event)" />
    </template>
  </os-dropdown>
</template>
<script>
import { OsDropdown, OsIcon, OsMenu } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'

export default {
  components: {
    OsDropdown,
    OsIcon,
    OsMenu,
  },
  setup() {
    return { icons: iconRegistry }
  },
  props: {
    selected: { type: String, default: '' },
    filterOptions: { type: Array, default: () => [] },
  },
  methods: {
    isSelected(_url, { label }) {
      return label === this.selected
    },
  },
}
</script>
<style>
.dropdown-filter {
  user-select: none;
  display: flex;
  align-items: center;
  height: 100%;
  padding: var(--space-xx-small);
  color: var(--text-color-soft);

  > .label {
    margin: 0 var(--space-xx-small);
  }
}
</style>
