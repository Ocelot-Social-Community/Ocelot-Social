import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { createCommentVNode, h } from 'vue-demi'

import OsEmptyState from './OsEmptyState.vue'

const SRC = '/img/empty/tasks.svg'

describe('osEmptyState', () => {
  it('shows the message', () => {
    const wrapper = mount(OsEmptyState, { props: { message: 'Nothing here' } })

    expect(wrapper.find('.os-empty-state__message').text()).toBe('Nothing here')
  })

  it('renders no empty elements for what it does not get', () => {
    const wrapper = mount(OsEmptyState)

    expect(wrapper.findAll('*')).toHaveLength(1)
  })

  describe('picture', () => {
    it('comes from src, as decoration', () => {
      const image = mount(OsEmptyState, { props: { src: SRC } }).find('img')

      expect(image.attributes('src')).toBe(SRC)
      expect(image.attributes('alt')).toBe('')
    })

    it('comes from the slot instead of src, hidden from screen readers', () => {
      const wrapper = mount(OsEmptyState, {
        props: { src: SRC },
        slots: { image: () => h('svg', { class: 'mine' }) },
      })

      expect(wrapper.find('.os-empty-state__image[aria-hidden="true"] .mine').exists()).toBe(true)
      expect(wrapper.find('img').exists()).toBe(false)
    })

    it('comes from src when the slot shows nothing', () => {
      const wrapper = mount(OsEmptyState, {
        props: { src: SRC },
        slots: { image: () => createCommentVNode('v-if') },
      })

      expect(wrapper.find('img').exists()).toBe(true)
    })

    it('keeps its distance to the message, which has none without it', () => {
      const withPicture = mount(OsEmptyState, { props: { src: SRC, message: 'Nothing here' } })
      const without = mount(OsEmptyState, { props: { message: 'Nothing here' } })

      expect(withPicture.find('.os-empty-state__message').classes()).toContain('mt-4')
      expect(without.find('.os-empty-state__message').classes()).not.toContain('mt-4')
    })
  })

  describe('default slot', () => {
    it('shows below the message', () => {
      const wrapper = mount(OsEmptyState, {
        props: { message: 'Nothing here' },
        slots: { default: () => h('button', 'Try again') },
      })

      expect(wrapper.find('.os-empty-state__message + .os-empty-state__more').text()).toBe(
        'Try again',
      )
    })

    it('leaves no gap when it shows nothing', () => {
      const wrapper = mount(OsEmptyState, {
        slots: { default: () => createCommentVNode('v-if') },
      })

      expect(wrapper.find('.os-empty-state__more').exists()).toBe(false)
    })
  })

  it.each([
    ['sm', 'py-4'],
    ['md', 'py-8'],
    ['lg', 'py-12'],
    ['xl', 'py-16'],
  ] as const)('size %s sets the space around it', (size, expected) => {
    expect(mount(OsEmptyState, { props: { size } }).classes()).toContain(expected)
  })

  it('has the space of lg and no frame by default', () => {
    const classes = mount(OsEmptyState).classes()

    expect(classes).toContain('py-12')
    expect(classes).not.toContain('border-dashed')
  })

  it('has a dashed frame with the appearance outline', () => {
    const wrapper = mount(OsEmptyState, { props: { appearance: 'outline' } })

    expect(wrapper.classes()).toContain('border-dashed')
  })

  it('passes attributes on, and lets the classes of the caller win', () => {
    const wrapper = mount(OsEmptyState, {
      attrs: { 'data-test': 'empty', role: 'status', class: 'mine py-2' },
    })

    expect(wrapper.attributes('data-test')).toBe('empty')
    expect(wrapper.attributes('role')).toBe('status')
    expect(wrapper.classes()).toContain('py-2')
    expect(wrapper.classes()).toContain('mine')
    expect(wrapper.classes()).not.toContain('py-12')
  })

  describe('keyboard accessibility', () => {
    it('is not focusable itself, and leaves the focus to what is in it', () => {
      const wrapper = mount(OsEmptyState, {
        props: { src: SRC, message: 'Nothing here' },
        slots: { default: () => h('button', 'Try again') },
      })

      expect(wrapper.attributes('tabindex')).toBeUndefined()
      expect(wrapper.findAll('a, button, [tabindex]')).toHaveLength(1)
    })
  })
})
