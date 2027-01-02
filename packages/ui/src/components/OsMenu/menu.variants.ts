import { cva } from 'class-variance-authority'

import type { VariantProps } from 'class-variance-authority'

export const menuItemVariants = cva(
  // Base classes for menu item link
  ['os-menu-item-link', 'block no-underline', 'transition-colors duration-80 ease-out'],
  {
    variants: {
      level: {
        0: '',
        1: 'text-sm',
        2: 'text-sm',
      },
    },
    defaultVariants: {
      level: 0,
    },
  },
)

export type MenuItemVariants = VariantProps<typeof menuItemVariants>

/**
 * The colour of an item by what it does, as OsButton's `variant`: `warning` for what touches others
 * and can be undone, `danger` for what ends something. Text and icon take it, and keep it on hover,
 * where the line at the left edge comes in the same colour: a darker shade would lose contrast on a
 * dark background. The link's colours are custom properties (see `src/styles/index.css`), so these only set them and
 * never compete with the menu's own rules.
 */
export const MENU_ITEM_VARIANT_CLASSES = {
  default: '',
  warning:
    '[--os-menu-item-color:var(--color-warning)] [--os-menu-item-hover-color:var(--color-warning)]',
  danger:
    '[--os-menu-item-color:var(--color-danger)] [--os-menu-item-hover-color:var(--color-danger)]',
} as const

export type MenuItemVariant = keyof typeof MENU_ITEM_VARIANT_CLASSES

/** The classes of a variant, none for one it does not know. */
export function menuItemVariantClass(variant: unknown): string {
  switch (variant) {
    case 'warning':
      return MENU_ITEM_VARIANT_CLASSES.warning
    case 'danger':
      return MENU_ITEM_VARIANT_CLASSES.danger
    default:
      return MENU_ITEM_VARIANT_CLASSES.default
  }
}
