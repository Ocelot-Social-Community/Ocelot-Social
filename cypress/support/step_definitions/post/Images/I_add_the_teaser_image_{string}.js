import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

defineStep('I add the teaser image {string}', (fileName) => {
  const mimeTypes = { png: 'image/png', gif: 'image/gif', jpg: 'image/jpeg' }
  const mimeType = mimeTypes[fileName.split('.').pop()]
  cy.get('#postdropzone').selectFile(
    { contents: `cypress/fixtures/${fileName}`, fileName, mimeType },
    { action: 'drag-drop', force: true },
  )
  cy.get('.os-card__hero-image > .image').should('have.attr', 'src')
  cy.get('[data-test="image-actions"]').should('be.visible')
})
