import { defineStep } from '@badeball/cypress-cucumber-preprocessor'
import { expectNoBlackBorder, loadReadableImage } from '../../../imagePixels'

// The cropped file keeps the original's name, so the name alone cannot tell a cropped save from an
// uncropped one; the stored image can. `src` is the stored original, the browser may show a
// resized variant from `srcset`, so the original is checked on its own.
defineStep(
  'the post was saved with the teaser image {string}, {int} pixels wide without a black border',
  (name, width) => {
    cy.get('.os-card .title').should('contain', 'new post')
    cy.get('.post-page img')
      .should('have.attr', 'src')
      .and('contain', name)
      .then((src) => loadReadableImage(src))
      .then((img) => {
        expect(img.naturalWidth).to.be.closeTo(width, 2)
        expectNoBlackBorder(img)
      })
  },
)
