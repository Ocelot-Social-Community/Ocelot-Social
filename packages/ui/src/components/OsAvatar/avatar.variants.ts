import { cva } from 'class-variance-authority'

import type { VariantProps } from 'class-variance-authority'

/**
 * Avatar variants using CVA (Class Variance Authority)
 *
 * The text size belongs to the avatar's size: it sets the initials and, through its `em` height,
 * the icon.
 */
export const avatarVariants = cva(
  'relative flex items-center justify-center shrink-0 overflow-hidden rounded-full text-[var(--color-primary-contrast)]',
  {
    variants: {
      size: {
        sm: ['size-9 text-base/none'],
        md: ['size-12 text-base/none'],
        lg: ['size-17 text-2xl/none'],
        xl: ['size-30 text-3xl/none'],
      },
      /** Whether the picture shows. Until then the ground is dark, so the initials are legible. */
      loaded: {
        // A picture with a white edge would get a dark rim on the dark ground
        true: 'bg-[var(--background-color-base,white)]',
        false: 'bg-[var(--color-primary-dark,var(--color-primary-active))]',
      },
    },
    defaultVariants: {
      size: 'md',
      loaded: false,
    },
  },
)

export type AvatarVariants = VariantProps<typeof avatarVariants>

/** Avatar-specific size subset: sm | md | lg | xl */
export type AvatarSize = NonNullable<AvatarVariants['size']>

/** The avatar's width for the `sizes` of its picture, at the browser's default font size. */
export const AVATAR_IMAGE_SIZES: Record<AvatarSize, string> = {
  sm: '36px',
  md: '48px',
  lg: '68px',
  xl: '120px',
}
