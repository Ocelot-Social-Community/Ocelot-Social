<template>
  <dropdown :placement="placement" offset="5">
    <template #default="{ toggleMenu }">
      <slot name="button">
        <os-button
          class="legend-question-button"
          variant="primary"
          appearance="ghost"
          circle
          size="sm"
          @click="toggleMenu"
        >
          <template #icon>
            <os-icon :icon="icons.questionCircle" />
          </template>
        </os-button>
      </slot>
    </template>
    <!-- eslint-disable-next-line vue/no-useless-template-attributes -->
    <template #popover="" class="legend">
      <div class="legend-container">
        <div class="legend-header">{{ $t(`editor.legend.legendTitle`) }}</div>
        <div
          :class="['legend-table', index < legendItems.length - 1 && 'legend-table-split-line']"
          v-for="(item, index) in legendItems"
          :key="index"
        >
          <div>
            <os-button size="sm" circle variant="primary" appearance="ghost" class="legend-icon">
              <template v-if="item.iconName" #icon>
                <os-icon :icon="item.iconName" />
              </template>
              <span v-if="item.label">{{ item.label }}</span>
            </os-button>
            <span>{{ item.translated ? item.name : $t(item.name) }}</span>
          </div>
          <span class="tool-shortcut">{{ item.shortcut }}</span>
        </div>
      </div>
    </template>
  </dropdown>
</template>

<script>
import { OsButton, OsIcon } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'
import Dropdown from '~/components/Dropdown'

export default {
  components: {
    Dropdown,
    OsButton,
    OsIcon,
  },
  props: {
    placement: { type: String, default: 'bottom-start' },
  },
  computed: {
    legendItems() {
      // The same pattern ProseMirror's keymap uses to decide what `Mod` is (prosemirror-keymap), so
      // the legend says what the editor really answers to, on an iPhone or an iPad as well.
      const modifier =
        typeof navigator !== 'undefined' && /Mac|iP(hone|[oa]d)/.test(navigator.platform)
          ? 'cmd'
          : 'ctrl'
      return [
        { iconName: this.icons.bold, name: `editor.legend.bold`, shortcut: `${modifier} + b` },
        { iconName: this.icons.italic, name: `editor.legend.italic`, shortcut: `${modifier} + i` },
        {
          iconName: this.icons.underline,
          name: `editor.legend.underline`,
          shortcut: `${modifier} + u`,
        },
        { iconName: this.icons.link, name: `editor.legend.link`, shortcut: `${modifier} + k` },
        { iconName: this.icons.paragraph, name: `editor.legend.paragraph`, shortcut: '' },
        { label: 'H3', name: `editor.legend.heading3`, shortcut: '### + space' },
        { label: 'H4', name: `editor.legend.heading4`, shortcut: '#### + space' },
        { iconName: this.icons.listUl, name: `editor.legend.unorderedList`, shortcut: '* + space' },
        { iconName: this.icons.listOl, name: `editor.legend.orderedList`, shortcut: '1. + space' },
        { iconName: this.icons.quoteRight, name: `editor.legend.quote`, shortcut: '> + space' },
        { iconName: this.icons.minus, name: `editor.legend.ruler`, shortcut: '---' },
        // The keys of mentions and hashtags, which no button shows. Their texts are translated here:
        // the unused-keys lint finds a key where it is written out in a $t call.
        {
          label: '@ #',
          name: this.$t('editor.legend.editHashtagOrMention'),
          translated: true,
          shortcut: this.$t('editor.legend.keys.backspace'),
        },
        {
          label: 'Aa',
          name: this.$t('editor.legend.keepTypedText'),
          translated: true,
          shortcut: this.$t('editor.legend.keys.escape'),
        },
      ]
    },
  },
  created() {
    this.icons = iconRegistry
  },
}
</script>

<style scoped>
.legend-question-button {
  color: var(--text-color-soft) !important;
  font-size: 1.2rem !important;
}
.legend-question-button:hover {
  background: none !important;
  color: var(--text-color-soft) !important;
}
.legend-question-button:focus {
  outline: none !important;
}
.legend {
  padding: 0rem;
  border: 1px solid var(--border-color-softer);
}
.legend-container {
  display: flex;
  width: 18rem !important;
  flex-direction: column;
}
.legend-header {
  margin-bottom: 0.5em;
  text-align: center;
}

.legend-table {
  display: grid;
  align-items: center;
  grid-template-columns: 1fr 1fr;
  padding: 0.2em;
}
.legend-table-split-line {
  border-bottom: 0.5px solid grey;
}

.legend-table > div {
  display: flex;
  align-items: center;
}
.tool-shortcut {
  padding-left: 2rem;
}
.legend-icon {
  pointer-events: none;
  margin-right: 1rem;
}
</style>
