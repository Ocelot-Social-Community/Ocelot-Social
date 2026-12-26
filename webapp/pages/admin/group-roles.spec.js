import { mount } from '@vue/test-utils'
import { warnIfBlocked } from '~/utils/reloadGuard'
import flushPromises from 'flush-promises'

import groupRoles from './group-roles.vue'

const localVue = global.localVue

const CATALOG = [
  // The two rights the visibility is read from — a template hover can only mark what the
  // catalog knows about.
  {
    key: 'group.read',
    group: 'visibility',
    description: 'See the group.',
    gatedBy: [],
    requiresNetworkPermission: null,
  },
  {
    key: 'group.content.read',
    group: 'visibility',
    description: 'Read the posts.',
    gatedBy: [],
    requiresNetworkPermission: null,
  },
  {
    key: 'group.post.create',
    group: 'content',
    description: 'Post.',
    gatedBy: [],
    requiresNetworkPermission: 'post.create',
  },
  {
    key: 'group.members.read',
    group: 'visibility',
    description: 'See members.',
    gatedBy: [],
    requiresNetworkPermission: null,
  },
]

const role = (name, permissions, extra = {}) => ({
  name,
  label: null,
  system: true,
  protected: false,
  permissions,
  ...extra,
})

// The `none` role carries the rights the visibility is DERIVED from, so these fixtures have to
// be internally consistent: a template claiming `visibility: 'public'` whose non-member role
// cannot even read the profile is a state the server never produces, and a screen built on it
// would be tested against a fiction.
const TEMPLATES = [
  {
    name: 'public',
    visibility: 'public',
    untouchedGroupCount: 4,
    groupCount: 7,
    roles: [
      role('none', ['group.read', 'group.content.read', 'group.members.read']),
      role('usual', ['group.post.create']),
      role('owner', [], { protected: true }),
    ],
  },
  {
    name: 'closed',
    visibility: 'closed',
    untouchedGroupCount: 0,
    groupCount: 2,
    // The `usual` role is deliberately different from the public template's: that difference is
    // what a hover over the template tab is supposed to show.
    roles: [role('none', ['group.read']), role('usual', ['group.members.read'])],
  },
]

const stubs = {
  'os-card': { template: '<div><slot /></div>' },
  'os-button': {
    template: '<button :disabled="disabled" v-on="$listeners"><slot /></button>',
    props: ['disabled'],
  },
}

