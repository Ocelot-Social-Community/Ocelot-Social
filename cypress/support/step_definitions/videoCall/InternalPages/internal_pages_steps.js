import { defineStep } from '@badeball/cypress-cucumber-preprocessor'
// The call window is opened as in the pre-join feature, with its steps.
import '../PreJoin/the_video_call_button_is_visible'
import '../PreJoin/pre_join_dialog_steps'

const CALL_ROOT = '.video-call-root'

// Marks the call window, then navigates in the app, as a footer link does. Taken off the page and
// built anew, the window would come back without the mark.
defineStep('I open the internal page {string}', (path) => {
  cy.get(CALL_ROOT).then(($root) => {
    $root[0].__beforeTheInternalPage = true
  })
  cy.window().then((win) => win.$nuxt.$router.push(path))
})

defineStep('the video call window is still the one from before', () => {
  cy.get(CALL_ROOT).should(($root) => {
    expect($root[0].__beforeTheInternalPage, 'mark set before the navigation').to.equal(true)
  })
  cy.get('.prejoin').should('be.visible')
})
