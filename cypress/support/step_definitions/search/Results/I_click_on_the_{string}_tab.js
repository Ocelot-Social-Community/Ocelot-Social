import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

defineStep('I click on the {string} tab', (type) => {
  cy.get(`[data-test="${type}-tab"]`).should('not.have.attr', 'aria-disabled', 'true')
  cy.get(`[data-test="${type}-tab"]`).click()
  cy.get(`[data-test="${type}-tab"]`).should('have.attr', 'aria-selected', 'true')
})
