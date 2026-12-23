import { defineStep } from '@badeball/cypress-cucumber-preprocessor'
import './../../../factories'

// The codes the server would mail, read where it stores them. The newest one, in case a slide
// asked twice.
const registrationCode = (email) =>
  cy.fixtures().then((fixtures) =>
    fixtures
      .cypher(
        `MATCH (address:EmailAddress {email: $email})
         RETURN address.nonce AS nonce ORDER BY address.createdAt DESC LIMIT 1`,
        { email },
      )
      .then((result) => result.records[0].get('nonce')),
  )

const resetCode = (email) =>
  cy.fixtures().then((fixtures) =>
    fixtures
      .cypher(
        `MATCH (:EmailAddress {email: $email})<-[:PRIMARY_EMAIL]-(:User)-[:REQUESTED]->(reset:PasswordReset)
         RETURN reset.nonce AS nonce ORDER BY reset.issuedAt DESC LIMIT 1`,
        { email },
      )
      .then((result) => result.records[0].get('nonce')),
  )

// A code of the same shape that is not the one issued — so the form accepts it and the SERVER
// has to refuse it.
const otherThan = (code) => code.replace(/./g, (char) => (char === '0' ? '1' : '0'))

const next = () => cy.get('[data-test="next-button"]').click()

defineStep('{string} has the invite code {string}', (slug, code) => {
  cy.factory().build('inviteCode', { code }, { generatedById: slug })
})

defineStep('{string} has the invite code {string} to the group {string}', (slug, code, groupId) => {
  cy.factory().build('inviteCode', { code }, { generatedById: slug, groupId })
})

// The link in the mail of a registration with an invite code, as the server builds it: it opens
// the slider at the code, past the invite slide (#10889). The code is checked on the spot.
defineStep(
  'I open the link in the registration mail to {string} with the invite code {string}',
  (email, inviteCode) => {
    registrationCode(email).then((nonce) => {
      const query = new URLSearchParams({ method: 'invite-code', email, nonce, inviteCode })
      cy.visit(`/registration?${query}`)
    })
    cy.get('input#nonce', { timeout: 15000 }).should('not.exist')
  },
)

defineStep('{string} is a member of the group {string}', (email, groupId) => {
  cy.fixtures().then((fixtures) =>
    fixtures
      .cypher(
        `MATCH (:EmailAddress {email: $email})<-[:PRIMARY_EMAIL]-(user:User)
         MATCH (user)-[membership:MEMBER_OF]->(:Group {id: $groupId})
         RETURN membership.role AS role`,
        { email, groupId },
      )
      .then((result) => {
        expect(result.records.map((record) => record.get('role'))).to.deep.equal(['usual'])
      }),
  )
})

defineStep('I enter the invite code {string}', (code) => {
  cy.get('input#inviteCode', { timeout: 15000 }).type(code)
  next()
})

// Cleared first: back on the slide, it still holds the address entered before.
defineStep('I enter the e-mail address {string}', (email) => {
  cy.get('input#email', { timeout: 15000 }).clear().type(email)
  next()
})

// Back with the dot of the slide before the one shown, as a user would.
defineStep('I go back to the e-mail step', () => {
  cy.get('input#nonce', { timeout: 15000 }).should('be.visible')
  cy.get('.Sliders__slider-selection.--unconfirmed').prev().find('button').click()
  cy.get('input#email').should('be.visible')
})

// The slide checks the code as soon as it is complete — no button to press. A valid one moves on
// to the next slide by itself; pressing "next" there would hit the NEXT slide's button, still
// disabled while its form is empty.
defineStep('I enter the code that was sent to {string}', (email) => {
  cy.get('input#nonce', { timeout: 15000 }).should('be.visible')
  registrationCode(email).then((code) => {
    cy.get('input#nonce').type(code)
  })
  cy.get('input#nonce', { timeout: 15000 }).should('not.exist')
})

defineStep('I enter a wrong code for {string}', (email) => {
  cy.get('input#nonce', { timeout: 15000 }).should('be.visible')
  // Refused right away, with an error toast — the button stays disabled, so there is nothing to
  // press either.
  registrationCode(email).then((code) => {
    cy.get('input#nonce').type(otherThan(code))
  })
})

defineStep('I am still asked for the code', () => {
  cy.get('input#nonce').should('be.visible')
  cy.location('pathname').should('include', 'registration')
})

defineStep('I create my account as {string} with the password {string}', (name, password) => {
  cy.get('input#name', { timeout: 15000 }).type(name)
  cy.get('input#password').type(password)
  cy.get('input#passwordConfirmation').type(password)
  // The terms and data protection, and the consent to e-mails and notifications — both required.
  cy.get('input#checkbox0').check()
  cy.get('input#checkbox1').check()
  next()
})

defineStep('I see that registration is closed', () => {
  cy.contains('No Public Registration', { timeout: 15000 })
  cy.get('input#email').should('not.exist')
})

defineStep('I request a password reset for {string}', (email) => {
  cy.get('input#email', { timeout: 15000 }).type(email)
  cy.get('button[type="submit"]').click()
  cy.location('pathname', { timeout: 15000 }).should('include', 'enter-nonce')
})

defineStep('I enter the reset code that was sent to {string}', (email) => {
  resetCode(email).then((code) => {
    cy.get('input#nonce').type(code)
    cy.get('button[type="submit"]').click()
  })
  cy.location('pathname', { timeout: 15000 }).should('include', 'change-password')
})

defineStep('I enter a wrong reset code for {string}', (email) => {
  resetCode(email).then((code) => {
    cy.get('input#nonce').type(otherThan(code))
    cy.get('button[type="submit"]').click()
  })
  cy.location('pathname', { timeout: 15000 }).should('include', 'change-password')
})

defineStep('I choose the new password {string}', (password) => {
  cy.get('input#password').type(password)
  cy.get('input#passwordConfirmation').type(password)
  cy.get('button[type="submit"]').click()
})

// The page shows the server's answer once the mutation is back — a success or an error icon. The
// login checks that follow ask the API directly, so they have to wait for it: without, a refused
// reset would also pass if it was merely slower than the check.
defineStep('the new password is accepted', () => {
  cy.get('.sa-success', { timeout: 15000 }).should('be.visible')
})

defineStep('the new password is refused', () => {
  cy.get('.sa-error', { timeout: 15000 }).should('be.visible')
})
