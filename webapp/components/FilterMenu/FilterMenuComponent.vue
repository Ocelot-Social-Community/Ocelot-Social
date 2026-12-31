<template>
  <div>
    <div class="filter-menu-options">
      <div class="filter-header">
        <h2 class="title">{{ $t('filter-menu.filter-by') }}</h2>
        <div v-if="categoriesActive" class="item-save-topics">
          <os-labeled-button
            appearance="filled"
            :label="$t('actions.saveCategories')"
            :icon="icons.save"
            @click="saveCategories"
          />
        </div>
      </div>
      <post-type-filter />
      <following-filter @showFilterMenu="$emit('showFilterMenu')" />
      <categories-filter v-if="categoriesActive" @showFilterMenu="$emit('showFilterMenu')" />
    </div>
    <div v-if="eventSetInPostTypeFilter" class="filter-menu-options">
      <h2 class="title">{{ $t('filter-menu.eventsBy') }}</h2>
      <events-by-filter />
    </div>
    <div class="filter-menu-options">
      <h2 class="title">{{ $t('filter-menu.order-by') }}</h2>
      <order-by-filter />
    </div>
  </div>
</template>

<script>
import { iconRegistry } from '~/utils/iconRegistry'
import { mapGetters } from 'vuex'
import EventsByFilter from './EventsByFilter'
import PostTypeFilter from './PostTypeFilter'
import FollowingFilter from './FollowingFilter'
import OrderByFilter from './OrderByFilter'
import CategoriesFilter from './CategoriesFilter'
import { OsLabeledButton } from '@ocelot-social/ui'
import SaveCategories from '~/graphql/SaveCategories.js'
import GetCategories from '~/mixins/getCategoriesMixin.js'

export default {
  mixins: [GetCategories],
  components: {
    EventsByFilter,
    FollowingFilter,
    OrderByFilter,
    CategoriesFilter,
    PostTypeFilter,
    OsLabeledButton,
  },
  computed: {
    ...mapGetters({
      filteredPostTypes: 'posts/filteredPostTypes',
      filteredCategoryIds: 'posts/filteredCategoryIds',
    }),
    eventSetInPostTypeFilter() {
      return this.filteredPostTypes ? this.filteredPostTypes.includes('Event') : null
    },
  },
  created() {
    this.icons = iconRegistry
  },
  methods: {
    saveCategories() {
      if (this.categoriesActive) {
        this.$apollo
          .mutate({
            mutation: SaveCategories(),
            variables: { activeCategories: this.filteredCategoryIds },
          })
          .then(() => {
            this.$emit('showFilterMenu')
            this.$toast.success(this.$t('filter-menu.save.success'))
          })
          .catch(() => {
            this.$toast.error(this.$t('filter-menu.save.error'))
          })
      }
    },
  },
}
</script>

<style>
.filter-header {
  display: flex;
  justify-content: space-between;
  & .os-labeled-button {
    margin-right: 2em;
  }
}
.filter-menu-options {
  max-width: var(--size-max-width-filter-menu);
  padding: var(--space-small) var(--space-x-small);

  > .title {
    font-size: var(--font-size-large);
  }
}
</style>
