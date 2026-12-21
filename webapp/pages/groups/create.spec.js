import { mount, createLocalVue } from '@vue/test-utils'
import flushPromises from 'flush-promises'
import Create from './create.vue'

const localVue = createLocalVue()

const Stub = (name, slot = false) => ({
  name,
  template: slot
    ? `<div class="stub-${name.toLowerCase()}"><slot /></div>`
    : `<div class="stub-${name.toLowerCase()}" />`,
})

const stubs = {
  OsCard: Stub('OsCard', true),
  GroupForm: Stub('GroupForm'),
  // OsMenu renders its routes through this tag — not registered on this
  // spec's own plain createLocalVue() (unlike global.localVue elsewhere,
  // which installs a real router).
  'router-link': true,
}

const factory = (mutate = jest.fn().mockResolvedValue()) => {
  const $toast = { success: jest.fn(), error: jest.fn() }
  const $router = { push: jest.fn() }
  const $apollo = { mutate }
  const wrapper = mount(Create, {
    localVue,
    stubs,
    mocks: { $t: (k) => k, $toast, $router, $apollo },
  })
  return { wrapper, mutate, $toast, $router }
}

const samplePayload = {
  name: 'My Group',
  about: 'about',
  description: 'description text long enough',
  template: 'channel',
  actionRadius: 'regional',
  locationName: 'Berlin',
  locationId: 'place.berlin',
  lat: 52.5,
  lng: 13.4,
  categoryIds: ['c1', 'c2'],
}

describe('pages/groups/create.vue', () => {
  it('renders the GroupForm inside an OsCard', () => {
    const { wrapper } = factory()
    expect(wrapper.find('.stub-oscard').exists()).toBe(true)
    expect(wrapper.find('.stub-groupform').exists()).toBe(true)
  })

  // Modeled on pages/post/create/_type.vue's own left-hand type menu — for
  // now just the one entry, since there's only one group-creation flow.
  it('shows a sidebar menu with a single "group" entry', () => {
    const { wrapper } = factory()
    expect(wrapper.vm.routes).toEqual([{ name: 'group.group', path: '/groups/create' }])
    expect(wrapper.findComponent({ name: 'OsMenu' }).exists()).toBe(true)
    expect(wrapper.text()).toContain('group.group')
  })

  describe('createGroup', () => {
    it('passes the form values straight through as mutation variables', async () => {
      const mutate = jest.fn().mockImplementation(({ update }) => {
        update(null, { data: { CreateGroup: { id: 'g1', slug: 'my-group' } } })
        return Promise.resolve()
      })
      const { wrapper } = factory(mutate)
      await wrapper.vm.createGroup(samplePayload, jest.fn())
      expect(mutate).toHaveBeenCalled()
      expect(mutate.mock.calls[0][0].variables).toEqual({
        name: 'My Group',
        about: 'about',
        description: 'description text long enough',
        // A TEMPLATE, not a visibility: `channel` makes a public group, and under the old
        // argument there was no way to ask for one.
        template: 'channel',
        actionRadius: 'regional',
        locationName: 'Berlin',
        locationId: 'place.berlin',
        lat: 52.5,
        lng: 13.4,
        categoryIds: ['c1', 'c2'],
      })
    })

    it('navigates to the new group on success', async () => {
      const mutate = jest.fn().mockImplementation(({ update }) => {
        update(null, { data: { CreateGroup: { id: 'g1', slug: 'my-group' } } })
        return Promise.resolve()
      })
      const { wrapper, $router, $toast } = factory(mutate)
      await wrapper.vm.createGroup(samplePayload, jest.fn())
      expect($toast.success).toHaveBeenCalledWith('group.groupCreated')
      expect($router.push).toHaveBeenCalledWith({
        name: 'groups-id-slug',
        params: { id: 'g1', slug: 'my-group' },
      })
    })

    it("calls done(true) before navigating, clearing GroupForm's own unsaved-changes tracking", async () => {
      const mutate = jest.fn().mockImplementation(({ update }) => {
        update(null, { data: { CreateGroup: { id: 'g1', slug: 'my-group' } } })
        return Promise.resolve()
      })
      const { wrapper, $router } = factory(mutate)
      const done = jest.fn()
      await wrapper.vm.createGroup(samplePayload, done)

      expect(done).toHaveBeenCalledWith(true)
      const doneCallOrder = done.mock.invocationCallOrder[0]
      const pushCallOrder = $router.push.mock.invocationCallOrder[0]
      expect(doneCallOrder).toBeLessThan(pushCallOrder)
    })

    it("releases GroupForm's hold on a reload when the navigation to the new group fails", async () => {
      const mutate = jest.fn().mockImplementation(({ update }) => {
        update(null, { data: { CreateGroup: { id: 'g1', slug: 'my-group' } } })
        return Promise.resolve()
      })
      const { wrapper, $router } = factory(mutate)
      $router.push.mockReturnValueOnce(Promise.reject(new Error('navigation failed')))
      wrapper.vm.$refs.groupForm.releaseReloadHold = jest.fn()

      await wrapper.vm.createGroup(samplePayload, jest.fn())
      await flushPromises()

      expect(wrapper.vm.$refs.groupForm.releaseReloadHold).toHaveBeenCalledTimes(1)
    })

    it('surfaces mutation errors via toast and does not navigate', async () => {
      const mutate = jest.fn().mockRejectedValue(new Error('boom'))
      const { wrapper, $router, $toast } = factory(mutate)
      const done = jest.fn()
      await wrapper.vm.createGroup(samplePayload, done)
      expect($toast.error).toHaveBeenCalledWith('boom')
      expect(done).toHaveBeenCalledWith(false, expect.any(Error))
      expect($router.push).not.toHaveBeenCalled()
    })

    it('is triggered by the @createGroup event from GroupForm', async () => {
      const mutate = jest.fn().mockImplementation(({ update }) => {
        update(null, { data: { CreateGroup: { id: 'g1', slug: 's' } } })
        return Promise.resolve()
      })
      const { wrapper } = factory(mutate)
      wrapper.findComponent({ name: 'GroupForm' }).vm.$emit('createGroup', samplePayload, jest.fn())
      await wrapper.vm.$nextTick()
      await wrapper.vm.$nextTick()
      expect(mutate).toHaveBeenCalled()
    })
  })
})
