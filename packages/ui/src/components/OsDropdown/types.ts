import type { PopoverPlacement, PopoverStrategy } from '#src/components/OsPopover'

/** Where the dropdown sits relative to its trigger; it flips and shifts at the screen's edges. */
export type DropdownPlacement = PopoverPlacement

/** `absolute` (the default) moves with the page; `fixed` stays where it is on the screen. */
export type DropdownStrategy = PopoverStrategy

/**
 * `click`: whoever uses it opens and closes it through the slot's functions, e.g. on a click.
 * `hover`: the pointer resting on the trigger, or the keyboard's focus on it, opens it too.
 */
export type DropdownTrigger = 'click' | 'hover'

/** Milliseconds before opening and before closing; one number for both, or each on its own. */
export type DropdownDelay = number | { open?: number; close?: number }

/** Listeners that make an element a hover trigger, for `v-on`: a part of the trigger only. */
export interface DropdownHoverListeners {
  mouseenter: () => void
  mouseleave: () => void
  focusin: (event: FocusEvent) => void
  focusout: (event: FocusEvent) => void
}

/** What both slots get. */
export interface DropdownSlotProps {
  /** Opens it, or closes it when open. */
  toggleMenu: () => void
  /** Opens it; after the open delay with `true`. */
  openMenu: (delayed?: boolean) => void
  /** Closes it; after the close delay with `true`. Not while `persistent`. */
  closeMenu: (delayed?: boolean) => void
  /** Whether it is open. */
  isOpen: boolean
  /** For `v-on` on the part of the trigger that is to open it by hover and focus. */
  hoverListeners: DropdownHoverListeners
}
