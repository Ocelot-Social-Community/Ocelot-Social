import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

// A freshly cropped image is shown from its data URL, which names the format it was saved in.
defineStep('the teaser image is a {word} {int} pixels wide', (format, width) => {
  cy.get('.os-card__hero-image > .image').should(($img) => {
    const img = $img[0]
    expect(img.getAttribute('src')).to.match(new RegExp(`^data:image/${format.toLowerCase()}[;,]`))
    expect(img.complete, 'image loaded').to.equal(true)
    expect(img.naturalWidth).to.be.closeTo(width, 2)
  })
})
