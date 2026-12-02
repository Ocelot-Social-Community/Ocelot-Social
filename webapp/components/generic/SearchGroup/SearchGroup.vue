<template>
  <section class="search-group">
    <avatar-image :profile="profile" size="small" class="avatar" />
    <p class="label">{{ option.groupName | truncate(70) }}</p>
    <div class="metadata"></div>
  </section>
</template>

<script>
import AvatarImage from '~/components/_new/generic/AvatarImage/AvatarImage'

export default {
  name: 'SearchGroup',
  components: {
    AvatarImage,
  },
  props: {
    option: { type: Object, required: true },
  },
  computed: {
    // The search fragment aliases the name to `groupName`; AvatarImage takes its initials and
    // alt text from `name`.
    profile() {
      return { ...this.option, name: this.option.groupName }
    },
  },
}
</script>

<style>
.search-group {
  display: flex;
  align-items: center;

  > .avatar {
    flex-shrink: 0;
  }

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
  }
}
</style>
