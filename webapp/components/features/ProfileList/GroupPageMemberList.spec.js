import { shallowMount } from '@vue/test-utils'
import flushPromises from 'flush-promises'
import GroupPageMemberList from './GroupPageMemberList.vue'

const localVue = global.localVue

const stubs = {
  'infinite-scroll-list': { template: '<div><slot /></div>' },
  'user-avatar': true,
}

const makeQueryResult = (members) => ({
  data: {
    GroupMembers: members.map((m) => ({
      user: { id: m.id, name: m.name || m.id, slug: m.slug || m.id, avatar: null },
      membership: { role: m.role },
    })),
  },
})

const mockApollo = { query: jest.fn() }

describe('GroupPageMemberList.vue', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockApollo.query.mockResolvedValue(makeQueryResult([]))
  })

  const Wrapper = async (propsData = {}, data = {}) => {
    const wrapper = shallowMount(GroupPageMemberList, {
      propsData: { groupId: 'group-1', ...propsData },
      mocks: {
        $t: jest.fn((str) => str),
        $apollo: mockApollo,
        $toast: { error: jest.fn() },
      },
      stubs,
      localVue,
    })
    await wrapper.vm.$nextTick()
    if (Object.keys(data).length) wrapper.setData(data)
    return wrapper
  }

  describe('hasMembers', () => {
    it('returns false when members is empty', async () => {
      const wrapper = await Wrapper({}, { members: [] })
      expect(wrapper.vm.hasMembers).toBe(false)
    })

    it('returns true when members has entries', async () => {
      const wrapper = await Wrapper({}, { members: [{ id: '1', membershipRole: 'usual' }] })
      expect(wrapper.vm.hasMembers).toBe(true)
    })
  })

  describe('membersByRole', () => {
    it('groups owner, admin, and usual members into separate buckets', async () => {
      const wrapper = await Wrapper(
        {},
        {
          members: [
            { id: '1', membershipRole: 'owner' },
            { id: '2', membershipRole: 'admin' },
            { id: '3', membershipRole: 'usual' },
          ],
        },
      )
      const { membersByRole } = wrapper.vm
      expect(membersByRole.owner).toHaveLength(1)
      expect(membersByRole.admin).toHaveLength(1)
      expect(membersByRole.members).toHaveLength(1)
    })

    it('puts pending members in the members bucket', async () => {
      const wrapper = await Wrapper({}, { members: [{ id: '1', membershipRole: 'pending' }] })
      expect(wrapper.vm.membersByRole.members).toHaveLength(1)
      expect(wrapper.vm.membersByRole.owner).toHaveLength(0)
    })
  })

  describe('sectionsWithMembers', () => {
    it('returns only sections that have at least one member', async () => {
      const wrapper = await Wrapper(
        {},
        {
          members: [
            { id: '1', membershipRole: 'owner' },
            { id: '2', membershipRole: 'usual' },
          ],
        },
      )
      expect(wrapper.vm.sectionsWithMembers.map((s) => s.key)).toEqual(['owner', 'members'])
    })

    it('returns all three sections when all roles are present', async () => {
      const wrapper = await Wrapper(
        {},
        {
          members: [
            { id: '1', membershipRole: 'owner' },
            { id: '2', membershipRole: 'admin' },
            { id: '3', membershipRole: 'usual' },
          ],
        },
      )
      expect(wrapper.vm.sectionsWithMembers.map((s) => s.key)).toEqual([
        'owner',
        'admin',
        'members',
      ])
    })

    it('returns empty array when no members are loaded', async () => {
      const wrapper = await Wrapper({}, { members: [] })
      expect(wrapper.vm.sectionsWithMembers).toEqual([])
    })

    it('resolves a section label through the role-label rules', async () => {
      // $t echoes the key here: a system role is translated, a role the group invented is
      // named by itself, and the members section has a heading of its own.
      const wrapper = await Wrapper(
        {},
        {
          members: [
            { id: '1', membershipRole: 'owner' },
            { id: '2', membershipRole: 'usual' },
            { id: '3', membershipRole: 'curator' },
          ],
        },
      )
      expect(wrapper.vm.sectionsWithMembers.map((section) => section.label)).toEqual([
        'group.roles.owner',
        'group.roles.members',
        'curator',
      ])
    })

    it('gives a role the group invented a section of its own, after the known ones', async () => {
      // Without this, a member whose role matches none of the known names was in no section
      // and therefore simply not listed.
      const wrapper = await Wrapper(
        {},
        {
          members: [
            { id: '1', membershipRole: 'owner' },
            { id: '2', membershipRole: 'moderator' },
            { id: '3', membershipRole: 'usual' },
            { id: '4', membershipRole: 'curator' },
          ],
        },
      )
      expect(wrapper.vm.sectionsWithMembers.map((section) => section.key)).toEqual([
        'owner',
        'members',
        'curator',
        'moderator',
      ])
      expect(wrapper.vm.sectionsWithMembers[2].members.map((m) => m.id)).toEqual(['4'])
      expect(wrapper.vm.sectionsWithMembers[2].label).toBe('curator')
    })

    it('keeps applicants with the members section', async () => {
      const wrapper = await Wrapper(
        {},
        {
          members: [
            { id: '1', membershipRole: 'usual' },
            { id: '2', membershipRole: 'pending' },
          ],
        },
      )
      expect(wrapper.vm.sectionsWithMembers.map((section) => section.key)).toEqual(['members'])
      expect(wrapper.vm.sectionsWithMembers[0].members).toHaveLength(2)
    })
  })

  describe('onLoadMore', () => {
    it('does nothing when loadingMore is true', async () => {
      const wrapper = await Wrapper({}, { loadingMore: true })
      const spy = jest.spyOn(wrapper.vm, 'loadMembers').mockResolvedValue()
      wrapper.vm.onLoadMore()
      expect(spy).not.toHaveBeenCalled()
    })

    it('does nothing when loadingInitial is true', async () => {
      const wrapper = await Wrapper({}, { loadingInitial: true })
      const spy = jest.spyOn(wrapper.vm, 'loadMembers').mockResolvedValue()
      wrapper.vm.onLoadMore()
      expect(spy).not.toHaveBeenCalled()
    })

    it('does nothing when allLoaded is true', async () => {
      const wrapper = await Wrapper({}, { allLoaded: true })
      const spy = jest.spyOn(wrapper.vm, 'loadMembers').mockResolvedValue()
      wrapper.vm.onLoadMore()
      expect(spy).not.toHaveBeenCalled()
    })

    it('shows filter after first load-more when offset >= 25', async () => {
      const wrapper = await Wrapper(
        {},
        { offset: 25, showFilter: false, loadingInitial: false, allLoaded: false },
      )
      jest.spyOn(wrapper.vm, 'loadMembers').mockResolvedValue()
      wrapper.vm.onLoadMore()
      expect(wrapper.vm.showFilter).toBe(true)
    })

    it('does not show filter when offset < 25', async () => {
      const wrapper = await Wrapper(
        {},
        { offset: 10, showFilter: false, loadingInitial: false, allLoaded: false },
      )
      jest.spyOn(wrapper.vm, 'loadMembers').mockResolvedValue()
      wrapper.vm.onLoadMore()
      expect(wrapper.vm.showFilter).toBe(false)
    })

    it('calls loadMembers(false)', async () => {
      const wrapper = await Wrapper({}, { offset: 0, loadingInitial: false, allLoaded: false })
      const spy = jest.spyOn(wrapper.vm, 'loadMembers').mockResolvedValue()
      wrapper.vm.onLoadMore()
      expect(spy).toHaveBeenCalledWith(false)
    })
  })

  describe('onFilterChange', () => {
    it('updates activeFilter and calls loadMembers(true)', async () => {
      const wrapper = await Wrapper()
      const spy = jest.spyOn(wrapper.vm, 'loadMembers').mockResolvedValue()
      wrapper.vm.onFilterChange('alice')
      expect(wrapper.vm.activeFilter).toBe('alice')
      expect(spy).toHaveBeenCalledWith(true)
    })
  })

  describe('when the right to see the members changes', () => {
    // A network moderator elevates in the group, or the elevation ends (#10506).
    it('loads the list once it is granted', async () => {
      const wrapper = await Wrapper({ allowedToSee: false })
      expect(mockApollo.query).not.toHaveBeenCalled()
      mockApollo.query.mockResolvedValueOnce(
        makeQueryResult([{ id: '1', name: 'Member', role: 'usual' }]),
      )
      await wrapper.setProps({ allowedToSee: true })
      await flushPromises()
      expect(mockApollo.query).toHaveBeenCalledTimes(1)
      expect(wrapper.vm.members.map((member) => member.id)).toEqual(['1'])
    })

    it('drops the list once it is withdrawn', async () => {
      const wrapper = await Wrapper(
        {},
        { members: [{ id: '1', membershipRole: 'usual' }], offset: 1, allLoaded: true },
      )
      await wrapper.setProps({ allowedToSee: false })
      expect(wrapper.vm.members).toEqual([])
      expect(wrapper.vm.offset).toBe(0)
      expect(wrapper.vm.allLoaded).toBe(false)
    })

    // Asked for while the right was still there: the answer must not bring the list back.
    it('does not put back a load answered after it was withdrawn', async () => {
      let answerLoad
      mockApollo.query.mockImplementationOnce(
        () => new Promise((resolve) => (answerLoad = resolve)),
      )
      const wrapper = await Wrapper()

      await wrapper.setProps({ allowedToSee: false })
      answerLoad(makeQueryResult([{ id: '1', role: 'usual' }]))
      await flushPromises()

      expect(wrapper.vm.members).toEqual([])
      expect(wrapper.vm.loadingInitial).toBe(false)
    })

    it('does not put back a refresh answered after it was withdrawn', async () => {
      const wrapper = await Wrapper()
      await flushPromises()
      let answerRefresh
      mockApollo.query.mockImplementationOnce(
        () => new Promise((resolve) => (answerRefresh = resolve)),
      )
      const refreshing = wrapper.vm.refresh()

      await wrapper.setProps({ allowedToSee: false })
      answerRefresh(makeQueryResult([{ id: '1', role: 'usual' }]))
      await refreshing

      expect(wrapper.vm.members).toEqual([])
    })

    it('runs no refresh that was waiting when it is withdrawn, and lets its caller go', async () => {
      let answerLoad
      mockApollo.query.mockImplementationOnce(
        () => new Promise((resolve) => (answerLoad = resolve)),
      )
      const wrapper = await Wrapper()
      const refreshed = jest.fn()
      wrapper.vm.refresh().then(refreshed)

      await wrapper.setProps({ allowedToSee: false })
      await flushPromises()
      expect(refreshed).toHaveBeenCalled()

      answerLoad(makeQueryResult([]))
      await flushPromises()
      expect(mockApollo.query).toHaveBeenCalledTimes(1)
    })
  })

  describe('loadMembers', () => {
    it('resets members list when reset=true', async () => {
      const wrapper = await Wrapper(
        {},
        { members: [{ id: '1', membershipRole: 'usual' }], offset: 5 },
      )
      mockApollo.query.mockResolvedValueOnce(
        makeQueryResult([{ id: '2', name: 'New', role: 'owner' }]),
      )
      await wrapper.vm.loadMembers(true)
      expect(wrapper.vm.members).toHaveLength(1)
      expect(wrapper.vm.members[0].id).toBe('2')
      expect(wrapper.vm.offset).toBe(1)
    })

    it('accumulates members when reset=false', async () => {
      const wrapper = await Wrapper(
        {},
        {
          members: [{ id: '1', name: 'Existing', membershipRole: 'usual' }],
          offset: 1,
          loadingInitial: false,
          allLoaded: false,
        },
      )
      mockApollo.query.mockResolvedValueOnce(
        makeQueryResult([{ id: '2', name: 'New', role: 'usual' }]),
      )
      await wrapper.vm.loadMembers(false)
      expect(wrapper.vm.members).toHaveLength(2)
      expect(wrapper.vm.members[1].id).toBe('2')
    })

    it('sets allLoaded when fewer than 25 members are returned', async () => {
      const wrapper = await Wrapper({}, { loadingInitial: false })
      mockApollo.query.mockResolvedValueOnce(
        makeQueryResult([{ id: '1', name: 'Only', role: 'usual' }]),
      )
      await wrapper.vm.loadMembers(true)
      expect(wrapper.vm.allLoaded).toBe(true)
    })

    it('maps membershipRole from membership.role', async () => {
      const wrapper = await Wrapper()
      mockApollo.query.mockResolvedValueOnce(
        makeQueryResult([{ id: '1', name: 'Owner', role: 'owner' }]),
      )
      await wrapper.vm.loadMembers(true)
      expect(wrapper.vm.members[0].membershipRole).toBe('owner')
    })
  })

  // An answer for a list no longer shown (the filter changed meanwhile) is not put in its place.
  it('drops the answer of a load for an earlier filter', async () => {
    const wrapper = await Wrapper()
    let answerFirst
    mockApollo.query.mockImplementationOnce(() => new Promise((resolve) => (answerFirst = resolve)))
    wrapper.vm.onFilterChange('Ann')
    mockApollo.query.mockResolvedValueOnce(makeQueryResult([{ id: 'pete', role: 'usual' }]))
    wrapper.vm.onFilterChange('Pet')
    await flushPromises()

    answerFirst(makeQueryResult([{ id: 'anna', role: 'usual' }]))
    await flushPromises()

    expect(wrapper.vm.members.map((m) => m.id)).toEqual(['pete'])
  })

  // #10483: the members changed while the page is open.
  describe('refresh', () => {
    const member = (id, role = 'usual') => ({ id, role })

    it('reads as many members as are shown again, quietly, from the start', async () => {
      const wrapper = await Wrapper()
      const shown = Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, membershipRole: 'usual' }))
      wrapper.setData({ members: shown, offset: 30, activeFilter: 'Pet' })
      mockApollo.query.mockClear()
      mockApollo.query.mockResolvedValue(makeQueryResult([member('m0', 'admin'), member('m1')]))

      const refreshing = wrapper.vm.refresh()
      expect(wrapper.vm.loadingInitial).toBe(false)
      await refreshing

      expect(mockApollo.query).toHaveBeenCalledWith(
        expect.objectContaining({
          variables: { id: 'group-1', first: 30, offset: 0, nameFilter: 'Pet' },
          fetchPolicy: 'network-only',
        }),
      )
      expect(wrapper.vm.members.map((m) => [m.id, m.membershipRole])).toEqual([
        ['m0', 'admin'],
        ['m1', 'usual'],
      ])
      expect(wrapper.vm.offset).toBe(2)
      expect(wrapper.vm.allLoaded).toBe(true)
    })

    it('reads at least a page, and knows there may be more', async () => {
      const wrapper = await Wrapper()
      mockApollo.query.mockClear()
      mockApollo.query.mockResolvedValue(
        makeQueryResult(Array.from({ length: 25 }, (_, i) => member(`m${i}`))),
      )

      await wrapper.vm.refresh()

      expect(mockApollo.query.mock.calls[0][0].variables).toMatchObject({
        first: 25,
        nameFilter: undefined,
      })
      expect(wrapper.vm.allLoaded).toBe(false)
    })

    it('reads nothing for a viewer who may not see the list', async () => {
      const wrapper = await Wrapper({ allowedToSee: false })
      mockApollo.query.mockClear()

      await wrapper.vm.refresh()

      expect(mockApollo.query).not.toHaveBeenCalled()
    })

    it('waits for a load under way, then reads again', async () => {
      let finishLoad
      mockApollo.query.mockImplementationOnce(
        () => new Promise((resolve) => (finishLoad = () => resolve(makeQueryResult([])))),
      )
      const wrapper = await Wrapper()
      mockApollo.query.mockResolvedValue(makeQueryResult([member('late')]))

      const refreshed = jest.fn()
      wrapper.vm.refresh().then(refreshed)
      await flushPromises()
      expect(mockApollo.query).toHaveBeenCalledTimes(1)
      // Not done before it has read: a change bundled meanwhile must not count as in the list.
      expect(refreshed).not.toHaveBeenCalled()

      finishLoad()
      await flushPromises()

      expect(mockApollo.query).toHaveBeenCalledTimes(2)
      expect(wrapper.vm.members.map((m) => m.id)).toEqual(['late'])
      expect(refreshed).toHaveBeenCalled()
    })

    it('drops its answer when a filter was typed meanwhile', async () => {
      const wrapper = await Wrapper()
      let answerRefresh
      mockApollo.query.mockImplementationOnce(
        () => new Promise((resolve) => (answerRefresh = resolve)),
      )
      const refreshing = wrapper.vm.refresh()
      mockApollo.query.mockResolvedValueOnce(makeQueryResult([member('pete')]))
      wrapper.vm.onFilterChange('Pet')
      await flushPromises()

      answerRefresh(makeQueryResult([member('anna'), member('pete')]))
      await refreshing
      await flushPromises()

      expect(wrapper.vm.members.map((m) => m.id)).toEqual(['pete'])
    })

    it('adds no page while it is under way, and takes pages again after', async () => {
      const wrapper = await Wrapper()
      wrapper.setData({ offset: 25, allLoaded: false })
      let answerRefresh
      mockApollo.query.mockClear()
      mockApollo.query.mockImplementationOnce(
        () => new Promise((resolve) => (answerRefresh = resolve)),
      )
      const refreshing = wrapper.vm.refresh()

      wrapper.vm.onLoadMore()
      expect(mockApollo.query).toHaveBeenCalledTimes(1)

      mockApollo.query.mockResolvedValue(makeQueryResult([member('m25')]))
      answerRefresh(makeQueryResult(Array.from({ length: 25 }, (_, i) => member(`m${i}`))))
      await refreshing
      await flushPromises()

      // The page asked for meanwhile is loaded after the refresh, at the refreshed offset.
      expect(mockApollo.query).toHaveBeenCalledTimes(2)
      expect(mockApollo.query.mock.calls[1][0].variables).toMatchObject({ offset: 25 })
      expect(wrapper.vm.members).toHaveLength(26)
    })

    it('loads no page after it when none was asked for', async () => {
      const wrapper = await Wrapper()
      mockApollo.query.mockClear()
      mockApollo.query.mockResolvedValue(
        makeQueryResult(Array.from({ length: 25 }, (_, i) => member(`m${i}`))),
      )

      await wrapper.vm.refresh()
      await flushPromises()

      expect(mockApollo.query).toHaveBeenCalledTimes(1)
    })

    it('loads no page after it when the list turned out complete', async () => {
      const wrapper = await Wrapper()
      wrapper.setData({ offset: 25, allLoaded: false })
      let answerRefresh
      mockApollo.query.mockClear()
      mockApollo.query.mockImplementationOnce(
        () => new Promise((resolve) => (answerRefresh = resolve)),
      )
      const refreshing = wrapper.vm.refresh()
      wrapper.vm.onLoadMore()

      answerRefresh(makeQueryResult([member('m0')]))
      await refreshing
      await flushPromises()

      expect(mockApollo.query).toHaveBeenCalledTimes(1)
      expect(wrapper.vm.allLoaded).toBe(true)
    })

    it('is one read for however many are asked for while it waits', async () => {
      const wrapper = await Wrapper()
      await flushPromises()
      let answerFirst
      mockApollo.query.mockClear()
      mockApollo.query.mockImplementationOnce(
        () => new Promise((resolve) => (answerFirst = resolve)),
      )
      const first = wrapper.vm.refresh()
      const second = wrapper.vm.refresh()
      const third = wrapper.vm.refresh()
      expect(third).toBe(second)

      mockApollo.query.mockResolvedValue(makeQueryResult([member('m0')]))
      answerFirst(makeQueryResult([]))
      await Promise.all([first, second])

      expect(mockApollo.query).toHaveBeenCalledTimes(2)
    })

    it('never runs beside another read: a page waits for two refreshes in a row', async () => {
      const wrapper = await Wrapper()
      await flushPromises()
      wrapper.setData({ offset: 25, allLoaded: false, loadingInitial: false })
      const answers = []
      mockApollo.query.mockClear()
      mockApollo.query.mockImplementation(() => new Promise((resolve) => answers.push(resolve)))
      const page = (from) => Array.from({ length: 25 }, (_, i) => member(`m${from + i}`))

      wrapper.vm.refresh()
      wrapper.vm.refresh()
      wrapper.vm.onLoadMore()
      await flushPromises()
      expect(mockApollo.query).toHaveBeenCalledTimes(1)

      answers[0](makeQueryResult(page(0)))
      await flushPromises()
      expect(mockApollo.query).toHaveBeenCalledTimes(2)

      answers[1](makeQueryResult(page(0)))
      await flushPromises()
      expect(mockApollo.query).toHaveBeenCalledTimes(3)
      expect(mockApollo.query.mock.calls[2][0].variables).toMatchObject({ offset: 25 })

      answers[2](makeQueryResult(page(25)))
      await flushPromises()
      expect(wrapper.vm.members).toHaveLength(50)
    })
  })

  describe('a list started anew', () => {
    const member = (id, role = 'usual') => ({ id, role })

    // An earlier list's answer must not end the spinner of the current one: a page asked for
    // then would read the current list's first page a second time.
    it('keeps its spinner, and takes no page, until its own first read is in', async () => {
      const answers = []
      mockApollo.query.mockImplementation(() => new Promise((resolve) => answers.push(resolve)))
      const wrapper = await Wrapper()
      wrapper.vm.onFilterChange('Pet')

      answers[0](makeQueryResult([]))
      await flushPromises()
      expect(wrapper.vm.loadingInitial).toBe(true)
      wrapper.vm.onLoadMore()
      await flushPromises()
      expect(mockApollo.query).toHaveBeenCalledTimes(2)

      answers[1](makeQueryResult([member('pete')]))
      await flushPromises()
      expect(wrapper.vm.loadingInitial).toBe(false)
      expect(wrapper.vm.members.map((m) => m.id)).toEqual(['pete'])
    })

    it('drops a refresh and a page that were waiting for the list before', async () => {
      let answerLoad
      mockApollo.query.mockImplementationOnce(
        () => new Promise((resolve) => (answerLoad = resolve)),
      )
      const wrapper = await Wrapper()
      const refreshed = jest.fn()
      wrapper.vm.refresh().then(refreshed)
      mockApollo.query.mockResolvedValue(makeQueryResult([member('pete')]))

      wrapper.vm.onFilterChange('Pet')
      await flushPromises()
      expect(refreshed).toHaveBeenCalled()

      answerLoad(makeQueryResult([]))
      await flushPromises()
      expect(mockApollo.query).toHaveBeenCalledTimes(2)
      expect(mockApollo.query.mock.calls[1][0].variables).toMatchObject({ nameFilter: 'Pet' })
    })
  })

  describe('when the page is left', () => {
    it('reads nothing that was still waiting', async () => {
      let answerLoad
      mockApollo.query.mockImplementationOnce(
        () => new Promise((resolve) => (answerLoad = resolve)),
      )
      const wrapper = await Wrapper()
      const refreshed = jest.fn()
      wrapper.vm.refresh().then(refreshed)

      wrapper.destroy()
      answerLoad(makeQueryResult([]))
      await flushPromises()

      expect(refreshed).toHaveBeenCalled()
      expect(mockApollo.query).toHaveBeenCalledTimes(1)
    })
  })

  describe('refresh, when reading fails', () => {
    it('keeps the list shown when reading fails', async () => {
      const wrapper = await Wrapper()
      wrapper.setData({ members: [{ id: 'kept', membershipRole: 'usual' }] })
      mockApollo.query.mockRejectedValue(new Error('offline'))

      await wrapper.vm.refresh()

      expect(wrapper.vm.members.map((m) => m.id)).toEqual(['kept'])
    })
  })
})
