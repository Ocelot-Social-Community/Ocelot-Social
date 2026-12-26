<template>
  <os-fieldset framed class="image-actions" data-test="image-actions">
    <template #legend>
      <os-icon :icon="icons.image" />
      {{ $t('contribution.teaserImage.actions') }}
    </template>
    <template v-if="cropping">
      <os-button
        variant="primary"
        full-width
        data-test="crop-confirm-button"
        @click="$emit('confirm')"
      >
        <template #icon>
          <os-icon :icon="icons.check" />
        </template>
        {{ $t('contribution.teaserImage.cropperConfirm') }}
      </os-button>
      <os-button
        appearance="outline"
        full-width
        data-test="crop-cancel-button"
        @click="$emit('cancel')"
      >
        <template #icon>
          <os-icon :icon="icons.close" />
        </template>
        {{ $t('actions.cancel') }}
      </os-button>
    </template>
    <template v-else>
      <os-button
        v-if="canCrop"
        variant="primary"
        appearance="outline"
        full-width
        data-test="crop-button"
        @click="$emit('crop')"
      >
        <template #icon>
          <os-icon :icon="icons.crop" />
        </template>
        {{ $t('contribution.teaserImage.cropImage') }}
      </os-button>
      <os-button
        variant="danger"
        appearance="outline"
        full-width
        data-test="delete-button"
        @click="$emit('delete')"
      >
        <template #icon>
          <os-icon :icon="icons.trash" />
        </template>
        {{ $t('actions.delete') }}
      </os-button>
      <slot />
    </template>
  </os-fieldset>
</template>

<script>
import { OsButton, OsFieldset, OsIcon } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'

// The actions on an image, framed apart from the form they sit beside, so it is clear they act on
// the image and not on the post. While cropping only confirm and cancel are offered.
export default {
  components: {
    OsButton,
    OsFieldset,
    OsIcon,
  },
  props: {
    canCrop: {
      type: Boolean,
      default: false,
    },
    cropping: {
      type: Boolean,
      default: false,
    },
  },
  emits: ['crop', 'confirm', 'cancel', 'delete'],
  created() {
    this.icons = iconRegistry
  },
}
</script>

<style>
.image-actions {
  display: flex;
  flex-direction: column;
  gap: var(--space-x-small);
}
</style>
