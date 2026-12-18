<template>
  <span class="drafted-mark" role="img" :aria-label="text" :title="text" />
</template>

<script>
/**
 * The mark of an edit nobody saved yet: on a role's tab, on a right in the matrix, at the name of
 * a role. One dot everywhere, so it reads as the same thing wherever it is.
 */
export default {
  name: 'DraftedMark',
  props: {
    /** What the mark is called; "Unsaved changes" unless the page says otherwise. */
    title: { type: String, default: null },
  },
  computed: {
    text() {
      return this.title ?? this.$t('actions.unsavedChanges.title')
    },
  },
}
</script>

<style scoped>
.drafted-mark {
  display: inline-block;
  flex-shrink: 0;
  width: 0.5em;
  height: 0.5em;
  vertical-align: middle;
  border-radius: 50%;
  background: var(--color-warning);
}
</style>
