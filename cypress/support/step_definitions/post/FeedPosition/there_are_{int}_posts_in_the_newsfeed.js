import { defineStep } from '@badeball/cypress-cucumber-preprocessor'
import '../../../factories'

// Post 1 is the newest: the number of a post is its position in the newsfeed.
defineStep('there are {int} posts in the newsfeed', (count) => {
  for (let number = count; number >= 1; number--) {
    const createdAt = new Date(Date.now() - number * 60 * 1000).toISOString()
    cy.factory().build(
      'post',
      { id: `post-${number}`, title: `Post number ${number}`, createdAt, sortDate: createdAt },
      { authorId: 'narrator', image: null },
    )
  }
})
