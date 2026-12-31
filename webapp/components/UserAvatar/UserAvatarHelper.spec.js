import { render, fireEvent } from '@testing-library/vue'
import { createLocalVue, RouterLinkStub } from '@vue/test-utils'
import Vue from 'vue'
import { renderAndHydrate } from '~/test/hydration'
import UserAvatarHelper from './UserAvatarHelper.vue'

let mockMatchMediaMatches = false
const mockMatchMediaListeners = []
window.matchMedia = jest.fn().mockImplementation(() => ({
  get matches() {
    return mockMatchMediaMatches
  },
  addEventListener: jest.fn((event, handler) => mockMatchMediaListeners.push(handler)),
  removeEventListener: jest.fn(),
}))

const localVue = global.localVue

const userLink = {
  name: 'profile-id-slug',
  params: { slug: 'slug', id: 'id' },
}

describe('UserAvatarHelper', () => {
  const Wrapper = ({
    withLinkToProfile = true,
    onTouchScreen = false,
    withPopoverEnabled = true,
    hoverListeners = null,
  }) => {
    mockMatchMediaMatches = onTouchScreen

    return render(UserAvatarHelper, {
      localVue,
      propsData: {
        userLink,
        linkToProfile: withLinkToProfile,
        showPopover: withPopoverEnabled,
        hoverListeners,
      },
      stubs: {
        NuxtLink: RouterLinkStub,
      },
      slots: {
        default: '<div>Test Content</div>',
      },
    })
  }

  const listeners = () => ({
    mouseenter: jest.fn(),
    mouseleave: jest.fn(),
    focusin: jest.fn(),
    focusout: jest.fn(),
  })

  describe('hover and focus', () => {
    it.each([
      ['a link', true],
      ['a span', false],
    ])('passes them on to the dropdown, as %s', async (_, withLinkToProfile) => {
      const hoverListeners = listeners()
      const wrapper = Wrapper({ withLinkToProfile, hoverListeners })
      const trigger = wrapper.container.firstChild

      await fireEvent.mouseEnter(trigger)
      await fireEvent.mouseLeave(trigger)
      await fireEvent.focusIn(trigger)
      await fireEvent.focusOut(trigger)

      Object.values(hoverListeners).forEach((listener) => {
        expect(listener).toHaveBeenCalledTimes(1)
      })
    })

    it('passes nothing on without the popover', async () => {
      const hoverListeners = listeners()
      const wrapper = Wrapper({ withPopoverEnabled: false, hoverListeners })
      const link = wrapper.container.firstChild

      await fireEvent.mouseEnter(link)
      await fireEvent.focusIn(link)

      Object.values(hoverListeners).forEach((listener) => {
        expect(listener).not.toHaveBeenCalled()
      })
    })

    it('asks for its toggling on a tap on a touch screen', async () => {
      const wrapper = Wrapper({ onTouchScreen: true, hoverListeners: listeners() })
      // The pointer is only known once mounted.
      await Vue.nextTick()

      await fireEvent.click(wrapper.container.querySelector('button'))

      expect(wrapper.emitted().toggle).toHaveLength(1)
    })

    it('asks for closing when the popover is switched off', async () => {
      const wrapper = Wrapper({})

      await wrapper.updateProps({ showPopover: false })

      expect(wrapper.emitted().close).toHaveLength(1)
    })
  })

  describe('with linkToProfile and popover enabled, on touch screen', () => {
    let wrapper
    beforeEach(async () => {
      wrapper = Wrapper({ withLinkToProfile: true, onTouchScreen: true, withPopoverEnabled: true })
      await Vue.nextTick()
    })

    it('renders button', () => {
      expect(wrapper.container.querySelector('button')).toBeTruthy()
      expect(wrapper.container).toMatchSnapshot()
    })
  })

  describe('without linkToProfile', () => {
    let wrapper
    beforeEach(() => {
      wrapper = Wrapper({ withLinkToProfile: false, onTouchScreen: false })
    })

    it('renders span', () => {
      expect(wrapper.container.querySelector('span')).toBeTruthy()
      expect(wrapper.container).toMatchSnapshot()
    })
  })

  describe('with linkToProfile, on desktop', () => {
    let wrapper
    beforeEach(() => {
      wrapper = Wrapper({ withLinkToProfile: true, onTouchScreen: false })
    })

    it('renders link', () => {
      const routerLinkStub = wrapper.container.firstChild
      expect(routerLinkStub).toBeTruthy()
      expect(routerLinkStub.tagName).toBeTruthy()
      expect(wrapper.container).toMatchSnapshot()
    })
  })

  describe('when the pointer changes', () => {
    beforeEach(() => {
      mockMatchMediaListeners.length = 0
    })

    it('switches between link and button', async () => {
      const wrapper = Wrapper({ withLinkToProfile: true, onTouchScreen: false })
      expect(wrapper.container.querySelector('button')).toBeNull()

      mockMatchMediaListeners.forEach((listener) => listener({ matches: true }))
      await Vue.nextTick()
      expect(wrapper.container.querySelector('button')).toBeTruthy()

      mockMatchMediaListeners.forEach((listener) => listener({ matches: false }))
      await Vue.nextTick()
      expect(wrapper.container.querySelector('button')).toBeNull()
    })
  })

  describe('hydrating server-rendered markup on a touch screen', () => {
    const SsrVue = createLocalVue()
    SsrVue.component('NuxtLink', RouterLinkStub)

    const hydrate = () =>
      renderAndHydrate(
        {
          render: (h) =>
            h(UserAvatarHelper, { props: { userLink, showPopover: true } }, ['Test Content']),
        },
        {
          LocalVue: SsrVue,
          // The server has no pointer at all.
          server: () => {
            mockMatchMediaMatches = false
          },
          client: () => {
            mockMatchMediaMatches = true
          },
        },
      )

    afterEach(() => {
      document.body.innerHTML = ''
    })

    it('matches the markup of the server', async () => {
      const { warnings } = await hydrate()
      expect(warnings).toEqual([])
    })

    it('renders the button once mounted', async () => {
      const { vm } = await hydrate()
      await Vue.nextTick()
      expect(vm.$el.tagName).toBe('BUTTON')
    })
  })
})
