<template>
  <section class="search-post">
    <p class="label">{{ option.title | truncate(70) }}</p>
    <div class="metadata">
      <span class="counts">
        <os-counter-icon :icon="icons.comments" :count="option.commentsCount" variant="default" />
        <os-counter-icon :icon="icons.heartO" :count="option.shoutedCount" variant="default" />
        <os-counter-icon :icon="icons.handPointer" :count="option.clickedCount" variant="default" />
        <os-counter-icon :icon="icons.eye" :count="option.viewedTeaserCount" variant="default" />
      </span>
      {{ option.author.name | truncate(32) }} - {{ option.createdAt | date('numericDate') }}
    </div>
  </section>
</template>

<script>
import { OsCounterIcon } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'

export default {
  name: 'SearchPost',
  components: {
    OsCounterIcon,
  },
  props: {
    option: { type: Object, required: true },
  },
  created() {
    this.icons = iconRegistry
  },
}
</script>
<style>
.search-post {
  display: flex;

  > .label {
    flex-grow: 1;
    padding: 0 var(--space-x-small);
  }

  > .metadata {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    color: var(--text-color-softer);
    font-size: var(--font-size-small);

    > .counts > .os-counter-icon {
      margin: 0 var(--space-x-small);
    }
  }
}
</style>
