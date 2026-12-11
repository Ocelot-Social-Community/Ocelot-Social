import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

defineStep('I cannot crop the teaser image', () => {
  cy.get('[data-test="image-actions"]').should('be.visible')
  cy.get('[data-test="crop-button"]').should('not.exist')
})
