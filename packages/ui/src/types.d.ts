/**
 * Shared vocabulary types for component props.
 *
 * These types define a common naming convention across components.
 * Components pick the subset that makes sense for them:
 * - OsIcon/OsSpinner: all 6 sizes (inline elements, em-based)
 * - OsButton: sm–xl (interactive element, pixel-based touch targets)
 */

/**
 * Size vocabulary shared across components.
 * Each component supports the subset that makes sense for its context.
 */
export type Size = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl'

/**
 * Corners: `pill` round, `square` slightly rounded. A name and no radius scale, so a component can
 * bind its radius to its text and keep wrapping text on the background.
 */
export type Shape = 'pill' | 'square'

/**
 * Box shadow scale
 * Maps to Tailwind's shadow-* utilities
 */
export type Shadow = 'none' | 'sm' | 'md' | 'lg' | 'xl' | '2xl'

/**
 * Semantic color variants. `default` is the neutral look without a meaning of its own.
 */
export type Variant =
  | 'default'
  | 'primary'
  | 'secondary'
  | 'danger'
  | 'warning'
  | 'success'
  | 'info'

/**
 * Fill styles: solid background, border only, text only
 */
export type Appearance = 'filled' | 'outline' | 'ghost'
