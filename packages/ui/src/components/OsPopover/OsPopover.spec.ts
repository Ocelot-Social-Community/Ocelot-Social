import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { KeepAlive, createSSRApp, h, nextTick, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'

import OsPopover from './OsPopover.vue'

import type { VueWrapper } from '@vue/test-utils'

const wrappers: VueWrapper[] = []

function mountPopover(
  props: Record<string, unknown> = {},
  slots: Record<string, () => unknown> = {},
) {
  const wrapper = mount(OsPopover, {
    props,
    slots: {
      default: () => h('button', { type: 'button' }, 'Menu'),
      content: () => h('a', { href: '#entry' }, 'Entry'),
      ...slots,
    },
    attachTo: document.body,
  })
  wrappers.push(wrapper)
  return wrapper
}

const content = () => document.querySelector<HTMLElement>('.os-popover__content')
const isOpen = () => content()?.hasAttribute('data-open') ?? false
const closeRequests = (wrapper: VueWrapper) => wrapper.emitted('update:open') ?? []

describe('osPopover', () => {
  afterEach(() => {
    vi.useRealTimers()
    wrappers.splice(0).forEach((wrapper) => {
      wrapper.unmount()
    })
    document.body.innerHTML = ''
  })

  describe('rendering', () => {
    it('renders the trigger and keeps the content hidden while closed', () => {
      const wrapper = mountPopover()

      expect(wrapper.find('.os-popover__trigger').text()).toBe('Menu')
      expect(content()?.textContent).toBe('Entry')
      expect(isOpen()).toBe(false)
      // Still in its place in the component, not yet under <body>.
      expect((wrapper.element as HTMLElement).contains(content())).toBe(true)
    })

    it('shows the content under <body> when open', () => {
      const wrapper = mountPopover({ open: true })

      expect(isOpen()).toBe(true)
      expect(content()?.parentElement).toBe(document.body)
      expect((wrapper.element as HTMLElement).contains(content())).toBe(false)
    })

    it('opens and closes with `open`', async () => {
      const wrapper = mountPopover()

      await wrapper.setProps({ open: true })

      expect(isOpen()).toBe(true)

      await wrapper.setProps({ open: false })

      expect(isOpen()).toBe(false)
    })

    it('places the content next to the trigger, its arrow too', async () => {
      mountPopover({ open: true, placement: 'bottom-end' })

      await vi.waitFor(() => {
        expect(content()?.getAttribute('data-placement')).toBe('bottom-end')
      })

      expect(content()?.style.left).toMatch(/px$/)
      expect(content()?.style.top).toMatch(/px$/)
      expect(content()?.style.position).toBe('absolute')
    })

    it('stays where it is on the screen with strategy fixed', () => {
      mountPopover({ open: true, strategy: 'fixed' })

      expect(content()?.style.position).toBe('fixed')
    })

    it('is placed anew when the placement changes while open', async () => {
      const wrapper = mountPopover({ open: true, placement: 'bottom' })
      await vi.waitFor(() => {
        expect(content()?.getAttribute('data-placement')).toBe('bottom')
      })

      await wrapper.setProps({ placement: 'top' })

      await vi.waitFor(() => {
        expect(content()?.getAttribute('data-placement')).toBe('top')
      })

      expect(isOpen()).toBe(true)
    })

    it('stays closed when the placement changes while closed', async () => {
      const wrapper = mountPopover()

      await wrapper.setProps({ placement: 'top' })

      expect(isOpen()).toBe(false)
    })

    it('places nothing when closed again before it was measured', async () => {
      vi.useFakeTimers()
      const wrapper = mountPopover({ open: true })
      await wrapper.setProps({ open: false })

      await vi.advanceTimersByTimeAsync(20)

      expect(content()?.hasAttribute('data-placement')).toBe(false)
    })

    it('asks to close when its trigger was taken out of the document', async () => {
      const wrapper = mountPopover({ open: true })
      ;(wrapper.element as HTMLElement).remove()

      // Measured anew: nothing to point at any more.
      await wrapper.setProps({ placement: 'top' })

      await vi.waitFor(() => {
        expect(closeRequests(wrapper)[0]).toStrictEqual([false])
      })
    })

    it('takes its content out of <body> when it goes', () => {
      const wrapper = mountPopover({ open: true })

      wrapper.unmount()
      wrappers.splice(0)

      expect(content()).toBeNull()
    })
  })

  // A dialog (OsModal, OsDrawer) sits above the popovers' layer; a popover in one goes above it.
  describe('in a dialog', () => {
    const isInDialog = () => content()?.hasAttribute('data-in-dialog') ?? false
    const mountInDialog = (props: Record<string, unknown>) => {
      const dialog = document.createElement('div')
      dialog.setAttribute('aria-modal', 'true')
      document.body.append(dialog)
      const wrapper = mount(OsPopover, {
        props,
        slots: { default: () => h('button', { type: 'button' }, 'Menu'), content: () => 'Entry' },
        attachTo: dialog,
      })
      wrappers.push(wrapper)
      return wrapper
    }

    it('goes above the dialog its trigger sits in', () => {
      mountInDialog({ open: true })

      expect(isOpen()).toBe(true)
      expect(isInDialog()).toBe(true)
      expect(content()?.className).toContain(
        'data-in-dialog:z-[var(--os-popover-z-index,calc(var(--z-index-modal,9999)+1))]',
      )
    })

    it('stays below dialogs when its trigger is in none', () => {
      mountPopover({ open: true })

      expect(isOpen()).toBe(true)
      expect(isInDialog()).toBe(false)
    })
  })

  describe('trigger', () => {
    it('tells the control whether the popover is open, and which it is', async () => {
      const wrapper = mountPopover()
      const button = wrapper.find('button')

      expect(button.attributes('aria-expanded')).toBe('false')
      expect(content()?.id).toMatch(/^os-popover-\d+$/)
      expect(button.attributes('aria-controls')).toBe(content()?.id)

      await wrapper.setProps({ open: true })

      expect(button.attributes('aria-expanded')).toBe('true')
    })

    it('tells the control which it is after hydrating what the server rendered', async () => {
      const app = () =>
        createSSRApp({
          render: () =>
            h(OsPopover, null, {
              default: () => h('button', { type: 'button' }, 'Menu'),
              content: () => h('a', { href: '#entry' }, 'Entry'),
            }),
        })
      // Rendered more than once on the server, as from request to request.
      await renderToString(app())
      const html = await renderToString(app())
      const container = document.createElement('div')
      container.innerHTML = html
      document.body.append(container)
      const hydrated = app()
      hydrated.mount(container)

      expect(html).not.toMatch(/os-popover-\d/)
      expect(content()?.id).toMatch(/^os-popover-\d+$/)
      expect(container.querySelector('button')?.getAttribute('aria-controls')).toBe(content()?.id)

      hydrated.unmount()
    })

    it('tells a new control too, after the trigger re-rendered', async () => {
      const label = ref('Menu')
      const Host = {
        render: () =>
          h(
            OsPopover,
            { open: false },
            {
              default: () =>
                label.value === 'Menu'
                  ? h('button', { type: 'button' }, label.value)
                  : h('a', { href: '#more' }, label.value),
              content: () => 'Entry',
            },
          ),
      }
      const wrapper = mount(Host, { attachTo: document.body })
      wrappers.push(wrapper)

      label.value = 'More'
      await nextTick()

      expect(wrapper.find('a').attributes('aria-expanded')).toBe('false')
    })

    it('takes the control the keyboard reaches, not one left out of Tab or hidden', () => {
      const wrapper = mountPopover(
        {},
        {
          default: () => [
            h('a', { href: '#picture', tabindex: '-1', 'aria-hidden': 'true' }, 'Picture'),
            h('button', { type: 'button', 'aria-hidden': 'true' }, 'Hidden'),
            h('a', { href: '#name' }, 'Name'),
          ],
        },
      )
      const [picture, hidden, name] = wrapper.findAll('a, button')

      expect(picture.attributes('aria-expanded')).toBeUndefined()
      expect(hidden.attributes('aria-expanded')).toBeUndefined()
      expect(name.attributes('aria-expanded')).toBe('false')
    })

    it('leaves a trigger without a control as it is', () => {
      const wrapper = mountPopover({}, { default: () => h('span', 'Text') })

      expect(wrapper.find('span').attributes('aria-expanded')).toBeUndefined()
    })
  })

  describe('closing', () => {
    beforeEach(() => {
      vi.useFakeTimers()
    })

    it('asks to close on a click outside', async () => {
      const wrapper = mountPopover({ open: true })
      await nextTick()

      document.body.click()

      expect(closeRequests(wrapper)).toStrictEqual([[false]])
    })

    it('stays open on a click on the trigger or in the content', async () => {
      const wrapper = mountPopover({ open: true })
      await nextTick()

      wrapper.find('button').element.click()
      content()?.querySelector('a')?.click()

      expect(closeRequests(wrapper)).toStrictEqual([])
    })

    it('is not closed by the click that opened it, but by the next one at once', async () => {
      const wrapper = mountPopover()
      const opener = document.createElement('button')
      opener.addEventListener('click', () => {
        void wrapper.setProps({ open: true })
      })
      document.body.append(opener)

      opener.click()
      await nextTick()

      expect(isOpen()).toBe(true)
      expect(closeRequests(wrapper)).toStrictEqual([])

      document.body.click()

      expect(closeRequests(wrapper)).toStrictEqual([[false]])

      opener.remove()
    })

    it('leaves a click outside alone with closeOnOutsideClick off', async () => {
      const wrapper = mountPopover({ open: true, closeOnOutsideClick: false })
      await nextTick()

      document.body.click()

      expect(closeRequests(wrapper)).toStrictEqual([])
    })

    it('listens no more once closed', async () => {
      const wrapper = mountPopover({ open: true })
      await nextTick()
      await wrapper.setProps({ open: false })

      document.body.click()
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

      expect(closeRequests(wrapper)).toStrictEqual([])
    })

    it('closes the open one when another opens: one at a time', async () => {
      const first = mountPopover({ open: true })
      const second = mountPopover()

      await second.setProps({ open: true })

      expect(closeRequests(first)).toStrictEqual([[false]])
      expect(closeRequests(second)).toStrictEqual([])
    })
  })

  describe('in a cached view (KeepAlive)', () => {
    it('goes with the view that is left, and comes back with it', async () => {
      const shown = ref(true)
      const Host = {
        render: () =>
          h(KeepAlive, null, [
            shown.value
              ? h(
                  OsPopover,
                  { key: 'popover', open: true },
                  { default: () => h('button', 'Menu'), content: () => 'Entry' },
                )
              : h('p', { key: 'other' }, 'Other'),
          ]),
      }
      const wrapper = mount(Host, { attachTo: document.body })
      wrappers.push(wrapper)

      expect(isOpen()).toBe(true)

      shown.value = false
      await nextTick()

      expect(isOpen()).toBe(false)

      shown.value = true
      await nextTick()

      expect(isOpen()).toBe(true)
    })
  })

  describe('keyboard accessibility', () => {
    const escape = () =>
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })

    it('asks to close on Esc', () => {
      const wrapper = mountPopover({ open: true })

      document.dispatchEvent(escape())

      expect(closeRequests(wrapper)).toStrictEqual([[false]])
    })

    it('keeps that Esc from what is around it', () => {
      mountPopover({ open: true })
      const around = vi.fn<(event: Event) => void>()
      document.body.addEventListener('keydown', around)

      document.body.dispatchEvent(escape())

      expect(around).not.toHaveBeenCalled()

      document.body.removeEventListener('keydown', around)
    })

    it('ignores other keys', () => {
      const wrapper = mountPopover({ open: true })

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))

      expect(closeRequests(wrapper)).toStrictEqual([])
    })

    it('gives the focus back to the trigger when it was in the popover', () => {
      const wrapper = mountPopover({ open: true })
      const entry = content()?.querySelector('a') as HTMLElement
      entry.focus()

      entry.dispatchEvent(escape())

      expect(document.activeElement).toBe(wrapper.find('button').element)
    })

    it('gives the focus back to the control the keyboard reaches', () => {
      const wrapper = mountPopover(
        { open: true },
        {
          default: () => [
            h('a', { href: '#picture', tabindex: '-1', 'aria-hidden': 'true' }, 'Picture'),
            h('a', { href: '#name' }, 'Name'),
          ],
        },
      )
      const entry = content()?.querySelector('a') as HTMLElement
      entry.focus()

      entry.dispatchEvent(escape())

      expect(document.activeElement).toBe(wrapper.find('a[href="#name"]').element)
    })

    it('leaves the focus where it is when it was elsewhere', () => {
      mountPopover({ open: true })
      const elsewhere = document.createElement('input')
      document.body.append(elsewhere)
      elsewhere.focus()

      elsewhere.dispatchEvent(escape())

      expect(document.activeElement).toBe(elsewhere)
    })
  })
})
