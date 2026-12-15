import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

// #3185: outside the image the crop is transparent and turns black in the JPEG
defineStep('the crop box stays on the image', () => {
  cy.get('.cropper-canvas').then(($canvas) => {
    const image = $canvas[0].getBoundingClientRect()
    cy.get('.cropper-crop-box').should(($box) => {
      const box = $box[0].getBoundingClientRect()
      // dragged up to the edge of the image, not beyond it
      expect(box.right).to.be.closeTo(image.right, 1)
      expect(box.left).to.be.at.least(image.left - 1)
    })
  })
})
