import Vuex from 'vuex'
import { shallowMount } from '@vue/test-utils'
import { lockBodyScroll } from '@ocelot-social/ui'
import HeaderMenu from './HeaderMenu.vue'
import { REFRESH_FEED } from '~/constants/feed'
import { defineBranding, setBranding } from '@ocelot-social/branding'

const localVue = global.localVue

const stubs = {
  'nuxt-link': true,
  'client-only': true,
}

describe('HeaderMenu', () => {
  let authState
  let postsActive
  let categoriesList
  let policyValues
  let mocks

  const buildStore = () =>
    new Vuex.Store({
      modules: {
        auth: {
          namespaced: true,
          getters: {
            isLoggedIn: () => authState.isLoggedIn,
            user: () => authState.user,
            canAccessModeration: () => authState.canAccessModeration,
            isAdmin: () => authState.isAdmin,
          },
          mutations: {
            SET_USER: (_state, value) => {
              authState.user = value
            },
          },
        },
        posts: {
          namespaced: true,
          getters: { isActive: () => postsActive },
        },
        categories: {
          namespaced: true,
          getters: {
            categories: () => categoriesList,
            isInitialized: () => true,
          },
          actions: { init: jest.fn() },
        },
      },
    })

  let wrappers
  const Wrapper = () => {
    const wrapper = shallowMount(HeaderMenu, {
      store: buildStore(),
      mocks,
      localVue,
      stubs,
    })
    wrappers.push(wrapper)
    return wrapper
  }

  beforeEach(() => {
    wrappers = []
    authState = {
      isLoggedIn: true,
      user: { id: 'u1', slug: 'peter', name: 'Peter' },
      canAccessModeration: false,
      isAdmin: false,
    }
    postsActive = false
    categoriesList = [{ id: 'c1' }]
    policyValues = {}
    mocks = {
      $t: jest.fn((key) => key),
      $can: jest.fn(() => true),
      $env: { MAPBOX_TOKEN: '' },
      $policy: { get: (key) => policyValues[key] },
      $route: { matched: [{ name: 'index' }], path: '/' },
      $i18n: { locale: () => 'en', set: jest.fn() },
      $apollo: { mutate: jest.fn().mockResolvedValue({ data: { UpdateUser: { locale: 'de' } } }) },
      $toast: { success: jest.fn(), error: jest.fn() },
      $scrollTo: jest.fn(),
    }
  })

  // Destroy every mounted instance so its global scroll/mousemove/click listeners
  // are removed and can't bleed into later tests. destroy() is a no-op on an
  // already-destroyed wrapper (e.g. the lifecycle test that destroys itself).
  afterEach(() => {
    wrappers.forEach((wrapper) => wrapper.destroy())
  })

  describe('computed', () => {
    it('reads policy-driven layout toggles', () => {
      policyValues = {
        inviteRegistration: true,
        showGroupButtonInHeader: true,
        showContentFilterHeaderMenu: true,
      }
      const wrapper = Wrapper()
      expect(wrapper.vm.inviteRegistration).toBe(true)
      expect(wrapper.vm.SHOW_GROUP_BUTTON_IN_HEADER).toBe(true)
      expect(wrapper.vm.SHOW_CONTENT_FILTER_HEADER_MENU).toBe(true)
    })

    it('hasThemeChoice: the switch only where the brand has both colour schemes', () => {
      expect(Wrapper().vm.hasThemeChoice).toBe(true) // vanilla
      setBranding(defineBranding({ theme: { colorScheme: 'light' } }))
      expect(Wrapper().vm.hasThemeChoice).toBe(false)
      setBranding(defineBranding({ theme: { colorScheme: 'dark' } }))
      expect(Wrapper().vm.hasThemeChoice).toBe(false)
      setBranding(defineBranding({ theme: { colorScheme: 'light dark' } }))
      expect(Wrapper().vm.hasThemeChoice).toBe(true)
      setBranding(undefined)
    })

    it('showFilterMenuDropdown is true only on the index route', () => {
      // Fresh wrapper per route state so the assertion never depends on a
      // computed cache being invalidated by a mutated $route mock.
      mocks.$route.matched = [{ name: 'index' }]
      expect(Wrapper().vm.showFilterMenuDropdown).toBe(true)
      mocks.$route.matched = [{ name: 'other' }]
      expect(Wrapper().vm.showFilterMenuDropdown).toBe(false)
      mocks.$route.matched = []
      expect(Wrapper().vm.showFilterMenuDropdown).toBeFalsy()
    })

    it('userName falls back to the anonymous label without a user', () => {
      expect(Wrapper().vm.userName).toBe('Peter')
      authState.user = null
      expect(Wrapper().vm.userName).toBe('profile.userAnonym')
    })

    it('currentLocale resolves the active locale and defaults otherwise', () => {
      expect(Wrapper().vm.currentLocale.code).toBe('en')
      // Unknown locale → falls back to the first configured locale. A fresh
      // wrapper avoids relying on the computed re-running after the mock changes.
      mocks.$i18n.locale = () => 'xx-unknown'
      const fallback = Wrapper().vm.currentLocale
      expect(fallback).toBeTruthy()
      expect(fallback.code).toBeDefined()
    })

    it('sortedLocales is ordered by name', () => {
      const wrapper = Wrapper()
      const names = wrapper.vm.sortedLocales.map((l) => l.name)
      expect(names).toEqual([...names].sort())
    })

    it('mobileAvatarRoutes grows with moderation and admin privileges', () => {
      expect(Wrapper().vm.mobileAvatarRoutes).toHaveLength(2)
      authState.canAccessModeration = true
      authState.isAdmin = true
      expect(Wrapper().vm.mobileAvatarRoutes).toHaveLength(4)
      authState.user = null
      expect(Wrapper().vm.mobileAvatarRoutes).toEqual([])
    })

    it('mobileAvatarMenuOpen reflects the toggle then the route', () => {
      // An explicit toggle wins over the route.
      const wrapper = Wrapper()
      wrapper.vm.mobileAvatarMenuOpen = true
      expect(wrapper.vm.mobileAvatarMenuOpen).toBe(true)
      // Without a toggle (fresh wrapper, toggled === null) it follows the route.
      mocks.$route.path = '/settings'
      expect(Wrapper().vm.mobileAvatarMenuOpen).toBe(true)
      mocks.$route.path = '/somewhere-else'
      expect(Wrapper().vm.mobileAvatarMenuOpen).toBe(false)
    })

    it('mobileMoreMenuOpen reflects the toggle then the footer route', () => {
      const wrapper = Wrapper()
      wrapper.vm.mobileMoreMenuOpen = true
      expect(wrapper.vm.mobileMoreMenuOpen).toBe(true)
      // Without a toggle, a clearly-unrelated (non-footer) path stays closed.
      mocks.$route.path = '/definitely-not-a-footer-page'
      expect(Wrapper().vm.mobileMoreMenuOpen).toBe(false)
    })
  })

  describe('logo', () => {
    const logoLink = (wrapper) => wrapper.find('.logo-wrapper nuxt-link-stub')
    const click = (route, event) => {
      mocks.$route = { ...mocks.$route, query: {}, ...route }
      const wrapper = Wrapper()
      const refresh = jest.fn()
      wrapper.vm.$root.$on(REFRESH_FEED, refresh)
      logoLink(wrapper).trigger('click', event)
      return refresh
    }

    it('leads back to the post in the feed, without scrolling up', () => {
      const route = { name: 'post-id-slug', params: { id: 'p1', slug: 's' } }
      expect(click(route)).not.toHaveBeenCalled()
      expect(mocks.$scrollTo).not.toHaveBeenCalled()
      expect(Wrapper().vm.logoTarget).toEqual({ name: 'index', params: { returnTo: 'p1' } })
    })

    it('on the feed, scrolls up and has the feed read what is new', () => {
      expect(click({ name: 'index' })).toHaveBeenCalledTimes(1)
      expect(mocks.$scrollTo).toHaveBeenCalledWith('.main-navigation')
    })

    it.each([
      ['another page', { name: 'settings' }],
      ['the feed of a hashtag, which it leaves', { name: 'index', query: { hashtag: 'a' } }],
    ])('on %s, leads to the top of the feed', (_, route) => {
      expect(click(route)).not.toHaveBeenCalled()
      expect(mocks.$scrollTo).toHaveBeenCalledWith('.main-navigation')
      expect(Wrapper().vm.logoTarget).toEqual({ name: 'index' })
    })

    it.each(['ctrlKey', 'metaKey', 'shiftKey'])(
      'opened elsewhere (%s), does nothing here',
      (key) => {
        expect(click({ name: 'index' }, { [key]: true })).not.toHaveBeenCalled()
        expect(mocks.$scrollTo).not.toHaveBeenCalled()
      },
    )

    // The navigation can be over before a later listener of the same click is called.
    it('decides before the link navigates', () => {
      const add = jest.spyOn(HTMLElement.prototype, 'addEventListener')
      const link = logoLink(Wrapper()).element
      const clicks = add.mock.calls.filter(
        ([name], i) => name === 'click' && add.mock.instances[i] === link,
      )
      add.mockRestore()
      expect(clicks.map(([, , options]) => options.capture ?? options)).toEqual([true])
    })

    it('of a brand that leads elsewhere is a plain link', () => {
      setBranding(
        defineBranding({
          logos: { headerClick: { internalPath: { to: { name: 'groups' }, scrollTo: '#x' } } },
        }),
      )
      expect(click({ name: 'post-id-slug', params: { id: 'p1' } })).not.toHaveBeenCalled()
      expect(Wrapper().vm.logoTarget).toEqual({ name: 'groups' })
      setBranding(undefined)
      expect(mocks.$scrollTo).toHaveBeenCalledWith('#x')
    })
  })

  describe('scroll handling', () => {
    it('does nothing while the mobile menu is open', () => {
      const wrapper = Wrapper()
      wrapper.vm.toggleMobileMenu = true
      wrapper.vm.hideNavbar = false
      wrapper.vm.handleScroll()
      expect(wrapper.vm.hideNavbar).toBe(false)
    })

    it('reveals the navbar when scrolling up past the threshold', async () => {
      const wrapper = Wrapper()
      const spy = jest.spyOn(wrapper.vm, 'updateHeaderOffset')
      wrapper.vm.prevScrollpos = 100
      wrapper.vm.hideNavbar = true
      window.pageYOffset = 60
      wrapper.vm.handleScroll()
      expect(wrapper.vm.hideNavbar).toBe(false)
      await wrapper.vm.$nextTick()
      expect(spy).toHaveBeenCalled()
    })

    it('hides the navbar when scrolling down past the threshold', () => {
      const wrapper = Wrapper()
      wrapper.vm.prevScrollpos = 100
      wrapper.vm.hideNavbar = false
      window.pageYOffset = 200
      wrapper.vm.handleScroll()
      expect(wrapper.vm.hideNavbar).toBe(true)
    })

    it('leaves the navbar untouched below the threshold', () => {
      const wrapper = Wrapper()
      wrapper.vm.prevScrollpos = 10
      wrapper.vm.hideNavbar = false
      window.pageYOffset = 20
      wrapper.vm.handleScroll()
      expect(wrapper.vm.hideNavbar).toBe(false)
    })
  })

  describe('updateHeaderOffset', () => {
    it('sets the header height CSS variable from the element', () => {
      const wrapper = Wrapper()
      wrapper.vm.hideNavbar = false
      wrapper.vm.updateHeaderOffset()
      expect(document.documentElement.style.getPropertyValue('--header-height')).toMatch(/px$/)
    })

    it('reports zero height while hidden', () => {
      const wrapper = Wrapper()
      wrapper.vm.hideNavbar = true
      wrapper.vm.updateHeaderOffset()
      expect(document.documentElement.style.getPropertyValue('--header-height')).toBe('0px')
    })
  })

  // #11076: the height changes after the first measurement (late logo and fonts, the phone
  // layout), and the offset of whatever sits below the header has to follow it.
  describe('when the header changes its size', () => {
    let observer
    beforeEach(() => {
      window.ResizeObserver = jest.fn(function (callback) {
        observer = { callback, observe: jest.fn(), disconnect: jest.fn() }
        return observer
      })
    })
    afterEach(() => {
      delete window.ResizeObserver
    })

    it('measures again', async () => {
      const wrapper = Wrapper()
      let height = 65
      Object.defineProperty(wrapper.vm.$el, 'offsetHeight', { get: () => height })
      await wrapper.vm.$nextTick()
      expect(observer.observe).toHaveBeenCalledWith(wrapper.vm.$el)
      expect(document.documentElement.style.getPropertyValue('--header-height')).toBe('65px')

      height = 55
      observer.callback()

      expect(document.documentElement.style.getPropertyValue('--header-height')).toBe('55px')
    })

    it('stays at zero while the header is hidden', async () => {
      const wrapper = Wrapper()
      Object.defineProperty(wrapper.vm.$el, 'offsetHeight', { value: 55 })
      wrapper.vm.hideNavbar = true

      observer.callback()

      expect(document.documentElement.style.getPropertyValue('--header-height')).toBe('0px')
    })

    it('stops watching when it is destroyed', () => {
      const wrapper = Wrapper()
      wrapper.destroy()
      expect(observer.disconnect).toHaveBeenCalled()
    })
  })

  it('does without a ResizeObserver', () => {
    expect(window.ResizeObserver).toBeUndefined()
    const wrapper = Wrapper()
    expect(() => wrapper.destroy()).not.toThrow()
  })

  describe('mouse move reveal/hide', () => {
    const flush = async (wrapper) => {
      await wrapper.vm.$nextTick()
      await wrapper.vm.$nextTick()
    }

    it('reveals a hidden navbar near the top edge', () => {
      const wrapper = Wrapper()
      wrapper.vm.hideNavbar = true
      wrapper.vm.handleMouseMove({ clientY: 10 })
      expect(wrapper.vm.hideNavbar).toBe(false)
      expect(wrapper.vm.navbarRevealedByHover).toBe(true)
    })

    it('tells what sticks below the header, when the navbar is revealed by hovering', async () => {
      const wrapper = Wrapper()
      // jsdom has no layout: give the header a height.
      Object.defineProperty(wrapper.vm.$el, 'offsetHeight', { value: 66 })
      // The update queued by mounted() runs first, or it could be what writes the height below.
      await flush(wrapper)
      wrapper.vm.hideNavbar = true
      wrapper.vm.updateHeaderOffset()
      expect(document.documentElement.style.getPropertyValue('--header-height')).toBe('0px')
      wrapper.vm.handleMouseMove({ clientY: 10 })
      await flush(wrapper)
      expect(document.documentElement.style.getPropertyValue('--header-height')).toBe('66px')
    })

    it('tells it again when the hover-revealed navbar hides', async () => {
      const wrapper = Wrapper()
      Object.defineProperty(wrapper.vm.$el, 'offsetHeight', { value: 66 })
      await flush(wrapper)
      wrapper.vm.hideNavbar = false
      wrapper.vm.navbarRevealedByHover = true
      wrapper.vm.updateHeaderOffset()
      // Starts at the header's height, so a zero afterwards is the hide callback's doing.
      expect(document.documentElement.style.getPropertyValue('--header-height')).toBe('66px')
      wrapper.vm.handleMouseMove({ clientY: 500 })
      await flush(wrapper)
      expect(document.documentElement.style.getPropertyValue('--header-height')).toBe('0px')
    })

    it('re-hides a hover-revealed navbar when the cursor leaves it', () => {
      const wrapper = Wrapper()
      wrapper.vm.hideNavbar = false
      wrapper.vm.navbarRevealedByHover = true
      wrapper.vm.handleMouseMove({ clientY: 500 })
      expect(wrapper.vm.hideNavbar).toBe(true)
      expect(wrapper.vm.navbarRevealedByHover).toBe(false)
    })

    it('does nothing otherwise', () => {
      const wrapper = Wrapper()
      wrapper.vm.hideNavbar = false
      wrapper.vm.navbarRevealedByHover = false
      wrapper.vm.handleMouseMove({ clientY: 10 })
      expect(wrapper.vm.hideNavbar).toBe(false)
    })
  })

  describe('mobile menu', () => {
    it('toggleMobileMenuView opens and locks body scroll, then resets on close', () => {
      const wrapper = Wrapper()
      wrapper.vm.toggleMobileMenuView()
      expect(wrapper.vm.toggleMobileMenu).toBe(true)
      expect(document.body.style.overflow).toBe('hidden')
      wrapper.vm.mobileAvatarMenuToggled = true
      wrapper.vm.toggleMobileMenuView()
      expect(wrapper.vm.toggleMobileMenu).toBe(false)
      expect(document.body.style.overflow).toBe('')
      expect(wrapper.vm.mobileAvatarMenuToggled).toBeNull()
    })

    // A dialog over the menu (logging out from it asks first) holds the page still on its own:
    // closing the menu does not let the page scroll behind the dialog.
    it('leaves the page still while a dialog holds it too', () => {
      const wrapper = Wrapper()
      wrapper.vm.toggleMobileMenuView()
      const releaseDialog = lockBodyScroll()
      wrapper.vm.toggleMobileMenuView()
      expect(document.body.style.overflow).toBe('hidden')

      releaseDialog()
      expect(document.body.style.overflow).toBe('')
    })

    it('handleClickOutside closes the menu when clicking outside it', () => {
      const wrapper = Wrapper()
      const spy = jest.spyOn(wrapper.vm, 'toggleMobileMenuView')
      wrapper.vm.toggleMobileMenu = true
      wrapper.vm.$refs.mobileMenu = { contains: () => false }
      wrapper.vm.handleClickOutside({ target: {} })
      expect(spy).toHaveBeenCalled()
    })

    it('handleClickOutside ignores clicks inside the menu', () => {
      const wrapper = Wrapper()
      const spy = jest.spyOn(wrapper.vm, 'toggleMobileMenuView')
      wrapper.vm.toggleMobileMenu = true
      wrapper.vm.$refs.mobileMenu = { contains: () => true }
      wrapper.vm.handleClickOutside({ target: {} })
      expect(spy).not.toHaveBeenCalled()
    })

    it('closes the mobile menu on route change while open', () => {
      const wrapper = Wrapper()
      const spy = jest.spyOn(wrapper.vm, 'toggleMobileMenuView')
      wrapper.vm.toggleMobileMenu = true
      ;[].concat(wrapper.vm.$options.watch.$route).forEach((h) => h.call(wrapper.vm))
      expect(spy).toHaveBeenCalled()
    })
  })

  describe('misc methods', () => {
    it('moreItemIcon maps known names and falls back for unknown ones', () => {
      const wrapper = Wrapper()
      expect(wrapper.vm.moreItemIcon('faq')).toBe(wrapper.vm.icons.questionCircle)
      expect(wrapper.vm.moreItemIcon('something-unknown')).toBe(wrapper.vm.icons.link)
    })

    it('changeLocale sets the locale, closes the menu and persists it', () => {
      const wrapper = Wrapper()
      const spy = jest.spyOn(wrapper.vm, 'updateUserLocale').mockResolvedValue()
      wrapper.vm.mobileLocaleMenuOpen = true
      wrapper.vm.changeLocale('de')
      expect(mocks.$i18n.set).toHaveBeenCalledWith('de')
      expect(wrapper.vm.mobileLocaleMenuOpen).toBe(false)
      expect(spy).toHaveBeenCalled()
    })
  })

  describe('lifecycle', () => {
    it('removes listeners and restores body scroll on destroy', () => {
      const wrapper = Wrapper()
      wrapper.vm.toggleMobileMenuView()
      expect(document.body.style.overflow).toBe('hidden')
      const removeWin = jest.spyOn(window, 'removeEventListener')
      wrapper.destroy()
      expect(document.body.style.overflow).toBe('')
      expect(removeWin).toHaveBeenCalledWith('scroll', expect.any(Function))
    })
  })
})
