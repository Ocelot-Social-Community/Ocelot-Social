// Where a reader was in an endless list, kept with the browser history entry of its page: the
// back button brings the list back as it was left (#8848), while a link to the page starts anew.
//
// vue-router gives each entry a `key` in its state and leaves other things in there alone.

const entryKey = () => (window.history.state || {}).key

// The entry a page is opened with, to know it again when the page is left.
export const currentEntry = () => entryKey()

// The positions by their entry, for a page left by the back or forward button: the browser is on
// the other page's entry by then, and only the one it is on can be written to. What an entry keeps
// itself outlasts a reload, which these do not.
const kept = new Map()

// Called when the page is left.
export const rememberPosition = (entry, position) => {
  if (!entry) return
  kept.set(entry, position)
  if (entryKey() !== entry) return
  window.history.replaceState({ ...window.history.state, listPosition: position }, '')
}

// For the logo, which opens the list with an entry of its own: back to the post it was left for,
// as long as that is what the reader still remembers.
const LEFT_FOR = 30 * 60 * 1000
let left = null

export const rememberLeft = (position) => {
  left = { position, at: Date.now() }
}

export const recallLeft = (post) => {
  if (!left || left.position.post !== post || Date.now() - left.at > LEFT_FOR) return null
  return left.position
}

// What was kept for the entry the page is opened with, or null. Not for a page the server has
// rendered (its root is not mounted yet): that one starts with the list the server read.
export const recallPosition = (component) => {
  if (process.server || !component.$root._isMounted) return null
  const { key, listPosition = null } = window.history.state || {}
  return kept.has(key) ? kept.get(key) : listPosition
}
