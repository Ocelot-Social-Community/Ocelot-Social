import { createTooltip } from './tooltip'

import type { Tooltip } from './tooltip'
import type { TooltipValue } from './types'

const tooltips = new WeakMap<HTMLElement, Tooltip>()

interface Binding {
  value: TooltipValue
}

function attach(el: HTMLElement, binding: Binding): void {
  tooltips.set(el, createTooltip(el, binding.value))
}

function update(el: HTMLElement, binding: Binding): void {
  tooltips.get(el)?.update(binding.value)
}

function detach(el: HTMLElement): void {
  tooltips.get(el)?.destroy()
  tooltips.delete(el)
}

/**
 * `v-os-tooltip`: a tooltip on any element.
 *
 * ```html
 * <button v-os-tooltip="'Delete'">…</button>
 * <button v-os-tooltip="{ content: label, placement: 'bottom-start' }">…</button>
 * ```
 *
 * The value is the text alone or `TooltipOptions`. The hooks of both Vue versions are listed
 * side by side: each version calls its own and ignores the others.
 *
 * Vue 3 also follows a change inside an options object (`options.show = true` on a `reactive()`
 * one). Vue 2 does not: there, pass a new object instead of changing the one given.
 *
 * A `disabled` button takes no focus, and browsers differ on whether it gets mouse events: a
 * tooltip on it (to say why it is disabled, say) reaches neither keyboard users nor every
 * pointer. Put the tooltip on a wrapper around it instead that the keyboard can
 * reach (`tabindex="0"`: a plain `<span>` takes no focus either), or use `aria-disabled` in
 * place of `disabled`, so that the button stays focusable.
 */
export const vOsTooltip = {
  // Vue 3: a change inside the options object counts as a change of the value. Vue 2 ignores it.
  deep: true,
  // Vue 3
  mounted: attach,
  updated: update,
  unmounted: detach,
  // Vue 2
  inserted: attach,
  componentUpdated: update,
  unbind: detach,
}
