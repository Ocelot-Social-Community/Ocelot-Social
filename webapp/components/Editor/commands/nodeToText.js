import { TextSelection } from 'prosemirror-state'

// Backspace right behind a chosen mention or hashtag: it becomes its text again, "@name" or
// "#tag", with the cursor behind it. Such a node is one piece that cannot be edited, so a typo in
// it meant deleting it and typing it anew. As text it can be corrected and chosen from the list
// again; a mention is no mention until then and nobody is notified (see the framing of unfinished
// words, plugins/unfinishedSuggestions.js). A second Backspace deletes as usual.
export default (state, dispatch, nodeType, char) => {
  const { selection } = state
  if (!selection.empty) return false
  const { $from } = selection
  const node = $from.nodeBefore
  if (!node || node.type !== nodeType) return false
  if (dispatch) {
    const from = $from.pos - node.nodeSize
    const text = `${char}${node.attrs.label}`
    const tr = state.tr.replaceWith(from, $from.pos, state.schema.text(text, node.marks))
    dispatch(tr.setSelection(TextSelection.create(tr.doc, from + text.length)).scrollIntoView())
  }
  return true
}
