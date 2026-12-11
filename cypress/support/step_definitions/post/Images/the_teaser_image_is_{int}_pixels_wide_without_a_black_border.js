import { defineStep } from '@badeball/cypress-cucumber-preprocessor'
import { expectNoBlackBorder } from '../../../imagePixels'

defineStep('the teaser image is {int} pixels wide without a black border', (width) => {
  cy.get('.os-card__hero-image > .image').should(($img) => {
    const img = $img[0]
    expect(img.complete, 'image loaded').to.equal(true)
    expect(img.naturalWidth).to.be.closeTo(width, 2)
    expectNoBlackBorder(img)
  })
})
