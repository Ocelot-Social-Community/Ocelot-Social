import { mount, createLocalVue } from '@vue/test-utils'
import Members from './members.vue'

const localVue = createLocalVue()

const Stub = (name, hasSlot = false) => ({
  name,
  template: hasSlot
    ? `<div class="stub-${name.toLowerCase()}"><slot /></div>`
    : `<div class="stub-${name.toLowerCase()}" />`,
})

const stubs = {
  OsCard: Stub('OsCard', true),
  AddGroupMember: Stub('AddGroupMember'),
  GroupMember: Stub('GroupMember'),
}

// Adding somebody to a group gives them a role in it, so the form hangs on the same right the
// backend asks for — the default here holds it; one test below takes it away.
const factory = ({
  vue = localVue,
  apolloOverrides = {},
  initialMembers,
  myGroupPermissions = ['group.member.role.assign', 'group.member.remove'],
} = {}) => {
  const refetch = jest.fn()
  const $toast = { success: jest.fn(), error: jest.fn() }
  // The live signal of a changed member list: captured, so a test can fire it.
  const membersChanged = {}
  const unsubscribe = jest.fn()
  const subscribe = jest.fn((options) => {
    membersChanged.options = options
    return {
      subscribe: (callbacks) => {
        membersChanged.callbacks = callbacks
        return { unsubscribe }
      },
    }
  })
  const wrapper = mount(Members, {
    localVue: vue,
    propsData: { group: { id: 'g1', myGroupPermissions } },
    stubs,
    // Apollo would normally add `GroupMembers` to the instance; in tests we
    // seed it via the local data() option so the prop is reactive without
    // hitting Vue's "Avoid adding reactive properties at runtime" warning.
    data: initialMembers !== undefined ? () => ({ GroupMembers: initialMembers }) : undefined,
    mocks: {
      $t: (k) => k,
      $toast,
      $apollo: {
        queries: { GroupMembers: { refetch, skip: false } },
        subscribe,
        ...apolloOverrides,
      },
    },
  })
  return { wrapper, refetch, $toast, subscribe, membersChanged, unsubscribe }
}

