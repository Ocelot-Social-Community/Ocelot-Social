import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

// #11411: on a phone the cropper was taller than the image it lay on, and the card cut it off.
// The cropper, the image in it and the crop box lie within the card and fit on the screen.
defineStep('the whole crop area can be seen', () => {
  cy.get('.cropper-container').scrollIntoView()
  cy.window().should((win) => {
    const rect = (selector) => win.document.querySelector(selector).getBoundingClientRect()
    const within = (inner, outer, what) => {
      expect(inner.top, `${what}: top`).to.be.at.least(outer.top - 1)
      expect(inner.bottom, `${what}: bottom`).to.be.at.most(outer.bottom + 1)
      expect(inner.left, `${what}: left`).to.be.at.least(outer.left - 1)
      expect(inner.right, `${what}: right`).to.be.at.most(outer.right + 1)
    }
    const hero = rect('.os-card__hero-image')
    const cropper = rect('.cropper-container')
    within(cropper, hero, 'the cropper in the card')
    within(rect('.cropper-canvas'), cropper, 'the image in the cropper')
    within(rect('.cropper-crop-box'), cropper, 'the crop box in the cropper')
    expect(cropper.height, 'the cropper on the screen').to.be.at.most(win.innerHeight)
    expect(cropper.width, 'the cropper across the screen').to.be.at.most(win.innerWidth)
  })
})
