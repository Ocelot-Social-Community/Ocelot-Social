import { h, isVue2, warn } from 'vue-demi'

import OsIcon from '#src/components/OsIcon/OsIcon.vue'

import { shownNodes } from './slotContent'

import type { Component, VNode } from 'vue-demi'

/**
 * The icon of a component, from its slot, or from its prop as the shorthand. A slot that shows
 * nothing (a false `v-if`) leaves it to the prop; without either there are no nodes.
 */
export function iconNodes(slot: (() => VNode[]) | undefined, icon: Component | undefined): VNode[] {
  const slotNodes = shownNodes(slot?.())
  if (slotNodes.length > 0) {
    return slotNodes
  }
  return icon
    ? [h(OsIcon, /* v8 ignore next -- Vue 2 */ isVue2 ? { props: { icon } } : { icon })]
    : []
}

/**
 * `iconNodes()` for a component that is nothing without its icon: warns, once, when it gets none.
 * Call it in `setup()`, the result in the render function.
 */
export function useRequiredIcon(
  component: string,
): (slot: (() => VNode[]) | undefined, icon: Component | undefined) => VNode[] {
  let warned = false
  return (slot, icon) => {
    const nodes = iconNodes(slot, icon)
    if (nodes.length === 0 && !warned) {
      warned = true
      warn(`${component}: needs the slot \`icon\` or the prop \`icon\``)
    }
    return nodes
  }
}
