import { cva } from 'class-variance-authority'

import type { VariantProps } from 'class-variance-authority'

/**
 * Empty state variants using CVA (Class Variance Authority)
 */
export const emptyStateVariants = cva('flex flex-col items-center justify-center text-center', {
  variants: {
    /** The space above and below it */
    size: {
      sm: 'py-4',
      md: 'py-8',
      lg: 'py-12',
      xl: 'py-16',
    },
    appearance: {
      ghost: '',
      outline:
        'px-6 border border-dashed border-[var(--border-color-base,currentColor)] bg-[var(--background-color-softer,transparent)]',
    },
  },
  defaultVariants: {
    size: 'lg',
    appearance: 'ghost',
  },
})

export type EmptyStateVariants = VariantProps<typeof emptyStateVariants>

/** Empty-state-specific size subset: sm | md | lg | xl */
export type EmptyStateSize = NonNullable<EmptyStateVariants['size']>

/** Empty-state-specific appearance subset: ghost | outline */
export type EmptyStateAppearance = NonNullable<EmptyStateVariants['appearance']>
