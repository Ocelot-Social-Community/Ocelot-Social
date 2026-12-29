import { defineStep } from '@badeball/cypress-cucumber-preprocessor'

// The chat is the library's web component: what it shows lies in its shadow DOM.
const inChat = () => cy.get('.chat-modul vue-advanced-chat', { timeout: 20000 }).shadow()

defineStep('the window is {int} by {int} pixels', (width, height) => {
  cy.viewport(width, height)
})

defineStep('I open the chat with {string} from his profile', (slug) => {
  cy.visit(`/profile/${slug}/${slug}`)
  cy.get('[data-test="chat-btn"]', { timeout: 20000 }).click()
  inChat().find('#room-footer', { timeout: 20000 }).should('be.visible')
})

defineStep('I open the emoji picker of the message field', () => {
  inChat().find('#room-footer .vac-emoji-wrapper .vac-svg-button').first().click()
  inChat().find('.vac-emoji-picker', { timeout: 10000 }).should('be.visible')
})

defineStep('the whole emoji picker lies inside the chat, above the message field', () => {
  inChat().should(($root) => {
    const rect = (selector) => $root[0].querySelector(selector).getBoundingClientRect()
    const picker = rect('.vac-emoji-picker')
    const chat = rect('.vac-col-messages')
    const field = rect('#room-footer')
    expect(picker.left, 'left').to.be.at.least(chat.left)
    expect(picker.right, 'right').to.be.at.most(chat.right)
    expect(picker.top, 'top').to.be.at.least(chat.top)
    expect(picker.bottom, 'bottom').to.be.at.most(field.top + 1)
  })
})

// Only the emoji data: about half of the random avatars of the users come from this CDN, too.
defineStep('cdn.jsdelivr.net refuses the emoji data', () => {
  cy.intercept(
    { hostname: 'cdn.jsdelivr.net', pathname: /^\/npm\/emoji-picker-element-data@/ },
    { statusCode: 403 },
  ).as('cdnEmojiData')
})

// The picker is a web component of its own, in the shadow DOM of the chat.
const inPicker = () => inChat().find('.vac-emoji-picker emoji-picker').shadow()

defineStep('the emoji picker shows emojis', () => {
  inPicker()
    .find('.tabpanel button.emoji', { timeout: 10000 })
    .should('have.length.greaterThan', 10)
})

defineStep('no emoji data was requested from cdn.jsdelivr.net', () => {
  cy.get('@cdnEmojiData.all').should('have.length', 0)
})

defineStep('the emoji picker finds {string} for {string}', (emoji, word) => {
  // The whole word at once: typed key by key, the picker replaces emojis it is still measuring.
  inPicker().find('input.search').invoke('val', word).trigger('input')
  inPicker()
    .find('.tabpanel button.emoji', { timeout: 10000 })
    .should(($emojis) => {
      expect($emojis.toArray().map((button) => button.textContent.trim())).to.include(emoji)
    })
})

// What the library has stored, and from where: it writes both in one go. Until the emojis of a new
// language are there it searches those of the language before, and does not search again.
const storedEmojiDataUrl = (win) =>
  new Cypress.Promise((resolve, reject) => {
    const open = win.indexedDB.open('emoji-picker-element-en')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const get = db.transaction('keyvalue').objectStore('keyvalue').get('url')
      get.onerror = () => reject(get.error)
      get.onsuccess = () => {
        db.close()
        resolve(get.result)
      }
    }
  })

defineStep('the browser has stored the {string} emoji data', (language) => {
  const check = (attemptsLeft) => {
    cy.window({ log: false })
      .then({ timeout: 10000 }, storedEmojiDataUrl)
      .then((url) => {
        if (url?.endsWith(`/${language}.json`)) return
        if (!attemptsLeft) throw new Error(`The browser still has the emoji data of ${url}`)
        cy.wait(200, { log: false })
        check(attemptsLeft - 1)
      })
  }
  check(50)
})

// Held until a later step lets it go, not delayed: what is typed in between is typed while it loads.
let releaseEmojiData

defineStep('the {string} emoji data is held back', (language) => {
  releaseEmojiData = null
  const pathname = new RegExp(`^/emoji-data/.+/${language}\\.json$`)
  cy.intercept({ method: 'GET', pathname }, (req) => {
    req.continue(
      () =>
        new Promise((resolve) => {
          releaseEmojiData = resolve
        }),
    )
  })
})

// Fails on a file the browser had cached: nothing was asked for then, and nothing waited.
defineStep('the emoji data held back arrives', () => {
  cy.wrap(null, { log: false })
    .should(() => {
      expect(releaseEmojiData, 'emoji data held back').to.be.a('function')
    })
    .then(() => {
      releaseEmojiData()
    })
})

defineStep('I type {string} into the message field', (text) => {
  inChat().find('#roomTextarea').clear()
  inChat().find('.vac-emoji-element').should('not.exist')
  inChat().find('#roomTextarea').type(text)
})

defineStep('the message field suggests {string}', (emoji) => {
  inChat()
    .find('.vac-emoji-element', { timeout: 10000 })
    .should(($emojis) => {
      expect($emojis.toArray().map((element) => element.textContent.trim())).to.include(emoji)
    })
})
