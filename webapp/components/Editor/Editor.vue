<template>
  <div class="editor">
    <menu-bar
      ref="menuBar"
      :editor="editor"
      :toggleLinkInput="toggleLinkInput"
      :linkInputActive="isLinkInputActive"
    />
    <editor-content ref="editor" :editor="editor" class="ds-input editor-content" />
    <context-menu ref="contextMenu" />
    <!-- Where the tooltip of an unfinished mention or hashtag is anchored, see showUnfinishedTooltip -->
    <span ref="unfinishedAnchor" class="unfinished-anchor" aria-hidden="true" />
    <suggestion-list
      ref="suggestions"
      :suggestion-type="suggestionType"
      :filtered-items="filteredItems"
      :loading="suggestionsLoading"
      :navigated-item-index="navigatedItemIndex"
      :query="query"
      :select-item="selectItem"
      :dismiss="dismissSuggestionList"
      @visibility="onSuggestionListVisibility"
    />
    <div v-show="isLinkInputActive" ref="linkInput">
      <ocelot-input
        id="linkInputId"
        v-model="linkUrl"
        class="editor-menu-link-input"
        placeholder="https://"
        @blur.native.capture="toggleLinkInput()"
        @keydown.native.esc.prevent="toggleLinkInput()"
        @keydown.native.enter.prevent="enterLink()"
        @keydown.native.ctrl.k.prevent="toggleLinkInput()"
        @keydown.native.meta.k.prevent="toggleLinkInput()"
      />
    </div>
  </div>
</template>

<script>
import { Editor, EditorContent } from 'tiptap'
import { setElementTooltip, removeElementTooltip } from '~/utils/elementTooltip'
import { TOOLTIP_DELAY } from '@ocelot-social/ui'
import { History } from 'tiptap-extensions'
import linkify from 'linkify-it'
import { replace, build } from 'xregexp/xregexp-all.js'

import * as key from '../../constants/keycodes'
import { HASHTAG, MENTION } from '../../constants/editor'
import defaultExtensions from './defaultExtensions'
import EventHandler from './plugins/eventHandler'
import LinkShortcut from './plugins/linkShortcut'
import { getMarkRange } from 'tiptap-utils'
import LinkSelection, { markLinkSelection } from './plugins/linkSelection'
import UnfinishedSuggestions, {
  UNFINISHED_CLASS,
  UNFINISHED_TYPE_ATTRIBUTE,
} from './plugins/unfinishedSuggestions'
import Hashtag from './nodes/Hashtag'
import Mention from './nodes/Mention'
import MenuBar from './MenuBar'
import ContextMenu from './ContextMenu'
import SuggestionList from './SuggestionList'
import { matchesMentionQuery } from './mentionSuggestions'
import { matchesHashtagQuery, withNewHashtag } from './hashtagSuggestions'
import OcelotInput from '~/components/OcelotInput/OcelotInput.vue'

// How long typing has to pause before the suggestions are asked for.
const SUGGESTION_DEBOUNCE_MS = 150
// As long as the app's other tooltips wait before they show.
const UNFINISHED_TOOLTIP_DELAY_MS = TOOLTIP_DELAY.show

