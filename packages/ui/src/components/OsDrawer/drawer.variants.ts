import { cva } from 'class-variance-authority'

import type { VariantProps } from 'class-variance-authority'

/**
 * Drawer panel variants using CVA (Class Variance Authority)
 *
 * A full-height panel at a screen edge. Closed, it waits outside the viewport and invisible —
 * out of reach of the focus and of assistive technology — so it can slide in and out.
 */
export const drawerPanelVariants = cva(
  [
    'os-drawer',
    'fixed inset-y-0 z-[var(--z-index-modal)]',
    'flex flex-col w-80 max-w-[85vw]',
    // The surface colour from the theme tokens, white where an app ships none (as OsModal, OsCard)
    'bg-[var(--background-color-base,white)] shadow-xl overflow-y-auto outline-none',
    'motion-reduce:transition-none',
  ],
  {
    variants: {
      side: {
        left: ['left-0', '-translate-x-full'],
        right: ['right-0', 'translate-x-full'],
      },
    },
    defaultVariants: {
      side: 'right',
    },
  },
)

export type DrawerVariants = VariantProps<typeof drawerPanelVariants>

/** The screen edge the drawer opens at: left | right */
export type DrawerSide = NonNullable<DrawerVariants['side']>
