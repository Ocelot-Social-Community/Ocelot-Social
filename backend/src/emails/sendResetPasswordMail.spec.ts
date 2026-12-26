import { describe, afterEach, beforeEach, it, expect } from 'vitest'

import CONFIG from '@config/index'
import { brandingDefaults, setBranding } from '@src/branding'

CONFIG.SUPPORT_EMAIL = 'devops@ocelot.social'

// Dynamic import: under ESM every static import is evaluated before the module
// body runs, so the assignment above would land after this module had already
// read its config. (Under CommonJS the require ran in statement order.)
const { sendResetPasswordMail } = await import('./sendEmail')

describe('sendResetPasswordMail', () => {
  const data: {
    email: string
    nonce: string
    locale: string
    name: string
  } = {
    email: 'user@example.org',
    nonce: '123456',
    locale: 'en',
    name: 'Jenny Rostock',
  }

  describe('English', () => {
    beforeEach(() => {
      data.locale = 'en'
    })

    it('renders correctly', async () => {
      await expect(sendResetPasswordMail(data)).resolves.toMatchSnapshot()
    })
  })

  describe('German', () => {
    beforeEach(() => {
      data.locale = 'de'
    })

    it('renders correctly', async () => {
      await expect(sendResetPasswordMail(data)).resolves.toMatchSnapshot()
    })
  })

  // A brand that lays its mails out in the dark theme (`theme.emailColorScheme`). The stylesheet of a
  // brand is generated at its archive build, so here the mail shows the layout: the dark meta tags, the
  // wrapper that carries the ground, and the logo of the dark theme.
  describe('dark layout', () => {
    beforeEach(() => {
      data.locale = 'en'
      setBranding({
        ...brandingDefaults,
        theme: { ...brandingDefaults.theme, colorScheme: 'light dark', emailColorScheme: 'dark' },
        logos: {
          ...brandingDefaults.logos,
          dark: {
            ...brandingDefaults.logos.dark,
            welcomePath: '/img/custom/logo-squared-dark.svg',
          },
        },
      })
    })

    afterEach(() => {
      setBranding(undefined)
    })

    it('renders correctly', async () => {
      await expect(sendResetPasswordMail(data)).resolves.toMatchSnapshot()
    })
  })
})
