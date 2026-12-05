import { defineStep } from '@badeball/cypress-cucumber-preprocessor'
// "I am in a video call": the call's phase in the store, as in the branding-switch feature.
import '../BrandingSwitch/branding_switch_steps'

// Puts a link on the page as a brand's header menu has it with target "_self", marks the window
// (a navigation would replace it) and clicks the link. window.open is stubbed: a real new tab is
// out of Cypress' reach.
defineStep('I click a link to {string} that opens in this tab', (href) => {
  cy.window().then((win) => {
    cy.stub(win, 'open').as('open')
    win.__beforeTheLink = true
    const link = win.document.createElement('a')
    link.setAttribute('href', href)
    link.setAttribute('target', '_self')
    link.setAttribute('data-test', 'external-link')
    link.textContent = 'Another site'
    win.document.body.prepend(link)
  })
  cy.get('[data-test="external-link"]').click()
})

defineStep('{string} opens in a new tab', (href) => {
  cy.get('@open').should('have.been.calledOnceWith', href, '_blank', 'noopener,noreferrer')
})

defineStep('the page has not been left', () => {
  cy.location('origin').should('equal', Cypress.config('baseUrl').replace(/\/$/, ''))
  cy.window().its('__beforeTheLink').should('equal', true)
})
