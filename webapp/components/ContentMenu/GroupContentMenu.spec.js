import GroupContentMenu from './GroupContentMenu.vue'
import { render, screen, fireEvent } from '@testing-library/vue'
import { groupRights } from '~/test/groupRightsFixture'

const localVue = global.localVue

const stubs = {
  'router-link': {
    template: '<span><slot /></span>',
  },
}

describe('GroupContentMenu', () => {
  let mocks

  beforeEach(() => {
    mocks = {
      $t: jest.fn((s) => s),
    }
  })

  // The menu renders its entries only while open: open it, as a click on its button does.
  const Wrapper = async (propsData) => {
    const wrapper = render(GroupContentMenu, { propsData, mocks, localVue, stubs })
    const button = wrapper.container.querySelector('[data-test="group-menu-button"]')
    if (button) await fireEvent.click(button)
    return wrapper
  }
  const openMenu = () =>
    document.body.querySelector('.os-popover__content[data-open] .group-menu-popover')

  it('renders as groupTeaser', async () => {
    await Wrapper({ usage: 'groupTeaser', group: { id: 'groupid' } })
    expect(openMenu()).toMatchSnapshot()
  })

  it('renders as groupProfile, not muted', async () => {
    await Wrapper({
      usage: 'groupProfile',
      group: { ...groupRights('usual'), isMutedByMe: false, id: 'groupid' },
    })
    expect(openMenu()).toMatchSnapshot()
  })

  it('renders as groupProfile, muted', async () => {
    await Wrapper({
      usage: 'groupProfile',
      group: { ...groupRights('usual'), isMutedByMe: true, id: 'groupid' },
    })
    expect(openMenu()).toMatchSnapshot()
  })

  it('renders as groupProfile when I am the owner', async () => {
    await Wrapper({
      usage: 'groupProfile',
      group: { ...groupRights('owner'), id: 'groupid' },
    })
    expect(openMenu()).toMatchSnapshot()
  })

  describe('for somebody who is not a member', () => {
    it('renders nothing while there is nothing in it for them', async () => {
      const wrapper = await Wrapper({
        usage: 'groupProfile',
        group: { ...groupRights(null), isMutedByMe: false, id: 'groupid' },
      })
      expect(wrapper.container.querySelector('.content-menu')).toBeNull()
    })

    it('offers what a network admin acting in the group holds, and no muting', async () => {
      // An elevation: rights over the group without a membership in it.
      await Wrapper({
        usage: 'groupProfile',
        group: {
          myGroupRole: null,
          myGroupPermissions: ['group.read', 'group.settings.manage', 'group.role.manage'],
          isMutedByMe: false,
          id: 'groupid',
        },
      })
      expect(screen.getByText('admin.settings.name')).toBeTruthy()
      expect(screen.getByText('group.rights.title')).toBeTruthy()
      expect(screen.queryByText('group.contentMenu.muteGroup')).toBeNull()
    })
  })

  describe('mute button', () => {
    it('emits mute', async () => {
      const wrapper = await Wrapper({
        usage: 'groupProfile',
        group: { ...groupRights('usual'), isMutedByMe: false, id: 'groupid' },
      })
      const muteButton = screen.getByText('group.contentMenu.muteGroup')
      await fireEvent.click(muteButton)
      expect(wrapper.emitted().mute).toBeTruthy()
    })
  })

  describe('unmute button', () => {
    it('emits unmute', async () => {
      const wrapper = await Wrapper({
        usage: 'groupProfile',
        group: { ...groupRights('usual'), isMutedByMe: true, id: 'groupid' },
      })
      const muteButton = screen.getByText('group.contentMenu.unmuteGroup')
      await fireEvent.click(muteButton)
      expect(wrapper.emitted().unmute).toBeTruthy()
    })
  })
})
