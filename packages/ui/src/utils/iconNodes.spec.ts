import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { createCommentVNode, h, nextTick, ref } from 'vue'

import { IconCheck } from '#src/components/OsIcon'
import OsIcon from '#src/components/OsIcon/OsIcon.vue'
import { takeVueWarnings } from '#src/test/vueWarnings'

import { iconNodes, useRequiredIcon } from './iconNodes'

describe(iconNodes, () => {
  it('takes the slot before the prop', () => {
    const node = h('i')

    expect(iconNodes(() => [node], IconCheck)).toStrictEqual([node])
  })

  it('leaves it to the prop when the slot shows nothing, as with a false v-if', () => {
    const [node] = iconNodes(() => [createCommentVNode('v-if')], IconCheck)

    expect(node.type).toBe(OsIcon)
    expect(node.props).toStrictEqual({ icon: IconCheck })
  })

  it('is empty without either', () => {
    expect(iconNodes(undefined, undefined)).toStrictEqual([])
  })
})

describe(useRequiredIcon, () => {
  it('warns once without an icon', async () => {
    const text = ref('a')
    mount({
      setup() {
        const requiredIcon = useRequiredIcon('OsExample')
        return () => h('div', [text.value, ...requiredIcon(undefined, undefined)])
      },
    })
    text.value = 'b'
    await nextTick()

    expect(takeVueWarnings()).toStrictEqual(['OsExample: needs the slot `icon` or the prop `icon`'])
  })

  it('does not warn with one', () => {
    mount({
      setup() {
        const requiredIcon = useRequiredIcon('OsExample')
        return () => h('div', requiredIcon(undefined, IconCheck))
      },
    })

    expect(takeVueWarnings()).toStrictEqual([])
  })
})
