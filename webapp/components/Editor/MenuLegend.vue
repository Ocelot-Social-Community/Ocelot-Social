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
            <os-icon :icon="icons.questionCircle" size="xl" />
          </template>
        </os-button>
      </slot>
    </template>
    <!-- eslint-disable-next-line vue/no-useless-template-attributes -->
    <template #popover="" class="legend">
      <div class="legend-container">
        <div class="legend-header">{{ $t(`editor.legend.legendTitle`) }}</div>
        <div class="legend-rows">
          <div
            :class="['legend-table', index < legendItems.length - 1 && 'legend-table-split-line']"
            v-for="(item, index) in legendItems"
            :key="index"
          >
            <div>
              <os-button
                :size="item.lines ? 'md' : 'sm'"
                circle
                variant="primary"
                appearance="ghost"
                :class="['legend-icon', item.lines && 'legend-icon-lines']"
              >
                <template v-if="item.iconName" #icon>
                  <os-icon :icon="item.iconName" />
                </template>
                <span v-if="item.label">{{ item.label }}</span>
                <span v-else-if="item.lines" class="legend-lines">
                  <span v-for="line in item.lines" :key="line">{{ line }}</span>
                </span>
              </os-button>
              <span>{{ item.translated ? item.name : $t(item.name) }}</span>
            </div>
            <span class="tool-shortcut">{{ item.shortcut }}</span>
          </div>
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
          ? this.$t('editor.legend.keys.cmd')
          : this.$t('editor.legend.keys.ctrl')
      const space = this.$t('editor.legend.keys.space')
      return [
        { iconName: this.icons.bold, name: `editor.legend.bold`, shortcut: `${modifier} + B` },
        { iconName: this.icons.italic, name: `editor.legend.italic`, shortcut: `${modifier} + I` },
        {
          iconName: this.icons.underline,
          name: `editor.legend.underline`,
          shortcut: `${modifier} + U`,
        },
        { iconName: this.icons.link, name: `editor.legend.link`, shortcut: `${modifier} + K` },
        { iconName: this.icons.paragraph, name: `editor.legend.paragraph`, shortcut: '' },
        { label: 'H3', name: `editor.legend.heading3`, shortcut: `### + ${space}` },
        { label: 'H4', name: `editor.legend.heading4`, shortcut: `#### + ${space}` },
        {
          iconName: this.icons.listUl,
          name: `editor.legend.unorderedList`,
          shortcut: `* + ${space}`,
        },
        {
          iconName: this.icons.listOl,
          name: `editor.legend.orderedList`,
          shortcut: `1. + ${space}`,
        },
        { iconName: this.icons.quoteRight, name: `editor.legend.quote`, shortcut: `> + ${space}` },
        { iconName: this.icons.minus, name: `editor.legend.ruler`, shortcut: '---' },
        // The keys of mentions and hashtags, which no button shows. Their texts are translated here:
        // the unused-keys lint finds a key where it is written out in a $t call.
        {
          lines: ['@Abc', '#Abc'],
          name: this.$t('editor.legend.editHashtagOrMention'),
          translated: true,
          shortcut: this.$t('editor.legend.keys.backspace'),
        },
        {
          lines: ['@Abc', '#Abc'],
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
  color: var(--text-color-soft);
}
.legend-question-button:hover {
  background: none;
  color: var(--text-color-soft);
}
/* Pressed with the keyboard it is active without hover; the library's active colour is as specific as
   the first rule above, so the load order would decide. */
.legend-question-button:active {
  color: var(--text-color-soft);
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
/* The rows scroll when the window is too low for all of them; the title stays. */
.legend-rows {
  max-height: min(22rem, 50vh);
  overflow-y: auto;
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
/* "@Abc" over "#Abc" in the round button: two short lines. They need the button of size md
   (36 px: sm is 26 px high and cuts what does not fit); its 10 px more are taken off the margin so
   the names stay in their column. */
.legend-icon-lines {
  margin-right: calc(1rem - 10px);
}
.legend-lines {
  display: flex;
  flex-direction: column;
  font-size: 0.7rem;
  line-height: 1.1;
}
</style>
