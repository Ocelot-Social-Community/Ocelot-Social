import { defineStep } from '@badeball/cypress-cucumber-preprocessor'
import { actAs } from '../../../actAs'

// --- changes made elsewhere: the real API, as another user ---

defineStep('{string} joins the group {string} elsewhere', (slug, groupId) => {
  actAs(
    slug,
    `mutation ($groupId: ID!, $userId: ID!) {
      JoinGroup(groupId: $groupId, userId: $userId) { user { id } }
    }`,
    { groupId, userId: slug },
  )
})

defineStep('{string} leaves the group {string} elsewhere', (slug, groupId) => {
  actAs(
    slug,
    `mutation ($groupId: ID!, $userId: ID!) {
      LeaveGroup(groupId: $groupId, userId: $userId) { user { id } }
    }`,
    { groupId, userId: slug },
  )
})

defineStep(
  '{string} makes {string} {string} of the group {string} elsewhere',
  (actor, slug, roleName, groupId) => {
    actAs(
      actor,
      `mutation ($groupId: ID!, $userId: ID!, $roleName: String!) {
        setGroupMemberRole(groupId: $groupId, userId: $userId, roleName: $roleName) {
          membership { role }
        }
      }`,
      { groupId, userId: slug, roleName },
    )
  },
)

// --- what the page that stayed open shows ---

defineStep('the member list shows {string} among {string}', (slug, section) => {
  cy.get(`[data-test="group-member-section-${section}"] [data-test="group-member-${slug}"]`).should(
    'exist',
  )
})

defineStep('the member list does not show {string}', (slug) => {
  // The list is there, only without them — not a list still loading.
  cy.get('[data-test^="group-member-section-"]').should('exist')
  cy.get(`[data-test="group-member-${slug}"]`).should('not.exist')
})

defineStep('the member management does not list {string}', (slug) => {
  cy.contains('tr', '@owner').should('exist')
  cy.contains('tr', `@${slug}`).should('not.exist')
})

defineStep('the role picker of {string} shows {string}', (slug, roleName) => {
  cy.contains('tr', `@${slug}`).find('[data-test="group-member-role"]').should('have.value', roleName)
})
