import { defineStep } from '@badeball/cypress-cucumber-preprocessor'
import { markThePage } from '../../common/branding_switch'

// The call's phase is what utils/reloadGuard.js asks.
defineStep('I am in a video call', () => {
  cy.window().should('have.property', '$nuxt')
  cy.window().then((win) => {
    markThePage(win)
    win.$nuxt.$store.commit('videoCall/SET_PHASE', 'in-call')
  })
})

defineStep('I leave the video call', () => {
  cy.window().then((win) => win.$nuxt.$store.commit('videoCall/CLOSE'))
})
