import { createTooltip } from '@ocelot-social/ui'

// The tooltips of elements the app writes itself, outside a Vue template (into a library's
// markup, say), where `v-os-tooltip` cannot go. One tooltip per element.
const tooltips = new WeakMap()

// Gives the element this tooltip: the one it has takes the new content or options.
export function setElementTooltip(element, value) {
  const tooltip = tooltips.get(element)
  if (tooltip) tooltip.update(value)
  else tooltips.set(element, createTooltip(element, value))
}

// Takes the element's tooltip off, if it has one.
export function removeElementTooltip(element) {
  const tooltip = tooltips.get(element)
  if (!tooltip) return
  tooltip.destroy()
  tooltips.delete(element)
}

// Whether the element has a tooltip from setElementTooltip.
export function hasElementTooltip(element) {
  return tooltips.has(element)
}
