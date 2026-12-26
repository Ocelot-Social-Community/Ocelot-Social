// The brand-dependent locals of a mail, asserted on the RENDERED html rather than on the params
// object — that is the only place where "the mail carries the brand's logo" is actually true or false.
//
// The motivating failure: a production mail from a branded network showed
// `src="https://<brand>/img/custom/logo-squared.svg"`, the framework default, while the footer
// carried the brand's organisation name. Both values are read from the same composed config, so that
// combination can only arise when the two are read at DIFFERENT times — which is what a module-scope
// read of `branding` does. Snapshot tests cannot catch it: they run unbranded, where the default IS
// the expected value.
import { describe, afterEach, beforeEach, it, expect } from 'vitest'

import CONFIG from '@config/index'
import { setBranding, brandingDefaults } from '@src/branding'

import { sendResetPasswordMail, defaultParams } from './sendEmail'

const BRAND = {
  ...brandingDefaults,
  metadata: { ...brandingDefaults.metadata, organizationName: 'Acme Network' },
  logos: { ...brandingDefaults.logos, welcomePath: '/branding/acme/assets/logo-squared.svg' },
}

const data = {
  email: 'user@example.org',
  nonce: '123456',
  locale: 'en',
  name: 'Jenny Rostock',
}

const render = async (): Promise<string> => {
  const message = await sendResetPasswordMail(data)
  if (!message) {
    throw new Error('the mail was not rendered')
  }
  return message.html
}

describe('branding in rendered mails', () => {
  // setBranding writes a process-global shared by every test in this file's worker, so a brand left
  // behind would leak into whatever runs next.
  afterEach(() => {
    setBranding(undefined)
  })

  describe('with a brand injected', () => {
    beforeEach(() => {
      setBranding(BRAND)
    })

    // The bug as reported: the logo stayed on the framework default while the rest of the mail was
    // branded. `/img/custom/…` is served by the webapp for vanilla only — on a branded network it is
    // the ocelot logo sitting under the brand's own domain.
    it('renders the brand logo, not the framework default', async () => {
      const html = await render()

      expect(html).toContain(
        `src="${new URL('/branding/acme/assets/logo-squared.svg', CONFIG.CLIENT_URI).toString()}"`,
      )
      expect(html).not.toContain('/img/custom/logo-squared.svg')
    })

    it('renders the brand organisation name', async () => {
      expect(await render()).toContain('Acme Network')
    })
  })

  // A light mail (the default) takes the light logo, whatever logos the brand has for the dark theme.
  describe('with logos for the themes', () => {
    const themed = (logos: Partial<typeof BRAND.logos>): typeof BRAND => ({
      ...BRAND,
      logos: { ...BRAND.logos, ...logos },
    })
    const src = (path: string): string => `src="${new URL(path, CONFIG.CLIENT_URI).toString()}"`

    it('renders the light logo of the welcome place, not the dark one', async () => {
      setBranding(
        themed({
          light: { ...BRAND.logos.light, welcomePath: '/branding/acme/assets/mail.svg' },
          dark: { ...BRAND.logos.dark, welcomePath: '/branding/acme/assets/dark.svg' },
        }),
      )

      const html = await render()

      expect(html).toContain(src('/branding/acme/assets/mail.svg'))
      expect(html).not.toContain('/branding/acme/assets/dark.svg')
      expect(html).not.toContain('/branding/acme/assets/logo-squared.svg')
    })

    it('renders the plain welcome logo when only the dark theme has one of its own', async () => {
      setBranding(
        themed({ dark: { ...BRAND.logos.dark, welcomePath: '/branding/acme/assets/dark.svg' } }),
      )

      const html = await render()

      expect(html).toContain(src('/branding/acme/assets/logo-squared.svg'))
      expect(html).not.toContain('/branding/acme/assets/dark.svg')
    })
  })

  // `theme.emailColorScheme`: the brand chooses the theme its mails are laid out in.
  describe('with a dark layout', () => {
    const dark: typeof BRAND = {
      ...BRAND,
      theme: { ...BRAND.theme, colorScheme: 'light dark', emailColorScheme: 'dark' },
      logos: {
        ...BRAND.logos,
        light: { ...BRAND.logos.light, welcomePath: '/branding/acme/assets/mail.svg' },
        dark: { ...BRAND.logos.dark, welcomePath: '/branding/acme/assets/dark.svg' },
      },
    }
    const src = (path: string): string => `src="${new URL(path, CONFIG.CLIENT_URI).toString()}"`

    it('renders the logo of the dark theme', async () => {
      setBranding(dark)

      const html = await render()

      expect(html).toContain(src('/branding/acme/assets/dark.svg'))
      expect(html).not.toContain('/branding/acme/assets/mail.svg')
    })

    it('renders the plain welcome logo when the dark theme has none of its own', async () => {
      setBranding({
        ...dark,
        logos: { ...dark.logos, dark: { ...dark.logos.dark, welcomePath: null } },
      })

      expect(await render()).toContain(src('/branding/acme/assets/logo-squared.svg'))
    })

    // Many clients ignore the background of body, so a dark mail stands in a table that carries it.
    it('wraps the mail in the ground and says that it is dark', async () => {
      setBranding(dark)

      const html = await render()

      expect(html).toContain('class="mail-ground"')
      expect(html).toContain('name="color-scheme" content="dark"')
      expect(html).toContain('name="supported-color-schemes" content="dark"')
    })

    it('renders none of it for a light mail', async () => {
      setBranding(BRAND)

      const html = await render()

      expect(html).not.toContain('mail-ground')
      expect(html).not.toContain('color-scheme')
    })
  })

  // A brand injected AFTER this module was imported must still reach the mail. Reading `branding`
  // into a plain property at module scope passes every other test in this folder and fails this one.
  it('picks up a brand set after import rather than freezing the value', async () => {
    expect(await render()).toContain('/img/custom/logo-squared.svg') // vanilla first

    setBranding(BRAND)

    expect(await render()).toContain('/branding/acme/assets/logo-squared.svg')
  })

  it('falls back to the framework defaults when no brand is set', async () => {
    const html = await render()

    expect(html).toContain('/img/custom/logo-squared.svg')
    expect(html).toContain(brandingDefaults.metadata.organizationName)
  })

  // The support variants are switched by MUTATING defaultParams (see supportLine.spec.ts), so the
  // getters must not have turned it into something frozen or regenerated per read.
  it('keeps SUPPORT_EMAIL writable and deletable for the support-line variants', () => {
    const original = defaultParams.SUPPORT_EMAIL

    defaultParams.SUPPORT_EMAIL = 'support@example.org'

    expect(defaultParams.SUPPORT_EMAIL).toBe('support@example.org')

    delete defaultParams.SUPPORT_EMAIL

    expect(defaultParams.SUPPORT_EMAIL).toBeUndefined()

    defaultParams.SUPPORT_EMAIL = original
  })
})
