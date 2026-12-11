import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

// The fixture is one light colour, so a black border (#3185) shows up in the pixels along the edges.
defineStep('the teaser image is {int} pixels wide without a black border', (width) => {
  cy.get('.os-card__hero-image > .image').should(($img) => {
    const img = $img[0]
    expect(img.complete, 'image loaded').to.equal(true)
    expect(img.naturalWidth).to.be.closeTo(width, 2)
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const context = canvas.getContext('2d')
    context.drawImage(img, 0, 0)
    const right = canvas.width - 1
    const bottom = canvas.height - 1
    const edges = [
      [0, 0],
      [right, 0],
      [0, bottom],
      [right, bottom],
      [right, Math.floor(bottom / 2)],
    ]
    edges.forEach(([x, y]) => {
      const [red, green, blue] = context.getImageData(x, y, 1, 1).data
      expect(red + green + blue, `brightness at ${x},${y}`).to.be.greaterThan(300)
    })
  })
})
