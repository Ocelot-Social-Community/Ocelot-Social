import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

defineStep('the newsfeed is at its start', () => {
  cy.get('[data-post-id="post-1"]').should('be.visible')
  cy.window().its('pageYOffset').should('equal', 0)
  cy.get('.returned-to').should('not.exist')
})
