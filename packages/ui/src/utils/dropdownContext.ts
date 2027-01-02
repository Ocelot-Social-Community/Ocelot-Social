import type { InjectionKey } from 'vue-demi'

/** What an OsDropdown tells the components in it, e.g. an OsMenu, which then works as its menu. */
export interface DropdownContext {
  /** The element around the dropdown's content, once it is mounted. */
  content: () => HTMLElement | null
  /** The control in the trigger, e.g. the button the menu belongs to. */
  control: () => HTMLElement | null
  /** Whether the focus moves into it as it opens: not when resting the pointer opens it. */
  takesFocus: () => boolean
  /** Closes it, and gives the focus back to the control if it was in the content. */
  closeAndReturnFocus: () => void
}

export const DROPDOWN_CONTEXT: InjectionKey<DropdownContext> = Symbol('os-dropdown')
