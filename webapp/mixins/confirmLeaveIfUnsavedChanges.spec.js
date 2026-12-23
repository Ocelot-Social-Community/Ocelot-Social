import { mount } from '@vue/test-utils'
import confirmLeaveIfUnsavedChanges, { LEAVE_CONFIRMED } from './confirmLeaveIfUnsavedChanges'

const localVue = global.localVue

const Wrapper = (hasUnsavedChanges) => {
  return mount(
    {
      mixins: [confirmLeaveIfUnsavedChanges],
      methods: { hasUnsavedChanges },
      render: (h) => h('div'),
    },
    { localVue },
  )
}

describe('confirmLeaveIfUnsavedChanges', () => {
  describe('beforeRouteLeave', () => {
    it('navigates straight through when there are no unsaved changes', () => {
      const wrapper = Wrapper(() => false)
      const next = jest.fn()

      wrapper.vm.$options.beforeRouteLeave.call(wrapper.vm, {}, {}, next)

      expect(next).toHaveBeenCalledWith()
      expect(wrapper.vm.showLeaveConfirmModal).toBe(false)
    })

    it('holds the navigation and opens the confirm modal when there are unsaved changes', () => {
      const wrapper = Wrapper(() => true)
      const next = jest.fn()

      wrapper.vm.$options.beforeRouteLeave.call(wrapper.vm, {}, {}, next)

      expect(next).not.toHaveBeenCalled()
      expect(wrapper.vm.showLeaveConfirmModal).toBe(true)
    })

    // The page embedding this mixin must implement its own hasUnsavedChanges
    // — a page that never got around to it should still navigate (fail
    // open, not silently block every navigation).
    // Answered already, or nothing left to keep: logging out after its own questions, or after the
    // account was deleted (components/LogoutGuard).
    it('navigates straight through when the leave was confirmed already', () => {
      const wrapper = Wrapper(() => true)
      const next = jest.fn()

      wrapper.vm.$options.beforeRouteLeave.call(
        wrapper.vm,
        { params: { [LEAVE_CONFIRMED]: true } },
        {},
        next,
      )

      expect(next).toHaveBeenCalledWith()
      expect(wrapper.vm.showLeaveConfirmModal).toBe(false)
    })

    it('navigates straight through if the host page never implemented hasUnsavedChanges', () => {
      const wrapper = mount(
        { mixins: [confirmLeaveIfUnsavedChanges], render: (h) => h('div') },
        { localVue },
      )
      const next = jest.fn()

      wrapper.vm.$options.beforeRouteLeave.call(wrapper.vm, {}, {}, next)

      expect(next).toHaveBeenCalledWith()
    })
  })

  describe('resolvePendingNavigation', () => {
    it('lets the navigation continue when the user chooses to discard', () => {
      const wrapper = Wrapper(() => true)
      const next = jest.fn()
      wrapper.vm.$options.beforeRouteLeave.call(wrapper.vm, {}, {}, next)

      wrapper.vm.leaveConfirmModalData.buttons.confirm.callback()

      expect(next).toHaveBeenCalledWith(undefined)
      expect(wrapper.vm.showLeaveConfirmModal).toBe(false)
      expect(wrapper.vm.pendingNavigation).toBeNull()
    })

    it('cancels the navigation (next(false)) when the user chooses to stay', () => {
      const wrapper = Wrapper(() => true)
      const next = jest.fn()
      wrapper.vm.$options.beforeRouteLeave.call(wrapper.vm, {}, {}, next)

      wrapper.vm.leaveConfirmModalData.buttons.cancel.callback()

      expect(next).toHaveBeenCalledWith(false)
      expect(wrapper.vm.showLeaveConfirmModal).toBe(false)
      expect(wrapper.vm.pendingNavigation).toBeNull()
    })
  })

  // A page can say where its changes are: places the user may no longer look at.
  describe('with unsavedChangesIn', () => {
    const PlacesWrapper = (places, revealUnsavedChanges = jest.fn()) =>
      mount(
        {
          mixins: [confirmLeaveIfUnsavedChanges],
          methods: {
            hasUnsavedChanges: () => true,
            unsavedChangesIn: () => places,
            revealUnsavedChanges,
          },
          render: (h) => h('div'),
        },
        { localVue },
      )

    it('names the places in the message', () => {
      const wrapper = PlacesWrapper(['Moderator', 'User'])

      expect(wrapper.vm.leaveConfirmModalData).toMatchObject({
        messageIdent: 'actions.unsavedChanges.messageIn',
        messageParams: { places: 'Moderator, User' },
      })
    })

    it('keeps the general message when there is no place to name', () => {
      const wrapper = PlacesWrapper([])

      expect(wrapper.vm.leaveConfirmModalData.messageIdent).toBe('actions.unsavedChanges.message')
      expect(wrapper.vm.leaveConfirmModalData.messageParams).toBeUndefined()
    })

    it('shows the changes when the user chooses to stay, and only then', () => {
      const reveal = jest.fn()
      const wrapper = PlacesWrapper(['User'], reveal)
      const next = jest.fn()
      wrapper.vm.$options.beforeRouteLeave.call(wrapper.vm, {}, {}, next)

      wrapper.vm.leaveConfirmModalData.buttons.confirm.callback()
      expect(reveal).not.toHaveBeenCalled()

      wrapper.vm.leaveConfirmModalData.buttons.cancel.callback()
      expect(reveal).toHaveBeenCalledTimes(1)
    })
  })
})
