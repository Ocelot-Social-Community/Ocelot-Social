import { Extension, Plugin } from 'tiptap'
import { Slice } from 'prosemirror-model'

// How many levels a slice may be open at one end: through blocks only. A hashtag is no block, but
// it has content, so ProseMirror's "as open as possible" for pasted HTML without its own marker
// reached into the first hashtag at the start; the hashtag then dissolved into its text.
const blockDepth = (fragment, side) => {
  let depth = 0
  let node = fragment[side]
  while (node && !node.isLeaf && !node.isInline) {
    depth += 1
    node = node.content[side]
  }
  return depth
}

export default class EventHandler extends Extension {
  get name() {
    return 'event_handler'
  }

  get plugins() {
    return [
      new Plugin({
        props: {
          transformPastedText(text) {
            /* remove hashtag from d.tube url
             * hashtags in url general are not a problem because the following link work like expected:
             * http://www.nsosp.org/de/Quanten-Fluss-Theorie/index.php#OM:FrQFT:Home:Inhalt
             */
            if (text.search(/d.tube/) > 0) {
              text = text.replace(/\/#!\//gim, '/')
            }
            return text.trim()
          },
          transformPastedHTML(html) {
            html = html
              // A mention that is pasted is no mention: the node is not read from HTML (see
              // Mention.js), and a link that only looks like one would tell nobody. It becomes
              // its text, "@name", which the editor frames as unfinished until the user picks
              // the person from the list. Only then the person is notified, once per post.
              // What the post view puts on the clipboard has lost its data-mention-id (the view
              // reads the HTML with the editor's schema and a mention is a plain link there), so
              // a link to a profile whose text starts with "@" is one as well.
              .replace(/<a\b([^>]*)>(\s*@[^<]*)<\/a>/gim, (match, attributes, text) =>
                /data-mention-id|href=(["'])[^"']*\/profile\//i.test(attributes) ? text : match,
              )
              // Safari leaves out the space between two hashtags at some places of the HTML it
              // puts on the clipboard (the plain text has it), so two hashtag links that touch
              // get their space back
              .replace(
                /(<a\b[^>]*data-hashtag-id[^>]*>[^<]*<\/a>)(?=<a\b[^>]*data-hashtag-id)/gim,
                '$1 ',
              )
              // remove all tags with "space only"
              .replace(/<[a-z-]+>[\s]+<\/[a-z-]+>/gim, '')
              // remove all iframes
              .replace(/(<iframe(?!.*?src=(['"]).*?\2)[^>]*)(>)[^>]*\/*>/gim, '')
              .replace(/[\n]{3,}/gim, '\n\n')
              .replace(/(\r\n|\n\r|\r|\n)/g, '<br>$1')

              // replace all p tags with line breaks (and spaces) only by single linebreaks
              // limit linebreaks to max 2 (equivalent to html "br" linebreak)
              .replace(/(<br ?\/?>\s*){2,}/gim, '<br>')
              // remove additional linebreaks after p tags
              .replace(/<\/(p|div|th|tr)>\s*(<br ?\/?>\s*)+\s*<(p|div|th|tr)>/gim, '</p><p>')
              // remove additional linebreaks inside p tags
              .replace(/<[a-z-]+>(<[a-z-]+>)*\s*(<br ?\/?>\s*)+\s*(<\/[a-z-]+>)*<\/[a-z-]+>/gim, '')
              // remove additional linebreaks when first child inside p tags
              .replace(/<p>(\s*<br ?\/?>\s*)+/gim, '<p>')
              // remove additional linebreaks when last child inside p tags
              .replace(/(\s*<br ?\/?>\s*)+<\/p>/gim, '</p>')
            return html
          },
          transformPasted(slice) {
            const openStart = Math.min(slice.openStart, blockDepth(slice.content, 'firstChild'))
            const openEnd = Math.min(slice.openEnd, blockDepth(slice.content, 'lastChild'))
            if (openStart === slice.openStart && openEnd === slice.openEnd) return slice
            return new Slice(slice.content, openStart, openEnd)
          },
          // transformPasted(slice) {
          //   // console.log('#### transformPasted', slice.content)
          //   let content = []
          //   let size = 0
          //   slice.content.forEach((node, offset, index) => {
          //     // console.log(node)
          //     // console.log('isBlock', node.type.isBlock)
          //     // console.log('childCount', node.content.childCount)
          //     // console.log('index', index)
          //     if (node.content.childCount) {
          //       content.push(node.content)
          //       size += node.content.size
          //     }
          //   })
          //   console.log(content)
          //   console.log(slice.content)
          //   let fragment = Fragment.fromArray(content)
          //   fragment.size = size
          //   console.log('#fragment', fragment, slice.content)
          //   console.log('----')
          //   console.log('#1', slice)
          //   // const newSlice = new Slice(fragment, slice.openStart, slice.openEnd)
          //   slice.fragment = fragment
          //   // slice.content.content = fragment.content
          //   // slice.content.size = fragment.size
          //   console.log('#2', slice)
          //   // console.log(newSlice)
          //   console.log('----')
          //   return slice
          //   // return newSlice
          // }
        },
      }),
    ]
  }
}
