import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

defineStep('I select {string} in the language menu', language => {
    // The header hides on the way down a page, and typing or clicking scrolls it.
    cy.scrollTo('top', { ensureScrollable: false })
    cy.get('.locale-menu:visible')
      .first()
      .click()
    cy.contains('.locale-menu-popover .os-menu-item-link', language)
      .click()
})
