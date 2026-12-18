import { mount } from '@vue/test-utils'
import unsavedRoleDrafts from './unsavedRoleDrafts'

const localVue = global.localVue

// A screen as unsavedRoleDrafts sees one: only what it asks a page for.
const Screen = (data, methods = {}) =>
  mount(
    {
      mixins: [unsavedRoleDrafts],
      data: () => ({
        draftedRoleNames: [],
        activeRoleName: 'user',
        storedRightsOnScreen: [],
        draftRightsOnScreen: [],
        opened: [],
        ...data,
      }),
      methods: {
        draftedRoleLabel: (name) => `Label of ${name}`,
        openRole(name) {
          this.opened.push(name)
          this.activeRoleName = name
        },
        ...methods,
      },
      render: (h) => h('div'),
    },
    { localVue },
  ).vm

describe('unsavedRoleDrafts', () => {
  describe('the rights of the role on screen its draft changed', () => {
    it('are the ones granted and the ones taken away', () => {
      const screen = Screen({
        draftedRoleNames: ['user'],
        storedRightsOnScreen: ['post.create', 'comment.create'],
        draftRightsOnScreen: ['comment.create', 'badge.manage'],
      })

      expect(screen.draftedRights).toEqual(['badge.manage', 'post.create'])
    })

    it('are none while the role on screen holds no draft', () => {
      const screen = Screen({
        draftedRoleNames: ['moderator'],
        storedRightsOnScreen: [],
        draftRightsOnScreen: ['post.create'],
      })

      expect(screen.draftedRights).toEqual([])
    })
  })

  it('marks exactly the roles that hold a draft', () => {
    const screen = Screen({ draftedRoleNames: ['user'] })

    expect(screen.isRoleDrafted({ name: 'user' })).toBe(true)
    expect(screen.isRoleDrafted({ name: 'moderator' })).toBe(false)
  })

  it('names the roles with a draft for the leave dialog, in the order the page gives', () => {
    const screen = Screen({ draftedRoleNames: ['user', 'moderator'] })

    expect(screen.unsavedChangesIn()).toEqual(['Label of user', 'Label of moderator'])
  })

  describe('"Stay" in the leave dialog', () => {
    it('opens the first role with a draft', () => {
      const screen = Screen({ draftedRoleNames: ['moderator', 'admin'], activeRoleName: 'owner' })

      screen.revealUnsavedChanges()

      expect(screen.opened).toEqual(['moderator'])
    })

    it('keeps the role on screen when it holds a draft itself', () => {
      const screen = Screen({ draftedRoleNames: ['moderator', 'user'], activeRoleName: 'user' })

      screen.revealUnsavedChanges()

      expect(screen.opened).toEqual([])
    })

    it('opens nothing when no role holds a draft', () => {
      const screen = Screen()

      screen.revealUnsavedChanges()

      expect(screen.opened).toEqual([])
    })
  })

  // e.g. a name typed for a new network role: no role's draft
  describe('with an unsaved edit that belongs to no role', () => {
    const withEditOutside = (data) => Screen(data, { unsavedOutsideRoles: () => true })

    it('names no role for the leave dialog, which then speaks of the page as a whole', () => {
      const screen = withEditOutside({ draftedRoleNames: ['user'] })

      expect(screen.unsavedChangesIn()).toEqual([])
    })

    it('leaves the screen as it is on "Stay"', () => {
      const screen = withEditOutside({ draftedRoleNames: ['moderator'], activeRoleName: 'owner' })

      screen.revealUnsavedChanges()

      expect(screen.opened).toEqual([])
    })

    it('still marks the roles and the rights their drafts changed', () => {
      const screen = withEditOutside({
        draftedRoleNames: ['user'],
        storedRightsOnScreen: [],
        draftRightsOnScreen: ['post.create'],
      })

      expect(screen.isRoleDrafted({ name: 'user' })).toBe(true)
      expect(screen.draftedRights).toEqual(['post.create'])
    })
  })

  it('names the roles as usual when the page has no such edit just now', () => {
    const screen = Screen({ draftedRoleNames: ['user'] }, { unsavedOutsideRoles: () => false })

    expect(screen.unsavedChangesIn()).toEqual(['Label of user'])
  })
})