export default {
  components: {
    ContextMenu,
    EditorContent,
    MenuBar,
    SuggestionList,
    OcelotInput,
  },
  props: {
    // Loads the users to offer for an @-mention: `async (query) => [{ id, slug, name, avatar,
    // relation }]`, already filtered and ordered — see ./mentionSuggestions.js. If 'null', than the
    // Mention extention is not assigned.
    mentionSuggestions: { type: Function, default: null },
    // The same for hashtags: `async (query) => [{ id, relation }]` — see ./hashtagSuggestions.js.
    // If 'null', than the Hashtag extention is not assigned.
    hashtagSuggestions: { type: Function, default: null },
    value: { type: String, default: '' },
    doc: { type: Object, default: () => {} },
    // Id of an element (e.g. the visible "Content"/"Description" label
    // above this editor) that names the ProseMirror-generated
    // contenteditable as its accessible name — the label itself has no
    // `for` target to attach to, since ProseMirror's DOM isn't rendered by
    // this component (see mounted() below).
    ariaLabelledby: { type: String, default: null },
  },
  data() {
    return {
      lastValueHash: null,
      editor: null,
      isLinkInputActive: false,
      linkUrl: null,
      suggestionType: '',
      query: null,
      suggestionRange: null,
      filteredItems: [],
      suggestionsLoading: false,
      navigatedItemIndex: 0,
      insertMentionOrHashtag: () => {},
      observer: null,
    }
  },
  computed: {
    placeholder() {
      return this.$t('editor.placeholder')
    },
    optionalExtensions() {
      const extensions = []
      // Don't change the following line. The functionallity is in danger!
      if (this.mentionSuggestions) {
        extensions.push(
          new Mention({
            // The plugin gets no items of its own: the list is loaded from the backend per typed
            // query, in loadSuggestions. Doing that inside `onFilter` (the plugin does await
            // it) would hand the ordering of open/change/exit to the network — a slow answer to
            // the opening "@" would re-open a list that was closed long ago.
            items: () => [],
            onEnter: (props) => this.openSuggestionList(props, MENTION),
            onChange: (props) => this.updateSuggestionList(props, MENTION),
            onExit: this.exitSuggestionList,
            onKeyDown: this.navigateSuggestionList,
            onFilter: () => [],
          }),
        )
      }
      // Don't change the following line. The functionallity is in danger!
      if (this.hashtagSuggestions) {
        extensions.push(
          new Hashtag({
            // Loaded like the mentions, see above.
            items: () => [],
            onEnter: (props) => this.openSuggestionList(props, HASHTAG),
            onChange: (props) => this.updateSuggestionList(props, HASHTAG),
            onExit: this.exitSuggestionList,
            onKeyDown: this.navigateSuggestionList,
            onFilter: () => [],
          }),
        )
      }
      return extensions
    },
  },
  watch: {
    // The editor loses the focus to the input, and with it the browser's drawing of the selection:
    // the selected text is marked meanwhile, so it can be seen what the link is for.
    isLinkInputActive(active) {
      if (!this.editor) return
      const { selection, schema } = this.editor.state
      let { from, to } = selection
      // Only a cursor, inside a link: the link is what is edited, so it is the whole link that
      // is marked.
      if (from === to) {
        const link = getMarkRange(selection.$from, schema.marks.link)
        if (link) ({ from, to } = link)
      }
      markLinkSelection(this.editor.view, active ? { from, to } : null)
    },
    placeholder: {
      immediate: true,
      handler: function (val) {
        if (!val || !this.editor) {
          return
        }
        this.editor.extensions.options.placeholder.emptyNodeText = val
      },
    },
  },
  mounted() {
    this._throttleTimer = undefined
    this._suggestionTimer = undefined
    this._suggestionCache = new Map()
    // Counts the lists opened and closed, so an answer can tell whether the list it was asked for
    // is still the one on screen.
    this._suggestionSession = 0
    // Set while a list has been opened but not yet asked for — see loadSuggestions.
    this._suggestionOpening = false
    this.editor = new Editor({
      content: this.value || '',
      doc: this.doc,
      editorProps: this.ariaLabelledby
        ? { attributes: { 'aria-labelledby': this.ariaLabelledby } }
        : {},
      extensions: [
        // Hashtags must come first, see
        // https://github.com/scrumpy/tiptap/issues/421#issuecomment-523037460
        ...this.optionalExtensions,
        ...defaultExtensions(this),
        new EventHandler(),
        // Only here, not in defaultExtensions: the read-only ContentViewer shares those.
        new LinkShortcut({ onShortcut: () => this.toggleLinkInputByShortcut() }),
        // Also only here: a mention or hashtag typed and not chosen from the list is framed.
        // Keeps the text a link is made for marked while the link input has the focus.
        new LinkSelection(),
        new UnfinishedSuggestions({
          types: [this.mentionSuggestions && MENTION, this.hashtagSuggestions && HASHTAG].filter(
            Boolean,
          ),
          dismissed: () => this._dismissedFrom ?? this._impossibleFrom ?? null,
        }),
        new History(),
      ],
      onUpdate: (e) => {
        // The content follows 300 ms after the last keystroke, but that something is on its way is
        // told at once: a form holding back a reload or asking before it is left must not take
        // text still being typed for no change (`input-pending`).
        if (this._throttleTimer === undefined) this.$emit('input-pending', true)
        clearTimeout(this._throttleTimer)
        this._throttleTimer = setTimeout(() => {
          this._throttleTimer = undefined
          this.onUpdate(e)
          this.$emit('input-pending', false)
        }, 300)
      },
      // ProseMirror takes a frame off (or the whole element) when its text stops being unfinished:
      // the tooltip must not stay on a word that is no longer framed.
      onTransaction: () => this.closeUnfinishedTooltipIfGone(),
      onFocus: () => {
        this._blurred = false
        // Back in the editor with the cursor still in the "@…"/"#…" it left: the list returns.
        // (A click elsewhere in the text moves the cursor out, and the plugin closes the list.)
        if (this.suggestionRange) {
          // A popup that was never opened (the focus left before the list had anything to show)
          // opens now, if the list is ready.
          if (this.$refs.contextMenu.menu) this.$refs.contextMenu.resume()
          else if (this._listVisible) this.showSuggestionMenu(this.editor.view)
        }
      },
      onBlur: () => {
        this._blurred = true
        // The list belongs to what is being typed; without the focus it would hang over whatever
        // the user turned to. Suspended, not closed — see onFocus.
        if (this.suggestionRange) {
          this.$refs.contextMenu.suspend()
        }
        // Flush any pending throttled update immediately so formData is
        // in sync before the form validates on submit.
        this.flushUpdate()
      },
    })
    this.editor.view.dom.addEventListener('mouseover', this.showUnfinishedTooltip)
    this.editor.view.dom.addEventListener('mouseout', this.hideUnfinishedTooltip)
  },
  beforeDestroy() {
    // Removing the focused link input fires its blur, which closes the input and would focus the
    // editor and bring a suggestion list back after the teardown: see toggleLinkInput.
    this._isDestroying = true
    this.editor.view.dom.removeEventListener('mouseover', this.showUnfinishedTooltip)
    this.editor.view.dom.removeEventListener('mouseout', this.hideUnfinishedTooltip)
    this.hideUnfinishedTooltip()
    // What was typed in the last 300 ms still reaches the form, and the form is not left
    // believing an update is on its way that never comes.
    this.flushUpdate()
    clearTimeout(this._suggestionTimer)
    this.editor.destroy()
  },
  methods: {
    // Anchors the suggestion popup and shows it.
    //
    // The anchor is the decoration span tiptap's Suggestions plugin wraps around the typed "@"/"#".
    // Two things rule out handing that element (or the plugin's own `virtualNode`, which closes over
    // one) to tippy directly:
    //
    // - prosemirror-view REPLACES the span when it redraws (measured: right after the list opens).
    //   The popup is created once and keeps its first reference (see displayContextMenu), so it
    //   would go on measuring an element that is no longer in the document — a 0/0 rect, which put
    //   the list in the top left corner of the page.
    // - On the keystroke that OPENS the list the span is not in the DOM yet: since prosemirror-view
    //   1.42 the plugin's `update()` runs before the decoration is written, so its `virtualNode` is
    //   null. Handing that null to `tippy()` is what produced "this.menu.show is not a function":
    //   for anything that is not an element tippy returns a list of instances — an empty one.
    //
    // So the popup gets a virtual reference that looks the CURRENT span up on every measurement, and
    // when the span is not there yet we wait one tick for prosemirror to write it.
    suggestionAnchor(view) {
      let rect = null
      return {
        getBoundingClientRect() {
          const decoration = view.dom.querySelector('[data-decoration-id]')
          // Between two redraws there may be no span for a moment: stay where we were.
          if (decoration) rect = decoration.getBoundingClientRect()
          return rect
        },
        // An inline span has no client box; popper falls back to the rect's size for 0.
        clientWidth: 0,
        clientHeight: 0,
      }
    },
    // Anchors the link input at the selected text, below it, so it does not cover what is being
    // linked. It is a virtual reference, measured anew every time popper asks (on scroll, on every
    // change of the text), like the suggestion anchor above:
    // • a cursor only: at the cursor;
    // • a selection within one line: under the whole selection;
    // • a selection over several lines: under its end, where the cursor is after selecting.
    selectionAnchor(view) {
      // Until the first measurement succeeds: an empty box, which popper can place (null it cannot).
      let rect = { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }
      return {
        getBoundingClientRect() {
          const { doc, selection } = view.state
          const { from } = selection
          let { to } = selection
          // A selection that takes a line break along, a hard one or the end of a paragraph, ends at
          // the start of the NEXT line, and that is the only line the browser reports for it. The
          // input belongs under the last selected word, so the end is measured before the break.
          while (to - 1 > from) {
            const $to = doc.resolve(to)
            const afterBreak =
              $to.nodeBefore?.type.name === 'hard_break' ||
              !$to.parent.inlineContent ||
              $to.parentOffset === 0
            if (!afterBreak) break
            to -= 1
          }
          try {
            const start = view.coordsAtPos(from)
            // For a nonempty selection `to` is exclusive: measure the last selected character
            // (side -1), so a wrap point does not put the input under the next, unselected line.
            const end = view.coordsAtPos(to, from < to ? -1 : 1)
            const oneLine = start.top === end.top
            const left = oneLine ? start.left : end.left
            const measured = { left, right: end.right, top: end.top, bottom: end.bottom }
            // The same selection measures a hundredth of a pixel differently from frame to frame
            // in some browsers (861.98, 861.97, …). The input re-reads this every frame (tippy's
            // `sticky`) and is placed anew on any change: its arrow, which points at the middle,
            // flipped between two pixels without end where that middle lay on a rounding edge
            // (#11086). So the anchor only moves for more than half a pixel — what text that
            // really moved does.
            const moved = ['left', 'right', 'top', 'bottom'].some(
              (edge) => Math.abs(measured[edge] - rect[edge]) > 0.5,
            )
            if (moved) {
              rect = {
                ...measured,
                width: measured.right - measured.left,
                height: measured.bottom - measured.top,
              }
            }
          } catch (e) {
            // The position is not in the view (anymore): stay where we were.
          }
          return rect
        },
        clientWidth: 0,
        clientHeight: 0,
      }
    },
    // The list got something to show: the popup opens now, if it is not open already.
    // Told by the list itself once it is drawn. Not read off the list's state when a list is
    // opened: right then it is still the one of the list that was closed a moment ago (moving from
    // one "@…" into the next), the popup opened around nothing and slid over to the new word.
    onSuggestionListVisibility(visible) {
      this._listVisible = visible
      if (visible && this.suggestionRange) this.showSuggestionMenu(this.editor.view)
    },
    showSuggestionMenu(view) {
      if (!view) return
      const hasDecoration = () => !!view.dom.querySelector('[data-decoration-id]')
      // Not before the list has something to show (entries, or the spinner after a short wait):
      // the popup's arrow alone looked like a list that had not arrived yet.
      // Nor without the focus: a list that gets its entries (or the spinner) after the user left
      // the editor must not open over whatever they turned to; onFocus opens it then.
      const display = () =>
        this._listVisible &&
        !this._blurred &&
        this.$refs.contextMenu.displayContextMenu(
          this.suggestionAnchor(view),
          this.$refs.suggestions.$el,
        )
      if (hasDecoration()) {
        display()
        return
      }
      this.$nextTick(() => {
        // `suggestionRange` is cleared by closeSuggestionList: without this check a list that was
        // dismissed within the same tick (Escape, or a keystroke that ends the match) would still
        // pop open here.
        if (!this.suggestionRange) return
        if (hasDecoration()) {
          display()
        }
      })
    },
    // tiptap's Suggestions plugin announces a suggestion once more right after one was inserted:
    // the inserted mention/hashtag carries its own "@…"/"#…" text, the plugin takes that for a
    // suggestion that has moved, and hands over the range of the text that was just replaced
    // (measured: typed "@bo", picked a user — onEnter again with query "bo", cursor far behind the
    // range). Nothing was ever shown for it, because no decoration follows; but it must not start
    // a request for suggestions either. A suggestion being typed has the cursor inside its range.
    //
    // The same text also matches with the cursor right BEHIND an existing mention/hashtag — after
    // "reply" inserted one, or after a click there. The plugin reads the node's closing boundary as
    // a "\0" and takes it into the query (measured: "jenny-rostock\0"), so nothing was found, and
    // the open list swallowed Space and Enter. Its range starts inside that node; a typed "@"/"#"
    // is plain text in the paragraph.
    isBeingTyped({ range, view }) {
      if (!view) return true
      const { from } = view.state.selection
      if (from < range.from || from > range.to) return false
      return !view.state.doc.resolve(range.from).parent.isInline
    },
    // The plugin reads whatever is no text — a mention or hashtag node, a line break — as one more
    // character of the word it stands next to, as long as it is no space and no "#" (measured: a
    // typed "#Guten" right in front of a hashtag node gets a range that takes the node along).
    // A pick from the list replaces that range, and the hashtag that followed was gone. A word ends
    // where the text does.
    wordOf({ range, query, view }) {
      if (!view || !view.state.doc) return { range, query }
      if (range.to > view.state.doc.content.size) return { range, query }
      let end = range.to
      view.state.doc.nodesBetween(range.from, range.to, (node, pos) => {
        if (!node.isText && node.isInline && pos >= range.from) end = Math.min(end, pos)
        return !node.isInline
      })
      if (end === range.to) return { range, query }
      return { range: { from: range.from, to: end }, query: query.slice(0, end - range.from - 1) }
    },
    // Moving the cursor from one "@…"/"#…" straight into another (a click into the next word of
    // pasted hashtags) is a "moved" for the plugin, and it hands over the match it just LEFT:
    // the range and the query of the previous word, with the cursor far outside of it (measured).
    // Nothing was ever opened for such a click. The plugin's own state already holds the word the
    // cursor is in, so that is read from there. Always, not only where the handed-over range misses
    // the cursor: it can contain it and still be of the document as it was — a hashtag turned back
    // into its text by Backspace is shorter, and the old range reaches beyond the end (measured).
    currentMatch(props, suggestionType) {
      const { view } = props
      if (!view || !view.state.doc) return props
      const { from } = view.state.selection
      const char = suggestionType === HASHTAG ? '#' : '@'
      for (const plugin of view.state.plugins) {
        if (!/^suggestions\$/.test(plugin.key || '')) continue
        const state = plugin.getState(view.state)
        if (
          state &&
          state.active &&
          state.text &&
          state.text.startsWith(char) &&
          from >= state.range.from &&
          from <= state.range.to
        ) {
          return { ...props, range: state.range, query: state.query, text: state.text }
        }
      }
      return props
    },
    openSuggestionList(props, suggestionType) {
      props = this.currentMatch(props, suggestionType)
      const { command, view } = props
      const { query, range } = this.wordOf(props)
      if (!this.isBeingTyped({ range, view })) return
      if (this._dismissedFrom === range.from) return
      if (this.isImpossible(query, suggestionType)) {
        this.markImpossible(range)
        return
      }
      this.forgetImpossible(range)
      this._activeSuggestion = { props, suggestionType }
      // Every list starts from scratch — nothing of a previous one, of whichever kind, carries
      // over (the cache is keyed by the typed query alone).
      clearTimeout(this._suggestionTimer)
      this._suggestionCache.clear()
      this._suggestionSession += 1
      this.filteredItems = []
      this.suggestionsLoading = false
      this.suggestionType = suggestionType
      this.query = this.sanitizeQuery(query)
      this.suggestionRange = range
      this._listVisible = false
      this._suggestionOpening = true
      this.loadSuggestions()
      this.showSuggestionMenu(view)
      this.insertMentionOrHashtag = command || this.insertMentionOrHashtag
    },
    updateSuggestionList(props, suggestionType) {
      props = this.currentMatch(props, suggestionType)
      const { view } = props
      const { query, range } = this.wordOf(props)
      if (this._dismissedFrom === range.from) return
      if (this.isImpossible(query, suggestionType)) {
        this.markImpossible(range)
        return
      }
      this.forgetImpossible(range)
      if (this.isBeingTyped({ range, view })) {
        this._activeSuggestion = { props, suggestionType }
      }
      // Closing the link popup returns focus to the same active mention/hashtag match.
      // The plugin emits onChange (not onEnter) when typing resumes, so reopen the Vue list.
      if (!this.suggestionType) {
        if (!this.isBeingTyped({ range, view })) return
        this.openSuggestionList(props, suggestionType)
        return
      }
      this.query = this.sanitizeQuery(query)
      this.suggestionRange = range
      this.navigatedItemIndex = 0
      this.loadSuggestions()
      this.showSuggestionMenu(view)
    },
    // The plugin's match is over (the "@"/"#" was deleted, the cursor left it): nothing to bring
    // back after the link input either.
    exitSuggestionList() {
      this._dismissedFrom = null
      this._impossibleFrom = null
      this._activeSuggestion = null
      this._resumeSuggestion = null
      this.closeSuggestionList()
    },
    closeSuggestionList() {
      clearTimeout(this._suggestionTimer)
      this._suggestionSession += 1
      this._suggestionOpening = false
      // Follows, comments, mentions and tags change; the next list starts from fresh answers.
      this._suggestionCache.clear()
      this.suggestionsLoading = false
      this._listVisible = false
      this.suggestionType = ''
      this.query = null
      this.filteredItems = []
      this.suggestionRange = null
      this.navigatedItemIndex = 0
      this.$refs.contextMenu.hideContextMenu()
    },
    // Who answers for the kind of list that is open, the rule its answers follow, and what the
    // editor adds to an answer of its own accord.
    suggestionSource() {
      return this.suggestionType === MENTION
        ? {
            load: this.mentionSuggestions,
            matches: matchesMentionQuery,
            complete: (items) => items,
          }
        : { load: this.hashtagSuggestions, matches: matchesHashtagQuery, complete: withNewHashtag }
    },
    // Asks the backend for the users or hashtags matching what has been typed after the "@"/"#".
    loadSuggestions() {
      const type = this.suggestionType
      const query = this.query || ''
      const { load, matches, complete } = this.suggestionSource()
      clearTimeout(this._suggestionTimer)
      // Told by openSuggestionList, not read off the list being empty: it is just as empty after
      // an answer without matches or a failed request, and every keystroke that follows would
      // then skip the debounce.
      const isOpening = this._suggestionOpening
      this._suggestionOpening = false

      const cached = this._suggestionCache.get(query)
      if (cached) {
        this.filteredItems = cached
        this.suggestionsLoading = false
        return
      }

      // Until the answer is in, keep those on screen that still fit — so the list neither
      // flickers empty on every keystroke nor offers (to Enter!) an entry that no longer matches.
      this.filteredItems = this.filteredItems.filter((item) => matches(item, query))
      this.suggestionsLoading = true

      const session = this._suggestionSession
      const request = async () => {
        let items = null
        try {
          items = complete(await load(query), query)
        } catch {
          // The list is a convenience: without an answer it shows that nothing was found.
        }
        // The list this was asked for is gone — closed, or closed and opened again, possibly as
        // the other kind. Its answer belongs neither on screen nor in the cache of the list that
        // is open now (which is keyed by the typed query alone).
        if (session !== this._suggestionSession) return
        if (items) this._suggestionCache.set(query, items)
        // Answers can overtake each other within a list, too.
        if (this.suggestionType !== type || (this.query || '') !== query) return
        this.filteredItems = items || []
        this.navigatedItemIndex = 0
        this.suggestionsLoading = false
      }
      // The opening "@"/"#" is not typing yet — nothing to wait for.
      if (isOpening) {
        request()
      } else {
        this._suggestionTimer = setTimeout(request, SUGGESTION_DEBOUNCE_MS)
      }
    },
    navigateSuggestionList({ event }) {
      // The plugin passes the keys on whenever IT sees a suggestion, including the ones
      // isBeingTyped turned away — with no list open, Space and Enter must reach the text.
      if (!this.suggestionType) return false
      const item = this.filteredItems[this.navigatedItemIndex]
      // The foot of the list ("keep as text") counts as one more stop for the arrow keys.
      const stops = this.filteredItems.length ? this.filteredItems.length + 1 : 0

      switch (event.keyCode) {
        case key.ARROW_UP:
          if (!stops) return true
          this.navigatedItemIndex = (this.navigatedItemIndex + stops - 1) % stops
          return true

        case key.ARROW_DOWN:
          if (!stops) return true
          this.navigatedItemIndex = (this.navigatedItemIndex + 1) % stops
          return true

        case key.RETURN:
          if (stops && this.navigatedItemIndex === this.filteredItems.length) {
            this.dismissSuggestionList()
            return true
          }
          if (item) {
            this.selectItem(item)
            return true
          }
          // Nothing to choose: Enter is an Enter.
          return false

        case key.SPACE:
          if (this.suggestionType === HASHTAG && this.query !== '') {
            this.selectItem({ id: this.query })
            return true
          }
          if (this.suggestionType === MENTION && item) {
            this.selectItem(item)
            return true
          }
          // Nothing to make of what was typed ("#1", "@xyz" nobody has): a space is a space.
          return false

        case key.ESCAPE:
          this.dismissSuggestionList()
          return true

        default:
          return false
      }
    },
    // A word that can never be chosen: a hashtag of digits only ("#1") or of nothing a name is made
    // of. No list for it — it would offer what cannot be done — and the word is not marked as a
    // suggestion either (plugins/unfinishedSuggestions.js, `dismissed`). It is checked again with
    // every character: "#1a" can be.
    isImpossible(query, suggestionType) {
      return (
        suggestionType === HASHTAG &&
        query !== '' &&
        this.sanitizeQuery(query, suggestionType) === ''
      )
    },
    markImpossible(range) {
      this._impossibleFrom = range.from
      this._activeSuggestion = null
      this._resumeSuggestion = null
      if (this.suggestionType) this.closeSuggestionList()
      this.redrawUnfinished()
    },
    forgetImpossible(range) {
      if (this._impossibleFrom !== range.from) return
      this._impossibleFrom = null
      this.redrawUnfinished()
    },
    // The frames and the marks of dismissed words are drawn from the state of the document, and the
    // plugin's hooks run after it: one more transaction, so they are drawn again.
    redrawUnfinished() {
      this.$nextTick(() => {
        const { view } = this.editor || {}
        if (view && !this._isDestroying) view.dispatch(view.state.tr.setMeta('addToHistory', false))
      })
    },
    // The list closes and what was typed stays text, framed as unfinished. It does not come back
    // for this word however much more is typed: only after the cursor has left the word (the
    // plugin's exit, see exitSuggestionList) and comes into it again.
    dismissSuggestionList() {
      if (!this.suggestionRange) return
      this._dismissedFrom = this.suggestionRange.from
      this._activeSuggestion = null
      this._resumeSuggestion = null
      this.closeSuggestionList()
      this.redrawUnfinished()
      this.editor.focus()
    },
    sanitizeQuery(query, suggestionType = this.suggestionType) {
      if (suggestionType === HASHTAG) {
        // remove all non unicode letters and non digits
        const regexMatchAllNonUnicodeLettersOrDigits = build('[^\\pL0-9]')
        query = replace(query, regexMatchAllNonUnicodeLettersOrDigits, '', 'all')
        // if the query is only made of digits, make it empty
        return query.replace(/[0-9]/gm, '') === '' ? '' : query
      }
      return query
    },
    // we have to replace our suggestion text with a mention
    // so it's important to pass also the position of your suggestion text
    selectItem(item) {
      const typeAttrs = {
        mention: {
          id: item.id,
          label: item.slug,
        },
        hashtag: {
          id: item.id,
          label: item.id,
        },
      }
      this.insertMentionOrHashtag({
        range: this.suggestionRange,
        attrs: typeAttrs[this.suggestionType],
      })
      this.dropDoubledSpace()
      this.editor.focus()
    },
    // The plugin puts a space behind every mention or hashtag it inserts. Where one stood there
    // already — a word finished in the middle of pasted hashtags — that made two.
    dropDoubledSpace() {
      const { view } = this.editor
      if (!view || !view.state.doc) return
      const { from, empty } = view.state.selection
      if (!empty) return
      const { doc } = view.state
      if (from < 2 || from + 1 > doc.content.size) return
      const around = doc.textBetween(from - 1, from + 1, null, '\0')
      if (around === '  ') view.dispatch(view.state.tr.delete(from, from + 1))
    },
    onUpdate(e) {
      const content = e.getHTML()
      this.$emit('input', content)
    },
    // Followed by a space, like a mention picked from the list (the plugin appends one there).
    // Without it the reply went on right behind the mention, and the Suggestions plugin took
    // what was typed for part of an "@…": it painted it green as if the link grew.
    insertReply(message) {
      this.editor.commands.mention({ id: message.id, label: message.slug })
      const { view } = this.editor
      view.dispatch(view.state.tr.insertText(' '))
    },
    enterLink() {
      // What was typed and is no link stays in the field to be corrected.
      if (this.setLinkUrl(this.linkUrl)) this.linkUrl = null
    },
    toggleLinkInput(attrs, element) {
      if (this._isDestroying) return
      // Opening the link input, by the shortcut or by the toolbar button, while a mention or
      // hashtag list is open (or suspended because the focus left for the button): the list steps
      // aside and comes back when the input closes, whichever way it was opened.
      if (attrs && element && this.suggestionType && !this.isLinkInputActive) {
        this._resumeSuggestion = this._activeSuggestion
        this.closeSuggestionList()
      }
      if (this.$refs.contextMenu.menu) {
        this.$refs.contextMenu.hideContextMenu()
        this.isLinkInputActive = false
        this.editor.focus()
        this.resumeSuggestionList()
      } else if (attrs && element) {
        this.linkUrl = attrs.href
        this.isLinkInputActive = true
        this.$nextTick(() => {
          this.$refs.contextMenu.displayContextMenu(
            this.selectionAnchor(this.editor.view),
            this.$refs.linkInput,
            'link',
          )
        })
      } else {
        this.isLinkInputActive = false
        this.editor.focus()
        this.resumeSuggestionList()
      }
    },
    // The tooltip on a framed, unfinished mention or hashtag: what is missing and what to do. It is
    // the app's tooltip (OsTooltip) like every other, with the delay the others have.
    //
    // It is not put on the frame itself: a tooltip writes onto its target (OsTooltip its
    // `aria-describedby`, v-tooltip before it a class), ProseMirror
    // notices the change in its DOM, draws the frame anew and the target is gone: the tooltip
    // stood in the corner of the page and opened again and again. It is put on an anchor next to
    // the editor instead, which is laid over the frame while the pointer is on it.
    showUnfinishedTooltip(event) {
      const frame = event.target.closest && event.target.closest(`.${UNFINISHED_CLASS}`)
      if (!frame || frame === this._unfinishedFrame) return
      this.hideUnfinishedTooltip()
      this._unfinishedFrame = frame
      this._unfinishedTooltipTimer = setTimeout(
        () => this.openUnfinishedTooltip(frame),
        UNFINISHED_TOOLTIP_DELAY_MS,
      )
    },
    openUnfinishedTooltip(frame) {
      this._unfinishedTooltipTimer = null
      const anchor = this.$refs.unfinishedAnchor
      if (!anchor || !this.isUnfinishedFrame(frame)) return
      const { left, top, width, height } = frame.getBoundingClientRect()
      Object.assign(anchor.style, {
        left: `${left}px`,
        top: `${top}px`,
        width: `${width}px`,
        height: `${height}px`,
      })
      // Spelled out so the i18n lint sees both keys in use.
      const content =
        frame.getAttribute(UNFINISHED_TYPE_ATTRIBUTE) === HASHTAG
          ? this.$t('editor.unfinished.hashtag')
          : this.$t('editor.unfinished.mention')
      setElementTooltip(anchor, { content, placement: 'bottom', trigger: 'manual', show: true })
    },
    hideUnfinishedTooltip(event) {
      // Moving on within the same frame is not leaving it.
      if (event && this._unfinishedFrame && this._unfinishedFrame.contains(event.relatedTarget)) {
        return
      }
      clearTimeout(this._unfinishedTooltipTimer)
      this._unfinishedTooltipTimer = null
      this._unfinishedFrame = null
      const anchor = this.$refs.unfinishedAnchor
      if (anchor) removeElementTooltip(anchor)
    },
    isUnfinishedFrame(element) {
      return this.editor.view.dom.contains(element) && element.classList.contains(UNFINISHED_CLASS)
    },
    // ProseMirror takes the frame off, or the whole element, when its text stops being unfinished:
    // the tooltip must not stay on a word that is no longer framed.
    closeUnfinishedTooltipIfGone() {
      if (this._unfinishedFrame && !this.isUnfinishedFrame(this._unfinishedFrame)) {
        this.hideUnfinishedTooltip()
      }
    },
    // Ctrl+K closed the list of a mention or hashtag that is still being typed. The plugin's match
    // lives on and reports no change when the focus returns to it, so without Enter, Esc or a
    // typed letter nothing would open the list again: do it here.
    resumeSuggestionList() {
      const resume = this._resumeSuggestion
      this._resumeSuggestion = null
      if (!resume || this.suggestionType) return
      this.openSuggestionList(resume.props, resume.suggestionType)
    },
    // Ctrl+K / Cmd+K: the same link input as the toolbar's link button, anchored at the selection.
    toggleLinkInputByShortcut() {
      this.toggleLinkInput(
        this.editor.getMarkAttrs('link'),
        this.$refs.menuBar.$refs.linkButton.$el,
      )
    },
    // Returns false when something was entered that is no link: a toast says so, and nothing is
    // changed. Nothing entered at all takes the link off.
    setLinkUrl(url) {
      const normalizedLinks = url ? linkify().match(url) : null
      const command = this.editor.commands.link
      if (url && url.trim() && !normalizedLinks) {
        this.$toast.error(this.$t('editor.invalidLink'))
        return false
      }
      if (normalizedLinks) {
        // add valid link
        const { text, url: href } = normalizedLinks.pop()
        const { selection, schema } = this.editor.state
        // The same test as for the marked link (see the watcher): at the very start of a link the
        // cursor belongs to it too, though the marks before the cursor do not include it.
        if (selection.empty && !getMarkRange(selection.$from, schema.marks.link)) {
          this.insertLink(text, href)
        } else {
          command({ href })
        }
        this.toggleLinkInput()
        this.editor.focus()
      } else {
        // remove link
        command({ href: null })
      }
      return true
    },
    // Nothing selected, so there is no text to link: the link itself goes in at the cursor, as
    // plain text with the link mark. What is typed next goes on after it, not inside it.
    insertLink(text, href) {
      const { state, dispatch } = this.editor.view
      const mark = state.schema.marks.link.create({ href })
      dispatch(
        state.tr.replaceSelectionWith(state.schema.text(text, [mark]), false).setStoredMarks([]),
      )
    },
    clear() {
      this.editor.clearContent(true)
      // The emptied content is reported at once, not after the throttle: until then a cleared
      // form would still count as unsaved.
      this.flushUpdate()
    },
    // Reports a throttled update now instead of after its delay.
    flushUpdate() {
      if (this._throttleTimer === undefined) return
      clearTimeout(this._throttleTimer)
      this._throttleTimer = undefined
      this.$emit('input', this.editor.getHTML())
      this.$emit('input-pending', false)
    },
  },
}
</script>

