import { mount } from '@vue/test-utils'
import {
  OsActionButton,
  OsCounterIcon,
  OsFieldset,
  OsLabeledButton,
  OsRibbon,
  OsValidationHint,
} from '@ocelot-social/ui'

// The library tests its Vue 3 branch; this is the Vue 2 one, as the webapp renders it.
describe('the class a caller sets, under Vue 2', () => {
  const icon = { render: (h) => h('svg') }

  const components = [
    [
      'OsActionButton',
      OsActionButton,
      { icon, count: 1, ariaLabel: 'Like' },
      'flex',
      'inline-flex',
    ],
    ['OsCounterIcon', OsCounterIcon, { icon, count: 1 }, 'flex', 'inline-flex'],
    ['OsFieldset', OsFieldset, { framed: true }, 'p-2', 'p-4'],
    ['OsLabeledButton', OsLabeledButton, { icon, label: 'All' }, 'items-start', 'items-center'],
    ['OsRibbon', OsRibbon, { label: 'Event' }, 'p-2', 'p-[var(--os-ribbon-padding,6px)]'],
    ['OsValidationHint', OsValidationHint, { label: 'Too short' }, 'mt-4', 'mt-1'],
  ]

  it.each(components)('wins over the one of %s', (_name, component, props, own, replaced) => {
    const wrapper = mount({
      render: (h) =>
        h(component, { staticClass: 'mine', class: { [own]: true }, attrs: { id: 'here' }, props }),
    })

    expect(wrapper.classes()).toEqual(expect.arrayContaining(['mine', own]))
    expect(wrapper.classes()).not.toContain(replaced)
    expect(wrapper.attributes('id')).toBe('here')
  })

  it.each(components)(
    'is gone from %s when the caller replaces it',
    async (_name, component, props) => {
      const wrapper = mount({
        data: () => ({ name: 'before' }),
        render(h) {
          return h(component, { class: this.name, props })
        },
      })

      await wrapper.setData({ name: 'after' })

      expect(wrapper.classes()).toContain('after')
      expect(wrapper.classes()).not.toContain('before')
    },
  )
})
