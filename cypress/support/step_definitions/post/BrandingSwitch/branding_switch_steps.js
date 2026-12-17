import { defineStep } from '@badeball/cypress-cucumber-preprocessor'
import { markThePage } from '../../common/branding_switch'

// Typed is unsaved: the form's own blocker (mixins/blockReloadWhileUnsaved.js) holds a reload back.
// Recorded as `lastPost`, as "I choose {string} as the title" does, for the content step.
defineStep('I start writing a post titled {string}', (title) => {
  cy.window().should('have.property', '$nuxt')
  cy.task('pushValue', { name: 'lastPost', value: { title } })
  cy.get('input[name="title"]').type(title)
  cy.window().then(markThePage)
})

// Through the router, as a click on any link in the app would: that is what asks first
// (confirmLeaveIfUnsavedChanges), unlike a full page load.
defineStep('I go to the start page within the app', () => {
  cy.window().then((win) => {
    win.$nuxt.$router.push('/')
  })
})
