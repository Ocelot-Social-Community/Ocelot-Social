import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

defineStep('I scroll to the end of the results', () => {
  cy.scrollTo('bottom')
})
