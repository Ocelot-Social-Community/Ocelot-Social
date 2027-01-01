import type { BadgeVariant } from '#src/components/OsBadge'
import type { Component } from 'vue-demi'

/** One tab of an OsTabs. */
export interface TabsOption {
  /** What `update:modelValue` reports, and what `modelValue` names. */
  value: string
  /** The title on the tab. */
  label: string
  /**
   * The longer name, where the title is short (`Call chat` for `Call`): read out first in the
   * description. The tab's accessible name stays what it shows, its title and count. Not with a
   * `tooltip`, which is the description then: put the longer name in it.
   */
  ariaLabel?: string
  /** A symbol before the title; `sm` only. */
  icon?: Component
  /** A number on the tab: large above the title (`lg`), round beside it (`sm`, only above 0). */
  count?: number
  /** The colour of the round count (`sm`): `danger` for what is unread (default), `default` for a calm one. */
  countVariant?: Extract<BadgeVariant, 'danger' | 'default'>
  /**
   * Shown as the tab's tooltip, and read out as its description (`aria-describedby`), in place of
   * `ariaLabel` and `description`: all that is to be heard goes in it.
   */
  tooltip?: string
  /** Read out after the tab's name (`aria-description`, after `ariaLabel`), e.g. what it is for or why it is disabled. Not with a `tooltip`. */
  description?: string
  /** Not openable: greyed, but still reached by the arrow keys, so its description is heard. */
  disabled?: boolean
  /** Further attributes for the tab's button, e.g. a test id. A `class` joins the tab's own, as a hook (for tests or an app's stylesheet), not for the tab's size or spacing: the compact tabs measure their room without it. */
  attrs?: Record<string, string>
}

/** The large tabs of a page (a number above the title) or the compact ones of a narrow row. */
export type TabsSize = 'sm' | 'lg'
