import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

// The message field of a chat that may not be written in stays where it is, shut, and a greyed
// line in its place says why.
defineStep('I see the message input shut in the chat', () => {
  cy.get('vue-advanced-chat', { timeout: 15000 })
    .shadow()
    .find('#roomTextarea')
    .should('be.disabled')
    .and('not.be.visible')
  cy.get('vue-advanced-chat')
    .shadow()
    .find('.chat-read-only')
    .should('be.visible')
    .and('not.be.empty')
})
