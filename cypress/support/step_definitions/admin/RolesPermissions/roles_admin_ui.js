import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

defineStep('I select the role {string}', (roleName) => {
  cy.get(`[data-test="role-tab-${roleName}"]`).click()
})

// `assertion` is a Cypress chainer string, e.g. "be.checked" / "not.be.checked".
defineStep(
  'the permission {string} for role {string} should {string}',
  (permission, roleName, assertion) => {
    cy.get(`[data-test="role-${roleName}-perm-${permission}"]`).should(assertion)
  },
)

defineStep('I disable the permission {string} for role {string}', (permission, roleName) => {
  cy.get(`[data-test="role-${roleName}-perm-${permission}"]`).uncheck()
})

defineStep('I enable the permission {string} for role {string}', (permission, roleName) => {
  cy.get(`[data-test="role-${roleName}-perm-${permission}"]`).check()
})

defineStep('I save the role {string}', (roleName) => {
  cy.get(`[data-test="role-${roleName}-save"]`).click()
})

// --- role creation / deletion lifecycle ---

defineStep('I start creating a role named {string}', (name) => {
  cy.get('[data-test="role-add"]').click()
  cy.get('[data-test="new-role-name"]').type(name)
})

defineStep('I confirm creating the role', () => {
  cy.get('[data-test="new-role-create"]').click()
})

defineStep('I start renaming the role to {string}', (newName) => {
  cy.get('[data-test="role-rename"]').click()
  // The input is prefilled with the current name — clear it before typing the new one.
  cy.get('[data-test="rename-role-name"]').clear().type(newName)
})

defineStep('I confirm the rename', () => {
  cy.get('[data-test="rename-role-confirm"]').click()
})

defineStep('I delete the role {string}', (roleName) => {
  cy.get(`[data-test="role-${roleName}-delete"]`).click()
})

defineStep('the save button for role {string} is disabled', (roleName) => {
  cy.get(`[data-test="role-${roleName}-save"]`).should('be.disabled')
})

defineStep('the delete button for role {string} is disabled', (roleName) => {
  cy.get(`[data-test="role-${roleName}-delete"]`).should('be.disabled')
})

defineStep('I do not see the element with test id {string}', (testId) => {
  cy.get(`[data-test="${testId}"]`).should('not.exist')
})

// --- unsaved changes on a role no longer shown (#11140) ---

defineStep('the tab of the role {string} says it has unsaved changes', (roleName) => {
  cy.get(`[data-test="role-tab-drafted-${roleName}"]`)
    .should('be.visible')
    .and('have.attr', 'aria-label')
})

defineStep('the tab of the role {string} does not say it has unsaved changes', (roleName) => {
  cy.get(`[data-test="role-tab-${roleName}"]`).should('exist')
  cy.get(`[data-test="role-tab-drafted-${roleName}"]`).should('not.exist')
})

defineStep('I follow the admin menu link to {string}', (path) => {
  cy.get(`a[href="${path}"]`).first().click()
})

defineStep('the leave dialog names the role {string}', (label) => {
  cy.get('[data-test="confirm-modal"]').find('.os-modal').should('be.visible')
  cy.get('[data-test="confirm-modal"]').find('b').should('have.text', label)
})

defineStep('I choose to stay', () => {
  cy.get('[data-test="confirm-modal"]').find('[data-testid="os-confirm-dialog-cancel"]').click()
})
