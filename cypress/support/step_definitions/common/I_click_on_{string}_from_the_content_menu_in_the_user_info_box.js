import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

defineStep('I click on {string} from the content menu in the user info box',
  button => {
    cy.get('.user-content-menu [data-test="content-menu-button"]').click()
    cy.get('.os-popover__content[data-open] .os-menu-item-link')
      .contains(button)
      .click({
        force: true
      })
    }
)
