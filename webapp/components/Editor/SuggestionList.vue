<template>
  <!-- mousedown.prevent: pressing the mouse on the list must not take the focus out of the editor,
       which hides the list (Editor.vue, onBlur) before the click on an entry lands. -->
  <div v-show="showSuggestions" class="suggestion-list" :style="loadingStyle" @mousedown.prevent>
    <!-- The entries scroll, the foot below stays: whoever does not know that the typed text can be
         kept as text must see how, however long the list is. The edges fade where the entries go
         on — see scrollMaskStyle. -->
    <ul
      ref="entries"
      class="suggestion-list__entries"
      :style="scrollMaskStyle"
      @scroll="updateScrollFades"
    >
      <template v-for="(item, index) in filteredItems">
        <li
          v-if="startsRelation(index)"
          :key="`relation-${item.relation}`"
          class="suggestion-list__item hint"
        >
          {{ relationLabels[item.relation] }}
        </li>
        <li
          :key="item.id"
          class="suggestion-list__item"
          :class="{ 'is-selected': navigatedItemIndex === index }"
          @click="selectItem(item)"
        >
          <user-avatar
            v-if="isMention"
            :user="item"
            :link-to-profile="false"
            :show-popover="false"
            show-slug
            name-first
          />
          <template v-else>{{ createItemLabel(item) | truncate(50) }}</template>
        </li>
      </template>
      <!-- Not at once: an answer within a blink would only make the box flash up. -->
      <li v-if="showSpinner" class="suggestion-list__item suggestion-list__loading" role="status">
        <os-spinner size="sm" aria-hidden="true" />
        <span class="suggestion-list__sr-only">{{ $t('client-only.loading') }}</span>
      </li>
      <template v-if="isHashtag">
        <li v-if="!query && !loading" class="suggestion-list__item hint">
          {{ $t('editor.hashtag.addLetter') }}
        </li>
      </template>
      <template v-else-if="isMention">
        <li v-if="!hasResults && !loading" class="suggestion-list__item hint">
          {{ $t('editor.mention.noUsersFound') }}
        </li>
      </template>
    </ul>
    <div
      class="suggestion-list__foot"
      :class="{ 'is-selected': footerSelected }"
      data-test="suggestion-keep-as-text"
      @click="dismiss"
    >
      {{ $t('editor.suggestions.keepAsText') }}
    </div>
  </div>
</template>

<script>
import { HASHTAG, MENTION } from '../../constants/editor'
import { OsSpinner } from '@ocelot-social/ui'
import UserAvatar from '~/components/UserAvatar/UserAvatar'

// How far into the list an edge fades out when there is more to scroll to in that direction.
// The same size InfiniteScrollList (the follower lists) uses.
const SCROLL_FADE_SIZE = 56

// The width the box has while it waits, until a list with entries showed what it really is. A
// user's name and slug make a mention list much wider than a hashtag list.
const WAITING_WIDTHS = { [MENTION]: '16rem', [HASHTAG]: '11rem' }

// How long the answer may take before the list shows that it is waiting for it.
const SPINNER_DELAY_MS = 250

