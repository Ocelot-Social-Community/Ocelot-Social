import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { markRaw } from 'vue-demi'

import { IconCheck } from '#src/components/OsIcon'

import OsCounterIcon from './OsCounterIcon.vue'

const icon = markRaw(IconCheck)

describe('osCounterIcon', () => {
  const defaultProps = { icon, count: 5 }

  it('renders with wrapper class', () => {
    const wrapper = mount(OsCounterIcon, { props: defaultProps })

    expect(wrapper.classes()).toContain('os-counter-icon')
  })

  it('renders the icon', () => {
    const wrapper = mount(OsCounterIcon, { props: defaultProps })

    expect(wrapper.find('svg').exists()).toBe(true)
  })

  it('displays the count badge when count > 0', () => {
    const wrapper = mount(OsCounterIcon, { props: defaultProps })

    expect(wrapper.find('.os-counter-icon__count').text()).toBe('5')
  })

  it('hides the count badge when count is 0', () => {
    const wrapper = mount(OsCounterIcon, { props: { icon, count: 0 } })

    expect(wrapper.find('.os-counter-icon__count').exists()).toBe(false)
  })

  it('caps count at 99+', () => {
    const wrapper = mount(OsCounterIcon, { props: { icon, count: 150 } })

    expect(wrapper.find('.os-counter-icon__count').text()).toBe('99+')
  })

  it('shows 99 without cap', () => {
    const wrapper = mount(OsCounterIcon, { props: { icon, count: 99 } })

    expect(wrapper.find('.os-counter-icon__count').text()).toBe('99')
  })

  it('keeps its own text size, whatever text it stands in', () => {
    const wrapper = mount(OsCounterIcon, { props: defaultProps })

    expect(wrapper.find('.os-counter-icon__count > span').classes()).toContain('text-2xs/none')
  })

  it('centres the number by the height of its digits', () => {
    const wrapper = mount(OsCounterIcon, { props: defaultProps })

    expect(wrapper.find('.os-counter-icon__count > span').classes()).toContain(
      '[text-box:trim-both_cap_alphabetic]',
    )
  })

  describe('variants', () => {
    it('is painted in the primary fill by default', () => {
      const wrapper = mount(OsCounterIcon, { props: defaultProps })

      expect(wrapper.find('.os-counter-icon__count').classes()).toContain(
        'bg-[var(--os-counter-icon-bg,var(--color-primary-fill,var(--color-primary)))]',
      )
    })

    it('applies danger class', () => {
      const wrapper = mount(OsCounterIcon, { props: { ...defaultProps, variant: 'danger' } })

      const count = wrapper.find('.os-counter-icon__count--danger')

      expect(count.exists()).toBe(true)
      expect(count.classes().filter((name) => name.startsWith('bg-'))).toStrictEqual([
        'bg-[var(--os-counter-icon-danger-bg,var(--color-danger-fill,var(--color-danger)))]',
      ])
    })

    it('is neutral with the default variant', () => {
      const wrapper = mount(OsCounterIcon, { props: { ...defaultProps, variant: 'default' } })

      const count = wrapper.find('.os-counter-icon__count--soft')

      expect(count.exists()).toBe(true)
      expect(count.classes().filter((name) => name.startsWith('bg-'))).toStrictEqual([
        'bg-[var(--os-counter-icon-soft-bg,var(--color-default))]',
      ])
    })
  })

  it('lets the classes of the caller win over its own, and passes attributes on', () => {
    const wrapper = mount(OsCounterIcon, {
      props: defaultProps,
      attrs: { class: 'mine flex', id: 'here' },
    })

    expect(wrapper.classes()).toStrictEqual(
      expect.arrayContaining(['os-counter-icon', 'mine', 'flex']),
    )
    expect(wrapper.classes()).not.toContain('inline-flex')
    expect(wrapper.attributes('id')).toBe('here')
  })

  it('takes the icon from the slot, before the prop', () => {
    const wrapper = mount(OsCounterIcon, {
      props: defaultProps,
      slots: { icon: '<i class="custom-icon" />' },
    })

    expect(wrapper.find('.custom-icon').exists()).toBe(true)
    expect(wrapper.find('svg').exists()).toBe(false)
  })

  describe('keyboard accessibility', () => {
    it('renders as non-interactive span (decorative element)', () => {
      const wrapper = mount(OsCounterIcon, { props: defaultProps })

      expect((wrapper.element as HTMLElement).tagName).toBe('SPAN')
    })

    it('is not focusable', () => {
      const wrapper = mount(OsCounterIcon, { props: defaultProps })

      expect(wrapper.attributes('tabindex')).toBeUndefined()
    })
  })
})
