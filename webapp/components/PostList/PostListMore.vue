<template>
  <!-- The infinite loader of a post list: a spinner while the next page loads, and a way to try
       again when it failed (instead of the loader's own English text). -->
  <infinite-loading @infinite="$emit('infinite', $event)">
    <template #spinner>
      <os-spinner size="lg" :class="spinnerClass" />
    </template>
    <template #error="{ trigger }">
      <div class="post-list-more__error" data-test="post-list-more-error">
        <p class="ds-text">{{ $t('postList.loadMoreFailed') }}</p>
        <os-button variant="primary" appearance="outline" @click="trigger()">
          {{ $t('postList.retry') }}
        </os-button>
      </div>
    </template>
  </infinite-loading>
</template>

<script>
import { OsButton, OsSpinner } from '@ocelot-social/ui'

export default {
  name: 'PostListMore',
  components: { OsButton, OsSpinner },
  props: {
    spinnerClass: { type: String, default: null },
  },
}
</script>

<style>
.post-list-more__error {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-x-small);
  margin: var(--space-large) 0;
}
</style>
