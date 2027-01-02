import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

defineStep('I open the post {int} from the newsfeed', (number) => {
  const post = `[data-post-id="post-${number}"]`
  cy.get(post).then(([element]) => {
    cy.wrap(element.getBoundingClientRect().top).as('topOfPost')
  })
  // Without Cypress scrolling to it first, which would be another place to come back to.
  cy.get(`${post} h2`).click({ scrollBehavior: false })
  cy.location('pathname').should('contain', `/post/post-${number}/`)
  cy.get('.post-detail-layout__sidebar').should('be.visible')
})
