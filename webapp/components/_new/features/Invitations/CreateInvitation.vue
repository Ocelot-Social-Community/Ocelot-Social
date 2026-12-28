<template>
  <div class="create-invitation">
    <div>{{ $t('invite-codes.generate-code-explanation') }}</div>
    <!-- eslint-disable-next-line ocelot/unsaved-changes-guards -- only a short comment for a new invite code -->
    <form @submit.prevent="generateInviteCode" class="generate-invite-code-form">
      <ocelot-input
        name="comment"
        :placeholder="$t('invite-codes.comment-placeholder')"
        v-model="comment"
        :schema="{ type: 'string', max: 30 }"
      />
      <os-button
        variant="primary"
        appearance="outline"
        circle
        class="generate-invite-code"
        :class="{ 'permission-denied': !$can('user.invite') }"
        :aria-disabled="!$can('user.invite')"
        :aria-label="$t('invite-codes.generate-code')"
        type="submit"
        :disabled="disabled"
        :loading="loading"
        v-os-tooltip="{ content: !$can('user.invite') ? $t('permissions.deniedHint') : '' }"
      >
        <template #icon>
          <os-icon :icon="icons.plus" />
        </template>
      </os-button>
    </form>
  </div>
</template>

<script>
import { OsButton, OsIcon } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'
import OcelotInput from '~/components/OcelotInput/OcelotInput.vue'

export default {
  name: 'CreateInvitation',
  components: { OsButton, OsIcon, OcelotInput },
  props: {
    disabled: {
      type: Boolean,
      default: false,
    },
    loading: {
      type: Boolean,
      default: false,
    },
  },
  data() {
    return {
      comment: '',
    }
  },
  created() {
    this.icons = iconRegistry
  },
  methods: {
    generateInviteCode() {
      // The button is grayed (permission-denied + aria-disabled + tooltip) but stays
      // clickable so the tooltip works; surface the reason via a toast instead of a
      // silent no-op so a click/Enter isn't swallowed without feedback.
      if (!this.$can('user.invite')) {
        this.$toast.error(this.$t('permissions.deniedHint'))
        return
      }
      this.$emit('generate-invite-code', this.comment)
      this.comment = ''
    },
  },
}
</script>

<style scoped>
.create-invitation {
  display: flex;
  flex-direction: column;
  gap: var(--space-small);
}

.generate-invite-code-form {
  display: flex;
  align-items: center;
  gap: var(--space-x-small);
}

::v-deep .ds-form-item {
  margin-bottom: 0;
  flex: auto;
}

::v-deep .ds-input-error {
  margin-top: var(--space-xx-small);
  margin-left: var(--space-x-small);
}
</style>
