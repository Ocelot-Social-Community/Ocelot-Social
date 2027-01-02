import maxBy from 'lodash/maxBy'
import {
  currentEntry,
  recallLeft,
  recallPosition,
  rememberLeft,
  rememberPosition,
} from '~/utils/listPosition'

// What a reader does to go on from where the list was brought back to.
const HANDS_ON = ['wheel', 'touchstart', 'pointerdown', 'keydown']

// Where an element is on the page. By its offsets, as they leave out transforms: a page that is
// just coming in still moves (its transition), and is not yet where it will be.
const pageTop = (element) => {
  let top = 0
  for (let node = element; node; node = node.offsetParent) top += node.offsetTop
  return top
}

/**
 * Brings the back button (and a link with the post as its param `returnTo`) to the post a list of posts was left for (#8710): at the same height on
 * the screen as before, and marked for a moment. Held by the post and not by pixels, as posts can
 * have come and gone above it meanwhile.
 *
 * The page has `posts`, `pageSize` and `first` (how many its query reads), each post in an element with `data-post-id`, and calls
 * `recallReturn()` in data(), `returnToPost()` whenever its layout has settled and `endReturn()`
 * when its list starts anew. `listKey()` says which list it is: the position in another one (a
 * filter changed meanwhile) means nothing.
 */
export default {
  data() {
    return {
      // Where to go back to, until the reader goes on from there.
      returnPosition: null,
      // The id of the post to mark.
      returnedTo: null,
    }
  },
  watch: {
    // Another query is another entry of the history, for the same page.
    $route() {
      this.historyEntry = currentEntry()
    },
  },
  mounted() {
    this.historyEntry = currentEntry()
    HANDS_ON.forEach((name) => window.addEventListener(name, this.goOn, { passive: true }))
  },
  beforeDestroy() {
    HANDS_ON.forEach((name) => window.removeEventListener(name, this.goOn))
  },
  beforeRouteLeave(to, from, next) {
    const position = this.positionFor(to)
    // None, too: it takes the place of one kept before.
    rememberPosition(this.historyEntry, position)
    if (position && position.opened) rememberLeft(position)
    next()
  },
  methods: {
    recallReturn(listKey) {
      const { returnTo } = this.$route.params || {}
      const position = recallPosition(this) || (returnTo ? recallLeft(returnTo) : null)
      return position && position.list === listKey ? position : null
    },
    postElements() {
      return [...this.$el.querySelectorAll('[data-post-id]')]
    },
    postElement(id) {
      return this.postElements().find(({ dataset }) => dataset.postId === id)
    },
    // The first post that starts on the screen or below it — or, within the last ones, where none
    // does, the one that starts lowest.
    postAt(scrollY) {
      const elements = this.postElements()
      return (
        elements.find((element) => pageTop(element) >= scrollY) ||
        maxBy(elements, (element) => pageTop(element))
      )
    },
    // The post that is opened, or else the one the screen is at.
    positionFor(to) {
      const scrollY = window.pageYOffset
      const opened = to.name === 'post-id-slug' ? this.postElement(to.params.id) : undefined
      // Left from its very top, the list is to start with what is new.
      if (!opened && !scrollY) return null
      const element = opened || this.postAt(scrollY)
      if (!element) return null
      const { postId } = element.dataset
      const index = this.posts.findIndex(({ id }) => id === postId)
      return {
        list: this.listKey(),
        post: postId,
        opened: Boolean(opened),
        top: pageTop(element) - scrollY,
        scrollY,
        // The pages up to the post and one more, for what is beside and below it, and for posts
        // that are new by then and push it down.
        // Pushed down by more than that, it is not searched for, as it could be gone as well: the
        // list then comes back to the same height, with no post marked.
        first: this.first,
        loaded: (Math.floor(index / this.pageSize) + 2) * this.pageSize,
      }
    },
    returnToPost() {
      const position = this.returnPosition
      if (!position || this.posts.length === 0) return
      const element = this.postElement(position.post)
      const top = element ? pageTop(element) - position.top : position.scrollY
      window.scrollTo(0, top)
      if (element && position.opened) this.returnedTo = position.post
    },
    goOn() {
      this.returnPosition = null
    },
    endReturn() {
      this.returnPosition = null
      this.returnedTo = null
    },
  },
}
