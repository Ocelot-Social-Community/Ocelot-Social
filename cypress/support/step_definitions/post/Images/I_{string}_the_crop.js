import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

defineStep('I {string} the crop', (action) => {
  cy.get(`[data-test="crop-${action}-button"]`).click()
  cy.get('.cropper-container').should('not.exist')
  cy.get('[data-test="crop-button"]').should('be.visible')
})
