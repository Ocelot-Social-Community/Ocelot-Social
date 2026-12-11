import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

// The cropped file keeps the original's name, so the name alone cannot tell a cropped save from an
// uncropped one; the width of the stored image can. `src` is the stored original, the browser may
// show a resized variant from `srcset`, so the original is loaded on its own. Its pixels are on the
// image server's origin and cannot be read here; the preview step checked them before saving.
defineStep('the post was saved with the teaser image {string}, {int} pixels wide', (name, width) => {
  cy.get('.os-card .title').should('contain', 'new post')
  cy.get('.post-page img')
    .should('have.attr', 'src')
    .and('contain', name)
    .then(
      (src) =>
        new Cypress.Promise((resolve, reject) => {
          const original = new Image()
          original.onload = () => resolve(original.naturalWidth)
          original.onerror = () => reject(new Error(`cannot load ${src}`))
          original.src = src
        }),
    )
    .should('be.closeTo', width, 2)
})
