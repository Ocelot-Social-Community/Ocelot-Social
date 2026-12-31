import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import OsRibbon from './OsRibbon.vue'

describe('osRibbon', () => {
  it('renders with wrapper class', () => {
    const wrapper = mount(OsRibbon, { props: { label: 'Article' } })

    expect(wrapper.classes()).toContain('os-ribbon')
  })

  it('renders the label', () => {
    const wrapper = mount(OsRibbon, { props: { label: 'Article' } })

    expect(wrapper.text()).toBe('Article')
  })

  it('renders as a plain, non-landmark div', () => {
    const wrapper = mount(OsRibbon, { props: { label: 'Article' } })

    expect((wrapper.element as HTMLElement).tagName).toBe('DIV')
  })

  it('lets the classes of the caller win over its own, and passes attributes on', () => {
    const wrapper = mount(OsRibbon, {
      props: { label: 'Article' },
      attrs: { class: 'mine p-2', id: 'here' },
    })

    expect(wrapper.classes()).toStrictEqual(expect.arrayContaining(['os-ribbon', 'mine', 'p-2']))
    expect(wrapper.classes()).not.toContain('p-[var(--os-ribbon-padding,6px)]')
    expect(wrapper.attributes('id')).toBe('here')
  })

  describe('keyboard accessibility', () => {
    it('is not focusable and contains no focusable controls (non-interactive element)', () => {
      const wrapper = mount(OsRibbon, { props: { label: 'Article' } })
      const el = wrapper.element as HTMLElement

      expect(el.hasAttribute('tabindex')).toBe(false)
      expect(el.querySelectorAll('a, button, input, select, textarea, [tabindex]')).toHaveLength(0)
    })
  })

  describe('variants', () => {
    it('applies the event modifier class when type is Event', () => {
      const wrapper = mount(OsRibbon, { props: { label: 'Event', type: 'Event' } })

      expect(wrapper.classes()).toContain('os-ribbon--event')
    })

    it('does not apply the event modifier class for other types', () => {
      const wrapper = mount(OsRibbon, { props: { label: 'Article', type: 'Article' } })

      expect(wrapper.classes()).not.toContain('os-ribbon--event')
    })

    it('applies the pinned modifier class', () => {
      const wrapper = mount(OsRibbon, { props: { label: 'Article', pinned: true } })

      expect(wrapper.classes()).toContain('os-ribbon--pinned')
    })

    it('keeps the class names of the webapp Ribbon it replaced, for brand stylesheets', () => {
      const plain = mount(OsRibbon, { props: { label: 'Article' } })
      const event = mount(OsRibbon, { props: { label: 'Event', type: 'Event' } })
      const pinned = mount(OsRibbon, { props: { label: 'Article', pinned: true } })

      expect(plain.classes()).toContain('ribbon')
      expect(plain.classes()).not.toContain('eventBg')
      expect(plain.classes()).not.toContain('--pinned')
      expect(event.classes()).toContain('eventBg')
      expect(pinned.classes()).toContain('--pinned')
    })

    it.each([
      [{ type: 'Article' }, 'bg-[var(--os-ribbon-bg,'],
      [{ type: 'Event' }, 'bg-[var(--os-ribbon-event-bg,'],
      [{ type: 'Event', pinned: true }, 'bg-[var(--os-ribbon-pinned-bg,'],
    ])('paints %o in one colour, pinned before event', (props, background) => {
      const wrapper = mount(OsRibbon, { props: { label: 'Post', ...props } })
      const backgrounds = wrapper.classes().filter((name) => name.startsWith('bg-'))

      expect(backgrounds).toHaveLength(1)
      expect(backgrounds[0].startsWith(background)).toBe(true)
    })

    it('applies both modifier classes when an event is pinned', () => {
      const wrapper = mount(OsRibbon, { props: { label: 'Event', type: 'Event', pinned: true } })

      expect(wrapper.classes()).toContain('os-ribbon--event')
      expect(wrapper.classes()).toContain('os-ribbon--pinned')
    })
  })
})
