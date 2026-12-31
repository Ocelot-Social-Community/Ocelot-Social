import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import OsFieldset from './OsFieldset.vue'

describe('osFieldset', () => {
  describe('rendering', () => {
    it('renders a fieldset with the grouped content', () => {
      const wrapper = mount(OsFieldset, {
        slots: { default: '<label>Option</label>' },
      })

      expect((wrapper.element as HTMLElement).tagName).toBe('FIELDSET')
      expect(wrapper.find('label').text()).toBe('Option')
    })

    it('renders no legend without one', () => {
      const wrapper = mount(OsFieldset)

      expect(wrapper.find('legend').exists()).toBe(false)
    })

    it('renders the legend prop as the first child', () => {
      const wrapper = mount(OsFieldset, {
        props: { legend: 'Notifications' },
        slots: { default: '<label>Option</label>' },
      })

      const first = (wrapper.element as HTMLElement).firstElementChild as HTMLElement

      expect(first.tagName).toBe('LEGEND')
      expect(first.textContent).toBe('Notifications')
    })

    it('prefers the legend slot over the prop', () => {
      const wrapper = mount(OsFieldset, {
        props: { legend: 'Prop' },
        slots: { legend: '<span class="icon">*</span> Slot' },
      })

      expect(wrapper.find('legend .icon').exists()).toBe(true)
      expect(wrapper.find('legend').text()).toBe('* Slot')
    })

    it('falls back to the prop when the legend slot renders nothing', () => {
      const wrapper = mount(OsFieldset, {
        props: { legend: 'Prop' },
        slots: { legend: '<span v-if="false">Slot</span>' },
      })

      expect(wrapper.find('legend').text()).toBe('Prop')
    })

    it('falls back to the prop when the legend slot is an empty list', () => {
      const wrapper = mount(OsFieldset, {
        props: { legend: 'Prop' },
        slots: { legend: '<span v-for="item in []" :key="item">{{ item }}</span>' },
      })

      expect(wrapper.find('legend').text()).toBe('Prop')
    })

    it('prefers a legend slot list with items over the prop', () => {
      const wrapper = mount(OsFieldset, {
        props: { legend: 'Prop' },
        slots: { legend: '<span v-for="item in [\'Slot\']" :key="item">{{ item }}</span>' },
      })

      expect(wrapper.find('legend').text()).toBe('Slot')
    })

    it('renders no legend when an empty slot has no prop to fall back to', () => {
      const wrapper = mount(OsFieldset, { slots: { legend: '<span v-if="false">Slot</span>' } })

      expect(wrapper.find('legend').exists()).toBe(false)
    })
  })

  describe('appearance', () => {
    it('is plain by default: no border, the legend above the content', () => {
      const wrapper = mount(OsFieldset, { props: { legend: 'Group' } })

      expect(wrapper.classes()).toContain('os-fieldset')
      expect(wrapper.classes()).toContain('border-0')
      expect(wrapper.classes()).not.toContain('os-fieldset--framed')
      expect(wrapper.find('legend').classes()).toContain('mb-1')
      expect(wrapper.find('legend').classes()).toContain('uppercase')
    })

    it('draws a border with the legend on its edge when framed', () => {
      const wrapper = mount(OsFieldset, { props: { legend: 'Group', framed: true } })

      expect(wrapper.classes()).toContain('os-fieldset--framed')
      expect(wrapper.classes()).toContain('border')
      expect(wrapper.find('legend').classes()).toContain('h-[1em]')
      expect(wrapper.find('legend').classes()).not.toContain('mb-1')
    })

    it('labels a frame more quietly than a plain group: the border already sets it apart', () => {
      const wrapper = mount(OsFieldset, { props: { legend: 'Group', framed: true } })

      expect(wrapper.find('legend').classes()).not.toContain('uppercase')
      expect(wrapper.find('legend').classes()).toContain('text-[0.8em]')
    })

    it('keeps classes given by the parent', () => {
      const wrapper = mount(OsFieldset, { attrs: { class: 'my-group' } })

      expect(wrapper.classes()).toContain('my-group')
      expect(wrapper.classes()).toContain('os-fieldset')
    })
  })

  it('lets the classes of the caller win over its own, and passes attributes on', () => {
    const wrapper = mount(OsFieldset, {
      props: { framed: true },
      attrs: { class: 'mine p-2', id: 'here' },
    })

    expect(wrapper.classes()).toStrictEqual(expect.arrayContaining(['os-fieldset', 'mine', 'p-2']))
    expect(wrapper.classes()).not.toContain('p-4')
    expect(wrapper.attributes('id')).toBe('here')
  })

  describe('keyboard accessibility', () => {
    it('is not focusable itself, focus goes to its controls', () => {
      const wrapper = mount(OsFieldset, {
        props: { legend: 'Group' },
        slots: { default: '<button type="button">Action</button>' },
      })

      expect(wrapper.attributes('tabindex')).toBeUndefined()
      expect(wrapper.find('legend').attributes('tabindex')).toBeUndefined()
      expect(wrapper.find('button').exists()).toBe(true)
    })

    it('keeps the native group role of the fieldset', () => {
      const wrapper = mount(OsFieldset, { props: { legend: 'Group' } })

      expect(wrapper.attributes('role')).toBeUndefined()
    })
  })
})
