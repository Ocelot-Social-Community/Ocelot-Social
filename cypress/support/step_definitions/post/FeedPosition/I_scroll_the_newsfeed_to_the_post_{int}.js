import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

// Each time the end of the newsfeed is in sight, it loads the next page.
defineStep('I scroll the newsfeed to the post {int}', (number) => {
  const pageSize = 12
  for (let shown = pageSize; shown < number; shown += pageSize) {
    cy.get('[data-post-id]').should('have.length.at.least', shown)
    cy.scrollTo('bottom')
  }
  cy.get(`[data-post-id="post-${number}"]`).scrollIntoView({ offset: { top: -200, left: 0 } })
})
