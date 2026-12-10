import { Mention as TipTapMention } from 'tiptap-extensions'
import nodeToText from '../commands/nodeToText'

export default class Mention extends TipTapMention {
  get name() {
    return 'mention'
  }

  keys({ type }) {
    return {
      Backspace: (state, dispatch) => nodeToText(state, dispatch, type, this.options.matcher.char),
    }
  }

  get schema() {
    return {
      ...super.schema,
      toDOM: (node) => {
        return [
          'a',
          {
            class: this.options.mentionClass,
            href: `/profile/${node.attrs.id}`,
            'data-mention-id': node.attrs.id,
            target: '_blank',
          },
          `${this.options.matcher.char}${node.attrs.label}`,
        ]
      },
      parseDOM: [
        // simply don't parse mentions from html
        // just treat them as normal links
      ],
    }
  }
}
