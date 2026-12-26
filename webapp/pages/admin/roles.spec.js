import { mount } from '@vue/test-utils'
import { warnIfBlocked } from '~/utils/reloadGuard'
import Roles from './roles.vue'

const localVue = global.localVue

const stubs = {
  // Render slot content so the inner role sections appear.
  OsCard: { template: '<div><slot /></div>' },
  OsButton: { template: '<button v-on="$listeners"><slot /></button>' },
  'nuxt-link': { props: ['to'], template: '<a><slot /></a>' },
}

const permissionCatalog = [
  { key: 'badge.manage', group: 'moderation', description: 'Grant badges' },
  { key: 'post.create', group: 'content', description: 'Create posts' },
]

const roles = [
  { name: 'owner', protected: true, permissions: [], memberCount: 1 },
  {
    name: 'badge-setter',
    protected: false,
    permissions: ['badge.manage'],
    memberCount: 2,
  },
  {
    name: 'user',
    protected: false,
    permissions: ['post.create'],
    memberCount: 5,
  },
]

describe('admin/roles.vue', () => {
  let mutate

  const Wrapper = () => {
    mutate = jest.fn().mockResolvedValue({})
    const mocks = {
      $t: jest.fn((key, args) => (args ? `${key}:${JSON.stringify(args)}` : key)),
      $toast: { error: jest.fn(), success: jest.fn() },
      // A store of its own for the reload blocker (mixins/blockReloadWhileUnsaved.js).
      $store: {},
      $apollo: {
        mutate,
        queries: { roles: { refetch: jest.fn().mockResolvedValue() } },
      },
    }
    const wrapper = mount(Roles, {
      localVue,
      mocks,
      stubs,
      data: () => ({ roles, permissionCatalog }),
    })
    // The apollo result() hook (which builds the editable drafts + selects the
    // default active role) does not fire with a mocked $apollo, so build explicitly.
    wrapper.vm.buildForms()
    return wrapper
  }

  it('locks the tabs of the roles that cannot be renamed or deleted: owner and user', () => {
    // `user` is the baseline everybody holds — as fixed as `owner`, which is the only one that
    // is `protected`.
    const wrapper = Wrapper()
    const locked = (name) =>
      wrapper.find(`[data-test="role-tab-${name}"] .role-tab__badge`).exists()

    expect(locked('owner')).toBe(true)
    expect(locked('user')).toBe(true)
    expect(locked('badge-setter')).toBe(false)
  })

  // The fixed roles read translated — owner as "Inhaber", like a group's owner; a custom role as
  // the name it was given.
  it('names the fixed roles translated and every other role by its name', async () => {
    const wrapper = Wrapper()

    expect(wrapper.find('[data-test="role-tab-owner"]').text()).toContain('networkRoles.owner')
    expect(wrapper.find('[data-test="role-tab-user"]').text()).toContain('networkRoles.user')
    expect(wrapper.find('[data-test="role-tab-badge-setter"]').text()).toContain('badge-setter')

    wrapper.vm.setActive('owner')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('.role__name').text()).toContain('networkRoles.owner')
  })

  it('renders a switcher tab for every role', () => {
    const wrapper = Wrapper()
    expect(wrapper.find('[data-test="role-tab-owner"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="role-tab-badge-setter"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="role-tab-user"]').exists()).toBe(true)
  })

  it('shows only the active role at a time, defaulting to the lowest-privilege (user) role', () => {
    const wrapper = Wrapper()
    // Display order is reversed (lowest-privilege first), so the baseline `user` role
    // leads and is selected by default; the protected `owner` failsafe trails.
    expect(wrapper.vm.activeRoleName).toBe('user')
    expect(wrapper.find('[data-test="role-user"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="role-owner"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="role-badge-setter"]').exists()).toBe(false)
  })

  it('orders the role tabs lowest-privilege first (user … owner)', () => {
    const wrapper = Wrapper()
    // Assert the full visible tab order straight from the DOM (the role-tab buttons only,
    // not the add button / container), so a regression in the rendered order is caught.
    const tabOrder = wrapper
      .findAll('[data-test^="role-tab-"]')
      .wrappers.map((w) => w.attributes('data-test'))
    expect(tabOrder).toEqual(['role-tab-user', 'role-tab-badge-setter', 'role-tab-owner'])
  })

  it('switches the active role when another tab is clicked', async () => {
    const wrapper = Wrapper()
    await wrapper.find('[data-test="role-tab-badge-setter"]').trigger('click')
    expect(wrapper.vm.activeRoleName).toBe('badge-setter')
    expect(wrapper.find('[data-test="role-badge-setter"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="role-owner"]').exists()).toBe(false)
  })

  it('shows a disabled save + delete (with a hint) for the protected owner role', async () => {
    const wrapper = Wrapper()
    wrapper.vm.setActive('owner')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-test="role-owner-save"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="role-owner-delete"]').exists()).toBe(true)
    expect(wrapper.vm.saveDisabled(roles[0])).toBe(true)
    expect(wrapper.vm.canDelete(roles[0])).toBe(false)
    expect(wrapper.vm.saveHint(roles[0])).toBeTruthy()
    expect(wrapper.vm.deleteHint(roles[0])).toBeTruthy()
  })

  it('shows the owner permissions all checked and disabled', async () => {
    const wrapper = Wrapper()
    wrapper.vm.setActive('owner')
    await wrapper.vm.$nextTick()
    expect(Object.values(wrapper.vm.forms.owner.permissions).every(Boolean)).toBe(true)
    const checkbox = wrapper.find('[data-test="role-owner-perm-badge.manage"]')
    expect(checkbox.attributes('disabled')).toBeDefined()
  })

  it('disables a permission whose feature gate is closed and shows a note', async () => {
    // The backend marks a right unavailable (available: false) when its feature isn't
    // configured (e.g. video conferencing). The admin must not be able to grant it.
    const gatedCatalog = [
      { key: 'post.create', group: 'content', description: 'Create posts', available: true },
      {
        key: 'videoCall.create_open',
        group: 'communication',
        description: 'Start a public call',
        gatedBy: 'videoConference',
        available: false,
      },
    ]
    const wrapper = mount(Roles, {
      localVue,
      mocks: {
        $t: jest.fn((key) => key),
        $toast: { error: jest.fn(), success: jest.fn() },
        $apollo: { mutate: jest.fn(), queries: { roles: { refetch: jest.fn() } } },
      },
      stubs,
      data: () => ({ roles, permissionCatalog: gatedCatalog }),
    })
    wrapper.vm.buildForms()
    wrapper.vm.setActive('user') // a non-protected role, so disabling is gate-driven only
    await wrapper.vm.$nextTick()
    // Resolve each permission's row (the label wrapping its checkbox) so assertions are
    // scoped to the right permission, not the page at large.
    const rowOf = (key) =>
      wrapper
        .findAll('.perm-row')
        .wrappers.find((row) => row.find(`[data-test="role-user-perm-${key}"]`).exists())
    const gatedRow = rowOf('videoCall.create_open')
    const openRow = rowOf('post.create')
    // The gated right is disabled and carries the "not configured" note…
    expect(gatedRow.find('input').attributes('disabled')).toBeDefined()
    // The note (and its deep-link into the policy tab) now comes from the shared matrix.
    expect(gatedRow.find('.perm-row__note').exists()).toBe(true)
    // …the ungated one stays editable and shows no note.
    expect(openRow.find('input').attributes('disabled')).toBeUndefined()
    expect(openRow.find('.perm-row__note').exists()).toBe(false)
  })

  it('preserves unsaved edits when forms are rebuilt by a live refetch', async () => {
    // A permissionsChanged signal (role change elsewhere, or a gate-policy toggle)
    // refetches and rebuilds forms. An editable role with in-progress edits must keep
    // them; a clean role refreshes from the server.
    const wrapper = Wrapper()
    wrapper.vm.setActive('user')
    // user starts with only post.create; tick badge.manage on (now dirty, unsaved).
    wrapper.vm.forms.user.permissions['badge.manage'] = true
    expect(wrapper.vm.isDirty(roles.find((r) => r.name === 'user'))).toBe(true)
    // A rebuild (as a live refetch would trigger) must not clobber the edit.
    wrapper.vm.buildForms()
    expect(wrapper.vm.forms.user.permissions['badge.manage']).toBe(true)
    // The untouched badge-setter role is rebuilt from the server set.
    expect(wrapper.vm.forms['badge-setter'].permissions['badge.manage']).toBe(true)
    expect(wrapper.vm.forms['badge-setter'].permissions['post.create']).toBe(false)
  })

  it('refreshes an untouched draft to the new server set on a live refetch (reactive checkboxes)', async () => {
    // Regression: another admin changes a role while this admin views it. The refetch moves
    // role.permissions; an untouched draft must adopt the new set (checkboxes update without
    // a reload). The bug preserved the stale draft because the changed server set alone
    // looked "dirty".
    const wrapper = Wrapper()
    wrapper.vm.setActive('badge-setter')
    // badge-setter starts with only badge.manage, no local edits.
    expect(wrapper.vm.forms['badge-setter'].permissions['badge.manage']).toBe(true)
    expect(wrapper.vm.forms['badge-setter'].permissions['post.create']).toBe(false)
    // Simulate the refetch result: the server now also grants post.create to badge-setter.
    wrapper.setData({
      roles: roles.map((r) =>
        r.name === 'badge-setter' ? { ...r, permissions: ['badge.manage', 'post.create'] } : r,
      ),
    })
    wrapper.vm.buildForms()
    // The untouched draft adopts the new set instead of keeping the stale one.
    expect(wrapper.vm.forms['badge-setter'].permissions['badge.manage']).toBe(true)
    expect(wrapper.vm.forms['badge-setter'].permissions['post.create']).toBe(true)
    // An untouched draft refreshing is not a conflict.
    expect(wrapper.vm.conflicts['badge-setter']).toBeFalsy()
  })

  // `role.manage` shapes every role but the protected owner freely: rights removed and added,
  // whoever the role ranks above — the backend accepts exactly that.
  describe('what the viewer may change', () => {
    const mountAs = (ownRoleName, extraRoles = []) => {
      const wrapper = mount(Roles, {
        localVue,
        stubs,
        mocks: {
          $t: jest.fn((key) => key),
          $toast: { error: jest.fn(), success: jest.fn() },
          $apollo: { mutate: jest.fn(), queries: { roles: { refetch: jest.fn() } } },
          $store: { getters: { 'auth/user': { roleName: ownRoleName } } },
        },
        data: () => ({ roles: [...roles, ...extraRoles], permissionCatalog }),
      })
      wrapper.vm.buildForms()
      return wrapper
    }
    const above = { name: 'admin', protected: false, permissions: ['badge.manage'], memberCount: 1 }
    const right = { key: 'policy.manage', available: true }

    it('lets the viewer change and rename a role above their own, and switch any right in it', () => {
      const { vm } = mountAs('moderator')

      expect(vm.mayChange(above)).toBe(true)
      expect(vm.canRename(above)).toBe(true)
      expect(vm.saveHint(above)).toBe('')
      expect(vm.mayToggle(above, right)).toBe(true)
      expect(vm.permissionHint(above, right)).toBeNull()
    })

    // Ranked above the viewer is not the same as fixed: the lock says nobody may rename or delete
    // the role, and only owner and user are like that.
    it('does not lock the tab of a role above the viewer', () => {
      const wrapper = mountAs('moderator', [above])

      expect(wrapper.find('[data-test="role-tab-admin"]').exists()).toBe(true)
      expect(wrapper.find('[data-test="role-tab-admin"] .role-tab__badge').exists()).toBe(false)
    })

    // Deleting takes nobody's rights: an empty role goes, whoever it ranks above.
    it('lets the viewer delete a role above them once it is empty', () => {
      const { vm } = mountAs('moderator')

      expect(vm.canDelete({ ...above, memberCount: 0 })).toBe(true)
      expect(vm.deleteHint({ ...above, memberCount: 0 })).toBe('')
      expect(vm.canDelete(above)).toBe(false)
      expect(vm.deleteHint(above)).toBe('admin.roles.cannotDeleteHasMembers')
    })

    it('still switches off a right whose feature is not there, with that reason', () => {
      const { vm } = mountAs('moderator')
      const unavailable = { ...right, available: false }

      expect(vm.mayToggle(above, unavailable)).toBe(false)
      expect(vm.permissionHint(above, unavailable)).toBe('admin.roles.permUnavailable')
    })

    it('leaves the owner role read-only, with the protected hint', () => {
      const { vm } = mountAs('moderator')

      expect(vm.mayChange(roles[0])).toBe(false)
      expect(vm.mayToggle(roles[0], right)).toBe(false)
      expect(vm.saveHint(roles[0])).toBe('admin.roles.protectedHint')
    })
  })

  describe('concurrent-edit conflicts', () => {
    // Put badge-setter into a conflict: locally edit it, then a refetch brings a server
    // set that another admin moved (badge.manage removed) under the edit.
    const intoConflict = async () => {
      const wrapper = Wrapper()
      wrapper.vm.setActive('badge-setter')
      wrapper.vm.forms['badge-setter'].permissions['post.create'] = true // local, unsaved
      wrapper.setData({
        roles: roles.map((r) => (r.name === 'badge-setter' ? { ...r, permissions: [] } : r)),
      })
      wrapper.vm.buildForms()
      await wrapper.vm.$nextTick()
      return wrapper
    }

    it('flags a conflict but keeps the draft, and highlights the other admin’s change', async () => {
      const wrapper = await intoConflict()
      expect(wrapper.vm.conflicts['badge-setter']).toBe(true)
      // The unsaved local edit survives (never silently clobbered).
      expect(wrapper.vm.forms['badge-setter'].permissions['post.create']).toBe(true)
      // The highlight marks what the OTHER admin changed (baseline → server), not my edit.
      expect(wrapper.vm.conflictDiff).toEqual({ 'badge.manage': 'removed' })
      expect(wrapper.vm.matrixDiff['badge.manage']).toBe('removed')
      // The banner renders with its resolve/keep actions.
      expect(wrapper.find('[data-test="role-badge-setter-conflict"]').exists()).toBe(true)
      expect(wrapper.find('[data-test="role-badge-setter-conflict-load"]').exists()).toBe(true)
      expect(wrapper.find('[data-test="role-badge-setter-conflict-keep"]').exists()).toBe(true)
    })

    it('highlights a permission the other admin ADDED (added branch of the diff)', async () => {
      const wrapper = Wrapper()
      wrapper.vm.setActive('badge-setter')
      // Local edit: untick badge.manage (so the draft is dirty and preserved).
      wrapper.vm.forms['badge-setter'].permissions['badge.manage'] = false
      // Remote: another admin GRANTS post.create (not in this draft's baseline).
      wrapper.setData({
        roles: roles.map((r) =>
          r.name === 'badge-setter' ? { ...r, permissions: ['badge.manage', 'post.create'] } : r,
        ),
      })
      wrapper.vm.buildForms()
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.conflicts['badge-setter']).toBe(true)
      // The newly-granted permission is marked 'added'; the unchanged one is not in the diff.
      expect(wrapper.vm.conflictDiff).toEqual({ 'post.create': 'added' })
      expect(wrapper.vm.matrixDiff['post.create']).toBe('added')
    })

    it('does not flag a conflict when the draft matches what another admin already saved', async () => {
      const wrapper = Wrapper()
      wrapper.vm.setActive('badge-setter')
      // Local edit: grant post.create.
      wrapper.vm.forms['badge-setter'].permissions['post.create'] = true
      // Another admin saved the SAME change — the server set now equals our draft.
      wrapper.setData({
        roles: roles.map((r) =>
          r.name === 'badge-setter' ? { ...r, permissions: ['badge.manage', 'post.create'] } : r,
        ),
      })
      wrapper.vm.buildForms()
      await wrapper.vm.$nextTick()
      // Draft == new server set → nothing to reconcile, no banner (no phantom conflict).
      expect(wrapper.vm.conflicts['badge-setter']).toBeFalsy()
      expect(wrapper.find('[data-test="role-badge-setter-conflict"]').exists()).toBe(false)
      // The edit is retained.
      expect(wrapper.vm.forms['badge-setter'].permissions['post.create']).toBe(true)
    })

    it('clears the conflict when the server reverts to the draft’s baseline (change undone)', async () => {
      const wrapper = await intoConflict() // draft edited; server removed badge.manage
      expect(wrapper.vm.conflicts['badge-setter']).toBe(true)
      // The other admin's change is undone: the server bounces back to the original set.
      wrapper.setData({
        roles: roles.map((r) =>
          r.name === 'badge-setter' ? { ...r, permissions: ['badge.manage'] } : r,
        ),
      })
      wrapper.vm.buildForms()
      await wrapper.vm.$nextTick()
      // No divergence from the baseline remains → banner clears on its own.
      expect(wrapper.vm.conflicts['badge-setter']).toBeFalsy()
      expect(wrapper.find('[data-test="role-badge-setter-conflict"]').exists()).toBe(false)
      // My unsaved edit survives (still dirty vs the server set, so Save stays enabled).
      expect(wrapper.vm.forms['badge-setter'].permissions['post.create']).toBe(true)
      expect(wrapper.vm.isDirty(wrapper.vm.roles.find((r) => r.name === 'badge-setter'))).toBe(true)
    })

    it('loadServerVersion discards local edits, rebuilds from the server, clears the banner', async () => {
      const wrapper = await intoConflict()
      expect(wrapper.find('[data-test="role-badge-setter-conflict"]').exists()).toBe(true)
      wrapper.vm.loadServerVersion('badge-setter')
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.conflicts['badge-setter']).toBe(false)
      // The banner is gone from the DOM (not just the computed).
      expect(wrapper.find('[data-test="role-badge-setter-conflict"]').exists()).toBe(false)
      // Rebuilt from the server set ([]) — both my edit and the removed permission are gone.
      expect(wrapper.vm.forms['badge-setter'].permissions['post.create']).toBe(false)
      expect(wrapper.vm.forms['badge-setter'].permissions['badge.manage']).toBe(false)
      expect(wrapper.vm.conflictDiff).toEqual({})
    })

    it('dismissConflict hides the banner but keeps the draft (keep editing)', async () => {
      const wrapper = await intoConflict()
      expect(wrapper.find('[data-test="role-badge-setter-conflict"]').exists()).toBe(true)
      wrapper.vm.dismissConflict('badge-setter')
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.conflicts['badge-setter']).toBe(false)
      // The banner is gone from the DOM (not just the computed), but the edit is kept.
      expect(wrapper.find('[data-test="role-badge-setter-conflict"]').exists()).toBe(false)
      expect(wrapper.vm.forms['badge-setter'].permissions['post.create']).toBe(true)
    })

    it('does not re-raise a dismissed conflict on a rebuild without a new server change', async () => {
      const wrapper = await intoConflict()
      wrapper.vm.dismissConflict('badge-setter')
      // A further refetch echoing the SAME (already-acknowledged) server set must not
      // re-pop the banner, while the draft stays preserved.
      wrapper.vm.buildForms()
      expect(wrapper.vm.conflicts['badge-setter']).toBeFalsy()
      expect(wrapper.vm.forms['badge-setter'].permissions['post.create']).toBe(true)
    })

    it('re-raises the conflict when the server moves again after a dismiss', async () => {
      const wrapper = await intoConflict()
      wrapper.vm.dismissConflict('badge-setter')
      wrapper.vm.buildForms()
      expect(wrapper.vm.conflicts['badge-setter']).toBeFalsy()
      // A genuinely NEW remote move (server set changes again) raises the banner anew.
      wrapper.setData({
        roles: roles.map((r) =>
          r.name === 'badge-setter' ? { ...r, permissions: ['post.create'] } : r,
        ),
      })
      wrapper.vm.buildForms()
      expect(wrapper.vm.conflicts['badge-setter']).toBe(true)
    })

    it('does not mistake the admin’s own save for a conflict', async () => {
      const wrapper = Wrapper()
      wrapper.vm.setActive('badge-setter')
      wrapper.vm.forms['badge-setter'].permissions['post.create'] = true
      await wrapper.vm.saveRole(roles.find((r) => r.name === 'badge-setter'))
      // performSave advanced the baseline to the saved set; the refetch that echoes our own
      // write back must not raise a conflict.
      wrapper.setData({
        roles: roles.map((r) =>
          r.name === 'badge-setter' ? { ...r, permissions: ['badge.manage', 'post.create'] } : r,
        ),
      })
      wrapper.vm.buildForms()
      expect(wrapper.vm.conflicts['badge-setter']).toBeFalsy()
    })
  })

  it('refreshFromServer refetches the catalog and roles (live availability update)', () => {
    const wrapper = Wrapper()
    const permissionCatalog = { refetch: jest.fn() }
    const rolesQ = { refetch: jest.fn() }
    wrapper.vm.$apollo.queries = { permissionCatalog, roles: rolesQ }
    wrapper.vm.refreshFromServer()
    expect(permissionCatalog.refetch).toHaveBeenCalledTimes(1)
    expect(rolesQ.refetch).toHaveBeenCalledTimes(1)
  })

  it('rebuilds the owner form once the catalog loads after the roles', async () => {
    // roles arrive before the permission catalog: forms are built against an empty
    // catalog first → owner would have no checked permissions until a rebuild.
    const wrapper = mount(Roles, {
      localVue,
      mocks: {
        $t: jest.fn((key) => key),
        $te: jest.fn(() => false),
        $toast: { error: jest.fn(), success: jest.fn() },
        $apollo: { mutate: jest.fn(), queries: { roles: { refetch: jest.fn() } } },
      },
      stubs,
      data: () => ({ roles, permissionCatalog: [] }),
    })
    wrapper.vm.buildForms()
    expect(Object.keys(wrapper.vm.forms.owner.permissions)).toHaveLength(0)
    // catalog arrives → its result() handler rebuilds the forms
    wrapper.setData({ permissionCatalog })
    wrapper.vm.buildForms()
    expect(Object.values(wrapper.vm.forms.owner.permissions).every(Boolean)).toBe(true)
    expect(Object.keys(wrapper.vm.forms.owner.permissions).length).toBeGreaterThan(0)
  })

  it('localizes group + permission labels, falling back to the catalog description', () => {
    const wrapper = Wrapper()
    const perm = { key: 'badge.manage', description: 'Grant badges' }
    // No translation present (mock $t returns the key): fall back to the description.
    expect(wrapper.vm.permLabel(perm)).toBe('Grant badges')
    expect(wrapper.vm.groupLabel('moderation')).toBe('moderation')
    // Translation present: look it up by the sanitised (dot-free) key.
    wrapper.vm.$t = (path) => `T:${path}`
    expect(wrapper.vm.permLabel(perm)).toBe('T:admin.roles.perm.badge_manage')
    // One namespace for both catalogs: a section heading reads the same whether the right is
    // network-wide or inside a group.
    expect(wrapper.vm.groupLabel('moderation')).toBe('T:permissions.sections.moderation')
  })

  it('links the member count to the user list filtered by that role', async () => {
    const wrapper = Wrapper()
    wrapper.vm.setActive('owner')
    await wrapper.vm.$nextTick()
    const link = wrapper.find('[data-test="role-owner-members"]')
    expect(link.exists()).toBe(true)
    expect(link.props('to')).toEqual({ name: 'admin-users', query: { q: 'role:owner' } })
  })

  it('previews the permission diff when hovering another role pill', async () => {
    const wrapper = Wrapper()
    wrapper.vm.setActive('badge-setter')
    await wrapper.vm.$nextTick()
    await wrapper.find('[data-test="role-tab-user"]').trigger('mouseenter')
    // active (badge-setter) has badge.manage but not post.create; user is the inverse.
    expect(wrapper.vm.hoverDiff).toEqual({
      'badge.manage': 'removed',
      'post.create': 'added',
    })
  })

  it('only allows deleting non-protected, non-baseline roles without members', () => {
    const wrapper = Wrapper()
    expect(wrapper.vm.canDelete(roles[0])).toBe(false) // owner (protected)
    expect(wrapper.vm.canDelete(roles[2])).toBe(false) // user (baseline)
    expect(wrapper.vm.canDelete(roles[1])).toBe(false) // badge-setter still has 2 members
    expect(wrapper.vm.canDelete({ name: 'empty', protected: false, memberCount: 0 })).toBe(true)
  })

  it('hints to reassign members before a role with members can be deleted', () => {
    const wrapper = Wrapper()
    // badge-setter has members → undeletable with the "reassign first" hint
    expect(wrapper.vm.deleteHint(roles[1])).toBe('admin.roles.cannotDeleteHasMembers')
    // an empty custom role is deletable → no hint
    expect(wrapper.vm.deleteHint({ name: 'empty', protected: false, memberCount: 0 })).toBe('')
  })

  it('tracks dirtiness when a permission is toggled', () => {
    const wrapper = Wrapper()
    expect(wrapper.vm.isDirty(roles[1])).toBe(false)
    wrapper.vm.forms['badge-setter'].permissions['post.create'] = true
    expect(wrapper.vm.isDirty(roles[1])).toBe(true)
  })

  // #11140: a draft survives a tab switch, and the matrix says which of its rights are unsaved.
  describe('the unsaved rights of the role on screen', () => {
    const mark = (key) => `[data-test="role-badge-setter-perm-drafted-${key}"]`

    it('marks a changed right, and only that one', async () => {
      const wrapper = Wrapper()
      wrapper.vm.setActive('badge-setter')
      wrapper.vm.forms['badge-setter'].permissions['post.create'] = true
      await wrapper.vm.$nextTick()

      expect(wrapper.find(mark('post.create')).attributes('aria-label')).toBe(
        'actions.unsavedChanges.title',
      )
      expect(wrapper.find(mark('badge.manage')).exists()).toBe(false)
    })

    it('drops the mark when the right is set back to what is stored', async () => {
      const wrapper = Wrapper()
      wrapper.vm.setActive('badge-setter')
      wrapper.vm.forms['badge-setter'].permissions['post.create'] = true
      await wrapper.vm.$nextTick()
      wrapper.vm.forms['badge-setter'].permissions['post.create'] = false
      await wrapper.vm.$nextTick()

      expect(wrapper.find('.perm-row__drafted').exists()).toBe(false)
    })

    it('marks nothing on the read-only owner', () => {
      const wrapper = Wrapper()
      wrapper.vm.setActive('owner')

      expect(wrapper.vm.draftedRights).toEqual([])
    })
  })

  describe('discarding changes', () => {
    const DISCARD = '[data-test="role-badge-setter-discard"]'

    it('offers discard only while the draft differs from the saved rights', async () => {
      const wrapper = Wrapper()
      wrapper.vm.setActive('badge-setter')
      await wrapper.vm.$nextTick()

      expect(wrapper.find(DISCARD).attributes('disabled')).toBeDefined()

      wrapper.vm.forms['badge-setter'].permissions['post.create'] = true
      await wrapper.vm.$nextTick()

      expect(wrapper.find(DISCARD).attributes('disabled')).toBeUndefined()
    })

    it('puts the saved rights back into the form, without saving', async () => {
      const wrapper = Wrapper()
      wrapper.vm.setActive('badge-setter')
      wrapper.vm.forms['badge-setter'].permissions['post.create'] = true
      wrapper.vm.forms['badge-setter'].permissions['badge.manage'] = false
      await wrapper.vm.$nextTick()
      await wrapper.find(DISCARD).trigger('click')

      expect(wrapper.vm.forms['badge-setter'].permissions).toEqual({
        'badge.manage': true,
        'post.create': false,
      })
      expect(wrapper.vm.isDirty(roles[1])).toBe(false)
      expect(mutate).not.toHaveBeenCalled()
    })

    it('settles a conflict the same way as loading the other admin`s version', async () => {
      const wrapper = Wrapper()
      wrapper.vm.setActive('badge-setter')
      wrapper.vm.forms['badge-setter'].permissions['post.create'] = true
      wrapper.setData({
        roles: roles.map((r) => (r.name === 'badge-setter' ? { ...r, permissions: [] } : r)),
      })
      wrapper.vm.buildForms()
      await wrapper.vm.$nextTick()

      expect(wrapper.vm.conflicts['badge-setter']).toBe(true)

      await wrapper.find(DISCARD).trigger('click')

      expect(wrapper.vm.conflicts['badge-setter']).toBe(false)
      expect(wrapper.vm.forms['badge-setter'].permissions['post.create']).toBe(false)
      expect(wrapper.vm.forms['badge-setter'].permissions['badge.manage']).toBe(false)
    })
  })

  it('saveRole sends the selected permissions to updateRole', async () => {
    const wrapper = Wrapper()
    wrapper.vm.forms['badge-setter'].permissions['post.create'] = true
    await wrapper.vm.saveRole(roles[1])
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: expect.objectContaining({
          name: 'badge-setter',
          permissions: expect.arrayContaining(['badge.manage', 'post.create']),
        }),
      }),
    )
  })

  describe('self-lockout warning', () => {
    const catalog = [{ key: 'role.manage', group: 'administration', description: 'Manage roles' }]
    const adminRole = {
      name: 'admin',
      protected: false,
      permissions: ['role.manage'],
      memberCount: 1,
    }

    // Mount with the auth context the warning depends on ($store roleName + $can).
    const LockoutWrapper = ({ ownRole = 'admin', canManage = true } = {}) => {
      const localMutate = jest.fn().mockResolvedValue({})
      const wrapper = mount(Roles, {
        localVue,
        mocks: {
          $t: jest.fn((key, args) => (args ? `${key}:${JSON.stringify(args)}` : key)),
          $toast: { error: jest.fn(), success: jest.fn() },
          $apollo: {
            mutate: localMutate,
            queries: { roles: { refetch: jest.fn().mockResolvedValue() } },
          },
          $store: { getters: { 'auth/user': { roleName: ownRole } } },
          $can: (permission) => canManage && permission === 'role.manage',
        },
        // Stub the modal itself — we assert on state/callbacks, not its rendering.
        stubs: { ...stubs, ConfirmModal: true },
        data: () => ({ roles: [adminRole], permissionCatalog: catalog }),
      })
      wrapper.vm.buildForms()
      return { wrapper, localMutate }
    }

    it('warns (and defers the save) when removing role.manage from the own role', async () => {
      const { wrapper, localMutate } = LockoutWrapper()
      wrapper.vm.forms.admin.permissions['role.manage'] = false
      const result = wrapper.vm.saveRole(adminRole)
      expect(result).toBeUndefined()
      expect(wrapper.vm.showConfirmModal).toBe(true)
      expect(localMutate).not.toHaveBeenCalled()
      // Confirming runs the actual mutation with the now-empty permission set.
      await wrapper.vm.confirmModalData.buttons.confirm.callback()
      expect(localMutate).toHaveBeenCalledWith(
        expect.objectContaining({
          variables: expect.objectContaining({ name: 'admin', permissions: [] }),
        }),
      )
    })

    it('saves directly when the own role keeps role.manage', async () => {
      const { wrapper, localMutate } = LockoutWrapper()
      await wrapper.vm.saveRole(adminRole) // role.manage still checked
      expect(wrapper.vm.showConfirmModal).toBe(false)
      expect(localMutate).toHaveBeenCalled()
    })

    it('does not warn when editing a role that is not the user own', () => {
      const { wrapper } = LockoutWrapper({ ownRole: 'someone-else' })
      wrapper.vm.forms.admin.permissions['role.manage'] = false
      expect(wrapper.vm.wouldLockSelfOut(adminRole)).toBe(false)
    })

    it('does not warn when the user does not currently hold role.manage', () => {
      const { wrapper } = LockoutWrapper({ canManage: false })
      wrapper.vm.forms.admin.permissions['role.manage'] = false
      expect(wrapper.vm.wouldLockSelfOut(adminRole)).toBe(false)
    })

    // Giving a role role.manage hands its holders every role but owner to shape: a soft confirm
    // that names the risks.
    describe('when a role gets role.manage', () => {
      const helper = { name: 'helper', protected: false, permissions: [], memberCount: 0 }
      const GrantWrapper = () => {
        const localMutate = jest.fn().mockResolvedValue({})
        const wrapper = mount(Roles, {
          localVue,
          mocks: {
            $t: jest.fn((key, args) => (args ? `${key}:${JSON.stringify(args)}` : key)),
            $toast: { error: jest.fn(), success: jest.fn() },
            $apollo: {
              mutate: localMutate,
              queries: { roles: { refetch: jest.fn().mockResolvedValue() } },
            },
            $store: { getters: { 'auth/user': { roleName: 'admin' } } },
            $can: (permission) => permission === 'role.manage',
          },
          stubs: { ...stubs, ConfirmModal: true },
          data: () => ({ roles: [adminRole, helper], permissionCatalog: catalog }),
        })
        wrapper.vm.buildForms()
        return { wrapper, localMutate }
      }

      it('warns about the risks and defers the save until confirmed', async () => {
        const { wrapper, localMutate } = GrantWrapper()
        wrapper.vm.forms.helper.permissions['role.manage'] = true

        expect(wrapper.vm.saveRole(helper)).toBeUndefined()
        expect(wrapper.vm.showConfirmModal).toBe(true)
        expect(wrapper.vm.confirmModalData.titleIdent).toBe('admin.roles.grantRoleManage.title')
        expect(wrapper.vm.confirmModalData.messageParams).toEqual({ role: 'helper' })
        expect(localMutate).not.toHaveBeenCalled()

        await wrapper.vm.confirmModalData.buttons.confirm.callback()

        expect(localMutate).toHaveBeenCalledWith(
          expect.objectContaining({
            variables: expect.objectContaining({ name: 'helper', permissions: ['role.manage'] }),
          }),
        )
      })

      it('cancels without saving', () => {
        const { wrapper, localMutate } = GrantWrapper()
        wrapper.vm.forms.helper.permissions['role.manage'] = true
        wrapper.vm.saveRole(helper)
        wrapper.vm.confirmModalData.buttons.cancel.callback()

        expect(localMutate).not.toHaveBeenCalled()
      })

      it('does not warn for a role that holds role.manage already', async () => {
        const { wrapper, localMutate } = GrantWrapper()
        await wrapper.vm.saveRole(adminRole)

        expect(wrapper.vm.showConfirmModal).toBe(false)
        expect(localMutate).toHaveBeenCalled()
      })

      it('does not warn for a save that leaves role.manage out', async () => {
        const { wrapper, localMutate } = GrantWrapper()
        wrapper.vm.forms.helper.permissions['badge.manage'] = true
        await wrapper.vm.saveRole(helper)

        expect(wrapper.vm.showConfirmModal).toBe(false)
        expect(localMutate).toHaveBeenCalled()
      })
    })

    it('does not warn (no auth context) in plain mounts', () => {
      const wrapper = Wrapper()
      expect(wrapper.vm.wouldLockSelfOut(roles[1])).toBe(false)
    })
  })

  it('removeRole deletes by name', async () => {
    const wrapper = Wrapper()
    await wrapper.vm.removeRole(roles[1])
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({ variables: { name: 'badge-setter' } }),
    )
  })

  it('the + button turns into a name input', async () => {
    const wrapper = Wrapper()
    expect(wrapper.find('[data-test="role-add"]').exists()).toBe(true)
    await wrapper.find('[data-test="role-add"]').trigger('click')
    expect(wrapper.vm.creating).toBe(true)
    expect(wrapper.find('[data-test="new-role-name"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="role-add"]').exists()).toBe(false)
  })

  it('createRole creates an empty role from the typed name and selects it', async () => {
    const wrapper = Wrapper()
    wrapper.vm.startCreate()
    wrapper.setData({ newRole: { name: 'event-org' } })
    await wrapper.vm.createRole()
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: {
          name: 'event-org',
          permissions: [],
        },
      }),
    )
    expect(wrapper.vm.activeRoleName).toBe('event-org')
    expect(wrapper.vm.creating).toBe(false)
  })

  it('labels the active role name so a terse name still reads as the role', async () => {
    const wrapper = Wrapper()
    wrapper.vm.setActive('badge-setter')
    await wrapper.vm.$nextTick()
    const label = wrapper.find('.role__label')
    expect(label.exists()).toBe(true)
    expect(label.text()).toBe('admin.roles.roleLabel:')
  })

  describe('rename', () => {
    it('offers rename only for non-protected, non-baseline roles', () => {
      const wrapper = Wrapper()
      expect(wrapper.vm.canRename(roles[0])).toBe(false) // owner (protected)
      expect(wrapper.vm.canRename(roles[2])).toBe(false) // user (baseline)
      expect(wrapper.vm.canRename(roles[1])).toBe(true) // badge-setter (custom)
    })

    it('shows the rename affordance only for a renamable active role', async () => {
      const wrapper = Wrapper()
      wrapper.vm.setActive('badge-setter')
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[data-test="role-rename"]').exists()).toBe(true)
      // The baseline user role cannot be renamed → no pencil.
      wrapper.vm.setActive('user')
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[data-test="role-rename"]').exists()).toBe(false)
    })

    it('the pencil turns the role name into an input prefilled with the current name', async () => {
      const wrapper = Wrapper()
      wrapper.vm.setActive('badge-setter')
      await wrapper.vm.$nextTick()
      await wrapper.find('[data-test="role-rename"]').trigger('click')
      expect(wrapper.vm.renaming).toBe(true)
      expect(wrapper.vm.renameValue).toBe('badge-setter')
      const input = wrapper.find('[data-test="rename-role-name"]')
      expect(input.exists()).toBe(true)
      // Explicit accessible name (the placeholder alone is not a reliable label).
      expect(input.attributes('aria-label')).toBe('admin.roles.rename')
    })

    it('renameRole sends the old and new name, then selects the renamed role', async () => {
      const wrapper = Wrapper()
      wrapper.vm.setActive('badge-setter')
      wrapper.vm.startRename()
      wrapper.setData({ renameValue: 'badge-master' })
      await wrapper.vm.renameRole()
      expect(mutate).toHaveBeenCalledWith(
        expect.objectContaining({
          variables: { name: 'badge-setter', newName: 'badge-master' },
        }),
      )
      expect(wrapper.vm.activeRoleName).toBe('badge-master')
      expect(wrapper.vm.renaming).toBe(false)
    })

    it('optimistically re-selects the renamed role and carries its unsaved draft, independent of the refetch', async () => {
      // Regression: the selection (and the role body, keyed by forms[activeRole.name])
      // must follow the rename immediately — not depend on the cache-and-network refetch,
      // whose stale cache emit would otherwise reset it to the first tab.
      const wrapper = Wrapper()
      wrapper.vm.setActive('badge-setter')
      // Make an unsaved edit before renaming: tick a permission the role doesn't have.
      wrapper.vm.forms['badge-setter'].permissions['post.create'] = true
      wrapper.vm.startRename()
      wrapper.setData({ renameValue: 'badge-master' })
      await wrapper.vm.renameRole()
      const names = wrapper.vm.roles.map((role) => role.name)
      expect(names).toContain('badge-master')
      expect(names).not.toContain('badge-setter')
      expect(wrapper.vm.activeRole.name).toBe('badge-master')
      // The unsaved draft moved with the role: the ticked permission survives under the
      // new name (alongside the role's existing one), so the edit is not silently lost.
      expect(wrapper.vm.forms['badge-master'].permissions['post.create']).toBe(true)
      expect(wrapper.vm.forms['badge-master'].permissions['badge.manage']).toBe(true)
    })

    it('patchRolesCacheRename rewrites the renamed role in the roles-query cache', () => {
      const wrapper = Wrapper()
      const store = {
        readQuery: jest.fn(() => ({
          roles: [
            { name: 'owner', permissions: [] },
            { name: 'badge-setter', permissions: ['badge.manage'] },
          ],
        })),
        writeQuery: jest.fn(),
      }
      wrapper.vm.patchRolesCacheRename(store, 'badge-setter', {
        name: 'badge-master',
        permissions: ['badge.manage'],
      })
      expect(store.writeQuery).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            roles: [
              { name: 'owner', permissions: [] },
              { name: 'badge-master', permissions: ['badge.manage'] },
            ],
          },
        }),
      )
    })

    it('patchRolesCacheRename no-ops when there is no payload or no cached roles query', () => {
      const wrapper = Wrapper()
      const throwingStore = {
        readQuery: jest.fn(() => {
          throw new Error('not in cache')
        }),
        writeQuery: jest.fn(),
      }
      // Missing mutation payload → nothing read or written.
      wrapper.vm.patchRolesCacheRename(throwingStore, 'badge-setter', null)
      expect(throwingStore.readQuery).not.toHaveBeenCalled()
      // Cache miss (readQuery throws) → swallowed, no write.
      wrapper.vm.patchRolesCacheRename(throwingStore, 'badge-setter', { name: 'x' })
      expect(throwingStore.writeQuery).not.toHaveBeenCalled()
      // Cache read returns nothing → also a no-op.
      const emptyStore = { readQuery: jest.fn(() => null), writeQuery: jest.fn() }
      wrapper.vm.patchRolesCacheRename(emptyStore, 'badge-setter', { name: 'x' })
      expect(emptyStore.writeQuery).not.toHaveBeenCalled()
    })

    it('renameRole patches the roles-query cache (via followRename) and selects the new name', async () => {
      const wrapper = Wrapper()
      const cache = {
        readQuery: jest.fn(() => ({ roles: [{ name: 'badge-setter', permissions: [] }] })),
        writeQuery: jest.fn(),
      }
      wrapper.vm.$apollo.provider = { defaultClient: cache }
      wrapper.vm.setActive('badge-setter')
      wrapper.vm.startRename()
      wrapper.setData({ renameValue: 'badge-master' })
      await wrapper.vm.renameRole()
      expect(cache.writeQuery).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { roles: [{ name: 'badge-master', permissions: [] }] },
        }),
      )
      expect(wrapper.vm.activeRoleName).toBe('badge-master')
    })

    it('follows the rename even though the cache write broadcasts to the roles query mid-update', () => {
      // Regression: writeQuery broadcasts SYNCHRONOUSLY to the roles smart-query
      // (→ ensureActive). The selection must be moved BEFORE the cache write, else the
      // broadcast resets it to the first tab and the follow condition (=== oldName) misses.
      const wrapper = Wrapper()
      wrapper.vm.setActive('badge-setter')
      const cache = {
        readQuery: jest.fn(() => ({
          roles: [{ name: 'badge-setter', permissions: ['badge.manage'] }],
        })),
        writeQuery: jest.fn(() => {
          // Simulate Apollo's broadcast: the list now carries the new name, ensureActive runs.
          wrapper.vm.roles = [
            { name: 'owner', protected: true, permissions: [], memberCount: 1 },
            {
              name: 'badge-master',
              protected: false,
              permissions: ['badge.manage'],
              memberCount: 2,
            },
            { name: 'user', protected: false, permissions: ['post.create'], memberCount: 5 },
          ]
          wrapper.vm.ensureActive()
        }),
      }
      wrapper.vm.$apollo.provider = { defaultClient: cache }
      wrapper.vm.followRename('badge-setter', 'badge-master')
      expect(wrapper.vm.activeRoleName).toBe('badge-master')
    })

    it('shows an error toast when the rename mutation fails', async () => {
      const wrapper = Wrapper()
      const toastError = wrapper.vm.$toast.error
      wrapper.vm.$apollo.mutate = jest.fn().mockRejectedValue(new Error('Role already exists.'))
      wrapper.vm.setActive('badge-setter')
      wrapper.vm.startRename()
      wrapper.setData({ renameValue: 'badge-master' })
      await wrapper.vm.renameRole()
      expect(toastError).toHaveBeenCalledWith(
        'admin.roles.renameError:{"message":"Role already exists."}',
      )
      // The rename mode stays open (with the typed value) so the admin can correct the
      // name — the error path must not cancel it or move the selection.
      expect(wrapper.vm.renaming).toBe(true)
      expect(wrapper.vm.renameValue).toBe('badge-master')
      expect(wrapper.vm.activeRoleName).toBe('badge-setter')
    })

    it('does not show a rename error when only the post-rename refetch fails', async () => {
      // The mutation succeeded and followRename already updated the UI, so a failing
      // reconciliation refetch must NOT add a renameError on top of the success toast.
      const wrapper = Wrapper()
      const toastSuccess = wrapper.vm.$toast.success
      const toastError = wrapper.vm.$toast.error
      wrapper.vm.$apollo.queries.roles.refetch = jest.fn().mockRejectedValue(new Error('network'))
      wrapper.vm.setActive('badge-setter')
      wrapper.vm.startRename()
      wrapper.setData({ renameValue: 'badge-master' })
      await wrapper.vm.renameRole()
      expect(toastSuccess).toHaveBeenCalledWith('admin.roles.renameSuccess')
      expect(toastError).not.toHaveBeenCalled()
      // The optimistic rename stands despite the refetch failure.
      expect(wrapper.vm.activeRoleName).toBe('badge-master')
    })

    it('renameRole is a no-op when the name is unchanged or empty', async () => {
      const wrapper = Wrapper()
      wrapper.vm.setActive('badge-setter')
      wrapper.vm.startRename()
      wrapper.setData({ renameValue: 'badge-setter' }) // unchanged
      await wrapper.vm.renameRole()
      wrapper.setData({ renameValue: '   ' }) // blank
      await wrapper.vm.renameRole()
      expect(mutate).not.toHaveBeenCalled()
    })

    it('onPermissionsChanged follows a rename from another client and keeps it selected', async () => {
      // A second admin viewing the renamed role: the subscription carries the old name,
      // so the selection follows to the new one instead of resetting to the first tab.
      const wrapper = Wrapper()
      wrapper.vm.setActive('badge-setter')
      const cache = {
        readQuery: jest.fn(() => ({
          roles: [{ name: 'badge-setter', permissions: ['badge.manage'] }],
        })),
        writeQuery: jest.fn(),
      }
      wrapper.vm.$apollo.provider = { defaultClient: cache }
      wrapper.vm.onPermissionsChanged({
        roleName: 'badge-master',
        previousRoleName: 'badge-setter',
      })
      expect(wrapper.vm.activeRoleName).toBe('badge-master')
      const names = wrapper.vm.roles.map((role) => role.name)
      expect(names).toContain('badge-master')
      expect(names).not.toContain('badge-setter')
      expect(wrapper.vm.forms['badge-master']).toBeTruthy()
      // The client cache is patched so the refetch's stale emit cannot drop the role.
      expect(cache.writeQuery).toHaveBeenCalled()
    })

    it('onPermissionsChanged keeps the selection when a different role is renamed', () => {
      const wrapper = Wrapper()
      wrapper.vm.setActive('user')
      wrapper.vm.onPermissionsChanged({
        roleName: 'badge-master',
        previousRoleName: 'badge-setter',
      })
      expect(wrapper.vm.activeRoleName).toBe('user')
      const names = wrapper.vm.roles.map((role) => role.name)
      expect(names).toContain('badge-master')
      expect(names).not.toContain('badge-setter')
    })

    it('closes an open rename editor when that same role is renamed externally', () => {
      // A stale renameValue must not survive an external rename of the role being edited —
      // otherwise confirming it would submit the stale name against the renamed role.
      const wrapper = Wrapper()
      wrapper.vm.setActive('badge-setter')
      wrapper.vm.startRename()
      wrapper.setData({ renameValue: 'my-typed-name' })
      expect(wrapper.vm.renaming).toBe(true)
      wrapper.vm.onPermissionsChanged({
        roleName: 'badge-master',
        previousRoleName: 'badge-setter',
      })
      expect(wrapper.vm.renaming).toBe(false)
      expect(wrapper.vm.renameValue).toBe('')
      expect(wrapper.vm.activeRoleName).toBe('badge-master')
    })

    it('keeps an open rename editor when a different role is renamed externally', () => {
      const wrapper = Wrapper()
      wrapper.vm.setActive('badge-setter')
      wrapper.vm.startRename()
      wrapper.vm.onPermissionsChanged({ roleName: 'founder', previousRoleName: 'owner' })
      // The editor is for badge-setter, so an owner→founder rename leaves it open.
      expect(wrapper.vm.renaming).toBe(true)
      expect(wrapper.vm.activeRoleName).toBe('badge-setter')
    })

    it('onPermissionsChanged just refreshes on a non-rename signal', () => {
      const wrapper = Wrapper()
      const refresh = jest.spyOn(wrapper.vm, 'refreshFromServer').mockImplementation(() => {})
      wrapper.vm.setActive('badge-setter')
      wrapper.vm.onPermissionsChanged({ roleName: 'user', previousRoleName: null })
      expect(wrapper.vm.activeRoleName).toBe('badge-setter')
      expect(refresh).toHaveBeenCalled()
    })

    it('ensureActive does not reset a vanished selection while a refetch is in flight', () => {
      // The transient stale-cache emit during a rename refetch drops the old name from
      // the list; the selection must NOT snap to the first tab (the "jump to front"
      // flash) while loading — only once the network settles.
      const wrapper = Wrapper()
      wrapper.vm.setActive('badge-setter')
      wrapper.vm.$apollo.queries = { roles: { loading: true } }
      // Simulate the stale emit: the list momentarily lacks the selected role.
      wrapper.setData({
        roles: [
          { name: 'owner', protected: true, permissions: [], memberCount: 1 },
          { name: 'user', protected: false, permissions: ['post.create'], memberCount: 5 },
        ],
      })
      wrapper.vm.ensureActive()
      expect(wrapper.vm.activeRoleName).toBe('badge-setter') // held, not reset to 'user'
      // Once the network has settled and the role is genuinely gone, fall back.
      wrapper.vm.$apollo.queries.roles.loading = false
      wrapper.vm.ensureActive()
      expect(wrapper.vm.activeRoleName).toBe('user')
    })

    it('starting a rename cancels create mode (and vice versa)', () => {
      const wrapper = Wrapper()
      wrapper.vm.startCreate()
      expect(wrapper.vm.creating).toBe(true)
      wrapper.vm.startRename()
      expect(wrapper.vm.creating).toBe(false)
      expect(wrapper.vm.renaming).toBe(true)
      wrapper.vm.startCreate()
      expect(wrapper.vm.renaming).toBe(false)
      expect(wrapper.vm.creating).toBe(true)
    })
  })

  // Leaving with an unsaved change asks first — in the app (the router guard) and when the tab is
  // closed or reloaded (the browser's own dialog).
  describe('leaving with unsaved changes', () => {
    const leave = (wrapper) => {
      const next = jest.fn()
      ;[]
        .concat(wrapper.vm.$options.beforeRouteLeave)
        .forEach((hook) => hook.call(wrapper.vm, {}, {}, next))
      return next
    }

    // What the browser goes by when the tab is closed or reloaded: the blocker list, which this
    // page is on while it has unsaved changes (mixins/blockReloadWhileUnsaved.js).
    const unload = (wrapper) => {
      const event = new Event('beforeunload', { cancelable: true })
      warnIfBlocked(wrapper.vm.$store, event)
      return event
    }

    it('lets the user leave while nothing is changed', async () => {
      const wrapper = await Wrapper()
      const next = leave(wrapper)

      expect(next).toHaveBeenCalledWith()
      expect(unload(wrapper).defaultPrevented).toBe(false)
      wrapper.destroy()
    })

    // Typed but not confirmed is as lost on leaving as an unsaved tick.
    it('asks before leaving with the name of a new role typed but not created', async () => {
      const wrapper = await Wrapper()
      wrapper.vm.startCreate()
      wrapper.vm.newRole.name = 'editor'

      const next = leave(wrapper)

      expect(next).not.toHaveBeenCalled()
      expect(wrapper.vm.showLeaveConfirmModal).toBe(true)
      wrapper.destroy()
    })

    it('asks before leaving with a rename typed but not confirmed', async () => {
      const wrapper = await Wrapper()
      // A role an admin can actually rename — the baseline `user` role offers no rename.
      wrapper.vm.setActive('badge-setter')
      wrapper.vm.startRename()
      wrapper.vm.renameValue = 'member'

      const next = leave(wrapper)

      expect(next).not.toHaveBeenCalled()
      wrapper.destroy()
    })

    it('lets the user leave with the create or rename field open but nothing typed', async () => {
      const wrapper = await Wrapper()
      // A role an admin can actually rename — the baseline `user` role offers no rename.
      wrapper.vm.setActive('badge-setter')
      wrapper.vm.startRename()

      expect(leave(wrapper)).toHaveBeenCalledWith()
      wrapper.vm.cancelRename()
      wrapper.vm.startCreate()
      expect(leave(wrapper)).toHaveBeenCalledWith()
      wrapper.destroy()
    })

    it('asks before leaving with an unsaved change', async () => {
      const wrapper = await Wrapper()
      wrapper.vm.setActive('user')
      wrapper.vm.forms.user.permissions['badge.manage'] = true

      const next = leave(wrapper)
      await wrapper.vm.$nextTick()

      expect(next).not.toHaveBeenCalled()
      expect(wrapper.vm.showLeaveConfirmModal).toBe(true)
      expect(unload(wrapper).defaultPrevented).toBe(true)
      wrapper.destroy()
    })

    // #11140: a tab switch keeps the draft, so the change can sit on a role nobody looks at.
    describe('with an unsaved change on a role no longer shown', () => {
      const editAndMoveOn = async () => {
        const wrapper = await Wrapper()
        wrapper.vm.setActive('user')
        wrapper.vm.forms.user.permissions['badge.manage'] = true
        wrapper.vm.setActive('owner')
        await wrapper.vm.$nextTick()
        return wrapper
      }
      const drafted = (wrapper, name) =>
        wrapper.find(`[data-test="role-tab-drafted-${name}"]`).exists()

      it('marks the tab of that role, and only of that one', async () => {
        const wrapper = await editAndMoveOn()

        expect(drafted(wrapper, 'user')).toBe(true)
        expect(drafted(wrapper, 'badge-setter')).toBe(false)
        expect(drafted(wrapper, 'owner')).toBe(false)
        expect(wrapper.find('[data-test="role-tab-drafted-user"]').attributes('aria-label')).toBe(
          'actions.unsavedChanges.title',
        )
        wrapper.destroy()
      })

      it('removes the mark once the change is discarded', async () => {
        const wrapper = await editAndMoveOn()

        wrapper.vm.discardChanges({ name: 'user' })
        await wrapper.vm.$nextTick()

        expect(drafted(wrapper, 'user')).toBe(false)
        wrapper.destroy()
      })

      it('names every role with an unsaved change in the leave dialog, in tab order', async () => {
        const wrapper = await editAndMoveOn()
        wrapper.vm.forms['badge-setter'].permissions['badge.manage'] = false

        leave(wrapper)

        expect(wrapper.vm.leaveConfirmModalData).toMatchObject({
          messageIdent: 'actions.unsavedChanges.messageIn',
          messageParams: { places: 'networkRoles.user, badge-setter' },
        })
        wrapper.destroy()
      })

      it('shows that role when the user chooses to stay', async () => {
        const wrapper = await editAndMoveOn()
        const next = leave(wrapper)

        wrapper.vm.leaveConfirmModalData.buttons.cancel.callback()

        expect(next).toHaveBeenCalledWith(false)
        expect(wrapper.vm.activeRoleName).toBe('user')
        wrapper.destroy()
      })

      // A typed name is no role's draft: listing only the roles would leave it out, and
      // showing one of them would close the field it is typed into.
      describe('and a name typed but not confirmed', () => {
        it('keeps the general message and the typed name of a new role', async () => {
          const wrapper = await editAndMoveOn()
          wrapper.vm.startCreate()
          wrapper.vm.newRole.name = 'editor'
          const next = leave(wrapper)

          expect(wrapper.vm.leaveConfirmModalData.messageIdent).toBe(
            'actions.unsavedChanges.message',
          )
          wrapper.vm.leaveConfirmModalData.buttons.cancel.callback()

          expect(next).toHaveBeenCalledWith(false)
          expect(wrapper.vm.activeRoleName).toBe('owner')
          expect(wrapper.vm.creating).toBe(true)
          expect(wrapper.vm.newRole.name).toBe('editor')
          wrapper.destroy()
        })

        it('keeps the general message and the typed rename', async () => {
          const wrapper = await editAndMoveOn()
          wrapper.vm.setActive('badge-setter')
          wrapper.vm.startRename()
          wrapper.vm.renameValue = 'member'
          leave(wrapper)

          expect(wrapper.vm.leaveConfirmModalData.messageIdent).toBe(
            'actions.unsavedChanges.message',
          )
          wrapper.vm.leaveConfirmModalData.buttons.cancel.callback()

          expect(wrapper.vm.activeRoleName).toBe('badge-setter')
          expect(wrapper.vm.renaming).toBe(true)
          expect(wrapper.vm.renameValue).toBe('member')
          wrapper.destroy()
        })
      })

      it('stays on the role shown when that one has an unsaved change too', async () => {
        const wrapper = await editAndMoveOn()
        wrapper.vm.setActive('badge-setter')
        wrapper.vm.forms['badge-setter'].permissions['badge.manage'] = false
        leave(wrapper)

        wrapper.vm.leaveConfirmModalData.buttons.cancel.callback()

        expect(wrapper.vm.activeRoleName).toBe('badge-setter')
        wrapper.destroy()
      })
    })

    it('keeps the general message, and the role, for a name typed but not created', async () => {
      const wrapper = await Wrapper()
      wrapper.vm.startCreate()
      wrapper.vm.newRole.name = 'editor'
      leave(wrapper)

      expect(wrapper.vm.leaveConfirmModalData.messageIdent).toBe('actions.unsavedChanges.message')
      wrapper.vm.leaveConfirmModalData.buttons.cancel.callback()
      expect(wrapper.vm.activeRoleName).toBe('user')
      expect(wrapper.vm.newRole.name).toBe('editor')
      wrapper.destroy()
    })
  })
})
