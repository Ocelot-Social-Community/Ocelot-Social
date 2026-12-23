// Which logo a place shows in a theme. The plain `logos.<path>` fields are the logo of both themes;
// `logos.light` and `logos.dark` replace them, place by place, for their theme.

import type { BrandingConfig, CustomButton, ThemeLogos } from './schema.js'

/** The themes a logo can be of. */
export type LogoTheme = 'light' | 'dark'

/** The logo path of every place, for one theme. */
export type ResolvedLogos = {
  [K in keyof ThemeLogos]: string
}

/**
 * The logos of one theme: a place takes `logos.<theme>.<path>`, else the plain `logos.<path>`.
 *
 * The tablet header logo is the exception, as it is today: without a logo of its own it shows the header
 * logo, so it takes (in this order) the theme's tablet logo, the plain tablet logo, and then the
 * header logo OF THE THEME. A brand that gives the dark theme a header logo only therefore gets it on
 * the tablet too, unless the brand set a tablet logo of its own for both themes.
 */
export function resolveLogos(logos: BrandingConfig['logos'], theme: LogoTheme): ResolvedLogos {
  const own = logos[theme]
  const headerPath = own.headerPath ?? logos.headerPath
  return {
    headerPath,
    headerTabletPath: own.headerTabletPath ?? logos.headerTabletPath ?? headerPath,
    headerMobilePath: own.headerMobilePath ?? logos.headerMobilePath,
    signupPath: own.signupPath ?? logos.signupPath,
    welcomePath: own.welcomePath ?? logos.welcomePath,
    logoutPath: own.logoutPath ?? logos.logoutPath,
    passwordResetPath: own.passwordResetPath ?? logos.passwordResetPath,
  }
}

/**
 * The icon of the header's custom button in one theme: `customButton.<theme>.iconPath`, else the plain
 * `customButton.iconPath`. Without either there is no icon (`undefined`).
 */
export function resolveCustomButtonIcon(
  customButton: CustomButton,
  theme: LogoTheme,
): string | undefined {
  return customButton[theme]?.iconPath ?? customButton.iconPath
}
