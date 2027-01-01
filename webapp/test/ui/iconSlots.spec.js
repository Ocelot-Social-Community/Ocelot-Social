import { mount } from '@vue/test-utils'
import { OsActionButton, OsConfirmDialog, OsCounterIcon, OsLabeledButton } from '@ocelot-social/ui'

// The library tests its Vue 3 branch; this is the Vue 2 one, as the webapp renders it.
describe('icons through a slot, under Vue 2', () => {
  const icon = { render: (h) => h('svg') }

  it.each([
    ['OsActionButton', OsActionButton, { count: 1, ariaLabel: 'Like' }],
    ['OsCounterIcon', OsCounterIcon, { count: 1 }],
    ['OsLabeledButton', OsLabeledButton, { label: 'All' }],
  ])('%s takes the slot before the prop', (_name, component, propsData) => {
    const wrapper = mount(component, {
      propsData: { ...propsData, icon },
      scopedSlots: { icon: '<i class="custom-icon" />' },
    })

    expect(wrapper.find('.custom-icon').exists()).toBe(true)
    expect(wrapper.find('svg').exists()).toBe(false)
  })

  it('OsConfirmDialog has a slot for each button', () => {
    const wrapper = mount(OsConfirmDialog, {
      propsData: {
        open: true,
        title: 'Delete',
        confirmLabel: 'Yes',
        cancelLabel: 'No',
        closeLabel: 'Close',
        confirmIcon: icon,
      },
      scopedSlots: { cancelIcon: '<i class="custom-icon" />' },
    })

    expect(wrapper.find('[data-testid="os-confirm-dialog-confirm"] svg').exists()).toBe(true)
    expect(wrapper.find('[data-testid="os-confirm-dialog-cancel"] .custom-icon').exists()).toBe(
      true,
    )
  })
})
