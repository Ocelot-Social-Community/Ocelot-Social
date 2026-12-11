import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

// cropperjs listens for pointerdown on the crop box and for pointermove/pointerup on the document,
// and reads pageX/pageY, so the drag is dispatched as plain events carrying those.
defineStep('I drag the crop box beyond the right edge of the image', () => {
  cy.get('.cropper-face').then(($face) => {
    const box = $face[0].getBoundingClientRect()
    const pointer = { button: 0, buttons: 1, pointerId: 1, isPrimary: true }
    const start = { pageX: box.left + box.width / 2, pageY: box.top + box.height / 2 }
    const end = { pageX: start.pageX + 2 * box.width, pageY: start.pageY }
    cy.wrap($face).trigger('pointerdown', { ...pointer, ...start, force: true })
    cy.document().trigger('pointermove', { ...pointer, ...end })
    cy.document().trigger('pointerup', { ...pointer, ...end })
  })
})
