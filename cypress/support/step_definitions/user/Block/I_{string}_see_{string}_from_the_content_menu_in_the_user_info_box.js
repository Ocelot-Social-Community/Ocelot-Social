import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

defineStep('I {string} see {string} from the content menu in the user info box', (condition, link) => {
  cy.get('.user-content-menu [data-test="content-menu-button"]').click()
  cy.get('.os-popover__content[data-open] .os-menu-item-link')
    .should(condition === 'should' ? 'contain' : 'not.contain', link)
  // Close the menu again, so it does not cover what the next step clicks.
  cy.get('.user-content-menu [data-test="content-menu-button"]').click()
  cy.get('.os-popover__content[data-open] .os-menu-item-link').should('not.exist')
})
