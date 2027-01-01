import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { markRaw } from 'vue-demi'

import { IconCheck } from '#src/components/OsIcon'

import OsLabeledButton from './OsLabeledButton.vue'

const icon = markRaw(IconCheck)

describe('osLabeledButton', () => {
  const defaultProps = { icon, label: 'Filter' }

  it('renders the label', () => {
    const wrapper = mount(OsLabeledButton, { props: defaultProps })

    expect(wrapper.find('.os-labeled-button__label').text()).toBe('Filter')
  })

  it('passes label as aria-label to the button', () => {
    const wrapper = mount(OsLabeledButton, { props: defaultProps })

    expect(wrapper.find('button').attributes('aria-label')).toBe('Filter')
  })

  it('renders with wrapper class', () => {
    const wrapper = mount(OsLabeledButton, { props: defaultProps })

    expect(wrapper.classes()).toContain('os-labeled-button')
  })

  it('renders a circular OsButton', () => {
    const wrapper = mount(OsLabeledButton, { props: defaultProps })

    expect(wrapper.find('button').classes()).toContain('rounded-full')
  })

  it('has its label read once: as the name of the button, not as text again', () => {
    const wrapper = mount(OsLabeledButton, { props: defaultProps })

    expect(wrapper.find('.os-labeled-button__label').attributes('aria-hidden')).toBe('true')
  })

  describe('pressed and appearance', () => {
    const button = (props: Record<string, unknown>) =>
      mount(OsLabeledButton, { props: { ...defaultProps, ...props } }).find('button')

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

  describe('click event', () => {
    it('emits click when button is clicked', async () => {
      const wrapper = mount(OsLabeledButton, { props: defaultProps })

      await wrapper.find('button').trigger('click')

      expect(wrapper.emitted('click')).toHaveLength(1)
    })
  })

  it('lets the classes of the caller win over its own, and passes attributes on', () => {
    const wrapper = mount(OsLabeledButton, {
      props: defaultProps,
      attrs: { class: 'mine items-start', id: 'here' },
    })

    expect(wrapper.classes()).toStrictEqual(
      expect.arrayContaining(['os-labeled-button', 'mine', 'items-start']),
    )
    expect(wrapper.classes()).not.toContain('items-center')
    expect(wrapper.attributes('id')).toBe('here')
  })

  describe('keyboard accessibility', () => {
    it('renders a native button element (inherits keyboard support)', () => {
      const wrapper = mount(OsLabeledButton, { props: defaultProps })

      expect(wrapper.find('button').exists()).toBe(true)
    })

    it('button is not excluded from tab order', () => {
      const wrapper = mount(OsLabeledButton, { props: defaultProps })

      expect(wrapper.find('button').attributes('tabindex')).not.toBe('-1')
    })

    it('has an accessible name via aria-label', () => {
      const wrapper = mount(OsLabeledButton, { props: defaultProps })

      expect(wrapper.find('button').attributes('aria-label')).toBe('Filter')
    })
  })

  describe('icon slot', () => {
    it('renders custom icon slot content', () => {
      const wrapper = mount(OsLabeledButton, {
        props: defaultProps,
        slots: { icon: '<span class="custom-icon">★</span>' },
      })

      expect(wrapper.find('.custom-icon').exists()).toBe(true)
    })
  })
})
