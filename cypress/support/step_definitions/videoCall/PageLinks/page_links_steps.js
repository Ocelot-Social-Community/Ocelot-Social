import { defineStep } from '@badeball/cypress-cucumber-preprocessor'
// The running call on a stand-in for LiveKit, and joining it: the steps of MuteAll.feature.
import '../MuteAll/mute_all_steps'

const call = () => cy.get('.video-call', { timeout: 15000 })

defineStep('I park the video call', () => {
  cy.get('[data-test="video-call-minimize"]').click()
  call().should('have.class', 'video-call--minimized')
})

// The parked window shows its bars while the pointer is on it.
defineStep('I bring the video call up again', () => {
  call().trigger('mouseenter')
  cy.get('[data-test="video-call-minimize"]').click()
  call().should('have.class', 'video-call--maximized')
})

defineStep('I click the logo in the header', () => {
  cy.get('.desktop-menu .logo-wrapper a').click()
})

defineStep('the video call is parked', () => {
  call().should('have.class', 'video-call--minimized')
})
