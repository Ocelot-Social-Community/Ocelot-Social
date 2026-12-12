import { describe, expect, it } from 'vitest'
import { Comment, Fragment, Text, h } from 'vue'

import { shownNodes } from './slotContent'

describe(shownNodes, () => {
  it('drops what a false v-if and the line breaks around it leave behind', () => {
    expect(shownNodes([h(Comment, 'v-if'), h(Text, '\n  '), h(Comment, 'v-if')])).toStrictEqual([])
  })

  it('keeps elements, components and text that says something', () => {
    const nodes = [h('svg'), h(Fragment, [h('span')]), h(Text, 'Save')]

    expect(shownNodes(nodes)).toStrictEqual(nodes)
  })

  // An empty v-for renders a Fragment without children — a list of nothing shows nothing.
  it('drops a fragment that holds nothing shown', () => {
    expect(
      shownNodes([h(Fragment, []), h(Fragment, [h(Comment, 'v-if'), h(Text, ' ')])]),
    ).toStrictEqual([])
  })

  it('keeps a fragment that holds something shown, nested or not', () => {
    const nested = h(Fragment, [h(Fragment, []), h(Fragment, [h(Text, 'Save')])])

    expect(shownNodes([nested])).toStrictEqual([nested])
  })

  // Blank means nothing but whitespace — not merely padded: a label with spaces around it shows.
  it('keeps text padded with whitespace', () => {
    const padded = h(Text, ' Save ')

    expect(shownNodes([padded])).toStrictEqual([padded])
  })

  it('answers an absent slot with an empty list', () => {
    expect(shownNodes(undefined)).toStrictEqual([])
    expect(shownNodes(null)).toStrictEqual([])
  })
})
