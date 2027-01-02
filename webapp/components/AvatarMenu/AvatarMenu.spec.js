import { mount } from '@vue/test-utils'
import Vuex from 'vuex'
import AvatarMenu from './AvatarMenu.vue'

const localVue = global.localVue

const stubs = {
  'nuxt-link': true,
  'router-link': true,
}

describe('AvatarMenu.vue', () => {
  let propsData, getters, wrapper, mocks

  beforeEach(() => {
    propsData = {}
    mocks = {
      $route: {
        path: '',
      },
      $router: {
        resolve: jest.fn(() => {
          return { href: '/profile/u343/matt' }
        }),
      },
      $t: jest.fn((a) => a),
      // Groups feature on by default; the "off" case flips this.
      $policy: { get: jest.fn(() => true) },
    }
    getters = {
      'auth/user': () => {
        return { id: 'u343', name: 'Matt' }
      },
    }
  })

  const Wrapper = () => {
    const store = new Vuex.Store({
      getters,
    })
    return mount(AvatarMenu, { propsData, localVue, store, mocks, stubs })
  }

  describe('mount', () => {
    // The menu renders its entries only while open: open it, as a click on the avatar does.
    beforeEach(async () => {
      wrapper = Wrapper()
      await wrapper.find('.avatar-menu-trigger').trigger('click')
    })

    it('renders the AvatarImage component', () => {
      expect(wrapper.find('.avatar-image').exists()).toBe(true)
    })

    // The owner reads translated, like a group's owner; any other role keeps its title-cased name.
    describe('the role under the name', () => {
      const roleLine = async (roleName) => {
        getters['auth/user'] = () => ({ id: 'u343', name: 'Matt', roleName })
        const menu = Wrapper()
        await menu.find('.avatar-menu-trigger').trigger('click')
        return menu.find('.avatar-menu-popover p')
      }

      it('names the owner translated', async () => {
        expect((await roleLine('owner')).text()).toBe('networkRoles.owner')
      })

      it('names another role by its title-cased name', async () => {
        expect((await roleLine('moderator')).text()).toBe('Moderator')
      })

      it('names nothing for the baseline user', async () => {
        expect((await roleLine('user')).exists()).toBe(false)
      })
    })

    describe('given a userName', () => {
      it('displays the userName', () => {
        expect(wrapper.find('b').text()).toEqual('Matt')
      })
    })

    describe('no userName', () => {
      beforeEach(async () => {
        getters = {
          'auth/user': () => {
            return { id: 'u343' }
          },
        }
        wrapper = Wrapper()
        await wrapper.find('.avatar-menu-trigger').trigger('click')
      })

      it('displays anonymous user', () => {
        expect(wrapper.find('b').text()).toEqual('profile.userAnonym')
      })
    })

    describe('menu items', () => {
      beforeEach(async () => {
        getters = {
          'auth/user': () => {
            return { id: 'u343', slug: 'matt' }
          },
          'auth/canAccessModeration': () => false,
          'auth/isAdmin': () => false,
        }
        wrapper = Wrapper()
        await wrapper.find('.avatar-menu-trigger').trigger('click')
      })

      describe('role user', () => {
        it('displays a link to user profile', () => {
          const profileLink = wrapper
            .findAll('.os-menu-item span')
            .at(wrapper.vm.routes.findIndex((route) => route.path === '/profile/u343/matt'))
          expect(profileLink.exists()).toBe(true)
        })

        it('displays a link to "Groups"', () => {
          const profileLink = wrapper
            .findAll('.os-menu-item span')
            .at(wrapper.vm.routes.findIndex((route) => route.path === '/groups'))
          expect(profileLink.exists()).toBe(true)
        })

        it('displays a link to the notifications page', () => {
          const notificationsLink = wrapper
            .findAll('.os-menu-item span')
            .at(wrapper.vm.routes.findIndex((route) => route.path === '/notifications'))
          expect(notificationsLink.exists()).toBe(true)
        })

        it('displays a link to the settings page', () => {
          const settingsLink = wrapper
            .findAll('.os-menu-item span')
            .at(wrapper.vm.routes.findIndex((route) => route.path === '/settings'))
          expect(settingsLink.exists()).toBe(true)
        })

        // Logging out included, in a menu of its own below the line.
        it('displays a total of 7 links', () => {
          const allLinks = wrapper.findAll('.os-menu-item')
          expect(allLinks).toHaveLength(7)
        })

        it('displays logging out last, in the danger colour', () => {
          const links = wrapper.findAll('.os-menu-item-link')
          const logout = links.at(links.length - 1)
          expect(logout.attributes('to')).toBe('/logout')
          expect(logout.text()).toBe('login.logout')
          expect(logout.classes()).toContain('[--os-menu-item-color:var(--color-danger)]')
        })

        describe('when the groups feature is disabled', () => {
          beforeEach(async () => {
            mocks.$policy = { get: jest.fn(() => false) }
            wrapper = Wrapper()
            await wrapper.find('.avatar-menu-trigger').trigger('click')
          })

          it('hides the groups link (one fewer)', () => {
            expect(wrapper.vm.routes.some((route) => route.path === '/groups')).toBe(false)
            expect(wrapper.findAll('.os-menu-item')).toHaveLength(6)
          })
        })
      })

      describe('role moderator', () => {
        beforeEach(async () => {
          getters = {
            'auth/user': () => {
              return { id: 'u343', slug: 'matt' }
            },
            'auth/canAccessModeration': () => true,
            'auth/isAdmin': () => false,
          }
          wrapper = Wrapper()
          await wrapper.find('.avatar-menu-trigger').trigger('click')
        })

        it('displays a link to moderation page', () => {
          const moderationLink = wrapper
            .findAll('.os-menu-item span')
            .at(wrapper.vm.routes.findIndex((route) => route.path === '/moderation'))
          expect(moderationLink.exists()).toBe(true)
        })

        it('displays a total of 8 links', () => {
          const allLinks = wrapper.findAll('.os-menu-item')
          expect(allLinks).toHaveLength(8)
        })
      })

      describe('role admin', () => {
        beforeEach(async () => {
          getters = {
            'auth/user': () => {
              return { id: 'u343', slug: 'matt' }
            },
            'auth/canAccessModeration': () => true,
            'auth/isAdmin': () => true,
          }
          wrapper = Wrapper()
          await wrapper.find('.avatar-menu-trigger').trigger('click')
        })

        it('displays a link to admin page', () => {
          const adminLink = wrapper
            .findAll('.os-menu-item span')
            .at(wrapper.vm.routes.findIndex((route) => route.path === '/admin'))
          expect(adminLink.exists()).toBe(true)
        })

        it('displays a total of 9 links', () => {
          const allLinks = wrapper.findAll('.os-menu-item')
          expect(allLinks).toHaveLength(9)
        })
      })

      describe('active entry', () => {
        const activeEntries = async (path) => {
          mocks.$route.path = path
          wrapper = Wrapper()
          await wrapper.find('.avatar-menu-trigger').trigger('click')
          return wrapper.findAll('.os-menu-item--active').wrappers.map((link) => link.text())
        }

        it('highlights "Groups" on a group page', async () => {
          expect(await activeEntries('/groups/g1/school-for-citizens')).toEqual([
            'header.avatarMenu.groups',
          ])
        })

        it('highlights the section of a subpage, e.g. "Settings"', async () => {
          expect(await activeEntries('/settings/my-email-address')).toEqual(['settings.name'])
        })

        it('highlights "My profile" on the own profile', async () => {
          expect(await activeEntries('/profile/u343/matt')).toEqual(['header.avatarMenu.myProfile'])
        })

        it('highlights nothing on someone else’s profile', async () => {
          expect(await activeEntries('/profile/u7/jenny')).toEqual([])
        })

        it('highlights nothing on a page outside the menu', async () => {
          expect(await activeEntries('/post/p1/some-post')).toEqual([])
        })
      })
    })
  })
})
