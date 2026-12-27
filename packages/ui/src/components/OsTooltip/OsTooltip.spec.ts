import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  KeepAlive,
  createCommentVNode,
  defineComponent,
  h,
  nextTick,
  reactive,
  ref,
  shallowRef,
} from 'vue'

import { OsButton } from '#src/components/OsButton'

import OsTooltip from './OsTooltip.vue'
import { vOsTooltip } from './vOsTooltip'

import type { TooltipValue } from './types'
import type { Component } from 'vue'

const tooltipElement = () => document.body.querySelector<HTMLElement>('[role="tooltip"]')
const isShown = () => tooltipElement()?.classList.contains('os-tooltip--visible') ?? false

describe('osTooltip', () => {
  let wrapper: ReturnType<typeof mount> | undefined

  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    vi.useRealTimers()
  })

  // OsTooltip in a component of its own, whose props and slot follow refs the test changes.
  const mountHost = (props: () => Record<string, unknown>, slot: () => unknown) =>
    mount(
      defineComponent({
        setup: () => () => h(OsTooltip, props(), slot),
      }),
      { attachTo: document.body },
    )

  const mountTooltip = (props: Record<string, unknown> = {}) =>
    mount(OsTooltip, {
      props: { content: 'Chat with the group', ...props },
      slots: { default: () => h('button', { 'data-testid': 'tab' }, 'Group') },
      attachTo: document.body,
    })

  describe('rendering', () => {
    it('renders its slot as is, without a wrapper', () => {
      wrapper = mountTooltip()

      expect((wrapper.element as HTMLElement).tagName).toBe('BUTTON')
      expect(wrapper.text()).toBe('Group')
    })

    it('describes the slot element by the tooltip', () => {
      wrapper = mountTooltip()

      expect(wrapper.attributes('aria-describedby')).toBe(tooltipElement()?.id)
      expect(tooltipElement()?.textContent).toBe('Chat with the group')
    })

    it('renders no tooltip for an empty content', () => {
      wrapper = mountTooltip({ content: '' })

      expect(tooltipElement()).toBeNull()
      expect(wrapper.attributes('aria-describedby')).toBeUndefined()
    })

    it('passes its options on', () => {
      wrapper = mountTooltip({ multiline: true, narrow: true, content: '<b>A</b>' })

      expect(tooltipElement()?.classList).toContain('os-tooltip--multiline')
      expect(tooltipElement()?.classList).toContain('os-tooltip--narrow')
      expect(tooltipElement()?.querySelector('b')).toBeNull()
    })

    it('follows changed props', async () => {
      wrapper = mountTooltip()

      await wrapper.setProps({ content: 'Chat with the person' })

      expect(tooltipElement()?.textContent).toBe('Chat with the person')
    })

    it('renders nothing for an empty slot', () => {
      wrapper = mount(OsTooltip, { props: { content: 'Hint' }, attachTo: document.body })

      expect(tooltipElement()).toBeNull()
    })

    it('moves to a new slot element, and away from a text', async () => {
      const kind = ref<'button' | 'link' | 'text'>('button')
      wrapper = mountHost(
        () => ({ content: 'Hint' }),
        () => {
          if (kind.value === 'text') {
            return 'just text'
          }
          return kind.value === 'button' ? h('button', 'A') : h('a', { href: '#' }, 'B')
        },
      )
      const firstId = tooltipElement()?.id

      kind.value = 'link'
      await nextTick()

      expect(wrapper.find('a').attributes('aria-describedby')).toBe(tooltipElement()?.id)
      expect(tooltipElement()?.id).not.toBe(firstId)
      expect(document.body.querySelectorAll('[role="tooltip"]')).toHaveLength(1)

      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      kind.value = 'text'
      await nextTick()

      expect(tooltipElement()).toBeNull()
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('exactly one element'))

      warn.mockRestore()
    })

    it('warns about a slot that holds text from the start, once', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      const content = ref('Hint')
      wrapper = mountHost(
        () => ({ content: content.value }),
        () => 'just text',
      )

      content.value = 'Another hint'
      await nextTick()

      expect(tooltipElement()).toBeNull()
      expect(warn).toHaveBeenCalledTimes(1)

      warn.mockRestore()
    })

    // The same element, re-rendered with a new bound description: the tooltip's id stays on it.
    it("keeps describing its element when the element's own description changes", async () => {
      const hint = ref('first-hint')
      wrapper = mountHost(
        () => ({ content: 'Hint' }),
        () => h('button', { 'aria-describedby': hint.value }),
      )
      const id = tooltipElement()?.id ?? ''

      hint.value = 'second-hint'
      await nextTick()

      expect(wrapper.find('button').attributes('aria-describedby')).toBe(`second-hint ${id}`)
    })

    it('renders several elements in its slot, warns, and shows no tooltip', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      wrapper = mountHost(
        () => ({ content: 'Hint' }),
        () => [h('button', 'A'), h('button', 'B')],
      )

      expect(wrapper.findAll('button')).toHaveLength(2)
      expect(tooltipElement()).toBeNull()
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('exactly one element'))

      warn.mockRestore()
    })

    // A `v-if` that is false, before the element: a comment, which is no element of its own.
    it('describes the one element beside a comment', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      wrapper = mountHost(
        () => ({ content: 'Hint' }),
        () => [createCommentVNode('v-if', true), h('button', 'A')],
      )

      expect(wrapper.find('button').attributes('aria-describedby')).toBe(tooltipElement()?.id)
      expect(warn).not.toHaveBeenCalled()

      warn.mockRestore()
    })

    it('describes an svg in its slot, which is no HTML element', () => {
      wrapper = mountHost(
        () => ({ content: 'Hint' }),
        () => h('svg', { viewBox: '0 0 10 10' }),
      )

      expect(tooltipElement()?.textContent).toBe('Hint')
      expect(wrapper.find('svg').attributes('aria-describedby')).toBe(tooltipElement()?.id)
    })

    it('says nothing for a slot left empty on purpose', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      wrapper = mount(OsTooltip, {
        props: { content: 'Hint' },
        slots: { default: () => null },
        attachTo: document.body,
      })

      expect(tooltipElement()).toBeNull()
      expect(warn).not.toHaveBeenCalled()

      warn.mockRestore()
    })

    // A cached view left and come back to: the tooltip goes with it, and comes back as it was.
    it('goes with a cached view that is left, and comes back with it', async () => {
      // Plain render objects, not `defineComponent`: the two views of a cached `<component>`.
      const Cached: Component = {
        render: () => h(OsTooltip, { content: 'Hint', show: true }, () => h('button', 'A')),
      }
      const Other: Component = { render: () => h('p', 'Other') }
      const current = shallowRef(Cached)
      wrapper = mount(
        { render: () => h(KeepAlive, null, [h(current.value)]) },
        { attachTo: document.body },
      )

      expect(isShown()).toBe(true)

      current.value = Other
      await nextTick()

      expect(tooltipElement()).toBeNull()

      current.value = Cached
      await nextTick()

      expect(isShown()).toBe(true)
    })

    it('removes the tooltip when unmounted', () => {
      wrapper = mountTooltip()

      wrapper.unmount()
      wrapper = undefined

      expect(tooltipElement()).toBeNull()
    })
  })

  describe('show', () => {
    it('shows and hides as told, with hover doing nothing', async () => {
      wrapper = mountTooltip({ show: true })

      expect(isShown()).toBe(true)

      await wrapper.trigger('mouseleave')
      vi.advanceTimersByTime(1000)

      expect(isShown()).toBe(true)

      await wrapper.setProps({ show: false })

      expect(isShown()).toBe(false)
    })

    it('leaves it to hover and focus when left out', async () => {
      wrapper = mountTooltip({ delay: 0 })

      await wrapper.trigger('mouseenter')
      vi.advanceTimersByTime(0)

      expect(isShown()).toBe(true)
    })
  })

  describe('keyboard accessibility', () => {
    it('shows on keyboard focus and hides on Esc', async () => {
      wrapper = mountTooltip()
      vi.spyOn(wrapper.element as HTMLElement, 'matches').mockReturnValue(true)

      await wrapper.trigger('focusin')
      vi.advanceTimersByTime(750)

      expect(isShown()).toBe(true)

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

      expect(isShown()).toBe(false)
    })

    it('hides on blur', async () => {
      wrapper = mountTooltip()
      vi.spyOn(wrapper.element as HTMLElement, 'matches').mockReturnValue(true)
      await wrapper.trigger('focusin')
      vi.advanceTimersByTime(750)

      await wrapper.trigger('focusout')
      vi.advanceTimersByTime(50)

      expect(isShown()).toBe(false)
    })
  })
})

