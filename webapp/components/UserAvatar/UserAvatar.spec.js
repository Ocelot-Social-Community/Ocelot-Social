import { render, screen, fireEvent } from '@testing-library/vue'
import { RouterLinkStub } from '@vue/test-utils'
import UserAvatar from './UserAvatar.vue'
import Vuex from 'vuex'

const localVue = global.localVue

window.matchMedia = jest.fn().mockImplementation(() => ({
  matches: false,
  addEventListener: jest.fn(),
  removeEventListener: jest.fn(),
}))

// Mock Math.random, used in Dropdown
Object.assign(Math, {
  random: () => 0,
})

const waitForPopover = async () => await new Promise((resolve) => setTimeout(resolve, 1000))

const userTilda = {
  name: 'Tilda Swinton',
  slug: 'tilda-swinton',
  id: 'user1',
  avatar: {
    url: '/avatars/tilda-swinton',
    w320: '/avatars/tilda-swinton-w320',
    w640: '/avatars/tilda-swinton-w640',
    w1024: '/avatars/tilda-swinton-w1024',
  },
  badgeVerification: {
    id: 'bv1',
    icon: '/icons/verified',
    description: 'Verified',
    isDefault: false,
  },
  badgeTrophiesSelected: [
    {
      id: 'trophy1',
      icon: '/icons/trophy1',
      description: 'Trophy 1',
      isDefault: false,
    },
    {
      id: 'trophy2',
      icon: '/icons/trophy2',
      description: 'Trophy 2',
      isDefault: false,
    },
    {
      id: 'empty',
      icon: '/icons/empty',
      description: 'Empty',
      isDefault: true,
    },
  ],
}

