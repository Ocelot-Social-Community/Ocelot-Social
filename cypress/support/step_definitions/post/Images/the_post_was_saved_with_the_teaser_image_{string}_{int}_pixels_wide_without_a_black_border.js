import { defineStep } from '@badeball/cypress-cucumber-preprocessor'
import { expectNoBlackBorder, loadReadableImage } from '../../../imagePixels'

// The cropped file keeps the original's name, so the name alone cannot tell a cropped save from an
// uncropped one; the stored image can. Its `src` points into the object store, a host only the
// containers resolve, so the image server's largest variant from `srcset` is checked instead:
// `fit-in` never enlarges, so a teaser narrower than 1024 pixels keeps its stored width.
defineStep(
  'the post was saved with the teaser image {string}, {int} pixels wide without a black border',
  (name, width) => {
    cy.get('.os-card .title').should('contain', 'new post')
    cy.get('.post-page img').should('have.attr', 'src').and('contain', name)
    cy.get('.post-page img')
      .should('have.attr', 'srcset')
      .then((srcset) => {
        const [largest] = srcset
          .split(',')
          .map((candidate) => candidate.trim().split(/\s+/))
          .find(([, descriptor]) => descriptor === '1024w')
        return loadReadableImage(largest)
      })
      .then(($img) => {
        const [img] = $img
        expect(img.naturalWidth).to.be.closeTo(width, 2)
        expectNoBlackBorder(img)
      })
  },
)
