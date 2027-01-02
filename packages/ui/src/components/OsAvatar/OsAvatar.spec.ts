import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue-demi'

import { IconCheck, OsIcon } from '#src/components/OsIcon'

import OsAvatar from './OsAvatar.vue'

const SRC = 'http://localhost/avatar.jpg'
const LOADED_GROUND = 'bg-[var(--background-color-base,white)]'

describe('osAvatar', () => {
  describe('without a name', () => {
    it('shows the icon and no initials', () => {
      const wrapper = mount(OsAvatar)

      expect(wrapper.findComponent(OsIcon).exists()).toBe(true)
      expect(wrapper.find('.os-avatar__initials').exists()).toBe(false)
    })

    it('shows the slot icon instead of the default one', () => {
      const wrapper = mount(OsAvatar, {
        slots: { icon: () => h(OsIcon, { icon: IconCheck, class: 'mine' }) },
      })

      expect(wrapper.findAllComponents(OsIcon)).toHaveLength(1)
      expect(wrapper.find('.mine').exists()).toBe(true)
    })

    it('has no role, as it has no name to announce', () => {
      const wrapper = mount(OsAvatar)

      expect(wrapper.attributes('role')).toBeUndefined()
      expect(wrapper.attributes('aria-label')).toBeUndefined()
    })

    it('is announced with the aria-label of the caller', () => {
      const wrapper = mount(OsAvatar, { attrs: { 'aria-label': 'Anonymous' } })

      expect(wrapper.attributes('role')).toBe('img')
      expect(wrapper.attributes('aria-label')).toBe('Anonymous')
    })
  })

  describe('with a name', () => {
    it('shows the initials, hidden from screen readers', () => {
      const initials = mount(OsAvatar, { props: { name: 'Matt Rider' } }).find(
        '.os-avatar__initials',
      )

      expect(initials.text()).toBe('MR')
      expect(initials.attributes('aria-hidden')).toBe('true')
    })

    it('is an image with the full name', () => {
      const wrapper = mount(OsAvatar, { props: { name: 'Matt Rider' } })

      expect(wrapper.attributes('role')).toBe('img')
      expect(wrapper.attributes('aria-label')).toBe('Matt Rider')
    })

    it('renders no picture without src', () => {
      expect(
        mount(OsAvatar, { props: { name: 'Matt Rider' } })
          .find('img')
          .exists(),
      ).toBe(false)
    })
  })

  describe('with a picture', () => {
    const mountWithPicture = (props = {}) =>
      mount(OsAvatar, { props: { name: 'Matt Rider', src: SRC, ...props } })

    it('renders it deferred and without a name of its own', () => {
      const image = mountWithPicture().find('img')

      expect(image.attributes('src')).toBe(SRC)
      expect(image.attributes('loading')).toBe('lazy')
      expect(image.attributes('alt')).toBe('')
      expect(image.attributes('sizes')).toBeUndefined()
    })

    it('loads eagerly on request', () => {
      const image = mountWithPicture({ loading: 'eager' }).find('img')

      expect(image.attributes('loading')).toBe('eager')
    })

    it('lets the browser pick from srcset by the size of the avatar', () => {
      const srcset = 'a.jpg 320w, b.jpg 640w'
      const image = mountWithPicture({ srcset, size: 'xl' }).find('img')

      expect(image.attributes('srcset')).toBe(srcset)
      expect(image.attributes('sizes')).toBe('120px')
    })

    it('keeps the initials legible until it has loaded', async () => {
      const wrapper = mountWithPicture()

      expect(wrapper.classes()).not.toContain(LOADED_GROUND)
      expect(wrapper.find('img').classes()).toContain('opacity-0')

      await wrapper.find('img').trigger('load')

      expect(wrapper.classes()).toContain(LOADED_GROUND)
      expect(wrapper.find('img').classes()).toContain('opacity-100')
    })

    it('tells brands by a class whether it shows a picture', async () => {
      const wrapper = mountWithPicture()

      expect(wrapper.classes()).toContain('os-avatar--no-image')

      await wrapper.find('img').trigger('load')

      expect(wrapper.classes()).not.toContain('os-avatar--no-image')
    })

    it('falls back to the initials when it cannot be loaded', async () => {
      const wrapper = mountWithPicture()
      await wrapper.find('img').trigger('error')

      expect(wrapper.find('img').exists()).toBe(false)
      expect(wrapper.find('.os-avatar__initials').text()).toBe('MR')
      expect(wrapper.classes()).not.toContain(LOADED_GROUND)
    })

    it('never shows the previous picture for a new one', async () => {
      const wrapper = mountWithPicture()
      const previous = wrapper.find('img').element
      await wrapper.find('img').trigger('load')
      await wrapper.setProps({ src: 'other.jpg' })

      expect(wrapper.find('img').element).not.toBe(previous)
      expect(wrapper.find('img').classes()).toContain('opacity-0')
      expect(wrapper.classes()).not.toContain(LOADED_GROUND)
    })

    it.each(['load', 'error'])('ignores a late %s event of the previous picture', async (event) => {
      const wrapper = mountWithPicture()
      const previous = wrapper.find('img').element
      await wrapper.setProps({ src: 'other.jpg' })
      previous.dispatchEvent(new Event(event))
      await wrapper.vm.$nextTick()

      expect(wrapper.find('img').classes()).toContain('opacity-0')

      await wrapper.find('img').trigger('load')
      previous.dispatchEvent(new Event(event))
      await wrapper.vm.$nextTick()

      expect(wrapper.find('img').classes()).toContain('opacity-100')
    })

    it('tries a failed picture again after another one', async () => {
      const wrapper = mountWithPicture()
      await wrapper.find('img').trigger('error')
      await wrapper.setProps({ src: 'other.jpg' })

      expect(wrapper.find('img').exists()).toBe(true)

      await wrapper.setProps({ src: SRC })

      expect(wrapper.find('img').exists()).toBe(true)
    })

    describe('that loaded before the component mounted', () => {
      afterEach(() => {
        vi.restoreAllMocks()
      })

      it('shows it, although its load event is missed', async () => {
        vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true)
        vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(320)
        const wrapper = mountWithPicture()
        await wrapper.vm.$nextTick()

        expect(wrapper.find('img').classes()).toContain('opacity-100')
      })
    })
  })

  describe('css', () => {
    it.each([
      ['sm', 'size-9'],
      ['md', 'size-12'],
      ['lg', 'size-17'],
      ['xl', 'size-30'],
    ] as const)('size %s has the class %s', (size, expected) => {
      expect(mount(OsAvatar, { props: { size } }).classes()).toContain(expected)
    })

    it('is md by default', () => {
      expect(mount(OsAvatar).classes()).toContain('size-12')
    })

    it('lets the classes of the caller win', () => {
      const wrapper = mount(OsAvatar, { attrs: { class: 'size-10 mine' } })

      expect(wrapper.classes()).toContain('size-10')
      expect(wrapper.classes()).toContain('mine')
      expect(wrapper.classes()).not.toContain('size-12')
    })

    it('passes attributes on', () => {
      const wrapper = mount(OsAvatar, { attrs: { title: 'Matt Rider', 'data-test': 'a' } })

      expect(wrapper.attributes('title')).toBe('Matt Rider')
      expect(wrapper.attributes('data-test')).toBe('a')
    })
  })

  describe('keyboard accessibility', () => {
    it('is not focusable (non-interactive element)', () => {
      const wrapper = mount(OsAvatar, { props: { name: 'Matt Rider', src: SRC } })

      expect(wrapper.attributes('tabindex')).toBeUndefined()
      expect(wrapper.findAll('a, button, [tabindex]')).toHaveLength(0)
    })
  })
})
