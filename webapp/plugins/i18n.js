import Vue from 'vue'
import vuexI18n from 'vuex-i18n/dist/vuex-i18n.umd.js'
import { isEmpty, find, merge } from 'lodash'
import { branding } from '@ocelot-social/branding'
import locales from '~/locales'
import htmlTranslations from '~/locales/html/'
import { DEFAULT_EXPIRE_DAYS } from '~/utils/authCookie'

let fallbackLocale

// Add a locale to i18n: base translation + its html strings + runtime brand locale overrides
// (branding.locales[locale]) merged OVER the base. The ONE place both the initial load and the dynamic
// language-switch load apply branding, so the two paths can't drift (a switch keeps the brand's texts).
// The branding plugin runs before this one, so the injected config is already set — no rebuild.
export const addTranslation = ({ i18n, locale, translation }) => {
  translation.html = htmlTranslations[locale] || htmlTranslations[fallbackLocale]
  const brandLocale = branding.locales[locale]
  i18n.add(locale, brandLocale ? merge({}, translation, brandLocale) : translation)
}

// The locale cookie lives as long as the auth cookie: COOKIE_EXPIRE_TIME days from now.
export const localeCookieExpires = (env, now = new Date()) => {
  const days = Number(env && env.COOKIE_EXPIRE_TIME)
  const expires = new Date(now)
  expires.setDate(
    expires.getDate() + (Number.isFinite(days) && days > 0 ? days : DEFAULT_EXPIRE_DAYS),
  )
  return expires
}

const registerTranslation = ({ Vue, locale }) => {
  addTranslation({ i18n: Vue.i18n, locale, translation: require(`~/locales/${locale}.json`) })
}

/**
 * TODO: Refactor and simplify browser detection
 * and implement the user preference logic
 */
export default ({ app, req, cookie, store }) => {
  fallbackLocale = app.$env.LANGUAGE_FALLBACK
  const debug = app.$env && app.$env.NODE_ENV !== 'production'
  const key = 'locale'

  const changeHandler = async (mutation) => {
    if (process.server) return

    const localeInStore = mutation.payload.locale
    let cookieExists = true
    let localeInCookies = await app.$cookies.get(key)
    if (!localeInCookies) {
      cookieExists = false
      localeInCookies = navigator.language.split('-')[0] // get browser language
    }
    const isLocaleStoreSameAsCookies = localeInStore === localeInCookies

    // cookie has to be set, otherwise Cypress test does not work
    if (cookieExists && isLocaleStoreSameAsCookies) {
      return
    }

    app.$cookies.set(key, localeInStore, {
      expires: localeCookieExpires(app.$env),
      sameSite: 'lax', // for the meaning see https://www.thinktecture.com/de/identity/samesite/samesite-in-a-nutshell/
    })
    if (!app.$i18n.localeExists(localeInStore)) {
      import(`~/locales/${localeInStore}.json`).then((res) => {
        addTranslation({ i18n: app.$i18n, locale: localeInStore, translation: res.default })
      })
    }

    /*
    const user = store.getters['auth/user']
    const token = store.getters['auth/token']
    // persist language if it differs from last value
    if (user && user._id && token) {
      // TODO: SAVE LOCALE
      // store.dispatch('usersettings/patch', {
      //   uiLanguage: localeInStore
      // }, { root: true })
    }
    */
  }

  Vue.use(vuexI18n.plugin, store, {
    onTranslationNotFound: function (locale, key) {
      /* eslint-disable-next-line no-console */
      if (debug) console.warn(`vuex-i18n :: Key '${key}' not found for locale '${locale}'`)
    },
  })

  let userLocale = app.$env.LANGUAGE_DEFAULT
  const localeCookie = app.$cookies.get(key)

  if (!isEmpty(localeCookie)) {
    userLocale = localeCookie
  } else {
    try {
      userLocale = (
        process.browser
          ? navigator.language || navigator.userLanguage
          : req.headers['accept-language'].split(',')[0]
      ).substr(0, 2)
    } catch (err) {
      // No Accept-Language header / no navigator language — fall through to the default locale.
    }
  }

  const availableLocales = locales.filter((lang) => !!lang.enabled)
  const locale = find(availableLocales, ['code', userLocale])
    ? userLocale
    : app.$env.LANGUAGE_DEFAULT

  // register locales
  registerTranslation({ Vue, locale: app.$env.LANGUAGE_FALLBACK })
  if (locale !== app.$env.LANGUAGE_FALLBACK) {
    registerTranslation({ Vue, locale })
  }

  // Set the start locale to use
  Vue.i18n.set(locale)
  Vue.i18n.fallback(app.$env.LANGUAGE_FALLBACK)

  if (process.browser) {
    store.subscribe((mutation) => {
      if (mutation.type === 'i18n/SET_LOCALE') {
        changeHandler(mutation)
      }
    })
  }

  app.$i18n = Vue.i18n

  return store
}
