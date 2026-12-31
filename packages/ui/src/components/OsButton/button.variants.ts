import { cva } from 'class-variance-authority'

import type { VariantProps } from 'class-variance-authority'

/**
 * Button variants using CVA (Class Variance Authority)
 *
 * This pattern allows:
 * - Type-safe variant props
 * - Composable class combinations
 * - Easy customization via class prop
 */
export const buttonVariants = cva(
  // Base classes (always applied) - matching ds-button styles
  [
    'inline-flex items-center justify-center align-middle [white-space-collapse:collapse]',
    'relative appearance-none',
    'font-semibold tracking-wider', // 0.8px at 16px font-size
    'rounded-sm',
    'transition-colors duration-80 ease-out',
    'cursor-pointer select-none',
    'border border-solid border-transparent', // consistent border across all appearances
    'focus-visible:outline-1', // outline width, style set per variant
    'disabled:pointer-events-none disabled:cursor-default',
  ],
  {
    variants: {
      variant: {
        // Color variants - actual styling comes from compound variants with appearance
        default: ['focus-visible:outline-dashed focus-visible:outline-current'],
        primary: ['focus-visible:outline-dashed focus-visible:outline-[var(--color-primary)]'],
        secondary: ['focus-visible:outline-dashed focus-visible:outline-[var(--color-secondary)]'],
        danger: ['focus-visible:outline-dashed focus-visible:outline-[var(--color-danger)]'],
        warning: ['focus-visible:outline-dashed focus-visible:outline-[var(--color-warning)]'],
        success: ['focus-visible:outline-dashed focus-visible:outline-[var(--color-success)]'],
        info: ['focus-visible:outline-dashed focus-visible:outline-[var(--color-info)]'],
      },
      appearance: {
        filled: [
          'inset-ring inset-ring-black/5',
          // Disabled: gray background with white text, as the webapp's retired
          // buttonStates SCSS mixin rendered it
          // Keep the inset ring, transparent, to prevent layout shift
          'disabled:bg-[var(--color-disabled)] disabled:text-[var(--color-disabled-contrast)]',
          'disabled:border-[var(--color-disabled)] disabled:inset-ring-transparent',
          // Override hover/active when disabled (hover persists until mouse leaves)
          'disabled:hover:bg-[var(--color-disabled)] disabled:hover:text-[var(--color-disabled-contrast)]',
          'disabled:hover:border-[var(--color-disabled)]',
          'disabled:active:bg-[var(--color-disabled)] disabled:active:text-[var(--color-disabled-contrast)]',
          'disabled:active:border-[var(--color-disabled)]',
        ],
        outline: [
          'bg-transparent shadow-none',
          // Disabled: light gray border and gray text
          'disabled:border-[var(--color-disabled)] disabled:text-[var(--color-disabled)]',
          // Override hover/active when disabled
          'disabled:hover:bg-transparent disabled:hover:text-[var(--color-disabled)]',
          'disabled:hover:border-[var(--color-disabled)]',
          'disabled:active:bg-transparent disabled:active:text-[var(--color-disabled)]',
          'disabled:active:border-[var(--color-disabled)]',
        ],
        ghost: [
          'bg-transparent shadow-none',
          // Disabled: gray text
          'disabled:text-[var(--color-disabled)]',
          // Override hover/active when disabled
          'disabled:hover:bg-transparent disabled:hover:text-[var(--color-disabled)]',
          'disabled:active:bg-transparent disabled:active:text-[var(--color-disabled)]',
        ],
      },
      // The height is a minimum, so a label that wraps grows the button instead of running out of it.
      // `h-fit`, not `auto`: a flex row would stretch the button to its tallest neighbour.
      size: {
        sm: 'h-6.5 min-w-6.5 px-2 py-0 text-xs overflow-hidden whitespace-nowrap align-middle',
        md: 'h-fit min-h-9 min-w-9 px-4 py-1 text-base/tight text-center align-middle',
        lg: 'h-fit min-h-12 min-w-12 px-6 py-1.5 text-lg/tight text-center',
        xl: 'h-fit min-h-14 min-w-14 px-8 py-2 text-xl/tight text-center',
      },
      fullWidth: {
        true: 'w-full',
        false: '',
      },
    },
    compoundVariants: [
      // Filled variants (default appearance)
      {
        variant: 'default',
        appearance: 'filled',
        class: [
          'bg-[var(--color-default)] text-[var(--color-default-contrast)] border-[var(--color-default)]',
          'hover:bg-[var(--color-default-hover)] hover:border-[var(--color-default-hover)]',
          'active:bg-[var(--color-default-active)] active:border-[var(--color-default-active)] active:text-[var(--color-default-contrast-inverse)]',
        ],
      },
      {
        variant: 'primary',
        appearance: 'filled',
        class: [
          'bg-[var(--color-primary-fill,var(--color-primary))] text-[var(--color-primary-contrast)] border-[var(--color-primary-fill,var(--color-primary))]',
          'hover:bg-[var(--color-primary-hover)] hover:border-[var(--color-primary-hover)] hover:text-[var(--color-primary-contrast)]',
          'active:bg-[var(--color-primary-active)] active:border-[var(--color-primary-active)] active:text-[var(--color-primary-contrast)]',
        ],
      },
      {
        variant: 'secondary',
        appearance: 'filled',
        class: [
          'bg-[var(--color-secondary-fill,var(--color-secondary))] text-[var(--color-secondary-contrast)] border-[var(--color-secondary-fill,var(--color-secondary))]',
          'hover:bg-[var(--color-secondary-hover)] hover:border-[var(--color-secondary-hover)] hover:text-[var(--color-secondary-contrast)]',
          'active:bg-[var(--color-secondary-active)] active:border-[var(--color-secondary-active)] active:text-[var(--color-secondary-contrast)]',
        ],
      },
      {
        variant: 'danger',
        appearance: 'filled',
        class: [
          'bg-[var(--color-danger-fill,var(--color-danger))] text-[var(--color-danger-contrast)] border-[var(--color-danger-fill,var(--color-danger))]',
          'hover:bg-[var(--color-danger-hover)] hover:border-[var(--color-danger-hover)] hover:text-[var(--color-danger-contrast)]',
          'active:bg-[var(--color-danger-active)] active:border-[var(--color-danger-active)] active:text-[var(--color-danger-contrast)]',
        ],
      },
      {
        variant: 'warning',
        appearance: 'filled',
        class: [
          'bg-[var(--color-warning-fill,var(--color-warning))] text-[var(--color-warning-contrast)] border-[var(--color-warning-fill,var(--color-warning))]',
          'hover:bg-[var(--color-warning-hover)] hover:border-[var(--color-warning-hover)] hover:text-[var(--color-warning-contrast)]',
          'active:bg-[var(--color-warning-active)] active:border-[var(--color-warning-active)] active:text-[var(--color-warning-contrast)]',
        ],
      },
      {
        variant: 'success',
        appearance: 'filled',
        class: [
          'bg-[var(--color-success-fill,var(--color-success))] text-[var(--color-success-contrast)] border-[var(--color-success-fill,var(--color-success))]',
          'hover:bg-[var(--color-success-hover)] hover:border-[var(--color-success-hover)] hover:text-[var(--color-success-contrast)]',
          'active:bg-[var(--color-success-active)] active:border-[var(--color-success-active)] active:text-[var(--color-success-contrast)]',
        ],
      },
      {
        variant: 'info',
        appearance: 'filled',
        class: [
          'bg-[var(--color-info-fill,var(--color-info))] text-[var(--color-info-contrast)] border-[var(--color-info-fill,var(--color-info))]',
          'hover:bg-[var(--color-info-hover)] hover:border-[var(--color-info-hover)] hover:text-[var(--color-info-contrast)]',
          'active:bg-[var(--color-info-active)] active:border-[var(--color-info-active)] active:text-[var(--color-info-contrast)]',
        ],
      },
      // Outline variants
      {
        variant: 'default',
        appearance: 'outline',
        class: [
          'border-[var(--color-default-contrast)] text-[var(--color-default-contrast)]',
          'hover:bg-[var(--color-default-hover)]',
          'active:bg-[var(--color-default-active)] active:text-[var(--color-default-contrast-inverse)]',
        ],
      },
      {
        variant: 'primary',
        appearance: 'outline',
        class: [
          'border-[var(--color-primary)] text-[var(--color-primary)]',
          'hover:bg-[var(--color-primary-fill,var(--color-primary))] hover:text-[var(--color-primary-contrast)]',
          'active:bg-[var(--color-primary-active)] active:border-[var(--color-primary-active)] active:text-[var(--color-primary-contrast)]',
        ],
      },
      {
        variant: 'secondary',
        appearance: 'outline',
        class: [
          'border-[var(--color-secondary)] text-[var(--color-secondary)]',
          'hover:bg-[var(--color-secondary-fill,var(--color-secondary))] hover:text-[var(--color-secondary-contrast)]',
          'active:bg-[var(--color-secondary-active)] active:border-[var(--color-secondary-active)] active:text-[var(--color-secondary-contrast)]',
        ],
      },
      {
        variant: 'danger',
        appearance: 'outline',
        class: [
          'border-[var(--color-danger)] text-[var(--color-danger)]',
          'hover:bg-[var(--color-danger-fill,var(--color-danger))] hover:text-[var(--color-danger-contrast)]',
          'active:bg-[var(--color-danger-active)] active:border-[var(--color-danger-active)] active:text-[var(--color-danger-contrast)]',
        ],
      },
      {
        variant: 'warning',
        appearance: 'outline',
        class: [
          'border-[var(--color-warning)] text-[var(--color-warning)]',
          'hover:bg-[var(--color-warning-fill,var(--color-warning))] hover:text-[var(--color-warning-contrast)]',
          'active:bg-[var(--color-warning-active)] active:border-[var(--color-warning-active)] active:text-[var(--color-warning-contrast)]',
        ],
      },
      {
        variant: 'success',
        appearance: 'outline',
        class: [
          'border-[var(--color-success)] text-[var(--color-success)]',
          'hover:bg-[var(--color-success-fill,var(--color-success))] hover:text-[var(--color-success-contrast)]',
          'active:bg-[var(--color-success-active)] active:border-[var(--color-success-active)] active:text-[var(--color-success-contrast)]',
        ],
      },
      {
        variant: 'info',
        appearance: 'outline',
        class: [
          'border-[var(--color-info)] text-[var(--color-info)]',
          'hover:bg-[var(--color-info-fill,var(--color-info))] hover:text-[var(--color-info-contrast)]',
          'active:bg-[var(--color-info-active)] active:border-[var(--color-info-active)] active:text-[var(--color-info-contrast)]',
        ],
      },
      // Ghost variants - transparent background, colored text, hover fills, active darkens
      {
        variant: 'default',
        appearance: 'ghost',
        class: [
          'text-[var(--color-default-contrast)]',
          'hover:bg-[var(--color-default-hover)]',
          'active:bg-[var(--color-default-active)] active:text-[var(--color-default-contrast-inverse)]',
        ],
      },
      {
        variant: 'primary',
        appearance: 'ghost',
        class: [
          'text-[var(--color-primary)]',
          'hover:bg-[var(--color-primary-fill,var(--color-primary))] hover:text-[var(--color-primary-contrast)]',
          'active:bg-[var(--color-primary-active)] active:text-[var(--color-primary-contrast)]',
        ],
      },
      {
        variant: 'secondary',
        appearance: 'ghost',
        class: [
          'text-[var(--color-secondary)]',
          'hover:bg-[var(--color-secondary-fill,var(--color-secondary))] hover:text-[var(--color-secondary-contrast)]',
          'active:bg-[var(--color-secondary-active)] active:text-[var(--color-secondary-contrast)]',
        ],
      },
      {
        variant: 'danger',
        appearance: 'ghost',
        class: [
          'text-[var(--color-danger)]',
          'hover:bg-[var(--color-danger-fill,var(--color-danger))] hover:text-[var(--color-danger-contrast)]',
          'active:bg-[var(--color-danger-active)] active:text-[var(--color-danger-contrast)]',
        ],
      },
      {
        variant: 'warning',
        appearance: 'ghost',
        class: [
          'text-[var(--color-warning)]',
          'hover:bg-[var(--color-warning-fill,var(--color-warning))] hover:text-[var(--color-warning-contrast)]',
          'active:bg-[var(--color-warning-active)] active:text-[var(--color-warning-contrast)]',
        ],
      },
      {
        variant: 'success',
        appearance: 'ghost',
        class: [
          'text-[var(--color-success)]',
          'hover:bg-[var(--color-success-fill,var(--color-success))] hover:text-[var(--color-success-contrast)]',
          'active:bg-[var(--color-success-active)] active:text-[var(--color-success-contrast)]',
        ],
      },
      {
        variant: 'info',
        appearance: 'ghost',
        class: [
          'text-[var(--color-info)]',
          'hover:bg-[var(--color-info-fill,var(--color-info))] hover:text-[var(--color-info-contrast)]',
          'active:bg-[var(--color-info-active)] active:text-[var(--color-info-contrast)]',
        ],
      },
    ],
    defaultVariants: {
      variant: 'default',
      appearance: 'filled',
      size: 'md',
      fullWidth: false,
    },
  },
)

const DISABLED_LINK_BASE = 'pointer-events-none cursor-default'

/** The look of `disabled:` above for a link, which has no `:disabled` state. */
export const DISABLED_LINK_CLASSES: Record<ButtonAppearance, string> = {
  filled: `${DISABLED_LINK_BASE} bg-[var(--color-disabled)] text-[var(--color-disabled-contrast)] border-[var(--color-disabled)] inset-ring-transparent`,
  outline: `${DISABLED_LINK_BASE} border-[var(--color-disabled)] text-[var(--color-disabled)]`,
  ghost: `${DISABLED_LINK_BASE} text-[var(--color-disabled)]`,
}

export type ButtonVariants = VariantProps<typeof buttonVariants>

/** Button-specific size subset: sm | md | lg | xl */
export type ButtonSize = NonNullable<ButtonVariants['size']>

/** Button appearance: filled | outline | ghost */
export type ButtonAppearance = NonNullable<ButtonVariants['appearance']>
