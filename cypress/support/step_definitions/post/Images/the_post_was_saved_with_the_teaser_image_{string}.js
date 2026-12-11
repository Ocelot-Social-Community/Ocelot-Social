import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

defineStep('the post was saved with the teaser image {string}', (name) => {
  cy.get('.os-card .title').should('contain', 'new post')
  cy.get('.post-page img').should('have.attr', 'src').and('contain', name)
})
