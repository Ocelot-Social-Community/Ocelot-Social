import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

defineStep('I go back in the browser', () => {
  cy.go('back')
  cy.location('pathname').should('equal', '/')
})
