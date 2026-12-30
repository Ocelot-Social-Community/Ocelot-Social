import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

defineStep('I click on "Report Post" from the content menu of the post', () => {
  cy.contains('.os-card', 'The Truth about the Holocaust')
    .find('[data-test="content-menu-button"]')
    .click()
  
  cy.get('.os-popover__content[data-open] .os-menu-item-link')
    .contains('Report Post')
    .click()
})