describe('admin/group-roles.vue', () => {
  let mocks

  beforeEach(() => {
    mocks = {
      $t: jest.fn((key, params) => (params ? `${key}:${JSON.stringify(params)}` : key)),
      $toast: { success: jest.fn(), error: jest.fn() },
      // A store of its own for the reload blocker (mixins/blockReloadWhileUnsaved.js).
      $store: {},
      $apollo: {
        mutate: jest.fn().mockResolvedValue({
          data: {
            updateGroupRoleTemplate: role('usual', ['group.post.create', 'group.members.read']),
            applyGroupRoleTemplates: 4,
          },
        }),
      },
      localVue,
    }
  })

  const at = (wrapper, testId) => wrapper.find(`[data-test="${testId}"]`)

  const Wrapper = async () => {
    const wrapper = mount(groupRoles, { localVue, mocks, stubs })
    wrapper.vm.$options.apollo.templatesQuery.result.call(wrapper.vm, {
      loading: false,
      data: { groupPermissionCatalog: CATALOG, groupRoleTemplates: TEMPLATES },
    })
    await wrapper.vm.$nextTick()
    return wrapper
  }

  // Re-entering the page has to show what was saved, not what the cache held before (#10490).
  describe('loading the templates', () => {
    it('asks the server on every visit rather than answering from the cache', () => {
      expect(groupRoles.apollo.templatesQuery.fetchPolicy).toBe('cache-and-network')
    })

    it('skips the cached answer that arrives before the server has answered', async () => {
      const wrapper = await Wrapper()
      const stale = TEMPLATES.map((template) => ({ ...template, roles: [] }))

      wrapper.vm.$options.apollo.templatesQuery.result.call(wrapper.vm, {
        loading: true,
        data: { groupPermissionCatalog: CATALOG, groupRoleTemplates: stale },
      })

      expect(wrapper.vm.templates).toEqual(TEMPLATES)
    })

    // The whole round of #10490: save, leave, come back. The cache answers first with the roles
    // from before the save; what the page shows in the end has to be the server's answer.
    it('shows what was saved when the page is entered again', async () => {
      const first = await advanced()
      at(first, 'perm-group.members.read').element.checked = true
      await at(first, 'perm-group.members.read').trigger('change')
      await at(first, 'save').trigger('click')
      await flushPromises()
      const saved = mocks.$apollo.mutate.mock.calls.at(-1)[0].variables.permissions
      first.destroy()

      const again = await advanced()
      const answer = (loading, templates) =>
        again.vm.$options.apollo.templatesQuery.result.call(again.vm, {
          loading,
          data: { groupPermissionCatalog: CATALOG, groupRoleTemplates: templates },
        })
      answer(true, TEMPLATES)
      answer(
        false,
        TEMPLATES.map((template) =>
          template.name === 'public'
            ? {
                ...template,
                roles: template.roles.map((r) =>
                  r.name === 'usual' ? { ...r, permissions: saved } : r,
                ),
              }
            : template,
        ),
      )
      await again.vm.$nextTick()

      expect(saved).toContain('group.members.read')
      expect(at(again, 'perm-group.members.read').element.checked).toBe(true)
      expect(again.vm.dirty).toBe(false)
    })
  })

  // The matrix unfolds UNDER the sentences rather than replacing them, so a hovered sentence can
  // point at the rows it stands for. Only one of the two may hold a draft at a time.
  const advanced = async () => {
    const wrapper = await Wrapper()
    await at(wrapper, 'to-advanced').trigger('click')
    return wrapper
  }

  // #11140: the matrix says which rights of the role on screen the draft changed.
  describe('unsaved rights', () => {
    it('knows of no stored rights or name while no role is on screen yet', async () => {
      const wrapper = await Wrapper()
      wrapper.setData({ activeRoleName: 'no-such-role' })

      expect(wrapper.vm.storedRightsOnScreen).toEqual([])
      expect(wrapper.vm.draftedRights).toEqual([])
      expect(wrapper.vm.labelDrafted).toBe(false)
    })

    it('marks the rights a tick changed, the prerequisite it ticked along included', async () => {
      const wrapper = await advanced()
      await at(wrapper, 'perm-group.members.read').setChecked(true)

      expect(at(wrapper, 'perm-drafted-group.members.read').attributes('aria-label')).toBe(
        'actions.unsavedChanges.title',
      )
      // Seeing the members needs seeing the group: the tick set both, so both are unsaved.
      expect(at(wrapper, 'perm-drafted-group.read').exists()).toBe(true)
      expect(wrapper.findAll('.perm-row__drafted')).toHaveLength(2)
    })

    it('drops the marks once the rights are back as stored', async () => {
      const wrapper = await advanced()
      await at(wrapper, 'perm-group.members.read').setChecked(true)
      await at(wrapper, 'perm-group.members.read').setChecked(false)
      await at(wrapper, 'perm-group.read').setChecked(false)

      expect(wrapper.findAll('.perm-row__drafted')).toHaveLength(0)
    })
  })

  // The name is part of the draft as well: a renamed role is marked at its name field, as a
  // changed right is in the matrix.
  describe('an unsaved name', () => {
    const nameMark = (wrapper) => at(wrapper, 'role-label-drafted')

    it('is marked at the name field of its role only, and no more once it is back as stored', async () => {
      const wrapper = await advanced()
      await at(wrapper, 'role-label').find('input').setValue('Mitglied')

      expect(nameMark(wrapper).attributes('aria-label')).toBe('actions.unsavedChanges.title')
      // The mark sits in the label, and the label names the field: a screen reader says both.
      const field = at(wrapper, 'role-label')
      expect(field.find('label').attributes('for')).toBe(field.find('input').attributes('id'))
      expect(field.find('input').attributes('id')).toBeTruthy()

      await at(wrapper, 'role-tab-none').trigger('click')
      expect(nameMark(wrapper).exists()).toBe(false)

      await at(wrapper, 'role-tab-usual').trigger('click')
      expect(nameMark(wrapper).exists()).toBe(true)

      await at(wrapper, 'role-label').find('input').setValue('')
      expect(nameMark(wrapper).exists()).toBe(false)
    })

    it('is not what a changed right is marked as', async () => {
      const wrapper = await advanced()
      await at(wrapper, 'perm-group.members.read').setChecked(true)

      expect(at(wrapper, 'role-tab-drafted-usual').exists()).toBe(true)
      expect(nameMark(wrapper).exists()).toBe(false)
    })
  })

  describe('hover diff', () => {
    // Same affordance as the network roles page: hovering a role tab marks what that role
    // would change about the one being edited, instead of making an admin compare by eye.
    const classesOf = (wrapper, key) =>
      at(wrapper, `perm-${key}`).element.closest('label').className

    it('marks both directions against the role being edited', async () => {
      const wrapper = await advanced()

      await at(wrapper, 'role-tab-none').trigger('mouseenter')

      // Active role is `usual` (posting only), hovered is `none` (member list only).
      expect(classesOf(wrapper, 'group.post.create')).toContain('perm-row--removed')
      expect(classesOf(wrapper, 'group.members.read')).toContain('perm-row--added')
    })

    it('clears the marks when the cursor leaves', async () => {
      const wrapper = await advanced()

      await at(wrapper, 'role-tab-none').trigger('mouseenter')
      await at(wrapper, 'role-tab-none').trigger('mouseleave')

      expect(classesOf(wrapper, 'group.post.create')).not.toContain('perm-row--removed')
      expect(classesOf(wrapper, 'group.members.read')).not.toContain('perm-row--added')
    })

    it('previews the SAME role in another template when its tab is hovered', async () => {
      // The question the three presets exist to answer: what does a closed group's member
      // role do differently from a public one's?
      const wrapper = await advanced()

      await at(wrapper, 'type-tab-closed').trigger('mouseenter')

      expect(classesOf(wrapper, 'group.members.read')).toContain('perm-row--added')
      expect(classesOf(wrapper, 'group.post.create')).toContain('perm-row--removed')
    })

    it('clears a type preview when the cursor leaves', async () => {
      const wrapper = await advanced()

      await at(wrapper, 'type-tab-closed').trigger('mouseenter')
      await at(wrapper, 'type-tab-closed').trigger('mouseleave')

      expect(classesOf(wrapper, 'group.members.read')).not.toContain('perm-row--added')
    })

    it('shows nothing for the type that is already open', async () => {
      const wrapper = await advanced()

      await at(wrapper, 'type-tab-public').trigger('mouseenter')

      expect(classesOf(wrapper, 'group.post.create')).not.toContain('perm-row--removed')
    })

    it('shows the unsaved edit against the stored template, when that one is hovered', async () => {
      // Hovering the open template compares the draft with what is stored — what saving
      // would change.
      const wrapper = await advanced()
      await at(wrapper, 'perm-group.members.read').setChecked(true)

      await at(wrapper, 'type-tab-public').trigger('mouseenter')

      expect(classesOf(wrapper, 'group.members.read')).toContain('perm-row--removed')
    })

    it('reads the protected owner role as the whole catalog', async () => {
      // `owner` stores no permission list at all — hovering it must read as "everything",
      // not as an empty role that would appear to strip the matrix.
      const wrapper = await advanced()

      await at(wrapper, 'role-tab-owner').trigger('mouseenter')

      expect(classesOf(wrapper, 'group.members.read')).toContain('perm-row--added')
      expect(classesOf(wrapper, 'group.post.create')).not.toContain('perm-row--removed')
    })
  })

  // The rights read in the viewer's language — they used to be the catalog's English (#10492).
  it('hands the matrix the translated description of each right', async () => {
    const wrapper = await Wrapper()
    await at(wrapper, 'to-advanced').trigger('click')
    const matrix = wrapper.findComponent({ name: 'PermissionMatrix' })
    const permission = { key: 'group.leave', description: 'Leave the group.' }
    expect(matrix.props('descriptionFor')(permission)).toBe('Leave the group.')
    wrapper.vm.$t = (path) => `T:${path}`
    expect(matrix.props('descriptionFor')(permission)).toBe('T:group.rights.perm.group_leave')
  })

  it('reads the untouched count as a share of the type`s groups', async () => {
    // A bare "4 groups still run on this template" reads as "only 4" — the denominator is
    // what tells an admin whether that is all of them.
    const wrapper = await advanced()

    expect(at(wrapper, 'untouched').text()).toContain('"untouched":4')
    expect(at(wrapper, 'untouched').text()).toContain('"total":7')
  })

  it('renames a template role without touching its rights', async () => {
    // Every new group copies the label, so naming `usual` "Mitglied" here is a one-place change
    // instead of a per-group chore — and the owner role has nothing but its name to edit.
    const wrapper = await advanced()

    await at(wrapper, 'role-label').find('input').setValue('Mitglied')
    await at(wrapper, 'save').trigger('click')

    expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: expect.objectContaining({ name: 'usual', label: 'Mitglied' }),
      }),
    )
  })

  it('writes the template role the SENTENCE is about, once the draft is saved', async () => {
    // Not the role the matrix tabs happen to have selected — and not on the tick either: the
    // page collects a draft and writes it when somebody says so.
    const wrapper = await advanced()
    await at(wrapper, 'role-tab-none').trigger('click')

    await at(wrapper, 'switch-members-post').setChecked(false)

    expect(mocks.$apollo.mutate).not.toHaveBeenCalled()

    await at(wrapper, 'save').trigger('click')

    expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: expect.objectContaining({
          template: 'public',
          name: 'usual',
          permissions: [],
        }),
      }),
    )
  })

  it('keeps the matrix editable while a sentence holds an edit, and shows that edit', async () => {
    // One draft for both views: a sentence's tick is the matrix's tick, so there is nothing
    // left for either to lock the other against.
    const wrapper = await advanced()

    await at(wrapper, 'switch-members-post').setChecked(false)

    expect(at(wrapper, 'perm-group.post.create').element.disabled).toBe(false)
    expect(at(wrapper, 'perm-group.post.create').element.checked).toBe(false)
    expect(at(wrapper, 'save').attributes('disabled')).toBeFalsy()
  })

  it('leaves the matrix with its draft kept, because the sentences show the same one', async () => {
    const wrapper = await advanced()
    await at(wrapper, 'perm-group.members.read').setChecked(true)

    await at(wrapper, 'to-simple').trigger('click')

    expect(at(wrapper, 'advanced').exists()).toBe(false)
    expect(wrapper.vm.dirty).toBe(true)
  })

  describe('opening another template while the draft holds an edit', () => {
    afterEach(() => {
      delete window.confirm
    })

    it('asks, and stays where it is when declined', async () => {
      window.confirm = jest.fn().mockReturnValue(false)
      const wrapper = await advanced()
      await at(wrapper, 'perm-group.members.read').setChecked(true)

      await at(wrapper, 'type-tab-closed').trigger('click')

      expect(window.confirm).toHaveBeenCalledWith('group.rights.discardDraft')
      expect(wrapper.vm.activeTemplateName).toBe('public')
      expect(wrapper.vm.dirty).toBe(true)
    })

    it('drops the draft when confirmed — it was an edit of the other template', async () => {
      window.confirm = jest.fn().mockReturnValue(true)
      const wrapper = await advanced()
      await at(wrapper, 'perm-group.members.read').setChecked(true)

      await at(wrapper, 'type-tab-closed').trigger('click')

      expect(wrapper.vm.activeTemplateName).toBe('closed')
      expect(wrapper.vm.dirty).toBe(false)
    })

    it('does not ask when there is nothing to lose', async () => {
      window.confirm = jest.fn()
      const wrapper = await advanced()

      await at(wrapper, 'type-tab-closed').trigger('click')

      expect(window.confirm).not.toHaveBeenCalled()
      expect(wrapper.vm.activeTemplateName).toBe('closed')
    })
  })

  it('calls the roles what the group screen calls them, not by their keys', async () => {
    // Same five roles, same vocabulary. The template page used to print the bare key while the
    // group's own rights page printed the translated name — one component, two call sites, two
    // answers. Asserted by the translation being CONSULTED: this spec's `$t` echoes the key, so
    // the rendered text falls back to the key either way and would prove nothing.
    await advanced()

    expect(mocks.$t).toHaveBeenCalledWith('group.roles.usual')
    expect(mocks.$t).toHaveBeenCalledWith('group.roles.none')
  })

  it('offers one tab per template, names the visibility it produces, and starts on public', async () => {
    const wrapper = await Wrapper()

    expect(at(wrapper, 'type-tab-public').exists()).toBe(true)
    expect(at(wrapper, 'type-tab-closed').exists()).toBe(true)
    expect(wrapper.vm.activeTemplateName).toBe('public')
    // Derived from the template's own non-member role by the shared card — the same statement a
    // group gets about itself, rather than a second implementation that can disagree.
    expect(at(wrapper, 'visibility-title').text()).toContain('group.types.public')
  })

  it('follows the template under the tabs rather than the tab that is called public', async () => {
    // The tab name is a KEY, the card is a CONSEQUENCE. A template whose non-member role was
    // opened or closed keeps its name and changes what it produces, and the two must not be
    // read as one thing.
    const wrapper = await Wrapper()

    await at(wrapper, 'type-tab-closed').trigger('click')

    expect(at(wrapper, 'visibility-title').text()).toContain('group.types.closed')
  })

  it('says how many groups still run on the template untouched', async () => {
    const wrapper = await Wrapper()

    expect(at(wrapper, 'untouched').text()).toContain('4')
  })

  it('switches the roles when the group type changes', async () => {
    const wrapper = await Wrapper()

    await at(wrapper, 'type-tab-closed').trigger('click')

    expect(wrapper.vm.activeTemplate.name).toBe('closed')
    // The draft follows the type, so an edit cannot leak from one template into another.
    expect(wrapper.vm.draft).toEqual(['group.members.read'])
    expect(at(wrapper, 'apply').element.disabled).toBe(true)
  })

  // Like the network owner on the roles page: the note says why, the matrix shows what — every
  // right ticked, none of them editable. The owner template stores no list of its own.
  it('shows the owner role with every right ticked and none editable', async () => {
    const wrapper = await advanced()

    await at(wrapper, 'role-tab-owner').trigger('click')

    expect(at(wrapper, 'owner-note').exists()).toBe(true)
    const boxes = wrapper.findAll('[data-test^="perm-"]').wrappers
    expect(boxes.length).toBeGreaterThan(0)
    expect(boxes.every((box) => box.element.checked && box.element.disabled)).toBe(true)
  })

  it('saves a changed permission set', async () => {
    const wrapper = await advanced()

    at(wrapper, 'perm-group.members.read').element.checked = true
    await at(wrapper, 'perm-group.members.read').trigger('change')
    expect(wrapper.vm.dirty).toBe(true)

    await at(wrapper, 'save').trigger('click')

    expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: expect.objectContaining({
          template: 'public',
          name: 'usual',
          // Seeing the member list cannot be held without seeing the group: it comes along.
          permissions: ['group.post.create', 'group.members.read', 'group.read'],
        }),
      }),
    )
    await flushPromises()
    expect(mocks.$toast.success).toHaveBeenCalled()
  })

  it('reverts a draft', async () => {
    const wrapper = await advanced()

    at(wrapper, 'perm-group.members.read').element.checked = true
    await at(wrapper, 'perm-group.members.read').trigger('change')
    await at(wrapper, 'revert').trigger('click')

    expect(wrapper.vm.dirty).toBe(false)
    expect(wrapper.vm.draft).toEqual(['group.post.create'])
  })

  describe('discarding one role', () => {
    // Two template roles drafted: `usual` gets to see the members, `none` no longer does.
    const twoDrafted = async () => {
      const wrapper = await advanced()
      await at(wrapper, 'perm-group.members.read').setChecked(true)
      await at(wrapper, 'role-tab-none').trigger('click')
      await at(wrapper, 'perm-group.members.read').setChecked(false)
      return wrapper
    }

    it('throws away the edit of the role on screen and keeps the other', async () => {
      const wrapper = await twoDrafted()

      await at(wrapper, 'role-discard').trigger('click')

      expect(at(wrapper, 'perm-group.members.read').element.checked).toBe(true)
      expect(wrapper.vm.isRoleDrafted({ name: 'none' })).toBe(false)
      expect(wrapper.vm.isRoleDrafted({ name: 'usual' })).toBe(true)

      await at(wrapper, 'save').trigger('click')

      expect(mocks.$apollo.mutate).toHaveBeenCalledTimes(1)
      expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
        expect.objectContaining({ variables: expect.objectContaining({ name: 'usual' }) }),
      )
    })

    it('is offered only while the role on screen has an edit', async () => {
      const wrapper = await twoDrafted()
      expect(at(wrapper, 'role-discard').element.disabled).toBe(false)

      await at(wrapper, 'role-discard').trigger('click')

      expect(at(wrapper, 'role-discard').element.disabled).toBe(true)
    })
  })

  it('toasts a save error', async () => {
    mocks.$apollo.mutate = jest.fn().mockRejectedValue({ message: 'nope' })
    const wrapper = await advanced()

    at(wrapper, 'perm-group.members.read').element.checked = true
    await at(wrapper, 'perm-group.members.read').trigger('change')
    await at(wrapper, 'save').trigger('click')
    await wrapper.vm.$nextTick()

    expect(mocks.$toast.error).toHaveBeenCalledWith('nope')
  })

  describe('applying the template', () => {
    afterEach(() => {
      delete window.confirm
    })

    it('asks first and reports how many groups changed', async () => {
      window.confirm = jest.fn().mockReturnValue(true)
      const wrapper = await advanced()

      await at(wrapper, 'apply').trigger('click')
      await wrapper.vm.$nextTick()

      // The template on screen, by name in the question and as the only one sent: the count
      // the admin confirms is the count of that template's groups.
      expect(window.confirm).toHaveBeenCalledWith(
        expect.stringContaining('admin.groupRoles.confirmApply'),
      )
      expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('"count":4'))
      expect(window.confirm).toHaveBeenCalledWith(
        expect.stringContaining('"template":"group.types.public"'),
      )
      expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
        expect.objectContaining({ variables: { template: 'public' } }),
      )
      expect(mocks.$toast.success).toHaveBeenCalledWith(
        expect.stringContaining('admin.groupRoles.applied'),
      )
    })

    it('does nothing when declined', async () => {
      window.confirm = jest.fn().mockReturnValue(false)
      const wrapper = await advanced()

      await at(wrapper, 'apply').trigger('click')

      expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
    })
  })

  describe('what a hovered sentence points at', () => {
    const classesOf = (wrapper, key) =>
      at(wrapper, `perm-${key}`).element.closest('label').className

    it('marks the rights it means, on the role it means them for', async () => {
      const wrapper = await advanced()
      await at(wrapper, 'role-tab-usual').trigger('click')

      await at(wrapper, 'switch-row-members-post').trigger('mouseenter')

      expect(classesOf(wrapper, 'group.post.create')).toContain('perm-row--touched')
      expect(classesOf(wrapper, 'group.members.read')).not.toContain('perm-row--touched')
      expect(at(wrapper, 'role-tab-usual').classes()).toContain(
        'os-toggle-group__option--highlighted',
      )
    })

    it('marks the role but no row while another role is on screen', async () => {
      // The point of marking the tab as well: the sentence is about `usual`, the matrix is
      // showing `none`, and without the tab there would be nothing at all to see.
      const wrapper = await advanced()
      await at(wrapper, 'role-tab-none').trigger('click')

      await at(wrapper, 'switch-row-members-post').trigger('mouseenter')

      expect(at(wrapper, 'role-tab-usual').classes()).toContain(
        'os-toggle-group__option--highlighted',
      )
      expect(at(wrapper, 'role-tab-none').classes()).not.toContain(
        'os-toggle-group__option--highlighted',
      )
      expect(wrapper.findAll('.perm-row--touched')).toHaveLength(0)
    })

    it('stops marking when the cursor leaves', async () => {
      const wrapper = await advanced()

      await at(wrapper, 'switch-row-members-post').trigger('mouseenter')
      await at(wrapper, 'switch-row-members-post').trigger('mouseleave')

      expect(wrapper.findAll('.os-toggle-group__option--highlighted')).toHaveLength(0)
    })

    it('marks every role another template would change, and no other', async () => {
      // `closed` gives `none` less and `usual` something else, and has no owner role at all —
      // three differences, and the tab row is where an admin finds them.
      const wrapper = await advanced()

      await at(wrapper, 'type-tab-closed').trigger('mouseenter')

      expect(at(wrapper, 'role-tab-none').classes()).toContain(
        'os-toggle-group__option--highlighted',
      )
      expect(at(wrapper, 'role-tab-usual').classes()).toContain(
        'os-toggle-group__option--highlighted',
      )
      expect(at(wrapper, 'role-tab-owner').classes()).toContain(
        'os-toggle-group__option--highlighted',
      )
    })

    it('marks no role for the template already being edited', async () => {
      const wrapper = await advanced()

      await at(wrapper, 'type-tab-public').trigger('mouseenter')

      expect(wrapper.findAll('.os-toggle-group__option--highlighted')).toHaveLength(0)
    })

    it('marks in the sentences and the states what another template would change', async () => {
      // `closed` takes the posts away from outsiders, and the post right away from members.
      const wrapper = await Wrapper()

      await at(wrapper, 'type-tab-closed').trigger('mouseenter')

      expect(at(wrapper, 'switch-row-members-post').classes()).toContain('switch--will-removed')
      expect(at(wrapper, 'switch-row-nonmembers-read').classes()).toContain('switch--will-removed')
      expect(at(wrapper, 'switch-row-nonmembers-profile').classes()).toEqual(['switch'])
      expect(at(wrapper, 'visibility-next').text()).toContain('group.types.closed')
    })
  })

  it('names the template the matrix is editing', async () => {
    // The matrix stands under the card rather than instead of it, so without this the row of
    // role tabs belonged to no visible subject — four templates on the page, one set of tabs.
    const wrapper = await advanced()

    expect(at(wrapper, 'editing-template').text()).toContain('admin.groupRoles.editingTemplate')
    expect(at(wrapper, 'editing-template').text()).toContain('group.types.public')
  })

  it('toasts a query error', async () => {
    const wrapper = mount(groupRoles, { localVue, mocks, stubs })

    wrapper.vm.$options.apollo.templatesQuery.error.call(wrapper.vm, { message: 'boom' })

    expect(mocks.$toast.error).toHaveBeenCalledWith('boom')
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

    it('asks before leaving with an unsaved change', async () => {
      const wrapper = await Wrapper()
      await at(wrapper, 'switch-members-post').setChecked(false)

      const next = leave(wrapper)
      await wrapper.vm.$nextTick()

      expect(next).not.toHaveBeenCalled()
      expect(wrapper.vm.showLeaveConfirmModal).toBe(true)
      expect(unload(wrapper).defaultPrevented).toBe(true)
      wrapper.destroy()
    })

    // #11140: the change can sit on a role another tab has moved away from.
    it('names the role with the change, and shows it again on staying', async () => {
      const wrapper = await Wrapper()
      await at(wrapper, 'switch-members-post').setChecked(false)
      await at(wrapper, 'to-advanced').trigger('click')
      await at(wrapper, 'role-tab-none').trigger('click')
      expect(wrapper.vm.activeRoleName).toBe('none')

      leave(wrapper)

      expect(wrapper.vm.leaveConfirmModalData).toMatchObject({
        messageIdent: 'actions.unsavedChanges.messageIn',
        messageParams: { places: wrapper.vm.roleLabel({ name: 'usual' }) },
      })
      wrapper.vm.leaveConfirmModalData.buttons.cancel.callback()
      expect(wrapper.vm.activeRoleName).toBe('usual')
      wrapper.destroy()
    })
  })
})