<style>
/* The placeholder belongs to an empty editor, not to an empty first line above some text: tiptap
   marks every empty line holding the cursor with is-empty, and only an empty editor with
   is-editor-empty (#4254). */
.editor p.is-editor-empty:first-child::before {
  content: attr(data-empty-text);
  float: left;
  color: var(--text-color-disabled);
  padding-left: var(--space-xx-small);
  pointer-events: none;
  height: 0;
}

.menubar__button {
  font-weight: normal;
}

li > p {
  margin-top: var(--space-xx-small);
  margin-bottom: var(--space-xx-small);
}

.editor {
  display: flex;
  flex-direction: column;

  /* Nothing to see or to hit: only where the tooltip of an unfinished mention or hashtag hangs. */
  .unfinished-anchor {
    position: fixed;
    visibility: hidden;
    pointer-events: none;
  }

  /* A mention or hashtag that was typed and not chosen from the list: nobody is notified and no
     tag is connected (see plugins/unfinishedSuggestions.js). */
  .unfinished-suggestion {
    outline: 1px solid var(--border-color-base);
    outline-offset: 1px;
    border-radius: var(--border-radius-base);
  }

  /* The text the link input is open for, while the editor itself has no focus. */
  .link-selection {
    background-color: color-mix(in srgb, var(--color-primary) 30%, transparent);
    border-radius: var(--border-radius-base);
  }

  /* The cursor, where nothing is selected, while the link input has the focus. */
  .link-cursor {
    display: inline-block;
    width: 0;
    height: 1.2em;
    margin-left: -1px;
    border-left: 2px solid var(--color-primary);
    vertical-align: text-bottom;
    pointer-events: none;
  }

  .hashtag {
    color: var(--color-primary);
  }
  .hashtag-suggestion {
    color: var(--color-primary);
  }
  .mention-suggestion {
    color: var(--color-primary);
  }
  /* A word that was sent away with Esc, or that can never be chosen ("#1"): the plugin still marks
     it as a suggestion while the cursor is in it, it has the text's colour (see
     plugins/unfinishedSuggestions.js). */
  .suggestion-dismissed,
  .suggestion-dismissed.hashtag-suggestion,
  .suggestion-dismissed.mention-suggestion,
  .suggestion-dismissed .hashtag-suggestion,
  .suggestion-dismissed .mention-suggestion,
  .hashtag-suggestion .suggestion-dismissed,
  .mention-suggestion .suggestion-dismissed {
    color: var(--text-color-base);
  }
}

.editor-content {
  flex-grow: 1;
  margin-top: var(--space-small);
  height: auto;

  &:focus-within {
    border-color: var(--color-primary);
    background-color: var(--background-color-base);
  }
}

.ProseMirror {
  min-height: 100px;

  &:focus {
    outline: none;
  }

  p {
    margin: 0 0 var(--space-x-small);
  }

  ul {
    padding-left: var(--space-x-large);

    li {
      display: block;
      text-indent: calc(-1 * var(--space-large));

      p:first-child:before {
        content: '•';
        padding: var(--space-none) var(--space-x-small);
        margin-right: var(--space-x-small);
      }

      p:not(:first-child) {
        padding-left: var(--space-base);
      }
    }
  }

  ol {
    /*  https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_Lists_and_Counters/Using_CSS_counters */
    counter-reset: item;
    padding-left: calc(var(--space-x-large) + 4px);

    li {
      display: block;
      text-indent: calc(-1 * var(--space-large) - 4px);

      p:first-child:before {
        content: counters(item, '.') '.';
        counter-increment: item;
        padding: var(--space-none) var(--space-x-small);
        margin-right: var(--space-x-small);
      }

      p:not(:first-child) {
        padding-left: var(--space-base);
      }
    }
  }
}
</style>
