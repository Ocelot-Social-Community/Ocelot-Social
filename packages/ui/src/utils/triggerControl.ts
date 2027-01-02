// What the keyboard reaches in a trigger: the control that opens the popover. Not one left out
// of the order of Tab or hidden from screen readers, e.g. a picture next to a name that leads to
// the same place: the name is the control.
const REACHED = ':not([tabindex="-1"]):not([aria-hidden="true"])'
const CONTROL = ['button', 'a[href]', '[role="button"]', '[tabindex]']
  .map((selector) => selector + REACHED)
  .join(', ')

/** The first control within the trigger of a popover the keyboard reaches. */
export const triggerControl = (trigger: HTMLElement | null): HTMLElement | null =>
  trigger?.querySelector<HTMLElement>(CONTROL) ?? null
