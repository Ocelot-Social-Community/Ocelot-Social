import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

defineStep('I start cropping the teaser image', () => {
  // the image actions sit beside the form, not on the image
  cy.get('.contribution-form__image-actions [data-test="crop-button"]').click()
  cy.get('.cropper-crop-box').should('be.visible')
  cy.get('[data-test="crop-confirm-button"]').should('be.visible')
})