describe('vOsTooltip', () => {
  let wrapper: ReturnType<typeof mount> | undefined

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
  })

  const mountWith = (value: TooltipValue) => {
    const current = ref(value)
    wrapper = mount(
      {
        directives: { osTooltip: vOsTooltip },
        setup: () => ({ current }),
        template: '<button v-os-tooltip="current">Delete</button>',
      },
      { attachTo: document.body },
    )
    return current
  }

  it('takes the text alone', () => {
    mountWith('Delete the post')

    expect(tooltipElement()?.textContent).toBe('Delete the post')
    expect(wrapper?.attributes('aria-describedby')).toBe(tooltipElement()?.id)
  })

  it('takes options', () => {
    mountWith({ content: 'Delete the post', narrow: true })

    expect(tooltipElement()?.classList).toContain('os-tooltip--narrow')
  })

  it('follows a changed value', async () => {
    const current = mountWith('Delete the post')

    current.value = 'Remove the post'
    await nextTick()

    expect(tooltipElement()?.textContent).toBe('Remove the post')
  })

  // Only a property changes, and nothing else renders again: the directive follows it all the same.
  it('follows a change inside a reactive options object', async () => {
    const options = reactive({ content: 'Delete the post', trigger: 'manual', show: false })
    wrapper = mount(
      {
        directives: { osTooltip: vOsTooltip },
        setup: () => ({ options }),
        template: '<button v-os-tooltip="options">Delete</button>',
      },
      { attachTo: document.body },
    )

    options.show = true
    await nextTick()

    expect(isShown()).toBe(true)
  })

  it('removes the tooltip with the element', () => {
    mountWith('Delete the post')

    wrapper?.unmount()
    wrapper = undefined

    expect(tooltipElement()).toBeNull()
  })

  // The most common use: on a library button, the directive lands on its root `<button>`.
  it('describes the button of an OsButton it sits on', () => {
    wrapper = mount(
      {
        components: { OsButton },
        directives: { osTooltip: vOsTooltip },
        template: '<os-button v-os-tooltip="\'Delete the post\'">Delete</os-button>',
      },
      { attachTo: document.body },
    )

    const button = wrapper.find('button')

    expect(button.exists()).toBe(true)
    expect(button.attributes('aria-describedby')).toBe(tooltipElement()?.id)
    expect(tooltipElement()?.textContent).toBe('Delete the post')
  })

  it('carries the hooks of both Vue versions', () => {
    expect(vOsTooltip.inserted).toBe(vOsTooltip.mounted)
    expect(vOsTooltip.componentUpdated).toBe(vOsTooltip.updated)
    expect(vOsTooltip.unbind).toBe(vOsTooltip.unmounted)
  })
})
