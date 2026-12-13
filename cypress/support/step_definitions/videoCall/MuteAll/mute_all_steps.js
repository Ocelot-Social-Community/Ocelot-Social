import { defineStep } from '@badeball/cypress-cucumber-preprocessor'
import { createFakeLiveKit, moderationMetadata } from '../../../fakeLiveKit'

// The call runs on a stand-in for the LiveKit client (see fakeLiveKit.js); the GraphQL operations
// that would need a LiveKit server are answered here. Cypress runs the handler defined last
// first, so a later stub replaces an earlier one.
let fake = null

const stubOperation = (name, data) => {
  cy.intercept('POST', '/api', (req) => {
    if (typeof req.body?.query === 'string' && new RegExp(`\\b${name}\\b`).test(req.body.query)) {
      req.alias = name
      req.reply({ data })
    }
  })
}

defineStep('the video call of group {string} runs with:', (groupId, table) => {
  fake = createFakeLiveKit({
    remotes: table.hashes().map(({ userId, name, micOn }) => ({
      userId,
      name,
      micOn: micOn === 'true',
    })),
  })
  // Before the page's own code runs, on every page loaded from now on in this scenario.
  cy.on('window:before:load', (win) => {
    win.__fakeLiveKit = fake
  })
  stubOperation('joinGroupVideoCall', {
    joinGroupVideoCall: {
      __typename: 'VideoCallJoin',
      token: 'fake-token',
      url: 'wss://livekit.example.test',
      roomName: `group-${groupId}`,
    },
  })
  stubOperation('muteAllInVideoCall', { muteAllInVideoCall: 1 })
})

// Who is named moderator, as the server keeps it; changed in the order of the steps, as another
// moderator would change it while this one is choosing.
let moderators = []
const moderate = (named, everyone = false) =>
  cy.then(() => {
    moderators = named
    fake.setMetadata(moderationMetadata({ moderators, everyone }))
  })

defineStep('in the video call {string} moderates', (userId) => moderate([userId]))

defineStep('in the video call {string} and {string} moderate', (first, second) =>
  moderate([first, second]),
)

defineStep('in the video call everybody moderates', () => moderate(moderators, true))

defineStep('I join the video call of group {string}', (groupId) => {
  cy.visit(`/groups/${groupId}/${groupId}`)
  cy.get('[data-test="video-call-btn"]').click()
  cy.get('[data-test="prejoin-join"]').click()
  cy.wait('@joinGroupVideoCall')
  cy.get('[data-test="video-call-participants-toggle"]').should('be.visible')
})

defineStep('I open the participants of the video call', () => {
  cy.get('[data-test="video-call-participants-toggle"]').click()
  cy.get('.call-participants').should('be.visible')
})

defineStep('I choose whom to mute', () => {
  cy.get('[data-test="call-participants-mute-all"]').click()
  cy.get('[data-test="mute-all-confirm"]').should('be.visible')
})

// The button's label sits on a line of its own in the template, so its text keeps the line breaks
// around it: compared trimmed.
const muteButtonSays = (label) => ($button) => expect($button.text().trim()).to.equal(label)

defineStep('"mute all" would mute {string}', (count) => {
  cy.get('[data-test="mute-all-confirm"]')
    .should(muteButtonSays(`Mute ${count}`))
    .and('not.be.disabled')
})

defineStep('"mute all" would mute nobody', () => {
  cy.get('[data-test="mute-all-confirm"]').should(muteButtonSays('Mute 0')).and('be.disabled')
})

defineStep('{string} can be muted', (userId) => {
  cy.get(`[data-test="mute-all-pick-${userId}"]`).should('be.checked')
  cy.get(`[data-test="mute-all-skip-${userId}"]`).should('not.exist')
})

defineStep('{string} cannot be muted, as {string}', (userId, reason) => {
  cy.get(`[data-test="mute-all-pick-${userId}"]`).should('not.exist')
  cy.get(`[data-test="mute-all-skip-${userId}"]`).should('have.attr', 'aria-label', reason)
})

defineStep('I mute them', () => {
  cy.get('[data-test="mute-all-confirm"]').click()
})

// The user ids, comma-separated, in the order they are sent.
defineStep('"mute all" was asked to spare only {string}', (userIds) => {
  cy.wait('@muteAllInVideoCall')
    .its('request.body.variables.exceptUserIds')
    .should('deep.equal', userIds.split(',').map((userId) => userId.trim()))
  cy.get('[data-test="mute-all-confirm"]').should('not.exist')
})

defineStep('"mute all" is offered', () => {
  cy.get('[data-test="call-participants-mute-all"]').should('be.visible')
})

defineStep('"mute all" is not offered', () => {
  cy.get('[data-test="call-participants-mute-all"]').should('not.exist')
})
