// Framework ("vanilla") branding defaults — Schicht A. Every instance runs out of the box on
// these; a brand overrides a sparse subset. Values previously lived in the per-domain constants
// files of backend and webapp (which had already drifted apart — the point of one shared source).

import type { BrandingConfig, ThemeLogos } from './schema.js'

// One object per theme, not a shared one: the defaults are merged into and must not alias.
const themeLogosNone = (): ThemeLogos => ({
  headerPath: null,
  headerTabletPath: null,
  headerMobilePath: null,
  signupPath: null,
  welcomePath: null,
  logoutPath: null,
  passwordResetPath: null,
})

export const brandingDefaults: BrandingConfig = {
  about: {
    description: 'The default ocelot.social branding.',
    license: {
      logosReusable: false,
      colorsReusable: false,
      note: '',
    },
  },
  theme: {
    // The framework's own --color-primary. A brand overrides it by declaring the property in one of
    // its stylesheets; the build reads it back out into this field (see loadThemeFromStylesheets).
    // Vanilla declares its palette in the webapp's own stylesheets; a brand that overrides nothing
    // adds nothing here (consumers fall back to FRAMEWORK_TOKENS).
    tokens: {},
    darkTokens: {},
    // A brand has the one look it always had; vanilla offers both (index.ts → vanilla).
    colorScheme: 'light',
    // Not chosen: the mails follow the brand's themes, light where there is one (emailColorSchemeOf).
    emailColorScheme: null,
  },
  group: {
    nameLengthMin: 3,
    nameLengthMax: 50,
    descriptionMinLength: 3,
    descriptionExcerptLength: 250,
    descriptionCollapsedLines: 8,
  },
  user: {
    nameLengthMin: 3,
    nameLengthMax: 50,
    slugLengthMin: 3,
    slugLengthMax: 50,
  },
  post: {
    titleLengthMin: 3,
    titleLengthMax: 100,
  },
  registration: {
    nonceLength: 5,
    inviteCodeLength: 6,
    layout: 'no-header',
  },
  login: {
    layout: 'no-header',
  },
  comment: {
    minLength: 1,
    maxUntruncatedLength: 1200,
    truncateToLength: 180,
  },
  dateTime: {
    relativeDateTime: true,
    dateStyle: 'medium',
    timeStyle: null,
  },
  metadata: {
    applicationName: 'ocelot.social',
    applicationShortName: 'ocelot.social',
    applicationDescription: 'ocelot.social Community Network',
    organizationName: 'ocelot.social Community',
    organizationJurisdiction: 'City of Angels',
    ogImage: '/img/custom/logo-squared.png',
    ogImageAlt: 'ocelot.social Logo',
    ogImageWidth: '1200',
    ogImageHeight: '1140',
    ogImageType: 'image/png',
  },
  logos: {
    headerPath: '/img/custom/logo-horizontal.svg',
    headerTabletPath: null, // → falls back to headerPath
    headerMobilePath: '/img/custom/logo-horizontal.svg',
    headerWidth: '130px',
    headerTabletWidth: null, // → falls back to headerWidth
    headerMobileWidth: '100px',
    headerClick: {
      externalLink: null,
      internalPath: { to: { name: 'index' }, scrollTo: '.main-navigation' },
    },
    signupPath: '/img/custom/logo-squared.svg',
    welcomePath: '/img/custom/logo-squared.svg',
    logoutPath: '/img/custom/logo-squared.svg',
    passwordResetPath: '/img/custom/logo-squared.svg',
    // A theme's own logos: none, every place shows the plain field above.
    light: themeLogosNone(),
    dark: themeLogosNone(),
  },
  headerMenu: {
    customButton: {},
    menu: [],
  },
  donation: {
    progressBarColorType: 'gradient',
  },
  map: {
    // "outdoors" in both themes: it draws the most detail (the night styles are quiet, in the dark theme
    // the details of a zoomed-in map were hard to see).
    defaultStyle: { light: 'outdoors', dark: 'outdoors' },
  },
  badges: {
    trophyBadgesSelectedMax: 9,
  },
  category: {
    min: 1,
    max: 3,
  },
  links: {
    landingPage: '/login',
    // Only externalLink differs from the InternalPages base for vanilla ocelot; the internal
    // pages (terms/conduct/privacy/faq) keep their framework defaults (empty override).
    pages: {
      organization: { externalLink: { url: 'https://ocelot.social', target: '_blank' } },
      donate: { externalLink: { url: 'https://ocelot.social/en/donate/', target: '_blank' } },
      imprint: { externalLink: { url: 'https://ocelot.social/en/imprint/', target: '_blank' } },
      termsAndConditions: {},
      codeOfConduct: {},
      dataPrivacy: {},
      faq: {},
      support: { externalLink: { url: 'https://ocelot.social', target: '_blank' } },
    },
    footerOrder: [
      'organization',
      'termsAndConditions',
      'codeOfConduct',
      'dataPrivacy',
      'faq',
      'donate',
      'support',
      'imprint',
    ],
  },
  termsAndConditions: {
    version: '0.0.4',
  },
  // No locale overrides by default; a brand adds only the strings it changes.
  locales: {},
  // No extra assets by default; a brand references its served content here.
  assets: {
    css: [],
    // Authoring only — the build folds it into `css` (see schema.ts).
    tokens: null,
    html: {},
    favicon: null,
    icon: null,
    // Derived by the build from `icon`'s own header — never authored (see schema.ts).
    iconSizes: null,
  },
}
