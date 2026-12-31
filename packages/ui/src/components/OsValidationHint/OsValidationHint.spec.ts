import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import OsValidationHint from './OsValidationHint.vue'

describe('osValidationHint', () => {
  describe('rendering', () => {
    it('renders nothing when no props are provided', () => {
      const wrapper = mount(OsValidationHint)

      expect(wrapper.html()).toBe('')
    })

    it('renders nothing when all props are null', () => {
      const wrapper = mount(OsValidationHint, {
        props: { variant: null, label: null, count: null, max: null, min: null },
      })

      expect(wrapper.html()).toBe('')
    })

    it('renders when a label is provided', () => {
      const wrapper = mount(OsValidationHint, {
        props: { label: 'Please fill in this field.' },
      })

      expect(wrapper.find('.os-validation-hint').exists()).toBe(true)
      expect(wrapper.text()).toContain('Please fill in this field.')
    })

    it('renders when count is provided', () => {
      const wrapper = mount(OsValidationHint, {
        props: { count: 42 },
      })

      expect(wrapper.find('.os-validation-hint').exists()).toBe(true)
      expect(wrapper.text()).toContain('42')
    })

    it('renders when variant is provided', () => {
      const wrapper = mount(OsValidationHint, {
        props: { variant: 'danger' },
      })

      expect(wrapper.find('.os-validation-hint').exists()).toBe(true)
    })
  })

  describe('layout', () => {
    it('uses row layout when a label is present', () => {
      const wrapper = mount(OsValidationHint, {
        props: { label: 'Some error', count: 5, max: 100 },
      })

      expect(wrapper.classes()).toContain('flex')
      expect(wrapper.classes()).toContain('items-center')
      expect(wrapper.classes()).toContain('justify-between')
    })

    it('uses badge-only layout without a label', () => {
      const wrapper = mount(OsValidationHint, {
        props: { count: 5 },
      })

      expect(wrapper.classes()).toContain('flex')
      expect(wrapper.classes()).toContain('justify-end')
      expect(wrapper.classes()).not.toContain('justify-between')
    })
  })

  describe('count display', () => {
    it('shows count without max', () => {
      const wrapper = mount(OsValidationHint, {
        props: { count: 42 },
      })

      expect(wrapper.text()).toContain('42')
    })

    it('shows count with max as "count / max"', () => {
      const wrapper = mount(OsValidationHint, {
        props: { count: 42, max: 100 },
      })

      expect(wrapper.text()).toContain('42 / 100')
    })

    it('shows count 0', () => {
      const wrapper = mount(OsValidationHint, {
        props: { count: 0, max: 100 },
      })

      expect(wrapper.text()).toContain('0 / 100')
    })

    it('shows count with min and max as "count / min–max"', () => {
      const wrapper = mount(OsValidationHint, {
        props: { count: 5, min: 3, max: 50 },
      })

      expect(wrapper.text()).toContain('5 / 3–50')
    })

    it('ignores min when max is not given', () => {
      const wrapper = mount(OsValidationHint, {
        props: { count: 5, min: 3 },
      })

      expect(wrapper.text()).toContain('5')
      expect(wrapper.text()).not.toContain('–')
    })
  })

  describe('label paragraph', () => {
    it('renders the label in a p element', () => {
      const wrapper = mount(OsValidationHint, {
        props: { label: 'Validation message' },
      })

      const p = wrapper.find('p.os-validation-hint__text')

      expect(p.exists()).toBe(true)
      expect(p.text()).toBe('Validation message')
    })

    it('applies warning text color', () => {
      const wrapper = mount(OsValidationHint, {
        props: { label: 'Warning message', variant: 'warning' },
      })

      const p = wrapper.find('p.os-validation-hint__text')

      expect(p.classes()).toContain('text-[var(--color-warning)]')
    })

    it('applies danger text color', () => {
      const wrapper = mount(OsValidationHint, {
        props: { label: 'Error message', variant: 'danger' },
      })

      const p = wrapper.find('p.os-validation-hint__text')

      expect(p.classes()).toContain('text-[var(--color-danger)]')
    })
  })

  describe('variant', () => {
    it('renders the badge in danger as well', () => {
      const wrapper = mount(OsValidationHint, {
        props: { variant: 'danger' },
      })

      const badge = wrapper.find('.os-badge')

      expect(badge.exists()).toBe(true)
      expect(badge.classes()).toContain('bg-[var(--color-danger-fill,var(--color-danger))]')
    })

    it('renders badge with default variant (warning override via style) for warning', () => {
      const wrapper = mount(OsValidationHint, {
        props: { variant: 'warning' },
      })

      const badge = wrapper.find('.os-badge')

      expect(badge.exists()).toBe(true)
      expect(badge.classes()).toContain('bg-[var(--color-default)]')
    })

    it('applies warning color override via CSS custom property on badge', () => {
      const wrapper = mount(OsValidationHint, {
        props: { variant: 'warning' },
      })

      const badge = wrapper.find('.os-badge')

      expect((badge.element as HTMLElement).style.getPropertyValue('--color-default')).toBe(
        'var(--color-warning-fill,var(--color-warning))',
      )
    })

    it('renders icon for danger variant', () => {
      const wrapper = mount(OsValidationHint, {
        props: { variant: 'danger' },
      })

      expect(wrapper.find('.os-icon').exists()).toBe(true)
    })

    it('renders icon for warning variant', () => {
      const wrapper = mount(OsValidationHint, {
        props: { variant: 'warning' },
      })

      expect(wrapper.find('.os-icon').exists()).toBe(true)
    })

    it('does not render icon without variant', () => {
      const wrapper = mount(OsValidationHint, {
        props: { count: 5 },
      })

      expect(wrapper.find('.os-icon').exists()).toBe(false)
    })
  })

  describe('aria attributes', () => {
    it('has aria-live="polite" when no variant', () => {
      const wrapper = mount(OsValidationHint, {
        props: { label: 'Some text' },
      })

      expect(wrapper.attributes('aria-live')).toBe('polite')
      expect(wrapper.attributes('role')).toBeUndefined()
    })

    it('has role="alert" and aria-live="assertive" for danger variant', () => {
      const wrapper = mount(OsValidationHint, {
        props: { variant: 'danger', label: 'Error' },
      })

      expect(wrapper.attributes('role')).toBe('alert')
      expect(wrapper.attributes('aria-live')).toBe('assertive')
    })

    it('has role="alert" and aria-live="assertive" for warning variant', () => {
      const wrapper = mount(OsValidationHint, {
        props: { variant: 'warning', label: 'Warning' },
      })

      expect(wrapper.attributes('role')).toBe('alert')
      expect(wrapper.attributes('aria-live')).toBe('assertive')
    })
  })

  describe('combined props', () => {
    it('renders label and count together', () => {
      const wrapper = mount(OsValidationHint, {
        props: { label: 'Too long', count: 120, max: 100, variant: 'danger' },
      })

      expect(wrapper.find('p.os-validation-hint__text').text()).toBe('Too long')
      expect(wrapper.text()).toContain('120 / 100')
      expect(wrapper.find('.os-icon').exists()).toBe(true)
    })
  })

  it('lets the classes of the caller win over its own, and passes attributes on', () => {
    const wrapper = mount(OsValidationHint, {
      props: { label: 'Too short' },
      attrs: { class: 'mine mt-4', id: 'here' },
    })

    expect(wrapper.classes()).toStrictEqual(
      expect.arrayContaining(['os-validation-hint', 'mine', 'mt-4']),
    )
    expect(wrapper.classes()).not.toContain('mt-1')
    expect(wrapper.attributes('id')).toBe('here')
  })

  describe('keyboard accessibility', () => {
    it('is not focusable (non-interactive element)', () => {
      const wrapper = mount(OsValidationHint, {
        props: { label: 'Validation message', variant: 'danger' },
      })

      expect(wrapper.attributes('tabindex')).toBeUndefined()
    })
  })
})
