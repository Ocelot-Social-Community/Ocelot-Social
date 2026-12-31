import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { markRaw } from 'vue-demi'

import { IconCheck } from '#src/components/OsIcon'

import OsActionButton from './OsActionButton.vue'

const icon = markRaw(IconCheck)

describe('osActionButton', () => {
  const defaultProps = { count: 5, ariaLabel: 'Like', icon }

  it('renders the count badge', () => {
    const wrapper = mount(OsActionButton, { props: defaultProps })

    expect(wrapper.find('.os-action-button__count').text()).toBe('5')
  })

  it('renders with wrapper class', () => {
    const wrapper = mount(OsActionButton, { props: defaultProps })

    expect(wrapper.classes()).toContain('os-action-button')
  })

  it('passes aria-label to the button', () => {
    const wrapper = mount(OsActionButton, { props: defaultProps })

    expect(wrapper.find('button').attributes('aria-label')).toBe('Like')
  })

  it('renders a circular OsButton', () => {
    const wrapper = mount(OsActionButton, { props: defaultProps })

    expect(wrapper.find('button').classes()).toContain('rounded-full')
  })

  describe('size prop', () => {
    it('renders at the md circle width by default', () => {
      const wrapper = mount(OsActionButton, { props: defaultProps })

      expect(wrapper.find('button').classes()).toContain('w-9')
    })

    it('renders at the sm circle width when size is "sm"', () => {
      const wrapper = mount(OsActionButton, { props: { ...defaultProps, size: 'sm' } })

      expect(wrapper.find('button').classes()).toContain('w-6.5')
    })

    it.each([
      ['sm', 'text-xs'],
      ['md', 'text-base'],
      ['lg', 'text-lg'],
      ['xl', 'text-xl'],
    ] as const)('gives the wrapper the text size of a %s button', (size, textClass) => {
      const wrapper = mount(OsActionButton, { props: { ...defaultProps, size } })

      expect(wrapper.classes()).toContain(textClass)
    })

    it('sizes the count badge in em, so it scales with the button, not just the button itself', () => {
      const badge = mount(OsActionButton, { props: defaultProps }).find('.os-action-button__count')

      expect(badge.classes()).toContain('text-[0.72em]')
      expect(badge.classes()).toContain('h-[2.08em]')
      expect(badge.classes()).toContain('min-w-[2.08em]')
    })
  })

  it('hides the count badge from screen readers, the label names the count', () => {
    const wrapper = mount(OsActionButton, { props: defaultProps })

    expect(wrapper.find('.os-action-button__count').attributes('aria-hidden')).toBe('true')
  })

  describe('pressed and appearance', () => {
    const button = (props: Record<string, unknown>) =>
      mount(OsActionButton, { props: { ...defaultProps, ...props } }).find('button')

    it('is no toggle without pressed', () => {
      expect(button({}).attributes('aria-pressed')).toBeUndefined()
      expect(button({}).attributes('data-appearance')).toBe('outline')
    })

    it.each([
      [true, 'filled'],
      [false, 'outline'],
    ])('announces and shows pressed %s', (pressed, appearance) => {
      expect(button({ pressed }).attributes('aria-pressed')).toBe(String(pressed))
      expect(button({ pressed }).attributes('data-appearance')).toBe(appearance)
    })

    it('is filled without being a toggle', () => {
      expect(button({ appearance: 'filled' }).attributes('aria-pressed')).toBeUndefined()
      expect(button({ appearance: 'filled' }).attributes('data-appearance')).toBe('filled')
    })

    it('takes the appearance given over that of the state', () => {
      expect(button({ pressed: true, appearance: 'ghost' }).attributes('data-appearance')).toBe(
        'ghost',
      )
    })
  })

  describe('disabled prop', () => {
    it('is not disabled by default', () => {
      const wrapper = mount(OsActionButton, { props: defaultProps })

      expect(wrapper.find('button').attributes('disabled')).toBeUndefined()
    })

    it('disables the button when disabled is true', () => {
      const wrapper = mount(OsActionButton, {
        props: { ...defaultProps, disabled: true },
      })

      expect(wrapper.find('button').attributes('disabled')).toBeDefined()
    })
  })

  describe('loading prop', () => {
    it('is not loading by default', () => {
      const wrapper = mount(OsActionButton, { props: defaultProps })

      expect(wrapper.find('button').attributes('aria-busy')).toBeUndefined()
    })

    it('shows loading state when loading is true', () => {
      const wrapper = mount(OsActionButton, {
        props: { ...defaultProps, loading: true },
      })

      expect(wrapper.find('button').attributes('aria-busy')).toBe('true')
    })
  })

  describe('click event', () => {
    it('emits click when button is clicked', async () => {
      const wrapper = mount(OsActionButton, { props: defaultProps })

      await wrapper.find('button').trigger('click')

      expect(wrapper.emitted('click')).toHaveLength(1)
    })
  })

  it('lets the classes of the caller win over its own, and passes attributes on', () => {
    const wrapper = mount(OsActionButton, {
      props: defaultProps,
      attrs: { class: 'mine flex', id: 'here' },
    })

    expect(wrapper.classes()).toStrictEqual(
      expect.arrayContaining(['os-action-button', 'mine', 'flex']),
    )
    expect(wrapper.classes()).not.toContain('inline-flex')
    expect(wrapper.attributes('id')).toBe('here')
  })

  describe('keyboard accessibility', () => {
    it('renders a native button element (inherits keyboard support)', () => {
      const wrapper = mount(OsActionButton, { props: defaultProps })

      expect(wrapper.find('button').exists()).toBe(true)
    })

    it('button is not excluded from tab order', () => {
      const wrapper = mount(OsActionButton, { props: defaultProps })

      expect(wrapper.find('button').attributes('tabindex')).not.toBe('-1')
    })
  })

  describe('icon slot', () => {
    it('renders custom icon slot content', () => {
      const wrapper = mount(OsActionButton, {
        props: defaultProps,
        slots: { icon: '<span class="custom-icon">★</span>' },
      })

      expect(wrapper.find('.custom-icon').exists()).toBe(true)
    })
  })
})
