import { defineStep } from '@badeball/cypress-cucumber-preprocessor'
import { actAs } from '../../../actAs'

defineStep('{string} renames the group {string} to {string} elsewhere', (slug, id, name) => {
  actAs(
    slug,
    `mutation ($id: ID!, $name: String) {
      UpdateGroup(id: $id, name: $name) { id name }
    }`,
    { id, name },
  )
})

defineStep('the group is called {string}', (name) => {
  cy.get('.group-layout__sidebar').contains(name).should('be.visible')
})
