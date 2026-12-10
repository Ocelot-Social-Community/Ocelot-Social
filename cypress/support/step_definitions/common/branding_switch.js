import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

// A branding switch by an admin reaches every open client as a policyChanged broadcast, and each
// reloads to apply it — unless something a reload would lose holds it back (utils/reloadGuard.js):
// a running video call (videoCall/BrandingSwitch.feature), unsaved changes
// (post/BrandingSwitch.feature).

// Set (or reset) the per-slot branding composition through the admin API.
const setComposition = (composition) =>
  cy.authenticateAs({ email: 'admin@example.org', password: '1234' }).then((client) =>
    client
      .request(
        `mutation ($composition: String!) {
          setBrandingComposition(composition: $composition)
        }`,
        { composition },
      )
      .then((data) => {
        expect(data.setBrandingComposition, 'setBrandingComposition').to.equal(composition)
      }),
  )

defineStep('the branding composition is {string}', setComposition)
defineStep('an admin sets the branding composition to {string}', setComposition)

// A marker on the window tells whether the page was reloaded since it was set: a reload replaces
// the window object and the marker with it. Set by the step that starts what holds a reload back.
export const markThePage = (win) => {
  win.__notReloadedSince = Date.now()
}

defineStep('the page has not been reloaded', () => {
  cy.window().its('__notReloadedSince').should('be.a', 'number')
  cy.window().its('$nuxt.$store.getters').its('reload/pending').should('equal', true)
})

// Not window.__NUXT__.brandingComposition: the server stamps that only when it has branding
// archives to compose from, and the e2e image has none — it stays undefined after any reload. The
// policy the reloaded page loaded is what it applies the branding from.
defineStep('the page is reloaded with the branding composition {string}', (composition) => {
  cy.window().should((win) => {
    expect(win.__notReloadedSince, 'marker of the page before the reload').to.equal(undefined)
    expect(
      win.$nuxt && win.$nuxt.$store.getters['policy/snapshot'].brandingComposition,
      'composition the reloaded page knows',
    ).to.equal(composition)
  })
})