export default {
  components: {
    OsSpinner,
    UserAvatar,
  },
  props: {
    suggestionType: String,
    filteredItems: Array,
    // Suggestions are on their way: no "no users found" yet.
    loading: { type: Boolean, default: false },
    query: String,
    navigatedItemIndex: Number,
    selectItem: Function,
    // Closes the list and leaves what was typed as text (Esc does the same).
    dismiss: Function,
  },
  data() {
    return {
      canScrollUp: false,
      canScrollDown: false,
      spinnerDue: false,
      // The width of the last list that had entries, per kind.
      shownWidths: {},
    }
  },
  beforeDestroy() {
    clearTimeout(this._spinnerTimer)
  },
  updated() {
    this.$nextTick(this.updateScrollFades)
    this.rememberWidth()
    // Told after the list is drawn, each time: the popup around it opens when there is something
    // in it (Editor.vue), not an arrow first and the box a moment later. A change of the value
    // would not do — a list that is closed and opened again within one tick keeps it.
    this.$emit('visibility', !!this.showSuggestions)
  },
  computed: {
    // The technique of InfiniteScrollList: a mask fades the list's own content to transparent at
    // whichever edge still has more to scroll to, and only there — a fade at an edge the list is
    // already scrolled to would promise entries that do not exist. `black` means "fully visible"
    // in a mask, it is not a colour.
    scrollMaskStyle() {
      const top = this.canScrollUp ? `${SCROLL_FADE_SIZE}px` : '0px'
      const bottom = this.canScrollDown ? `${SCROLL_FADE_SIZE}px` : '0px'
      const mask = `linear-gradient(to bottom, transparent, black ${top}, black calc(100% - ${bottom}), transparent)`
      return { maskImage: mask, WebkitMaskImage: mask }
    },
    hasResults() {
      return this.filteredItems.length > 0
    },
    // One past the last entry: the arrow keys reach the foot, Enter then keeps the text. Never
    // the one that is highlighted at the start — Space and Enter go on choosing the first entry.
    footerSelected() {
      return this.hasResults && this.navigatedItemIndex === this.filteredItems.length
    },
    isMention() {
      return this.suggestionType === MENTION
    },
    isHashtag() {
      return this.suggestionType === HASHTAG
    },
    // The box that waits has the width the entries will fill, so it does not widen when they come.
    loadingStyle() {
      if (!this.showSpinner) return {}
      return {
        minWidth: this.shownWidths[this.suggestionType] || WAITING_WIDTHS[this.suggestionType],
      }
    },
    // Waiting for the first entries, with nothing to show yet.
    isWaiting() {
      return this.loading && !this.hasResults
    },
    showSpinner() {
      return this.isWaiting && this.spinnerDue
    },
    showSuggestions() {
      return this.hasResults || this.showSpinner || (this.query && !this.loading)
    },
    // Spelled out rather than built from the relation, so the keys stay findable.
    relationLabels() {
      return {
        participant: this.$t('editor.mention.relation.participant'),
        groupMember: this.$t('editor.mention.relation.groupMember'),
        following: this.$t('editor.mention.relation.following'),
        follower: this.$t('editor.mention.relation.follower'),
        other: this.$t('editor.mention.relation.other'),
        usedByMe: this.$t('editor.hashtag.relation.usedByMe'),
        popular: this.$t('editor.hashtag.relation.popular'),
        // The entry that creates the typed tag — an item like the others, see withNewHashtag.
        new: this.$t('editor.hashtag.addHashtag'),
      }
    },
  },
  watch: {
    isWaiting: {
      immediate: true,
      handler(waiting) {
        clearTimeout(this._spinnerTimer)
        this.spinnerDue = false
        if (waiting) {
          this._spinnerTimer = setTimeout(() => {
            this.spinnerDue = true
          }, SPINNER_DELAY_MS)
        }
      },
    },
    // The list scrolls; arrow keys must not move the highlight out of sight.
    navigatedItemIndex() {
      this.$nextTick(this.scrollToSelected)
    },
    filteredItems() {
      this.$nextTick(this.scrollToSelected)
    },
  },
  methods: {
    rememberWidth() {
      const width = this.hasResults ? this.$el.offsetWidth : 0
      if (width > 0 && this.shownWidths[this.suggestionType] !== `${width}px`) {
        this.$set(this.shownWidths, this.suggestionType, `${width}px`)
      }
    },
    updateScrollFades() {
      const list = this.$refs.entries
      if (!list) return
      this.canScrollUp = list.scrollTop > 0
      // 1px tolerance for sub-pixel scroll position rounding.
      this.canScrollDown = list.scrollTop + list.clientHeight < list.scrollHeight - 1
    },
    // By hand rather than scrollIntoView(), which would also scroll the page when the popup
    // reaches beyond the viewport.
    scrollToSelected() {
      const list = this.$refs.entries
      if (!list) return
      const row = list.querySelector('.is-selected')
      if (!row) return
      // offsetTop counts from the list: it is the row's offsetParent (position: relative).
      const top = row.offsetTop
      const bottom = top + row.offsetHeight
      if (this.navigatedItemIndex === 0) {
        // All the way up, so the heading above the first entry stays readable.
        list.scrollTop = 0
      } else if (top - SCROLL_FADE_SIZE < list.scrollTop) {
        // Clear of the fading edge, not just inside the list: the highlighted entry is the one
        // that must stay readable. The browser clamps at either end of the list.
        list.scrollTop = top - SCROLL_FADE_SIZE
      } else if (bottom + SCROLL_FADE_SIZE > list.scrollTop + list.clientHeight) {
        list.scrollTop = bottom + SCROLL_FADE_SIZE - list.clientHeight
      }
      this.updateScrollFades()
    },
    // Suggestions come grouped by their relation to the writer; the first of each group gets a
    // heading — the same non-selectable "hint" row the hashtag menu always divided itself with.
    startsRelation(index) {
      const { relation } = this.filteredItems[index]
      if (!relation) return false
      return index === 0 || this.filteredItems[index - 1].relation !== relation
    },
    createItemLabel(item) {
      if (this.isMention) {
        return `@${item.slug}`
      } else {
        return `#${item.id}`
      }
    },
  },
}
</script>

<style>
.suggestion-list {
  display: flex;
  flex-direction: column;
  border-radius: 5px;
  border: 2px solid var(--color-primary);
  font-size: 0.8rem;
  font-weight: bold;
  /* About six users; the rest is reached by scrolling. */
  max-height: min(22rem, 50vh);
}

.suggestion-list__entries {
  list-style-type: none;
  margin: 0;
  padding: 0.2rem;
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  /* Relative for scrollToSelected(). */
  position: relative;
}

.suggestion-list__foot {
  flex: none;
  padding: 0.3rem 0.7rem;
  border-top: 1px solid color-mix(in srgb, currentColor 35%, transparent);
  font-weight: normal;
  cursor: pointer;

  &.is-selected,
  &:hover {
    background-color: color-mix(in srgb, var(--background-color-base) 30%, transparent);
  }
}

.suggestion-list__item {
  border-radius: 5px;
  padding: 0.2rem 0.5rem;
  margin-bottom: 0.2rem;
  cursor: pointer;

  &:last-child {
    margin-bottom: 0;
  }

  &.is-selected,
  &:hover {
    /*  color-mix, not rgba(): var(--background-color-base) is a var() and Sass cannot decompose one. */
    background-color: color-mix(in srgb, var(--background-color-base) 30%, transparent);
  }

  &.hint {
    opacity: var(--opacity-soft);
    pointer-events: none;
  }

  &.suggestion-list__loading {
    display: flex;
    justify-content: center;
    padding: 0.5rem 1.5rem;
    cursor: default;
    pointer-events: none;
  }

  /* UserAvatar brings the colors it has on a light card; on the popup's primary background the
     slug (primary on primary) would vanish. */
  .user-avatar .info {
    .slug,
    .name {
      color: inherit;
    }

    .name {
      font-weight: normal;
    }
  }
}

.suggestion-list__sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
}
</style>