describe('pages/groups/edit/_id/members.vue', () => {
  describe('rendering', () => {
    it('hides the add form from somebody who may not assign roles', () => {
      // The member list stays readable — handing somebody a membership does not.
      const { wrapper } = factory({ myGroupPermissions: ['group.member.remove'] })

      expect(wrapper.findComponent({ name: 'AddGroupMember' }).exists()).toBe(false)
      expect(wrapper.findComponent({ name: 'GroupMember' }).exists()).toBe(true)
    })

    it('mounts AddGroupMember and the GroupMember card', () => {
      const { wrapper } = factory()
      expect(wrapper.find('.stub-addgroupmember').exists()).toBe(true)
      expect(wrapper.find('.stub-groupmember').exists()).toBe(true)
      expect(wrapper.find('.stub-oscard').exists()).toBe(true)
    })
  })

  describe('groupMembers computed', () => {
    it('returns an empty array while GroupMembers is undefined', () => {
      const { wrapper } = factory()
      expect(wrapper.vm.groupMembers).toEqual([])
    })

    it('returns the loaded list once present', () => {
      const members = [{ id: 'u1' }, { id: 'u2' }]
      const { wrapper } = factory({ initialMembers: members })
      expect(wrapper.vm.groupMembers).toEqual(members)
    })
  })

  describe('loadGroupMembers', () => {
    it('refetches the GroupMembers query', () => {
      const { wrapper, refetch } = factory()
      wrapper.vm.loadGroupMembers()
      expect(refetch).toHaveBeenCalledTimes(1)
    })

    it('is triggered by the loadGroupMembers event from AddGroupMember', async () => {
      const { wrapper, refetch } = factory()
      wrapper.findComponent({ name: 'AddGroupMember' }).vm.$emit('loadGroupMembers')
      await wrapper.vm.$nextTick()
      expect(refetch).toHaveBeenCalled()
    })

    it('is triggered by the loadGroupMembers event from GroupMember', async () => {
      const { wrapper, refetch } = factory()
      wrapper.findComponent({ name: 'GroupMember' }).vm.$emit('loadGroupMembers')
      await wrapper.vm.$nextTick()
      expect(refetch).toHaveBeenCalled()
    })
  })

  // #10483: another admin, or the member themselves, changes the list while it is open here.
  describe('when the members change elsewhere', () => {
    it('listens for the group from the start', () => {
      const { membersChanged } = factory()

      expect(membersChanged.options).toMatchObject({
        variables: { groupId: 'g1' },
        fetchPolicy: 'no-cache',
      })
    })

    describe('reading it again', () => {
      beforeEach(() => jest.useFakeTimers())
      afterEach(() => jest.useRealTimers())

      it('reads the list again, once for a wave of changes, a little later', () => {
        const { refetch, membersChanged } = factory()

        membersChanged.callbacks.next({ data: { groupMembersChanged: { groupId: 'g1' } } })
        membersChanged.callbacks.next({ data: { groupMembersChanged: { groupId: 'g1' } } })
        expect(refetch).not.toHaveBeenCalled()
        jest.advanceTimersByTime(2000)

        expect(refetch).toHaveBeenCalledTimes(1)
      })

      it('reads nothing while the viewer may not read the list', () => {
        const { wrapper, refetch, membersChanged } = factory()
        wrapper.vm.$apollo.queries.GroupMembers.skip = true

        membersChanged.callbacks.next({})
        jest.advanceTimersByTime(2000)

        expect(refetch).not.toHaveBeenCalled()
      })

      // The list's first read does not go through the bundling: a change during it is read once
      // it is in, not handed the answer already on its way (#11449 review).
      it('reads once more after a read of its own that was on its way during the change', () => {
        const { wrapper, refetch, membersChanged } = factory()
        const { watchLoading } = Members.apollo.GroupMembers
        watchLoading.call(wrapper.vm, true)

        membersChanged.callbacks.next({})
        jest.advanceTimersByTime(2000)
        expect(refetch).not.toHaveBeenCalled()

        watchLoading.call(wrapper.vm, false)
        jest.advanceTimersByTime(2000)
        expect(refetch).toHaveBeenCalledTimes(1)
      })

      // In the order vue-apollo runs it: the query starts in a GLOBAL `created` hook, before the
      // page's own hooks — its first `watchLoading(true)` comes before the page's `created`.
      it('is told of the first read even when it starts before the page is created', () => {
        const apolloLikeVue = createLocalVue()
        apolloLikeVue.mixin({
          created() {
            this.$options.apollo?.GroupMembers?.watchLoading.call(this, true)
          },
        })
        const { wrapper, refetch, membersChanged } = factory({ vue: apolloLikeVue })

        membersChanged.callbacks.next({})
        jest.advanceTimersByTime(2000)
        expect(refetch).not.toHaveBeenCalled()

        Members.apollo.GroupMembers.watchLoading.call(wrapper.vm, false)
        jest.advanceTimersByTime(2000)
        expect(refetch).toHaveBeenCalledTimes(1)
      })

      it('reads nothing once the page is left', () => {
        const { wrapper, refetch, membersChanged } = factory()

        membersChanged.callbacks.next({})
        wrapper.destroy()
        jest.advanceTimersByTime(2000)

        expect(refetch).not.toHaveBeenCalled()
      })
    })

    it('stops listening when the page is left', () => {
      const { wrapper, unsubscribe } = factory()

      wrapper.destroy()

      expect(unsubscribe).toHaveBeenCalled()
    })

    it('does not listen without a group', () => {
      const subscribe = jest.fn()
      mount(Members, {
        localVue,
        propsData: { group: { myGroupPermissions: [] } },
        stubs,
        mocks: {
          $t: (k) => k,
          $apollo: { queries: { GroupMembers: { refetch: jest.fn() } }, subscribe },
        },
      })

      expect(subscribe).not.toHaveBeenCalled()
    })

    it('logs a failing subscription instead of breaking the page', () => {
      const error = jest.spyOn(console, 'error').mockImplementation(() => {})
      const { membersChanged } = factory()

      membersChanged.callbacks.error(new Error('socket'))

      expect(error).toHaveBeenCalledWith(
        'groupMembersChanged subscription error:',
        expect.any(Error),
      )
      error.mockRestore()
    })
  })

  describe('apollo groupRoles', () => {
    const apollo = Members.apollo.groupRoles
    const ROLES = [
      { name: 'none', permissions: [] },
      { name: 'owner', permissions: [] },
    ]

    it('builds the rights query for the group', () => {
      expect(apollo.query.call({})).toBeDefined()
      expect(apollo.variables.call({ group: { id: 'g1' } })).toEqual({ id: 'g1' })
    })

    it('waits for the right to read the definitions instead of failing without it', () => {
      // A network admin arrives unelevated: asking then is refused, and nothing asked again
      // once they had elevated — the picker had no `owner` in a group that needed one.
      const without = factory()
      const withRight = factory({ myGroupPermissions: ['group.role.manage'] })

      expect(apollo.skip.call(without.wrapper.vm)).toBe(true)
      expect(apollo.skip.call(withRight.wrapper.vm)).toBe(false)
    })

    it('runs as soon as the refreshed group carries the right', async () => {
      const { wrapper } = factory()
      expect(apollo.skip.call(wrapper.vm)).toBe(true)

      await wrapper.setProps({ group: { id: 'g1', myGroupPermissions: ['group.role.manage'] } })

      expect(apollo.skip.call(wrapper.vm)).toBe(false)
    })

    it('keeps the definitions it reads, and ignores a pending answer', () => {
      const ctx = { roles: [] }
      apollo.result.call(ctx, { data: null, loading: true })
      expect(ctx.roles).toEqual([])

      apollo.result.call(ctx, { data: { Group: [{ roles: ROLES }] }, loading: false })
      expect(ctx.roles).toEqual(ROLES)

      apollo.result.call(ctx, { data: { Group: [] }, loading: false })
      expect(ctx.roles).toEqual([])
    })

    it('falls back to no definitions on error', () => {
      const ctx = { roles: ROLES }
      apollo.error.call(ctx)
      expect(ctx.roles).toEqual([])
    })

    it('offers the definitions without `none`, and only while the right holds', async () => {
      const { wrapper } = factory({ myGroupPermissions: ['group.role.manage'] })
      await wrapper.setData({ roles: ROLES })
      expect(wrapper.vm.assignableRoles.map((role) => role.name)).toEqual(['owner'])

      // Ending the elevation takes the right away again; what was read under it goes too.
      await wrapper.setProps({ group: { id: 'g1', myGroupPermissions: [] } })
      expect(wrapper.vm.assignableRoles).toEqual([])
    })
  })

  describe('apollo GroupMembers', () => {
    const apollo = Members.apollo.GroupMembers

    it('builds the members query', () => {
      expect(apollo.query.call({})).toBeDefined()
    })

    it('passes the group id with a large page size and includes pending', () => {
      const variables = apollo.variables.call({ group: { id: 'g1' } })
      expect(variables).toEqual({ id: 'g1', first: 999999, includePending: true })
    })

    it('asks only with both rights the backend checks for the list', () => {
      // The tab opens for removing members or assigning roles; neither implies reading the
      // list. Asked without it, the backend refused — during SSR the page was a "Server error".
      const removeOnly = factory({ myGroupPermissions: ['group.member.remove'] })
      const withoutRead = factory({
        myGroupPermissions: ['group.member.remove', 'group.members.read'],
      })
      const reader = factory({
        myGroupPermissions: ['group.member.remove', 'group.read', 'group.members.read'],
      })

      expect(apollo.skip.call(removeOnly.wrapper.vm)).toBe(true)
      expect(apollo.skip.call(withoutRead.wrapper.vm)).toBe(true)
      expect(apollo.skip.call(reader.wrapper.vm)).toBe(false)
    })

    it('clears the list and toasts on error', () => {
      const ctx = {
        GroupMembers: [{ id: 'x' }],
        $toast: { error: jest.fn() },
        $toastBackendError(error) {
          this.$toast.error(error.message)
        },
      }
      apollo.error.call(ctx, new Error('boom'))
      expect(ctx.GroupMembers).toEqual([])
      expect(ctx.$toast.error).toHaveBeenCalledWith('boom')
    })
  })
})
