import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

defineStep('I click on the logo', () => {
  // Scrolled down, the header is hidden until the pointer comes near the top of the window.
  cy.document().trigger('mousemove', { clientX: 600, clientY: 10 })
  cy.get('#navbar').should('not.have.class', 'hide-navbar')
  cy.get('.logo-wrapper a').click({ scrollBehavior: false })
  cy.location('pathname').should('equal', '/')
})
