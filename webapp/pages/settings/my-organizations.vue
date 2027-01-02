<template>
  <os-card>
    <h2 class="title">{{ $t('settings.organizations.name') }}</h2>
    <os-empty-state src="/img/empty/tasks.svg" message="Coming Soon…" />
  </os-card>
</template>

<script>
import { OsCard, OsEmptyState } from '@ocelot-social/ui'
import scrollToContent from './scroll-to-content.js'

export default {
  mixins: [scrollToContent],
  components: {
    OsEmptyState,
    OsCard,
  },
}
</script>
