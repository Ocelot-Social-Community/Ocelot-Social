<template>
  <fieldset class="image-actions" data-test="image-actions">
    <legend class="image-actions__legend">
      <os-icon :icon="icons.image" />
      {{ $t('contribution.teaserImage.actions') }}
    </legend>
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
  </fieldset>
</template>

<script>
import { OsButton, OsIcon } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'

// The actions on an image, framed apart from the form they sit beside, so it is clear they act on
// the image and not on the post. While cropping only confirm and cancel are offered.
export default {
  components: {
    OsButton,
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
  min-width: 0;
  margin: calc(var(--font-size-small) / -2) 0 0;
  padding: var(--space-small);
  border: var(--border-size-base) solid var(--border-color-soft);
  border-radius: var(--border-radius-x-large);
  background-color: var(--background-color-base);
}

/* The legend sits on the frame's top border. One line high, the frame is pulled up by half of it,
   so that border lines up with the top of the image beside it. */
.image-actions__legend {
  display: flex;
  height: var(--font-size-small);
  line-height: 1;
  align-items: center;
  gap: var(--space-xx-small);
  padding: 0 var(--space-xx-small);
  font-size: var(--font-size-small);
  font-weight: bold;
  color: var(--text-color-soft);
}
</style>
