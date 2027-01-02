<template>
  <os-card>
    <h2 class="title">{{ $t('admin.notifications.name') }}</h2>
    <os-empty-state src="/img/empty/tasks.svg" message="Coming Soon…" />
  </os-card>
</template>

<script>
import { OsCard, OsEmptyState } from '@ocelot-social/ui'

export default {
  components: {
    OsEmptyState,
    OsCard,
  },
}
</script>
