import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

defineStep('the post {int} is where it was in the newsfeed', function (number) {
  cy.get(`[data-post-id="post-${number}"]`).should(([element]) => {
    expect(element.getBoundingClientRect().top).to.be.closeTo(this.topOfPost, 2)
  })
})
