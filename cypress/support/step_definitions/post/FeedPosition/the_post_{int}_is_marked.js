import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

defineStep('the post {int} is marked', (number) => {
  cy.get('.returned-to')
    .should('have.length', 1)
    .and('have.attr', 'data-post-id', `post-${number}`)
})
