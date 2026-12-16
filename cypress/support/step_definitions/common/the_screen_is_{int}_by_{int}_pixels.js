import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

// A phone's screen, or any other: width and height.
defineStep('the screen is {int} by {int} pixels', (width, height) => {
  cy.viewport(width, height)
})
