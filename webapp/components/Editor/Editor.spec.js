import { readFileSync } from 'fs'
import { join } from 'path'

import { mount } from '@vue/test-utils'
import Vuex from 'vuex'
import flushPromises from 'flush-promises'
import { TextSelection } from 'prosemirror-state'
import Editor from './Editor'

import MutationObserver from 'mutation-observer'
import Vue from 'vue'

global.MutationObserver = MutationObserver

const localVue = global.localVue

const peter = { id: 'u1', slug: 'peter-lustig', name: 'Peter Lustig', relation: 'following' }
const jenny = { id: 'u2', slug: 'jenny-rostock', name: 'Jenny Rostock', relation: 'other' }

// UserAvatar (the rows of the mention list) brings a dropdown and <client-only> along; what is
// under test here is the editor around the list.
const stubs = { transition: false, UserAvatar: true }

describe('Editor.vue', () => {
  let wrapper
  let propsData
  let mocks

  const Wrapper = () => {
    return (wrapper = mount(Editor, {
      mocks,
      propsData,
      localVue,
      sync: false,
      stubs,
    }))
  }

  beforeEach(() => {
    propsData = {}
    mocks = {
      $t: () => 'some cool placeholder',
    }
    wrapper = Wrapper()
  })

  describe('mount', () => {
    it('renders', () => {
      expect(Wrapper().element.tagName).toBe('DIV')
    })

    describe('given a piece of text', () => {
      beforeEach(() => {
        propsData.value = 'I am a piece of text'
      })

      it('renders', async () => {
        wrapper = Wrapper()
        await Vue.nextTick().then(() => {
          expect(wrapper.find('.editor-content').text()).toContain(propsData.value)
        })
      })
    })

    // The placeholder rule of Editor.vue's own stylesheet, matched against the rendered lines: it
    // shows on an empty editor, not on an empty first line above some text (#4254) — tiptap marks
    // that line is-empty as well, only an empty editor is-editor-empty.
    describe('placeholder', () => {
      const placeholderSelector = (() => {
        const source = readFileSync(join(__dirname, 'Editor.vue'), 'utf8')
        const [, selector] = source.match(
          /^([^{}\n]+)::before\s*{\s*content: attr\(data-empty-text\)/m,
        )
        return selector.trim()
      })()
      const showsPlaceholder = () =>
        wrapper.find('.editor-content p').element.matches(placeholderSelector)

      it('shows on an empty editor', async () => {
        wrapper = Wrapper()
        await Vue.nextTick()
        expect(showsPlaceholder()).toBe(true)
      })

      it('does not show on an empty first line above some text', async () => {
        propsData.value = '<p></p><p>Some text below</p>'
        wrapper = Wrapper()
        await Vue.nextTick()
        const { view } = wrapper.vm.editor
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1)))
        await Vue.nextTick()
        expect(showsPlaceholder()).toBe(false)
      })
    })

    it('translates the placeholder', () => {
      expect(wrapper.vm.editor.extensions.options.placeholder.emptyNodeText).toEqual(
        'some cool placeholder',
      )
    })

    // Regression: typing the "@" that opens the mention list used to throw
    // "this.menu.show is not a function" — tiptap's Suggestions plugin looks its decoration span up
    // in the DOM before prosemirror-view has written it (since prosemirror-view 1.42), hands over a
    // null anchor, and `tippy(null)` answers with an empty array rather than an instance. The popup
    // has to open regardless of which of the two the anchor comes from.
    describe('opening the mention suggestion list', () => {
      // Both the popup and its absence have to be judged at the SAME point in time: the deferred
      // anchor lookup runs in a $nextTick, and prosemirror needs a tick of its own before the
      // decoration is in the DOM. A negative assertion that stops earlier than the positive one
      // would pass simply by looking too soon.
      const settle = async (vm) => {
        await vm.$nextTick()
        await vm.$nextTick()
        await flushPromises()
      }

      it('anchors the popup even when the plugin has no decoration node yet', async () => {
        propsData.mentionSuggestions = jest.fn().mockResolvedValue([peter])
        wrapper = mount(Editor, {
          mocks,
          propsData,
          localVue,
          sync: false,
          stubs,
          attachTo: document.body,
        })

        const { view } = wrapper.vm.editor
        view.dispatch(view.state.tr.insertText('@'))
        await settle(wrapper.vm)

        const { menu } = wrapper.vm.$refs.contextMenu
        expect(menu).toBeTruthy()
        expect(typeof menu.show).toBe('function')
      })

      // Regression: the popup used to be anchored on the decoration span ITSELF — the one found in
      // the tick after the opening keystroke. prosemirror-view redraws that span right afterwards
      // (measured: once, in that same tick), so the popup measured an element that had left the
      // document — a 0/0 rect, i.e. the top left corner of the page. The reference has to follow
      // whichever span is in the document right now.
      it('measures the decoration that is currently in the document', async () => {
        propsData.mentionSuggestions = jest.fn().mockResolvedValue([peter])
        wrapper = mount(Editor, {
          mocks,
          propsData,
          localVue,
          sync: false,
          stubs,
          attachTo: document.body,
        })
        const { view } = wrapper.vm.editor
        const current = () => view.dom.querySelector('[data-decoration-id]')
        const rect = { top: 10, bottom: 30, left: 20, right: 40 }

        view.dispatch(view.state.tr.insertText('@'))
        const early = current()
        await settle(wrapper.vm)
        const redrawn = current()
        // jsdom has no layout: only the span that is in the document gets a real rect.
        redrawn.getBoundingClientRect = () => rect

        // The premise of the test — if prosemirror ever stops replacing the span, this goes first.
        expect(redrawn).not.toBe(early)
        expect(early.isConnected).toBe(false)
        expect(wrapper.vm.$refs.contextMenu.menu.reference.getBoundingClientRect()).toBe(rect)
      })

      // Between two redraws the span may be gone for a moment. Measuring then must not jump to 0/0.
      it('stays on the last known position while there is no decoration', async () => {
        propsData.mentionSuggestions = jest.fn().mockResolvedValue([peter])
        wrapper = mount(Editor, {
          mocks,
          propsData,
          localVue,
          sync: false,
          stubs,
          attachTo: document.body,
        })
        const { view } = wrapper.vm.editor
        const rect = { top: 10, bottom: 30, left: 20, right: 40 }

        view.dispatch(view.state.tr.insertText('@'))
        await settle(wrapper.vm)
        const span = view.dom.querySelector('[data-decoration-id]')
        span.getBoundingClientRect = () => rect
        const { reference } = wrapper.vm.$refs.contextMenu.menu
        reference.getBoundingClientRect()
        span.removeAttribute('data-decoration-id')

        expect(reference.getBoundingClientRect()).toBe(rect)
      })

      it('does not open a popup for a list that was closed before the anchor arrived', async () => {
        propsData.mentionSuggestions = jest.fn().mockResolvedValue([peter])
        wrapper = mount(Editor, {
          mocks,
          propsData,
          localVue,
          sync: false,
          stubs,
          attachTo: document.body,
        })
        const { view } = wrapper.vm.editor

        // Type for real first, so the decoration is in the DOM: the deferred lookup WOULD find an
        // anchor here, which is what makes the guard observable at all.
        view.dispatch(view.state.tr.insertText('@'))
        await settle(wrapper.vm)
        wrapper.vm.$refs.contextMenu.hideContextMenu()

        // Then the sequence the guard is for: a lookup is scheduled, and the list is dismissed
        // before the tick that resolves it — Escape, or a keystroke that ends the match.
        // Driven through showSuggestionMenu directly because since prosemirror-view 1.42 the
        // plugin's update() runs asynchronously after `dispatch`, so a close placed right after a
        // keystroke lands BEFORE the list even opens (measured) and would prove nothing.
        wrapper.vm.showSuggestionMenu(view)
        wrapper.vm.closeSuggestionList()
        await settle(wrapper.vm)

        expect(wrapper.vm.$refs.contextMenu.menu).toBeFalsy()
      })
    })

    // The users offered for a mention are not handed in any more: the editor asks for them per
    // typed query. Driven through the handlers the Suggestions plugin calls, in the order it calls
    // them.
    describe('loading mention suggestions', () => {
      const props = (query) => ({
        items: [],
        query,
        range: { from: 1, to: 2 + query.length },
        command: jest.fn(),
      })
      let answers

      beforeEach(() => {
        jest.useFakeTimers()
        answers = {}
        // Each query gets a promise the test resolves by hand, to decide which answer arrives when.
        propsData.mentionSuggestions = jest.fn(
          (query) =>
            new Promise((resolve, reject) => {
              answers[query] = { resolve, reject }
            }),
        )
        wrapper = Wrapper()
      })

      afterEach(() => {
        jest.useRealTimers()
      })

      it('asks for the opening "@" right away', async () => {
        wrapper.vm.openSuggestionList(props(''), 'mention')
        expect(propsData.mentionSuggestions).toHaveBeenCalledWith('')
        expect(wrapper.vm.suggestionsLoading).toBe(true)

        answers[''].resolve([peter, jenny])
        await flushPromises()

        expect(wrapper.vm.filteredItems).toEqual([peter, jenny])
        expect(wrapper.vm.suggestionsLoading).toBe(false)
      })

      // An empty list looks like one that is just opening; typing on must still be debounced.
      it('still waits for a pause in typing after an answer without matches', async () => {
        wrapper.vm.openSuggestionList(props(''), 'mention')
        answers[''].resolve([])
        await flushPromises()

        wrapper.vm.updateSuggestionList(props('x'))
        wrapper.vm.updateSuggestionList(props('xy'))
        expect(propsData.mentionSuggestions).toHaveBeenCalledTimes(1)

        jest.advanceTimersByTime(150)
        expect(propsData.mentionSuggestions).toHaveBeenCalledTimes(2)
        expect(propsData.mentionSuggestions).toHaveBeenLastCalledWith('xy')
      })

      it('still waits for a pause in typing after a failed request', async () => {
        wrapper.vm.openSuggestionList(props(''), 'mention')
        answers[''].reject(new Error('network'))
        await flushPromises()

        wrapper.vm.updateSuggestionList(props('x'))
        expect(propsData.mentionSuggestions).toHaveBeenCalledTimes(1)

        jest.advanceTimersByTime(150)
        expect(propsData.mentionSuggestions).toHaveBeenCalledTimes(2)
      })

      it('waits for a pause in typing before it asks again', async () => {
        wrapper.vm.openSuggestionList(props(''), 'mention')
        answers[''].resolve([peter, jenny])
        await flushPromises()

        wrapper.vm.updateSuggestionList(props('p'))
        wrapper.vm.updateSuggestionList(props('pe'))
        expect(propsData.mentionSuggestions).toHaveBeenCalledTimes(1)

        jest.advanceTimersByTime(150)
        expect(propsData.mentionSuggestions).toHaveBeenCalledTimes(2)
        expect(propsData.mentionSuggestions).toHaveBeenLastCalledWith('pe')
      })

      // Enter picks the highlighted entry — it must not be someone the typed text has ruled out.
      it('narrows the list on screen until the answer is in', async () => {
        wrapper.vm.openSuggestionList(props(''), 'mention')
        answers[''].resolve([peter, jenny])
        await flushPromises()

        wrapper.vm.updateSuggestionList(props('je'))

        expect(wrapper.vm.filteredItems).toEqual([jenny])
        expect(wrapper.vm.suggestionsLoading).toBe(true)
      })

      it('drops an answer that was overtaken by a later query', async () => {
        wrapper.vm.openSuggestionList(props(''), 'mention')
        wrapper.vm.updateSuggestionList(props('je'))
        jest.advanceTimersByTime(150)

        answers.je.resolve([jenny])
        await flushPromises()
        answers[''].resolve([peter, jenny])
        await flushPromises()

        expect(wrapper.vm.filteredItems).toEqual([jenny])
      })

      it('drops an answer that arrives after the list was closed', async () => {
        wrapper.vm.openSuggestionList(props(''), 'mention')
        wrapper.vm.closeSuggestionList()

        answers[''].resolve([peter])
        await flushPromises()

        expect(wrapper.vm.filteredItems).toEqual([])
        expect(wrapper.vm.suggestionsLoading).toBe(false)
      })

      // Same kind of list, same query — but the answer was asked for by a list that is gone.
      it('drops an answer that arrives after the list was closed and opened again', async () => {
        wrapper.vm.openSuggestionList(props(''), 'mention')
        const first = answers['']
        wrapper.vm.closeSuggestionList()
        wrapper.vm.openSuggestionList(props(''), 'mention')

        first.resolve([peter])
        await flushPromises()
        expect(wrapper.vm.filteredItems).toEqual([])
        expect(wrapper.vm.suggestionsLoading).toBe(true)

        answers[''].resolve([jenny])
        await flushPromises()
        expect(wrapper.vm.filteredItems).toEqual([jenny])
      })

      it('does not ask twice for the same query while the list is open', async () => {
        wrapper.vm.openSuggestionList(props(''), 'mention')
        answers[''].resolve([peter, jenny])
        await flushPromises()
        wrapper.vm.updateSuggestionList(props('p'))
        jest.advanceTimersByTime(150)
        answers.p.resolve([peter])
        await flushPromises()

        // Backspace: back to the empty query.
        wrapper.vm.updateSuggestionList(props(''))

        expect(wrapper.vm.filteredItems).toEqual([peter, jenny])
        expect(propsData.mentionSuggestions).toHaveBeenCalledTimes(2)
      })

      it('shows an empty list when loading fails', async () => {
        wrapper.vm.openSuggestionList(props(''), 'mention')
        answers[''].reject(new Error('network'))
        await flushPromises()

        expect(wrapper.vm.filteredItems).toEqual([])
        expect(wrapper.vm.suggestionsLoading).toBe(false)
      })
    })

    // Regression: replying to a comment inserts a mention of its author. It came without a space,
    // so what was typed next looked like part of the link, and the Suggestions plugin took the
    // mention for an "@…" being typed — the list opened with "Keine Nutzer gefunden" (it asked for
    // "jenny-rostock\0") and swallowed every Space and Enter. Driven through the real plugin, since
    // the bug lived in what it announces.
    describe('replying', () => {
      beforeEach(async () => {
        propsData.mentionSuggestions = jest.fn().mockResolvedValue([peter])
        wrapper = Wrapper()
        await flushPromises()
        wrapper.vm.insertReply({ id: jenny.id, slug: jenny.slug })
        await flushPromises()
      })

      const paragraph = () => wrapper.vm.editor.view.state.doc.firstChild

      it('follows the mention with a space', () => {
        expect(paragraph().firstChild.type.name).toBe('mention')
        expect(paragraph().lastChild.text).toBe(' ')
      })

      // Regression (#6462): the caret stayed in front of the space, so the reply was typed right
      // behind the mention and the space trailed at the end.
      it('puts the caret behind the space', () => {
        const { selection } = wrapper.vm.editor.view.state
        const endOfParagraph = 1 + paragraph().content.size
        expect(selection.empty).toBe(true)
        expect(selection.from).toBe(endOfParagraph)
        expect(selection.$from.nodeBefore.text).toBe(' ')
      })

      it('does not take the mention for one being typed', () => {
        expect(wrapper.vm.suggestionType).toBe('')
        expect(propsData.mentionSuggestions).not.toHaveBeenCalled()
      })

      it('does not paint what is typed next as part of the mention', async () => {
        const { view } = wrapper.vm.editor
        view.dispatch(view.state.tr.insertText('hello'))
        await flushPromises()

        expect(view.dom.querySelector('.mention-suggestion')).toBeNull()
      })

      it('still opens a list for the next "@" typed', async () => {
        const { view } = wrapper.vm.editor
        view.dispatch(view.state.tr.insertText('@pe'))
        await flushPromises()

        expect(wrapper.vm.suggestionType).toBe('mention')
        expect(propsData.mentionSuggestions).toHaveBeenCalledWith('pe')
      })

      // A click right behind the mention, before the space: the plugin reads the mention's text up
      // to the cursor as an "@…" again.
      describe('with the cursor put back right behind the mention', () => {
        beforeEach(async () => {
          const { view } = wrapper.vm.editor
          const behindMention = 1 + paragraph().firstChild.nodeSize
          view.dispatch(
            view.state.tr.setSelection(TextSelection.create(view.state.doc, behindMention)),
          )
          await flushPromises()
        })

        const pressKey = (keyCode, key) => {
          const event = new KeyboardEvent('keydown', {
            keyCode,
            key,
            bubbles: true,
            cancelable: true,
          })
          wrapper.vm.editor.view.dom.dispatchEvent(event)
          return event
        }

        it('does not open a list', () => {
          expect(wrapper.vm.suggestionType).toBe('')
          expect(propsData.mentionSuggestions).not.toHaveBeenCalled()
        })

        // The browser types the space itself, unless the keydown is prevented.
        it('leaves Space to the text', () => {
          expect(pressKey(32, ' ').defaultPrevented).toBe(false)
        })

        it('starts a new paragraph on Enter', () => {
          pressKey(13, 'Enter')

          expect(wrapper.vm.editor.view.state.doc.childCount).toBe(2)
        })
      })
    })

    describe('loading hashtag suggestions', () => {
      const frieden = { id: 'Frieden', relation: 'usedByMe' }
      const freiheit = { id: 'Freiheit', relation: 'popular' }
      const natur = { id: 'Natur', relation: 'popular' }
      const props = (query) => ({
        items: [],
        query,
        range: { from: 1, to: 2 + query.length },
        command: jest.fn(),
      })

      beforeEach(() => {
        jest.useFakeTimers()
        propsData.hashtagSuggestions = jest.fn().mockResolvedValue([frieden, freiheit, natur])
        propsData.mentionSuggestions = jest.fn().mockResolvedValue([peter])
        wrapper = Wrapper()
      })

      afterEach(() => {
        jest.useRealTimers()
      })

      // The plugin announces a suggestion once more right after one was inserted, with the range
      // of the replaced text — the cursor is no longer in it.
      describe('announced with the cursor outside its range', () => {
        const viewWithCursorAt = (from) => ({ state: { selection: { from } } })

        it('does not open a list or ask for suggestions', () => {
          wrapper.vm.openSuggestionList({ ...props('fr'), view: viewWithCursorAt(20) }, 'hashtag')

          expect(wrapper.vm.suggestionType).toBe('')
          expect(propsData.hashtagSuggestions).not.toHaveBeenCalled()
        })

        it('ignores the changes that follow it', () => {
          wrapper.vm.openSuggestionList({ ...props('fr'), view: viewWithCursorAt(20) }, 'hashtag')
          wrapper.vm.updateSuggestionList({ ...props('fri'), view: viewWithCursorAt(21) })
          jest.advanceTimersByTime(150)

          expect(wrapper.vm.suggestionRange).toBeNull()
          expect(propsData.hashtagSuggestions).not.toHaveBeenCalled()
        })
      })

      // The cache is keyed by what was typed: "#p" must not answer for "@p".
      it('starts every list from scratch', async () => {
        propsData.mentionSuggestions.mockResolvedValue([peter])
        wrapper.vm.openSuggestionList(props(''), 'hashtag')
        await flushPromises()

        wrapper.vm.openSuggestionList(props(''), 'mention')
        expect(wrapper.vm.filteredItems).toEqual([])
        await flushPromises()

        expect(propsData.mentionSuggestions).toHaveBeenCalledWith('')
        expect(wrapper.vm.filteredItems).toEqual([peter])
      })

      // Both kinds of list share one cache, keyed by what was typed.
      it('keeps a late answer for hashtags out of the cache of a mention list', async () => {
        let answerTags
        propsData.hashtagSuggestions.mockImplementation(
          () =>
            new Promise((resolve) => {
              answerTags = resolve
            }),
        )
        wrapper.vm.openSuggestionList(props(''), 'hashtag')
        wrapper.vm.openSuggestionList(props(''), 'mention')
        await flushPromises()
        answerTags([frieden])
        await flushPromises()

        // Typing and deleting a letter comes back to the query the tags were asked for.
        wrapper.vm.updateSuggestionList(props('p'))
        wrapper.vm.updateSuggestionList(props(''))

        expect(wrapper.vm.filteredItems).toEqual([peter])
      })

      it('asks the hashtag loader, not the one for mentions', async () => {
        wrapper.vm.openSuggestionList(props(''), 'hashtag')
        await flushPromises()

        expect(propsData.hashtagSuggestions).toHaveBeenCalledWith('')
        expect(propsData.mentionSuggestions).not.toHaveBeenCalled()
        expect(wrapper.vm.filteredItems).toEqual([frieden, freiheit, natur])
      })

      // The typed tag becomes an entry of the list, so arrow keys and Enter reach it.
      it('appends the typed tag as an entry when it does not exist yet', async () => {
        wrapper.vm.openSuggestionList(props(''), 'hashtag')
        await flushPromises()
        propsData.hashtagSuggestions.mockResolvedValue([frieden])

        wrapper.vm.updateSuggestionList(props('Frie'))
        jest.advanceTimersByTime(150)
        await flushPromises()

        expect(wrapper.vm.filteredItems).toEqual([frieden, { id: 'Frie', relation: 'new' }])
      })

      it('creates the typed tag on Enter when it is highlighted', async () => {
        const command = jest.fn()
        propsData.hashtagSuggestions.mockResolvedValue([])
        wrapper.vm.openSuggestionList({ ...props('Neu'), command }, 'hashtag')
        await flushPromises()

        wrapper.vm.navigateSuggestionList({ event: { keyCode: 13 } })

        expect(command).toHaveBeenCalledWith(
          expect.objectContaining({ attrs: { id: 'Neu', label: 'Neu' } }),
        )
      })

      it('narrows the list on screen by the start of the tag until the answer is in', async () => {
        wrapper.vm.openSuggestionList(props(''), 'hashtag')
        await flushPromises()

        wrapper.vm.updateSuggestionList(props('fr'))

        expect(wrapper.vm.filteredItems).toEqual([frieden, freiheit])
      })

      // The query the plugin hands over is sanitized first — only letters and digits make a tag.
      it('asks for the sanitized query', async () => {
        wrapper.vm.openSuggestionList(props(''), 'hashtag')
        await flushPromises()

        wrapper.vm.updateSuggestionList(props('fr-ie!'))
        jest.advanceTimersByTime(150)

        expect(propsData.hashtagSuggestions).toHaveBeenLastCalledWith('frie')
      })
    })

    // Regression: with the list open, moving the focus elsewhere hid it for good — tippy hid its
    // instance on the outside click, the editor still held one and so never showed it again.
    // Pasting from the middle of a hashtag leaves its beginning as plain text, right in front of
    // the hashtags that follow as nodes. The plugin takes the first node for part of the word.
    describe('a typed hashtag right in front of a hashtag node', () => {
      const WORD = '#GutenMorgenInfo'
      let view

      const hashtags = () => {
        const found = []
        view.state.doc.firstChild.forEach((node) => {
          if (node.type.name === 'hashtag') found.push(node.attrs.id)
        })
        return found
      }

      const pressKey = (keyCode, key) => {
        view.dom.dispatchEvent(
          new KeyboardEvent('keydown', { keyCode, key, bubbles: true, cancelable: true }),
        )
      }

      beforeEach(async () => {
        propsData.hashtagSuggestions = jest
          .fn()
          .mockResolvedValue([{ id: 'changemedia', relation: 'popular' }])
        wrapper = Wrapper()
        await flushPromises()
        view = wrapper.vm.editor.view
        const { schema } = view.state
        const tag = (id) => schema.nodes.hashtag.create({ id, label: id })
        const paragraph = schema.nodes.paragraph.create(null, [
          schema.text(WORD),
          tag('Nachrichten'),
          schema.text(' '),
          tag('geopolitik'),
        ])
        view.dispatch(view.state.tr.replaceWith(0, view.state.doc.content.size, paragraph))
        await flushPromises()
        // A click into the word.
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 6)))
        await flushPromises()
      })

      it('asks for the word and nothing else', () => {
        expect(wrapper.vm.suggestionType).toBe('hashtag')
        expect(wrapper.vm.suggestionRange).toEqual({ from: 1, to: 1 + WORD.length })
        expect(wrapper.vm.query).toBe('GutenMorgenInfo')
      })

      it('keeps the hashtag that follows when Space turns the word into one', async () => {
        pressKey(32, ' ')
        await flushPromises()

        expect(hashtags()).toEqual(['GutenMorgenInfo', 'Nachrichten', 'geopolitik'])
      })

      it('keeps the hashtag that follows when Enter picks an entry', async () => {
        pressKey(13, 'Enter')
        await flushPromises()

        expect(hashtags()).toEqual(['changemedia', 'Nachrichten', 'geopolitik'])
      })

      it('opens no list with the cursor right behind the hashtag that follows', async () => {
        view.dispatch(
          view.state.tr.setSelection(TextSelection.create(view.state.doc, WORD.length + 2)),
        )
        await flushPromises()

        expect(wrapper.vm.suggestionType).toBe('')
      })
    })

    describe('moving the cursor from one typed hashtag into another', () => {
      let view

      beforeEach(async () => {
        propsData.hashtagSuggestions = jest.fn().mockResolvedValue([])
        wrapper = Wrapper()
        await flushPromises()
        view = wrapper.vm.editor.view
        // Pasted plain text: the cursor ends behind the last word.
        view.dispatch(view.state.tr.insertText('#aaa #bbb #ccc'))
        await flushPromises()
      })

      it('opens the list for the word the cursor is put in', async () => {
        expect(wrapper.vm.query).toBe('ccc')
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 3)))
        await flushPromises()

        expect(wrapper.vm.suggestionType).toBe('hashtag')
        expect(wrapper.vm.query).toBe('aaa')
        expect(wrapper.vm.suggestionRange).toEqual({ from: 1, to: 5 })
      })
    })

    describe('the popup of the suggestion list', () => {
      let view

      beforeEach(async () => {
        jest.useFakeTimers()
        // An answer that does not come: the list has nothing to show but the spinner.
        propsData.hashtagSuggestions = jest.fn().mockReturnValue(new Promise(() => {}))
        wrapper = Wrapper()
        await wrapper.vm.$nextTick()
        view = wrapper.vm.editor.view
        view.dispatch(view.state.tr.insertText('#aaa #bbb'))
        await wrapper.vm.$nextTick()
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 3)))
        await wrapper.vm.$nextTick()
      })

      afterEach(() => jest.useRealTimers())

      const settle = async (ms) => {
        jest.advanceTimersByTime(ms)
        await wrapper.vm.$nextTick()
        await wrapper.vm.$nextTick()
      }

      it('does not open before there is something to show', () => {
        expect(wrapper.vm.suggestionType).toBe('hashtag')
        expect(wrapper.vm.$refs.contextMenu.menu).toBeFalsy()
      })

      it('opens with the spinner after the short wait', async () => {
        await settle(300)

        expect(wrapper.vm.$refs.contextMenu.menu).toBeTruthy()
      })

      // The list of the word that was left was still "visible" when the next one opened: the popup
      // was made around nothing, an arrow alone, and slid over to the new word.
      it('is made around a list that is drawn, also when moving into the next word', async () => {
        await settle(300)
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 8)))
        await wrapper.vm.$nextTick()
        await wrapper.vm.$nextTick()

        expect(wrapper.vm.query).toBe('bbb')
        const { menu } = wrapper.vm.$refs.contextMenu
        expect(menu).toBeTruthy()
        // The list in it shows the spinner: not hidden, not empty.
        const list = menu.props.content
        expect(list.style.display).not.toBe('none')
        expect(list.querySelector('.suggestion-list__loading')).not.toBeNull()
      })
    })

    describe('keeping a typed hashtag or mention as text', () => {
      let view

      const pressKey = (keyCode, key) => {
        const event = new KeyboardEvent('keydown', {
          keyCode,
          key,
          bubbles: true,
          cancelable: true,
        })
        view.dom.dispatchEvent(event)
        return event
      }
      const text = () => view.state.doc.textBetween(0, view.state.doc.content.size, ' ', '\0')
      const hashtags = () => {
        const found = []
        view.state.doc.descendants((node) => {
          if (node.type.name === 'hashtag') found.push(node.attrs.id)
        })
        return found
      }

      beforeEach(async () => {
        propsData.hashtagSuggestions = jest.fn().mockResolvedValue([])
        propsData.mentionSuggestions = jest.fn().mockResolvedValue([])
        wrapper = Wrapper()
        await flushPromises()
        view = wrapper.vm.editor.view
      })

      const type = async (typed) => {
        view.dispatch(view.state.tr.insertText(typed))
        await flushPromises()
      }

      it('lets a space through behind "#1", which is no hashtag', async () => {
        await type('#1')
        const event = pressKey(32, ' ')

        expect(event.defaultPrevented).toBe(false)
      })

      it('lets a space through behind a mention that nobody matches', async () => {
        await type('@xyz')
        const event = pressKey(32, ' ')

        expect(event.defaultPrevented).toBe(false)
      })

      describe('a hashtag that can never be chosen', () => {
        it('opens no list for "#1"', async () => {
          await type('#1')

          expect(wrapper.vm.suggestionType).toBe('')
        })

        it('closes the list that "#" opened as soon as a digit follows', async () => {
          await type('#')
          expect(wrapper.vm.suggestionType).toBe('hashtag')
          await type('1')

          expect(wrapper.vm.suggestionType).toBe('')
        })

        it('marks the word, so the suggestion colour is taken off it', async () => {
          view.dom.dispatchEvent(new Event('focus'))
          await type('#1')
          await flushPromises()

          expect(view.dom.querySelector('.suggestion-dismissed')).not.toBeNull()
          expect(view.dom.querySelector('.unfinished-suggestion')).toBeNull()
        })

        it('opens the list when a letter makes it a hashtag that can be chosen: "#1a"', async () => {
          await type('#1')
          await type('a')

          expect(wrapper.vm.suggestionType).toBe('hashtag')
          expect(wrapper.vm.query).toBe('1a')
        })
      })

      it('still turns "#az" into a hashtag with Space', async () => {
        await type('#az')
        pressKey(32, ' ')
        await flushPromises()

        expect(hashtags()).toEqual(['az'])
      })

      describe('with Escape', () => {
        beforeEach(async () => {
          await type('#az')
          pressKey(27, 'Escape')
          await flushPromises()
        })

        it('closes the list and leaves the text', () => {
          // (the list was open before: typing "#az" opened it)
          expect(wrapper.vm.suggestionType).toBe('')
          expect(text()).toBe('#az')
          expect(hashtags()).toEqual([])
        })

        it('frames the word like any unfinished text, with the cursor still in it', async () => {
          // In the editor, typing: the frame waits until the word is left. See the focus meta.
          view.dom.dispatchEvent(new Event('focus'))
          await flushPromises()

          expect(view.dom.querySelector('.unfinished-suggestion')).not.toBeNull()
          expect(view.dom.querySelector('.suggestion-dismissed')).not.toBeNull()
        })

        it('lets Space be a space then', () => {
          const event = pressKey(32, ' ')

          expect(event.defaultPrevented).toBe(false)
        })

        it('does not bring the list back while the word goes on', async () => {
          view.dispatch(view.state.tr.insertText('b'))
          await flushPromises()

          expect(wrapper.vm.suggestionType).toBe('')
        })

        it('brings it back when the cursor has left the word and comes into it again', async () => {
          view.dispatch(view.state.tr.insertText(' and more'))
          await flushPromises()
          view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 3)))
          await flushPromises()

          expect(wrapper.vm.suggestionType).toBe('hashtag')
        })
      })

      it('keeps the text with the foot of the list, reached by the arrow keys', async () => {
        propsData.hashtagSuggestions = jest
          .fn()
          .mockResolvedValue([{ id: 'changemedia', relation: 'popular' }])
        wrapper = Wrapper()
        await flushPromises()
        view = wrapper.vm.editor.view
        await type('#ch')
        // Entries: changemedia and the new hashtag "ch"; the foot is one stop more.
        const stops = wrapper.vm.filteredItems.length
        expect(stops).toBeGreaterThan(0)
        for (let i = 0; i < stops; i += 1) pressKey(40, 'ArrowDown')
        expect(wrapper.vm.navigatedItemIndex).toBe(stops)
        pressKey(13, 'Enter')
        await flushPromises()

        expect(wrapper.vm.suggestionType).toBe('')
        expect(text()).toBe('#ch')
        expect(hashtags()).toEqual([])
      })
    })

    describe('Backspace right behind a chosen hashtag or mention', () => {
      let view

      const pressBackspace = () => {
        const event = new KeyboardEvent('keydown', {
          keyCode: 8,
          key: 'Backspace',
          bubbles: true,
          cancelable: true,
        })
        view.dom.dispatchEvent(event)
        return event
      }
      const nodes = () => {
        const found = []
        view.state.doc.descendants((node) => {
          if (['hashtag', 'mention'].includes(node.type.name)) found.push(node.type.name)
        })
        return found
      }
      const text = () => view.state.doc.textBetween(0, view.state.doc.content.size, ' ', '\0')

      const putNodeIn = async (typeName, attrs) => {
        propsData.hashtagSuggestions = jest.fn().mockResolvedValue([])
        propsData.mentionSuggestions = jest.fn().mockResolvedValue([])
        wrapper = Wrapper()
        await flushPromises()
        view = wrapper.vm.editor.view
        const { schema } = view.state
        const paragraph = schema.nodes.paragraph.create(null, [
          schema.text('Hi '),
          schema.nodes[typeName].create(attrs, schema.text('x')),
        ])
        view.dispatch(view.state.tr.replaceWith(0, view.state.doc.content.size, paragraph))
        // The cursor right behind the node.
        const behind = 1 + paragraph.child(0).nodeSize + paragraph.child(1).nodeSize
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, behind)))
        await flushPromises()
      }

      it('turns a hashtag into its text, ready to be edited', async () => {
        await putNodeIn('hashtag', { id: 'hallo', label: 'hallo' })
        const event = pressBackspace()
        await flushPromises()

        expect(event.defaultPrevented).toBe(true)
        expect(nodes()).toEqual([])
        expect(text()).toBe('Hi #hallo')
        expect(view.state.selection.from).toBe(view.state.doc.content.size - 1)
      })

      it('turns a mention into its text', async () => {
        await putNodeIn('mention', { id: 'u1', label: 'jenny-rostock' })
        pressBackspace()
        await flushPromises()

        expect(nodes()).toEqual([])
        expect(text()).toBe('Hi @jenny-rostock')
      })

      it('opens the list for the text, to choose it again', async () => {
        await putNodeIn('hashtag', { id: 'hallo', label: 'hallo' })
        pressBackspace()
        await flushPromises()

        expect(wrapper.vm.suggestionType).toBe('hashtag')
        expect(wrapper.vm.query).toBe('hallo')
      })

      // How it goes for the user: the hashtag is chosen with Space, the space behind it is deleted,
      // Backspace turns it back. The plugin sees the same text a little shifted and hands over the
      // range of the document as it was, reaching beyond the end of the new one.
      it('opens the list also after the hashtag was chosen with Space and its space deleted', async () => {
        propsData.hashtagSuggestions = jest.fn().mockResolvedValue([])
        wrapper = Wrapper()
        await flushPromises()
        view = wrapper.vm.editor.view
        view.dispatch(view.state.tr.insertText('#hallo'))
        await flushPromises()
        view.dom.dispatchEvent(
          new KeyboardEvent('keydown', { keyCode: 32, key: ' ', bubbles: true, cancelable: true }),
        )
        await flushPromises()
        view.dispatch(
          view.state.tr.delete(view.state.selection.from - 1, view.state.selection.from),
        )
        await flushPromises()
        pressBackspace()
        await flushPromises()

        expect(nodes()).toEqual([])
        expect(wrapper.vm.suggestionType).toBe('hashtag')
        expect(wrapper.vm.query).toBe('hallo')
      })

      it('keeps the formatting of the node on its text', async () => {
        await putNodeIn('hashtag', { id: 'hallo', label: 'hallo' })
        const { schema } = view.state
        const bold = schema.marks.bold
        // The node is bold: the cursor stays right behind it.
        view.dispatch(view.state.tr.addMark(4, view.state.selection.from, bold.create()))
        pressBackspace()
        await flushPromises()

        const marks = []
        view.state.doc.descendants((node) => {
          if (node.isText && node.text.includes('#hallo'))
            marks.push(...node.marks.map((m) => m.type.name))
        })
        expect(marks).toEqual(['bold'])
      })

      it('deletes a character with the next Backspace, as usual', async () => {
        await putNodeIn('hashtag', { id: 'hallo', label: 'hallo' })
        pressBackspace()
        await flushPromises()
        // jsdom does not delete on its own; what counts is that this one is not taken.
        const event = pressBackspace()

        expect(event.defaultPrevented).toBe(false)
      })
    })

    describe('finishing a hashtag that has a space behind it already', () => {
      it('leaves one space between the hashtags, not two', async () => {
        propsData.hashtagSuggestions = jest.fn().mockResolvedValue([])
        wrapper = Wrapper()
        await flushPromises()
        const { view } = wrapper.vm.editor
        view.dispatch(view.state.tr.insertText('#aaa #bbb'))
        await flushPromises()
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 3)))
        await flushPromises()
        view.dom.dispatchEvent(
          new KeyboardEvent('keydown', { keyCode: 32, key: ' ', bubbles: true, cancelable: true }),
        )
        await flushPromises()

        expect(view.state.doc.textBetween(0, view.state.doc.content.size, ' ', '\0')).toBe(
          '#aaa #bbb',
        )
      })
    })

    describe('leaving and re-entering the editor with the list open', () => {
      let menu

      beforeEach(async () => {
        propsData.mentionSuggestions = jest.fn().mockResolvedValue([peter])
        wrapper = mount(Editor, {
          mocks,
          propsData,
          localVue,
          sync: false,
          stubs,
          attachTo: document.body,
        })
        const { view } = wrapper.vm.editor
        view.dispatch(view.state.tr.insertText('@'))
        await wrapper.vm.$nextTick()
        await wrapper.vm.$nextTick()
        await flushPromises()
        menu = wrapper.vm.$refs.contextMenu.menu
        jest.spyOn(menu, 'hide')
        jest.spyOn(menu, 'show')
      })

      it('does not leave hiding to a click outside', () => {
        expect(menu.props.hideOnClick).toBe(false)
      })

      it('hides the list on blur and keeps it', () => {
        wrapper.vm.editor.emit('blur', {})
        expect(menu.hide).toHaveBeenCalled()
        expect(wrapper.vm.$refs.contextMenu.menu).toBe(menu)
      })

      it('shows the list again on focus', () => {
        wrapper.vm.editor.emit('blur', {})
        wrapper.vm.editor.emit('focus', {})
        expect(menu.show).toHaveBeenCalled()
      })

      it('shows nothing on focus once the list was closed', () => {
        wrapper.vm.closeSuggestionList()
        wrapper.vm.editor.emit('focus', {})
        expect(menu.show).not.toHaveBeenCalled()
        expect(wrapper.vm.$refs.contextMenu.menu).toBeFalsy()
      })
    })

    describe('leaving the editor before the list had anything to show', () => {
      beforeEach(async () => {
        propsData.mentionSuggestions = jest.fn().mockResolvedValue([peter])
        wrapper = mount(Editor, {
          mocks,
          propsData,
          localVue,
          sync: false,
          stubs,
          attachTo: document.body,
        })
        wrapper.vm.editor.emit('blur', {})
        const { view } = wrapper.vm.editor
        view.dispatch(view.state.tr.insertText('@'))
        await wrapper.vm.$nextTick()
        await wrapper.vm.$nextTick()
        await flushPromises()
      })

      it('opens no popup over whatever the user turned to', () => {
        expect(wrapper.vm.$refs.contextMenu.menu).toBeFalsy()
      })

      it('opens it when the user comes back', () => {
        wrapper.vm.editor.emit('focus', {})
        expect(wrapper.vm.$refs.contextMenu.menu).toBeTruthy()
      })
    })

    describe('optional extensions', () => {
      it('assigns the Mention extension when it can load suggestions', () => {
        propsData.mentionSuggestions = jest.fn().mockResolvedValue([])
        wrapper = Wrapper()
        expect(wrapper.vm.editor.extensions.options).toEqual(
          expect.objectContaining({ mention: expect.anything() }),
        )
      })

      it('mentions is not an option when suggestions cannot be loaded', () => {
        expect(wrapper.vm.editor.extensions.options).toEqual(
          expect.not.objectContaining({
            mention: expect.anything(),
          }),
        )
      })

      it('assigns the Hashtag extension when it can load suggestions', () => {
        propsData.hashtagSuggestions = jest.fn().mockResolvedValue([])
        wrapper = Wrapper()
        expect(wrapper.vm.editor.extensions.options).toEqual(
          expect.objectContaining({ hashtag: expect.anything() }),
        )
      })

      it('hashtags is not an option when suggestions cannot be loaded', () => {
        expect(wrapper.vm.editor.extensions.options).toEqual(
          expect.not.objectContaining({
            hashtag: expect.anything(),
          }),
        )
      })
    })
  })

  describe('unfinished mentions and hashtags', () => {
    const framed = () =>
      Array.from(wrapper.vm.editor.view.dom.querySelectorAll('.unfinished-suggestion')).map(
        (element) => element.textContent,
      )
    const placeCursor = async (position) => {
      const { state, dispatch } = wrapper.vm.editor.view
      dispatch(state.tr.setSelection(TextSelection.create(state.doc, position)))
      await Vue.nextTick()
    }
    const focus = async () => {
      wrapper.vm.editor.view.dom.dispatchEvent(new FocusEvent('focus'))
      await Vue.nextTick()
    }

    beforeEach(async () => {
      mocks.$t = (key) => key
      propsData.value = '<p>Hi @pet and #hall now</p>'
      propsData.mentionSuggestions = jest.fn().mockResolvedValue([peter])
      propsData.hashtagSuggestions = jest.fn().mockResolvedValue([])
      wrapper = Wrapper()
      await Vue.nextTick()
    })

    it('frames a typed mention and a typed hashtag that were not chosen from a list', () => {
      expect(framed()).toEqual(['@pet', '#hall'])
    })

    it('leaves the one being typed alone, with the cursor inside it or at its end', async () => {
      await focus()
      await placeCursor(6) // "Hi @pe|t"
      expect(framed()).toEqual(['#hall'])
      await placeCursor(8) // "Hi @pet|"
      expect(framed()).toEqual(['#hall'])
    })

    it('frames it again once the cursor is elsewhere', async () => {
      await focus()
      await placeCursor(8)
      await placeCursor(12) // in "and", outside both
      expect(framed()).toEqual(['@pet', '#hall'])
    })

    it('frames it while the editor has no focus, wherever the cursor was left', async () => {
      await focus()
      await placeCursor(8)
      expect(framed()).toEqual(['#hall'])
      wrapper.vm.editor.view.dom.dispatchEvent(new FocusEvent('blur'))
      await Vue.nextTick()
      expect(framed()).toEqual(['@pet', '#hall'])
    })

    it('takes the suggestion colour off a frame, so a word the cursor was in is not green', async () => {
      await focus()
      await placeCursor(8)
      wrapper.vm.editor.view.dom.dispatchEvent(new FocusEvent('blur'))
      await Vue.nextTick()
      const frame = wrapper.vm.editor.view.dom.querySelector('.unfinished-suggestion')
      expect(frame.classList.contains('suggestion-dismissed')).toBe(true)
    })

    it('leaves a mention alone that comes back from the database as a link', async () => {
      propsData.value =
        '<p>Hi <a href="/profile/u1" data-mention-id="u1">@peter-lustig</a> and @pet</p>'
      wrapper = Wrapper()
      await Vue.nextTick()
      expect(framed()).toEqual(['@pet'])
    })

    describe('tooltip of a frame', () => {
      const anchor = () => wrapper.vm.$refs.unfinishedAnchor
      // The text of the anchor's tooltip, undefined while it has none.
      const tooltip = () => {
        const id = anchor().getAttribute('aria-describedby')
        return id ? document.getElementById(id).textContent : undefined
      }
      const frames = () => wrapper.vm.editor.view.dom.querySelectorAll('.unfinished-suggestion')
      const hover = (element, type = 'mouseover') =>
        element.dispatchEvent(new MouseEvent(type, { bubbles: true }))

      beforeEach(() => {
        jest.useFakeTimers()
      })

      afterEach(() => {
        jest.useRealTimers()
      })

      it("shows the app's tooltip, after the usual delay, on an anchor and not on the frame", () => {
        const [mention, hashtag] = frames()
        mention.getBoundingClientRect = () => ({ left: 10, top: 20, width: 30, height: 15 })
        hover(mention)
        jest.advanceTimersByTime(700)
        expect(tooltip()).toBeUndefined()
        jest.advanceTimersByTime(100)
        expect(tooltip()).toBe('editor.unfinished.mention')
        expect(anchor().style.left).toBe('10px')
        expect(anchor().style.top).toBe('20px')
        expect(anchor().style.width).toBe('30px')
        expect(anchor().style.height).toBe('15px')
        // ProseMirror must find nothing changed on its frame.
        expect(mention.hasAttribute('aria-describedby')).toBe(false)
        expect(mention.className).toBe('unfinished-suggestion suggestion-dismissed')

        hover(mention, 'mouseout')
        expect(tooltip()).toBeUndefined()
        hover(hashtag)
        jest.advanceTimersByTime(800)
        expect(tooltip()).toBe('editor.unfinished.hashtag')
      })

      it('shows nothing when the pointer leaves before the delay is over', () => {
        const [mention] = frames()
        hover(mention)
        jest.advanceTimersByTime(300)
        hover(mention, 'mouseout')
        jest.advanceTimersByTime(1000)
        expect(tooltip()).toBeUndefined()
      })

      it('takes the tooltip off a word that is no longer framed', async () => {
        const [mention] = frames()
        hover(mention)
        jest.advanceTimersByTime(800)
        expect(tooltip()).toBeDefined()

        await focus()
        await placeCursor(8) // "Hi @pet|": the mention is being typed, its frame is gone
        expect(tooltip()).toBeUndefined()
      })
    })

    it('finds a word that is split between differently marked texts', async () => {
      propsData.value = '<p><strong>@</strong>pet and <em>#ha</em>ll</p>'
      wrapper = Wrapper()
      await Vue.nextTick()
      expect(framed()).toEqual(['@', 'pet', '#ha', 'll'])
    })

    it('does not take the "@" of an email address for a mention, whatever marks it', async () => {
      propsData.value = '<p>mail name<strong>@domain</strong>.de or <strong>x</strong>@domain</p>'
      wrapper = Wrapper()
      await Vue.nextTick()
      expect(framed()).toEqual([])
    })

    it('starts a word after a hard line break, for mentions and for hashtags', async () => {
      propsData.value = '<p>Text<br>@pet<br>#hall</p>'
      wrapper = Wrapper()
      await Vue.nextTick()
      expect(framed()).toEqual(['@pet', '#hall'])
    })

    it('frames no hashtag when the editor offers none', async () => {
      propsData.hashtagSuggestions = undefined
      wrapper = Wrapper()
      await Vue.nextTick()
      expect(framed()).toEqual(['@pet'])
    })
  })

  // The close button of an embed (a pasted link's preview) in the editor takes the embed out of
  // the text and leaves a real link, with the cursor behind it.
  describe('closing an embed', () => {
    beforeEach(async () => {
      mocks = {
        $t: (key) => key,
        $apollo: {
          mutate: jest.fn(),
          query: jest.fn().mockResolvedValue({ data: { embed: {} } }),
        },
        $toast: { success: jest.fn(), error: jest.fn() },
      }
      // The embed is drawn by a view of its own, made with the global Vue: what it needs (store,
      // translation, toasts) has to be on that one.
      Vue.prototype.$store = new Vuex.Store({
        getters: { 'auth/user': () => ({ id: 'u5', allowEmbedIframes: false }) },
      })
      Vue.prototype.$t = mocks.$t
      Vue.prototype.$apollo = mocks.$apollo
      Vue.prototype.$toast = mocks.$toast
      await mountWithEmbed('https://example.org/page')
    })

    // A fresh editor: an embed is drawn by a view that is made once, so it is not set afterwards.
    const mountWithEmbed = async (href) => {
      if (wrapper) wrapper.destroy()
      propsData = { value: `<p>Before</p><a href="${href}" class="embed"></a><p>After</p>` }
      wrapper = mount(Editor, { mocks, propsData, localVue, sync: false, stubs })
      await flushPromises()
    }

    afterEach(() => {
      wrapper.destroy()
      ;['$store', '$t', '$apollo', '$toast'].forEach((name) => delete Vue.prototype[name])
    })

    it('replaces the embed by a line with the address as a link, without spaces around it', async () => {
      expect(wrapper.vm.editor.getHTML()).toContain('class="embed"')
      wrapper.find('.close-button').trigger('click')
      await flushPromises()
      expect(wrapper.vm.editor.getHTML()).toBe(
        '<p>Before</p><p><a href="https://example.org/page" rel="noopener noreferrer nofollow" target="_blank">https://example.org/page</a></p><p>After</p>',
      )
    })

    it('just takes out an embed that has no address, and the editor goes on', async () => {
      await mountWithEmbed('')
      expect(wrapper.vm.editor.getHTML()).toContain('class="embed"')
      wrapper.find('.close-button').trigger('click')
      await flushPromises()
      // What is left is the line the embed stood in, with the cursor in it.
      expect(wrapper.vm.editor.getHTML()).toBe('<p>Before</p><p></p><p>After</p>')
      const { view } = wrapper.vm.editor
      view.dispatch(view.state.tr.insertText('X'))
      expect(wrapper.vm.editor.getHTML()).toBe('<p>Before</p><p>X</p><p>After</p>')
    })

    it('puts the cursor behind the link, so writing goes on after it, not inside it', async () => {
      wrapper.find('.close-button').trigger('click')
      await flushPromises()
      const { view } = wrapper.vm.editor
      view.dispatch(view.state.tr.insertText('X'))
      expect(wrapper.vm.editor.getHTML()).toContain('</a>X</p>')
    })
  })

  // Ctrl+K opens the same link input as the toolbar's link button (#4666). jsdom reports no
  // platform, so `Mod` means Ctrl here; Editor.mac.spec.js covers Cmd+K.
  describe('link shortcut', () => {
    const pressKey = (target, key, modifiers) => {
      const event = new KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
        ...modifiers,
      })
      target.dispatchEvent(event)
      return event
    }
    const editorElement = () => wrapper.vm.editor.view.dom
    const linkButton = () => wrapper.find('button[aria-label="editor.legend.link"]').element
    const linkInput = () => wrapper.vm.$refs.linkInput.querySelector('input')
    const linkInputShown = () => wrapper.vm.$refs.linkInput.style.display !== 'none'
    const settle = async () => {
      await Vue.nextTick()
      await Vue.nextTick()
    }

    beforeEach(async () => {
      mocks.$t = (key) => key
      mocks.$toast = { error: jest.fn() }
      propsData.value = '<p>Example text</p>'
      wrapper = Wrapper()
      await Vue.nextTick()
      const { state, dispatch } = wrapper.vm.editor.view
      dispatch(
        state.tr.setSelection(TextSelection.create(state.doc, 1, state.doc.content.size - 1)),
      )
      await Vue.nextTick()
    })

    describe('Ctrl+K in the editor', () => {
      let event

      beforeEach(async () => {
        event = pressKey(editorElement(), 'k', { ctrlKey: true })
        await settle()
      })

      it('keeps the browser from handling it', () => {
        expect(event.defaultPrevented).toBe(true)
      })

      it('shows the link input', () => {
        expect(wrapper.vm.isLinkInputActive).toBe(true)
        expect(linkInputShown()).toBe(true)
      })

      it('opens the link menu at the selected text, not at the toolbar link button', () => {
        const { reference } = wrapper.vm.$refs.contextMenu.menu
        expect(reference).not.toBe(linkButton())
        expect(typeof reference.getBoundingClientRect).toBe('function')
      })

      it('keeps the selected text marked while the input is open, and drops it on close', async () => {
        expect(editorElement().querySelectorAll('.link-selection')).toHaveLength(1)
        expect(editorElement().querySelector('.link-selection').textContent).toBe('Example text')
        pressKey(linkInput(), 'Escape', {})
        await settle()
        expect(editorElement().querySelectorAll('.link-selection')).toHaveLength(0)
      })

      it('marks the whole link when only the cursor is in it', async () => {
        pressKey(linkInput(), 'Escape', {})
        await settle()
        wrapper.vm.editor.setContent('<p>See <a href="https://example.org">the link</a> now</p>')
        await settle()
        const { state, dispatch } = wrapper.vm.editor.view
        dispatch(state.tr.setSelection(TextSelection.create(state.doc, 8)))
        await settle()
        pressKey(editorElement(), 'k', { ctrlKey: true })
        await settle()
        expect(editorElement().querySelector('.link-selection').textContent).toBe('the link')
      })

      it('puts the anchor under a selection within one line', () => {
        const { view } = wrapper.vm.editor
        view.coordsAtPos = (pos) =>
          pos === view.state.selection.from
            ? { left: 10, right: 10, top: 100, bottom: 120 }
            : { left: 90, right: 90, top: 100, bottom: 120 }
        expect(wrapper.vm.$refs.contextMenu.menu.reference.getBoundingClientRect()).toEqual({
          left: 10,
          right: 90,
          top: 100,
          bottom: 120,
          width: 80,
          height: 20,
        })
      })

      it('puts the anchor at the end of a selection over several lines', () => {
        const { view } = wrapper.vm.editor
        view.coordsAtPos = (pos) =>
          pos === view.state.selection.from
            ? { left: 10, right: 10, top: 100, bottom: 120 }
            : { left: 40, right: 40, top: 140, bottom: 160 }
        expect(wrapper.vm.$refs.contextMenu.menu.reference.getBoundingClientRect()).toEqual({
          left: 40,
          right: 40,
          top: 140,
          bottom: 160,
          width: 0,
          height: 20,
        })
      })

      it('does nothing with the link input once the editor is destroyed', () => {
        const focus = jest.spyOn(wrapper.vm.editor, 'focus')
        const { vm } = wrapper
        wrapper.destroy()
        // the focused input's blur on removal
        expect(() => vm.toggleLinkInput()).not.toThrow()
        expect(focus).not.toHaveBeenCalled()
      })

      it('measures the end of a selection on the selected side of a wrap point', () => {
        const { view } = wrapper.vm.editor
        const sides = []
        view.coordsAtPos = (pos, side) => {
          sides.push(side)
          return { left: 0, right: 0, top: 0, bottom: 0 }
        }
        wrapper.vm.$refs.contextMenu.menu.reference.getBoundingClientRect()
        // the end of a nonempty selection: the character before it
        expect(sides[sides.length - 1]).toBe(-1)
      })

      it('measures before a hard line break at the end of the selection', async () => {
        pressKey(linkInput(), 'Escape', {})
        await settle()
        wrapper.vm.editor.setContent('<p>one<br>two</p>')
        await settle()
        const { view } = wrapper.vm.editor
        // 1..4 is "one", 4..5 the break: the selection ends at the start of the next line, 5.
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 5)))
        await settle()
        pressKey(editorElement(), 'k', { ctrlKey: true })
        await settle()
        const positions = []
        view.coordsAtPos = (pos) => {
          positions.push(pos)
          return { left: 0, right: 0, top: 0, bottom: 0 }
        }
        wrapper.vm.$refs.contextMenu.menu.reference.getBoundingClientRect()
        expect(positions).toEqual([1, 4])
      })

      it('measures before the paragraph break at the end of the selection', async () => {
        pressKey(linkInput(), 'Escape', {})
        await settle()
        wrapper.vm.editor.setContent('<p>one</p><p>two</p>')
        await settle()
        const { view } = wrapper.vm.editor
        // 1..4 is "one"; 6 is the start of the next paragraph, which the selection ends at.
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 6)))
        await settle()
        pressKey(editorElement(), 'k', { ctrlKey: true })
        await settle()
        const positions = []
        view.coordsAtPos = (pos) => {
          positions.push(pos)
          return { left: 0, right: 0, top: 0, bottom: 0 }
        }
        wrapper.vm.$refs.contextMenu.menu.reference.getBoundingClientRect()
        expect(positions).toEqual([1, 4])
      })

      it('follows the selection: it is measured anew every time', () => {
        const { view } = wrapper.vm.editor
        const { reference } = wrapper.vm.$refs.contextMenu.menu
        view.coordsAtPos = () => ({ left: 5, right: 5, top: 10, bottom: 30 })
        expect(reference.getBoundingClientRect().top).toBe(10)
        view.coordsAtPos = () => ({ left: 5, right: 5, top: 210, bottom: 230 })
        expect(reference.getBoundingClientRect().top).toBe(210)
      })

      it('holds still while the selection measures only a fraction of a pixel apart', () => {
        // Measured 861.98 and 861.97 by turns, every frame: the arrow, at the middle, flipped
        // between two pixels without end (#11086).
        const { view } = wrapper.vm.editor
        const { reference } = wrapper.vm.$refs.contextMenu.menu
        const at = (left) => () => ({ left, right: left + 119, top: 603.85, bottom: 623.85 })
        view.coordsAtPos = at(861.98)
        const first = reference.getBoundingClientRect()
        view.coordsAtPos = at(861.97)
        expect(reference.getBoundingClientRect()).toEqual(first)
        view.coordsAtPos = at(862.4)
        expect(reference.getBoundingClientRect()).toEqual(first)
      })

      it('moves with the selection once it moves by more than half a pixel', () => {
        const { view } = wrapper.vm.editor
        const { reference } = wrapper.vm.$refs.contextMenu.menu
        view.coordsAtPos = () => ({ left: 100, right: 100, top: 10, bottom: 30 })
        reference.getBoundingClientRect()
        view.coordsAtPos = () => ({ left: 100.6, right: 100.6, top: 10, bottom: 30 })
        expect(reference.getBoundingClientRect().left).toBe(100.6)
      })

      it('links the selected text with the URL entered', async () => {
        expect(linkInputShown()).toBe(true)
        linkInput().value = 'https://example.org'
        linkInput().dispatchEvent(new Event('input'))
        pressKey(linkInput(), 'Enter', {})
        await settle()
        expect(wrapper.vm.editor.getHTML()).toMatch(
          /<a href="https:\/\/example\.org"[^>]*>Example text<\/a>/,
        )
        expect(wrapper.vm.isLinkInputActive).toBe(false)
        expect(wrapper.vm.$refs.contextMenu.menu).toBeFalsy()
      })

      it.each([['just some words'], ['  http:// ']])(
        'tells by a toast, with Enter, that %j is no link, and keeps the input open with it',
        async (text) => {
          linkInput().value = text
          linkInput().dispatchEvent(new Event('input'))
          pressKey(linkInput(), 'Enter', {})
          await settle()
          expect(mocks.$toast.error).toHaveBeenCalledWith('editor.invalidLink')
          expect(wrapper.vm.editor.getHTML()).toBe('<p>Example text</p>')
          expect(wrapper.vm.isLinkInputActive).toBe(true)
          expect(wrapper.vm.linkUrl).toBe(text)
        },
      )

      it('takes the link off with nothing entered, without a toast', async () => {
        pressKey(linkInput(), 'Escape', {})
        await settle()
        wrapper.vm.editor.setContent('<p>See <a href="https://example.org">the link</a> now</p>')
        await settle()
        const { state, dispatch } = wrapper.vm.editor.view
        dispatch(state.tr.setSelection(TextSelection.create(state.doc, 7)))
        await Vue.nextTick()
        pressKey(editorElement(), 'k', { ctrlKey: true })
        await settle()
        linkInput().value = ''
        linkInput().dispatchEvent(new Event('input'))
        pressKey(linkInput(), 'Enter', {})
        await settle()
        expect(mocks.$toast.error).not.toHaveBeenCalled()
        expect(wrapper.vm.editor.getHTML()).toBe('<p>See the link now</p>')
      })

      it('replaces the address of a link when the cursor stands at its very start', async () => {
        pressKey(linkInput(), 'Escape', {})
        await settle()
        wrapper.vm.editor.setContent('<p>See <a href="https://example.org">the link</a> now</p>')
        await settle()
        const { state, dispatch } = wrapper.vm.editor.view
        // 5 is right before "the link", where the marks before the cursor are not the link's.
        dispatch(state.tr.setSelection(TextSelection.create(state.doc, 5)))
        await Vue.nextTick()
        pressKey(editorElement(), 'k', { ctrlKey: true })
        await settle()
        linkInput().value = 'https://example.com'
        linkInput().dispatchEvent(new Event('input'))
        pressKey(linkInput(), 'Enter', {})
        await settle()
        const html = wrapper.vm.editor.getHTML()
        expect(html).toContain('<a href="https://example.com"')
        expect(html).toContain('>the link</a>')
        expect(html).not.toContain('example.org')
        expect(html).not.toContain('https://example.com</a>')
      })

      // Nothing selected: Ctrl+K opens the input as well, and what is entered is put in at the
      // cursor as a link, since there is no text to link.
      describe('with only the cursor, no text selected', () => {
        const enter = async (text) => {
          linkInput().value = text
          linkInput().dispatchEvent(new Event('input'))
          pressKey(linkInput(), 'Enter', {})
          await settle()
        }

        beforeEach(async () => {
          pressKey(linkInput(), 'Escape', {})
          await settle()
          const { state, dispatch } = wrapper.vm.editor.view
          dispatch(state.tr.setSelection(TextSelection.create(state.doc, 8)))
          await Vue.nextTick()
          pressKey(editorElement(), 'k', { ctrlKey: true })
          await settle()
        })

        it('opens the link input', () => {
          expect(wrapper.vm.isLinkInputActive).toBe(true)
        })

        it('marks the cursor while the input is open, and no more once it is closed', async () => {
          expect(editorElement().querySelectorAll('.link-cursor')).toHaveLength(1)
          expect(editorElement().querySelectorAll('.link-selection')).toHaveLength(0)
          pressKey(linkInput(), 'Escape', {})
          await settle()
          expect(editorElement().querySelectorAll('.link-cursor')).toHaveLength(0)
        })

        it('puts the link in at the cursor, as plain link text, and closes the input', async () => {
          await enter('https://example.org')
          expect(wrapper.vm.editor.getHTML()).toBe(
            '<p>Example<a href="https://example.org" rel="noopener noreferrer nofollow" target="_blank">https://example.org</a> text</p>',
          )
          expect(wrapper.vm.isLinkInputActive).toBe(false)
        })

        it.each([
          ['an email address', 'wolle@example.org', 'mailto:wolle@example.org'],
          ['a web address without a scheme', 'example.org', 'http://example.org'],
        ])('takes %s as the editor takes a link', async (_name, text, href) => {
          await enter(text)
          expect(wrapper.vm.editor.getHTML()).toContain(`<a href="${href}"`)
          expect(wrapper.vm.editor.getHTML()).toContain(`>${text}</a>`)
        })

        it('goes on after the link, not inside it', async () => {
          await enter('https://example.org')
          const { view } = wrapper.vm.editor
          view.dispatch(view.state.tr.insertText('X'))
          expect(wrapper.vm.editor.getHTML()).toContain('</a>X')
        })

        it('adds nothing, and tells by a toast, when what is entered is no link', async () => {
          await enter('just some words')
          expect(mocks.$toast.error).toHaveBeenCalledWith('editor.invalidLink')
          expect(wrapper.vm.editor.getHTML()).toBe('<p>Example text</p>')
        })
      })

      it.each([
        ['Ctrl+K', { ctrlKey: true }],
        ['Cmd+K', { metaKey: true }],
      ])('closes the link input again with %s in it, adding no link', async (name, modifiers) => {
        const again = pressKey(linkInput(), 'k', modifiers)
        await settle()
        expect(again.defaultPrevented).toBe(true)
        expect(wrapper.vm.isLinkInputActive).toBe(false)
        expect(wrapper.vm.$refs.contextMenu.menu).toBeFalsy()
        expect(wrapper.vm.editor.getHTML()).toBe('<p>Example text</p>')
      })

      // Closing hands the focus back to the editor, so the input's blur handler runs right after.
      it('stays closed when the input then loses the focus', async () => {
        expect(linkInputShown()).toBe(true)
        pressKey(linkInput(), 'k', { ctrlKey: true })
        await settle()
        linkInput().dispatchEvent(new FocusEvent('blur'))
        await settle()
        expect(wrapper.vm.isLinkInputActive).toBe(false)
        expect(wrapper.vm.$refs.contextMenu.menu).toBeFalsy()
        expect(linkInputShown()).toBe(false)
      })
    })

    it('closes an active mention suggestion before opening the link input', async () => {
      propsData.value = ''
      propsData.mentionSuggestions = jest.fn().mockResolvedValue([peter])
      wrapper = Wrapper()
      await Vue.nextTick()

      const { view } = wrapper.vm.editor
      view.dispatch(view.state.tr.insertText('@'))
      await settle()
      await flushPromises()
      expect(wrapper.vm.suggestionType).toBe('mention')

      const shortcut = pressKey(editorElement(), 'k', { ctrlKey: true })
      await settle()

      expect(shortcut.defaultPrevented).toBe(true)
      expect(wrapper.vm.suggestionType).toBe('')
      expect(wrapper.vm.suggestionRange).toBeNull()
      expect(wrapper.vm.filteredItems).toEqual([])
      expect(wrapper.vm.isLinkInputActive).toBe(true)
      expect(wrapper.vm.$refs.contextMenu.menu.reference).not.toBe(linkButton())
      expect(wrapper.vm.navigateSuggestionList({ event: { keyCode: 13 } })).toBe(false)

      // Return to the editor and continue the active mention. The plugin calls onChange,
      // not onEnter, for the same match; its suggestions must be restored.
      pressKey(linkInput(), 'Escape', {})
      await settle()
      view.dispatch(view.state.tr.insertText('p'))
      await settle()
      // The list is open again after Esc, so the letter typed now is asked for after the debounce.
      await new Promise((resolve) => setTimeout(resolve, 200))
      await flushPromises()

      expect(wrapper.vm.isLinkInputActive).toBe(false)
      expect(wrapper.vm.suggestionType).toBe('mention')
      expect(wrapper.vm.filteredItems).toEqual([peter])
      expect(propsData.mentionSuggestions).toHaveBeenLastCalledWith('p')
    })

    describe.each([
      ['Esc', (input) => pressKey(input, 'Escape', {})],
      ['Ctrl+K again', (input) => pressKey(input, 'k', { ctrlKey: true })],
    ])('closing the link input with %s after Ctrl+K in a mention', (_name, close) => {
      it('brings the suggestions back without typing another letter', async () => {
        propsData.value = ''
        propsData.mentionSuggestions = jest.fn().mockResolvedValue([peter])
        wrapper = Wrapper()
        await Vue.nextTick()

        const { view } = wrapper.vm.editor
        view.dispatch(view.state.tr.insertText('@p'))
        await settle()
        await flushPromises()
        expect(wrapper.vm.suggestionType).toBe('mention')

        pressKey(editorElement(), 'k', { ctrlKey: true })
        await settle()
        expect(wrapper.vm.suggestionType).toBe('')

        close(linkInput())
        await settle()
        await flushPromises()

        expect(wrapper.vm.isLinkInputActive).toBe(false)
        expect(wrapper.vm.suggestionType).toBe('mention')
        expect(wrapper.vm.filteredItems).toEqual([peter])
      })
    })

    it('brings the list back after the toolbar link button was clicked and the input closed with Esc', async () => {
      propsData.value = ''
      propsData.mentionSuggestions = jest.fn().mockResolvedValue([peter])
      wrapper = Wrapper()
      await Vue.nextTick()

      const { view } = wrapper.vm.editor
      view.dispatch(view.state.tr.insertText('@p'))
      await settle()
      await flushPromises()
      expect(wrapper.vm.suggestionType).toBe('mention')

      await wrapper.find('button[aria-label="editor.legend.link"]').trigger('click')
      await settle()
      expect(wrapper.vm.isLinkInputActive).toBe(true)
      expect(wrapper.vm.suggestionType).toBe('')

      pressKey(linkInput(), 'Escape', {})
      await settle()
      await flushPromises()

      expect(wrapper.vm.isLinkInputActive).toBe(false)
      expect(wrapper.vm.suggestionType).toBe('mention')
      expect(wrapper.vm.filteredItems).toEqual([peter])
    })

    it('shows the toolbar link button as pressed while the link input is open', async () => {
      const pressed = () =>
        wrapper.find('button[aria-label="editor.legend.link"]').attributes('data-appearance') ||
        wrapper.find('button[aria-label="editor.legend.link"]').classes().join(' ')
      const before = pressed()
      pressKey(editorElement(), 'k', { ctrlKey: true })
      await settle()
      expect(wrapper.vm.isLinkInputActive).toBe(true)
      expect(pressed()).not.toEqual(before)

      pressKey(linkInput(), 'Escape', {})
      await settle()
      expect(pressed()).toEqual(before)
    })

    it('does not bring back a list whose "@" was deleted while the link input was open', async () => {
      propsData.value = ''
      propsData.mentionSuggestions = jest.fn().mockResolvedValue([peter])
      wrapper = Wrapper()
      await Vue.nextTick()

      const { view } = wrapper.vm.editor
      view.dispatch(view.state.tr.insertText('@'))
      await settle()
      await flushPromises()
      pressKey(editorElement(), 'k', { ctrlKey: true })
      await settle()

      view.dispatch(view.state.tr.delete(1, 2))
      await settle()
      pressKey(linkInput(), 'Escape', {})
      await settle()
      await flushPromises()

      expect(wrapper.vm.suggestionType).toBe('')
    })

    it('still opens the link input from the toolbar link button', async () => {
      await wrapper.find('button[aria-label="editor.legend.link"]').trigger('click')
      await settle()
      expect(wrapper.vm.isLinkInputActive).toBe(true)
      expect(linkInputShown()).toBe(true)
      expect(wrapper.vm.$refs.contextMenu.menu.reference).not.toBe(linkButton())
    })

    it('still makes the selection bold with Ctrl+B', async () => {
      const event = pressKey(editorElement(), 'b', { ctrlKey: true })
      await Vue.nextTick()
      expect(event.defaultPrevented).toBe(true)
      expect(wrapper.vm.editor.getHTML()).toBe('<p><strong>Example text</strong></p>')
    })
  })

  // The content is reported 300 ms after the last keystroke; that something is on its way is told
  // at once, so a form does not take text still being typed for no change (reload guard, #10354).
  describe('input-pending', () => {
    const type = (text) => {
      const { view } = wrapper.vm.editor
      view.dispatch(view.state.tr.insertText(text))
    }
    const pending = () => (wrapper.emitted('input-pending') || []).map(([value]) => value)

    beforeEach(() => {
      jest.useFakeTimers()
      wrapper = Wrapper()
    })

    afterEach(() => {
      jest.useRealTimers()
    })

    it('is told at the first keystroke, before the content', () => {
      type('a')
      expect(pending()).toEqual([true])
      expect(wrapper.emitted('input')).toBeUndefined()
    })

    it('is told once while typing goes on', () => {
      type('a')
      jest.advanceTimersByTime(200)
      type('b')
      expect(pending()).toEqual([true])
    })

    it('ends after the content is reported', () => {
      type('a')
      jest.advanceTimersByTime(300)
      expect(wrapper.emitted('input')).toHaveLength(1)
      expect(pending()).toEqual([true, false])
    })

    it('ends at once when the editor is cleared, with the empty content reported', () => {
      type('a')
      wrapper.vm.clear()
      expect(wrapper.emitted('input').slice(-1)[0][0]).toBe('<p></p>')
      expect(pending()).toEqual([true, false])
    })

    it('ends with the content reported when the editor is destroyed meanwhile', () => {
      type('a')
      wrapper.destroy()
      expect(wrapper.emitted('input')).toHaveLength(1)
      expect(pending()).toEqual([true, false])
    })
  })
})
