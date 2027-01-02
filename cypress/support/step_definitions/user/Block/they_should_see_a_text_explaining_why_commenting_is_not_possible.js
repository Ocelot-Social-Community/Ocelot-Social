import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

defineStep('they should see a text explaining why commenting is not possible', () => {
  cy.get('.os-empty-state').should('contain', 'You cannot comment on this post at this time.')
})