describe('UserAvatar', () => {
  const Wrapper = ({
    isModerator = false,
    withLinkToProfile = true,
    onTouchScreen = false,
    withAvatar = true,
    showSlug = true,
    nameFirst = false,
    user = userTilda,
    withPopoverEnabled = true,
  }) => {
    window.matchMedia.mockImplementation(() => ({
      matches: onTouchScreen,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    }))

    const store = new Vuex.Store({
      getters: {
        'auth/user': () => {
          return {}
        },
        'auth/isModerator': () => isModerator,
      },
    })
    return render(UserAvatar, {
      localVue,
      store,
      propsData: {
        user,
        linkToProfile: withLinkToProfile,
        showAvatar: withAvatar,
        showSlug: showSlug,
        nameFirst,
        showPopover: withPopoverEnabled,
      },
      stubs: {
        NuxtLink: RouterLinkStub,
        'user-avatar-popover': true,
        'client-only': true,
      },
      mocks: {
        $t: jest.fn((t) => t),
        $i18n: {
          locale: jest.fn(() => 'en'),
        },
        $apollo: {
          query: jest.fn(() => Promise.resolve({ data: { user } })),
        },
        // content.moderate ⇐ the isModerator test flag (component uses $can now)
        $can: (permission) => permission === 'content.moderate' && isModerator,
      },
    })
  }

  it('renders anonymous user', () => {
    const wrapper = Wrapper({ user: null })
    expect(wrapper.container).toMatchSnapshot()
  })

  describe('given an user', () => {
    // The two lines keep their styling; only what they show is swapped.
    describe('with nameFirst', () => {
      it('shows the name on the prominent line and the slug below', () => {
        const wrapper = Wrapper({ nameFirst: true })
        expect(wrapper.container.querySelector('.slug').textContent).toBe('Tilda Swinton')
        expect(wrapper.container.querySelector('.name').textContent).toBe('@tilda-swinton')
      })

      it('shows just the name when the slug is hidden', () => {
        const wrapper = Wrapper({ nameFirst: true, showSlug: false })
        expect(wrapper.container.querySelector('.slug')).toBeNull()
        expect(wrapper.container.querySelector('.name').textContent).toBe('Tilda Swinton')
      })
    })

    describe('without linkToProfile, on touch screen', () => {
      let wrapper
      beforeEach(() => {
        wrapper = Wrapper({ withLinkToProfile: false, onTouchScreen: true })
      })

      it('renders', () => {
        expect(wrapper.container).toMatchSnapshot()
      })

      describe('when clicking the user name', () => {
        beforeEach(async () => {
          const userName = screen.getByText('Tilda Swinton')
          await fireEvent.click(userName)
          await waitForPopover()
        })

        it('renders the popover', () => {
          // Its content sits under <body> while open.
          expect(document.body.querySelector('user-avatar-popover-stub')).not.toBeNull()
        })
      })

      describe('when clicking the user avatar', () => {
        beforeEach(async () => {
          const userAvatar = screen.getByLabelText('Tilda Swinton')
          await fireEvent.click(userAvatar)
          await waitForPopover()
        })

        it('renders the popover', () => {
          // Its content sits under <body> while open.
          expect(document.body.querySelector('user-avatar-popover-stub')).not.toBeNull()
        })
      })
    })

    describe('with linkToProfile, on touch screen', () => {
      let wrapper
      beforeEach(() => {
        wrapper = Wrapper({ withLinkToProfile: true, onTouchScreen: true })
      })

      it('renders', () => {
        expect(wrapper.container).toMatchSnapshot()
      })

      describe('when clicking the user name', () => {
        beforeEach(async () => {
          const userName = screen.getByText('Tilda Swinton')
          await fireEvent.click(userName)
        })

        it('renders the popover', () => {
          // Its content sits under <body> while open.
          expect(document.body.querySelector('user-avatar-popover-stub')).not.toBeNull()
        })
      })
    })

    describe('without linkToProfile, on desktop', () => {
      let wrapper
      beforeEach(() => {
        wrapper = Wrapper({ withLinkToProfile: false, onTouchScreen: false })
      })

      it('renders', () => {
        expect(wrapper.container).toMatchSnapshot()
      })

      describe('when hovering the user name', () => {
        beforeEach(async () => {
          const userName = screen.getByText('Tilda Swinton')
          // On the trigger itself: `mouseenter` does not bubble up from the name in it.
          await fireEvent.mouseEnter(userName.parentElement)
          await waitForPopover()
        })

        it('renders the popover', () => {
          // Its content sits under <body> while open.
          expect(document.body.querySelector('user-avatar-popover-stub')).not.toBeNull()
        })
      })

      describe('when hovering the user avatar', () => {
        beforeEach(async () => {
          const userAvatar = screen.getByLabelText('Tilda Swinton')
          await fireEvent.mouseEnter(userAvatar.closest('[data-test="avatarUserLink"]'))
          await waitForPopover()
        })

        it('renders the popover', () => {
          // Its content sits under <body> while open.
          expect(document.body.querySelector('user-avatar-popover-stub')).not.toBeNull()
        })
      })
    })

    describe('with linkToProfile, on desktop', () => {
      let wrapper
      beforeEach(() => {
        wrapper = Wrapper({ withLinkToProfile: true, onTouchScreen: false })
      })

      it('renders', () => {
        expect(wrapper.container).toMatchSnapshot()
      })

      describe('when hovering the user name', () => {
        beforeEach(async () => {
          const userName = screen.getByText('Tilda Swinton')
          // On the trigger itself: `mouseenter` does not bubble up from the name in it.
          await fireEvent.mouseEnter(userName.parentElement)
          await waitForPopover()
        })

        it('renders the popover', () => {
          // Its content sits under <body> while open.
          expect(document.body.querySelector('user-avatar-popover-stub')).not.toBeNull()
        })
      })
    })

    describe('avatar is disabled', () => {
      it('does not render the avatar', () => {
        const wrapper = Wrapper({ withAvatar: false })
        expect(wrapper.container).toMatchSnapshot()
      })
    })

    describe('user is deleted', () => {
      it('renders anonymous user', () => {
        const wrapper = Wrapper({ user: { ...userTilda, deleted: true } })
        expect(wrapper.container).toMatchSnapshot()
      })

      describe('even if the current user is a moderator', () => {
        it('renders anonymous user', () => {
          const wrapper = Wrapper({
            user: { ...userTilda, deleted: true },
            isModerator: true,
          })
          expect(wrapper.container).toMatchSnapshot()
        })
      })
    })

    describe('user is disabled', () => {
      it('renders anonymous user', () => {
        const wrapper = Wrapper({ user: { ...userTilda, disabled: true } })
        expect(wrapper.container).toMatchSnapshot()
      })

      describe('current user is a moderator', () => {
        it('renders user name', () => {
          const wrapper = Wrapper({ user: { ...userTilda, disabled: true }, isModerator: true })
          expect(wrapper.container).toMatchSnapshot()
        })
      })
    })
  })

  describe('dateTime slot forwarding', () => {
    it('forwards slot content to UserAvatarNonAnonymous', () => {
      const store = new Vuex.Store({
        getters: {
          'auth/user': () => ({}),
          'auth/isModerator': () => false,
        },
      })
      const { container } = render(UserAvatar, {
        localVue,
        store,
        propsData: {
          user: userTilda,
          dateTime: '2024-01-01T00:00:00Z',
        },
        slots: {
          dateTime: '<span class="edit-hint">edited</span>',
        },
        stubs: {
          NuxtLink: RouterLinkStub,
          'client-only': {
            render(h) {
              return h('div', this.$slots.default)
            },
          },
          'user-avatar-non-anonymous': {
            render(h) {
              return h('div', this.$slots.dateTime)
            },
          },
        },
        mocks: {
          $t: jest.fn((t) => t),
          $can: () => false,
        },
      })
      expect(container.querySelector('.edit-hint')).not.toBeNull()
    })
  })
})
