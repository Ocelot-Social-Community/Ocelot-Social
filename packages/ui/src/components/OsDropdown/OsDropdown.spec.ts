import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { KeepAlive, createSSRApp, h, nextTick, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'

import OsDropdown from './OsDropdown.vue'

import type { DropdownSlotProps } from './types'
import type { VueWrapper } from '@vue/test-utils'

const wrappers: VueWrapper[] = []
let scope: DropdownSlotProps
let contentScope: DropdownSlotProps

function mountDropdown(
  props: Record<string, unknown> = {},
  slots: Record<string, (slotProps: DropdownSlotProps) => unknown> = {},
) {
  const wrapper = mount(OsDropdown, {
    props,
    slots: {
      default: (slotProps: DropdownSlotProps) => {
        scope = slotProps
        return h('button', { type: 'button', onClick: slotProps.toggleMenu }, 'Menu')
      },
      content: (slotProps: DropdownSlotProps) => {
        contentScope = slotProps
        return h('a', { href: '#entry' }, 'Entry')
      },
      ...slots,
    },
    attachTo: document.body,
  })
  wrappers.push(wrapper)
  return wrapper
}

const popover = () => document.querySelector<HTMLElement>('.os-popover__content')
const content = () => document.querySelector<HTMLElement>('.os-dropdown__content')
const isOpen = () => popover()?.classList.contains('os-popover__content--open') ?? false
const changes = (wrapper: VueWrapper) => wrapper.emitted('update:open') ?? []
const trigger = () => document.querySelector<HTMLElement>('.os-popover__trigger') as HTMLElement
const fire = (target: EventTarget, type: string) => target.dispatchEvent(new Event(type))
// Focus as the keyboard gives it (`:focus-visible`), or as a click does.
const focusFrom = (element: HTMLElement, keyboard: boolean) => {
  vi.spyOn(element, 'matches').mockReturnValue(keyboard)
  element.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
}
const focusLeaves = (element: HTMLElement, to: Element | null) => {
  element.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: to }))
}
// The slot's listeners the Vue 3 way, as `v-on` does in a template.
const on = ({ hoverListeners }: DropdownSlotProps) => ({
  onMouseenter: hoverListeners.mouseenter,
  onMouseleave: hoverListeners.mouseleave,
  onFocusin: hoverListeners.focusin,
  onFocusout: hoverListeners.focusout,
})

describe('osDropdown', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    wrappers.splice(0).forEach((wrapper) => {
      wrapper.unmount()
    })
    document.body.innerHTML = ''
  })

  describe('rendering', () => {
    it('renders the trigger, and closed, its content wrapper without the content', () => {
      mountDropdown()

      expect(trigger().textContent).toBe('Menu')
      expect(content()?.textContent).toBe('')
      expect(content()?.parentElement?.classList).toContain('os-popover__inner')
      expect(isOpen()).toBe(false)
    })

    it('renders its content while open, and takes it down again once closed', async () => {
      mountDropdown()

      scope.openMenu()
      await nextTick()

      expect(content()?.textContent).toBe('Entry')

      scope.closeMenu()
      await nextTick()

      expect(content()?.textContent).toBe('')
    })

    it('gives both slots the same functions, and whether it is open', async () => {
      mountDropdown()

      expect(scope.isOpen).toBe(false)

      scope.openMenu()
      await nextTick()

      expect(contentScope.toggleMenu).toBe(scope.toggleMenu)
      expect(scope.isOpen).toBe(true)
      expect(contentScope.isOpen).toBe(true)
    })

    it('sits below, at the end, unless told otherwise', async () => {
      vi.useRealTimers()
      mountDropdown({ open: true })

      await vi.waitFor(() => {
        expect(popover()?.getAttribute('data-placement')).toBe('bottom-end')
      })
    })

    it('passes placement and strategy on', () => {
      mountDropdown({ open: true, placement: 'top', strategy: 'fixed', offset: 8 })

      expect(popover()?.style.position).toBe('fixed')
    })

    it('follows `open` when bound', async () => {
      const wrapper = mountDropdown({ open: true })

      expect(isOpen()).toBe(true)

      await wrapper.setProps({ open: false })

      expect(isOpen()).toBe(false)
    })
  })

  describe('its functions', () => {
    it('opens and closes with toggleMenu, and says so', async () => {
      const wrapper = mountDropdown()

      scope.toggleMenu()
      await nextTick()

      expect(isOpen()).toBe(true)

      scope.toggleMenu()
      await nextTick()

      expect(isOpen()).toBe(false)
      expect(changes(wrapper)).toStrictEqual([[true], [false]])
    })

    it('waits for the delays with true: 500 ms to open, 300 ms to close', async () => {
      mountDropdown()

      scope.openMenu(true)
      await vi.advanceTimersByTimeAsync(499)

      expect(isOpen()).toBe(false)

      await vi.advanceTimersByTimeAsync(1)

      expect(isOpen()).toBe(true)

      scope.closeMenu(true)
      await vi.advanceTimersByTimeAsync(299)

      expect(isOpen()).toBe(true)

      await vi.advanceTimersByTimeAsync(1)

      expect(isOpen()).toBe(false)
    })

    it('takes one delay for both, or each on its own', async () => {
      mountDropdown({ delay: 100 })

      scope.openMenu(true)
      await vi.advanceTimersByTimeAsync(100)

      expect(isOpen()).toBe(true)

      scope.closeMenu(true)
      await vi.advanceTimersByTimeAsync(100)

      expect(isOpen()).toBe(false)

      wrappers.splice(0).forEach((wrapper) => {
        wrapper.unmount()
      })
      mountDropdown({ delay: { open: 800 } })

      scope.openMenu(true)
      await vi.advanceTimersByTimeAsync(799)

      expect(isOpen()).toBe(false)

      await vi.advanceTimersByTimeAsync(1)
      scope.closeMenu(true)
      await vi.advanceTimersByTimeAsync(300)

      expect(isOpen()).toBe(false)
    })

    it('waits for nothing that is already so', async () => {
      const wrapper = mountDropdown()

      scope.closeMenu(true)
      await vi.advanceTimersByTimeAsync(1000)
      scope.openMenu()
      await nextTick()
      scope.openMenu(true)
      await vi.advanceTimersByTimeAsync(1000)

      expect(changes(wrapper)).toStrictEqual([[true]])
    })

    it('does not open while about to close, once closed again', async () => {
      mountDropdown()
      scope.openMenu(true)

      scope.closeMenu()
      await vi.advanceTimersByTimeAsync(1000)

      expect(isOpen()).toBe(false)
    })

    it('opens no more while disabled, nor closes', async () => {
      const wrapper = mountDropdown({ open: true, disabled: true })

      scope.closeMenu()
      scope.toggleMenu()
      await nextTick()

      expect(changes(wrapper)).toStrictEqual([])

      await wrapper.setProps({ open: false })
      scope.openMenu()

      expect(changes(wrapper)).toStrictEqual([])
    })

    it('does not open when disabled during the open delay', async () => {
      const wrapper = mountDropdown()
      scope.openMenu(true)

      await wrapper.setProps({ disabled: true })
      await vi.advanceTimersByTimeAsync(1000)

      expect(isOpen()).toBe(false)
      expect(changes(wrapper)).toStrictEqual([])
    })

    it('stays open on closeMenu and toggleMenu while persistent', async () => {
      const wrapper = mountDropdown({ persistent: true })
      scope.toggleMenu()
      await nextTick()

      scope.closeMenu()
      scope.toggleMenu()
      scope.closeMenu(true)
      await vi.advanceTimersByTimeAsync(1000)

      expect(isOpen()).toBe(true)
      expect(changes(wrapper)).toStrictEqual([[true]])
    })
  })

  describe('the pointer on the content', () => {
    it('keeps it open while there, and closes it after leaving', async () => {
      mountDropdown()
      scope.openMenu()
      await nextTick()

      scope.closeMenu(true)
      fire(content()?.parentElement?.parentElement as HTMLElement, 'mouseenter')
      await vi.advanceTimersByTimeAsync(1000)

      expect(isOpen()).toBe(false)

      scope.openMenu()
      await nextTick()
      scope.closeMenu(true)
      fire(content() as HTMLElement, 'mouseenter')
      await vi.advanceTimersByTimeAsync(1000)

      expect(isOpen()).toBe(true)

      fire(content() as HTMLElement, 'mouseleave')
      await vi.advanceTimersByTimeAsync(300)

      expect(isOpen()).toBe(false)
    })

    it('keeps it open there after hydrating what the server rendered', async () => {
      let hydratedScope: DropdownSlotProps | undefined
      const app = () =>
        createSSRApp({
          render: () =>
            h(OsDropdown, null, {
              default: (slotProps: DropdownSlotProps) => {
                hydratedScope = slotProps
                return h('button', { type: 'button' }, 'Menu')
              },
              content: () => h('a', { href: '#entry' }, 'Entry'),
            }),
        })
      // Rendered more than once on the server, as from request to request.
      await renderToString(app())
      const container = document.createElement('div')
      container.innerHTML = await renderToString(app())
      document.body.append(container)
      const hydrated = app()
      hydrated.mount(container)

      hydratedScope?.openMenu()
      await nextTick()
      hydratedScope?.closeMenu(true)
      fire(content() as HTMLElement, 'mouseenter')
      await vi.advanceTimersByTimeAsync(1000)

      expect(isOpen()).toBe(true)

      hydrated.unmount()
    })

    it('does not close it on leaving while persistent', async () => {
      mountDropdown({ persistent: true })
      scope.openMenu()
      await nextTick()

      fire(content() as HTMLElement, 'mouseleave')
      await vi.advanceTimersByTimeAsync(1000)

      expect(isOpen()).toBe(true)
    })
  })

  describe('a click outside', () => {
    it('closes it, persistent too, and goes no further', async () => {
      const wrapper = mountDropdown({ persistent: true })
      const below = vi.fn<(event: Event) => void>()
      const outside = document.createElement('a')
      outside.href = '#elsewhere'
      outside.addEventListener('click', below)
      document.body.append(outside)
      scope.openMenu()
      await nextTick()

      const click = new MouseEvent('click', { bubbles: true, cancelable: true })
      outside.dispatchEvent(click)
      await nextTick()

      expect(isOpen()).toBe(false)
      expect(below).not.toHaveBeenCalled()
      expect(click.defaultPrevented).toBe(true)
      expect(changes(wrapper)).toStrictEqual([[true], [false]])
    })

    it('leaves clicks on the trigger and in the content alone', async () => {
      mountDropdown()
      scope.openMenu()
      await nextTick()

      const inContent = new MouseEvent('click', { bubbles: true, cancelable: true })
      content()?.querySelector('a')?.dispatchEvent(inContent)
      trigger().querySelector('span, button')?.dispatchEvent(new MouseEvent('mousedown'))

      expect(isOpen()).toBe(true)
      expect(inContent.defaultPrevented).toBe(false)
    })

    it('is not taken for the click that opened it, but the next one closes it at once', async () => {
      mountDropdown()
      const opener = document.createElement('button')
      opener.addEventListener('click', () => {
        scope.openMenu()
      })
      document.body.append(opener)

      opener.click()
      await nextTick()

      expect(isOpen()).toBe(true)

      document.body.click()
      await nextTick()

      expect(isOpen()).toBe(false)

      opener.remove()
    })

    it('is not listened to once closed', async () => {
      const wrapper = mountDropdown()
      scope.openMenu()
      await nextTick()
      scope.closeMenu()
      await nextTick()
      const click = new MouseEvent('click', { bubbles: true, cancelable: true })
      document.body.dispatchEvent(click)

      expect(click.defaultPrevented).toBe(false)
      expect(changes(wrapper)).toStrictEqual([[true], [false]])
    })
  })

  describe('before it opens', () => {
    it('waits for beforeOpen, then opens', async () => {
      let done: () => void = () => undefined
      // Finished when the test says so: a thenable, which the dropdown waits for as for a promise.
      const pending = {
        then(resolve: () => void) {
          done = resolve
        },
      }
      const beforeOpen = vi.fn<() => unknown>(() => pending)
      mountDropdown({ beforeOpen })

      scope.openMenu()
      await vi.advanceTimersByTimeAsync(0)

      expect(beforeOpen).toHaveBeenCalledTimes(1)
      expect(isOpen()).toBe(false)

      done()
      await vi.advanceTimersByTimeAsync(0)

      expect(isOpen()).toBe(true)
    })

    it.each([
      ['it says no', () => false],
      ['it fails', async () => Promise.reject(new Error('offline'))],
    ])('stays closed when %s', async (_, beforeOpen) => {
      const wrapper = mountDropdown({ beforeOpen })

      scope.openMenu()
      await vi.advanceTimersByTimeAsync(0)

      expect(isOpen()).toBe(false)
      expect(changes(wrapper)).toStrictEqual([])
    })

    it('stays closed when closed, or disabled, meanwhile', async () => {
      const wrapper = mountDropdown({ beforeOpen: async () => Promise.resolve() })

      scope.openMenu()
      scope.closeMenu()
      await vi.advanceTimersByTimeAsync(0)

      expect(isOpen()).toBe(false)

      scope.openMenu()
      await wrapper.setProps({ disabled: true })
      await vi.advanceTimersByTimeAsync(0)

      expect(isOpen()).toBe(false)
      expect(changes(wrapper)).toStrictEqual([])
    })
  })

  describe('trigger hover', () => {
    it('opens while the pointer rests on the trigger, and closes after it left', async () => {
      mountDropdown({ trigger: 'hover' })

      fire(trigger(), 'mouseenter')
      await vi.advanceTimersByTimeAsync(500)

      expect(isOpen()).toBe(true)

      fire(trigger(), 'mouseleave')
      await vi.advanceTimersByTimeAsync(300)

      expect(isOpen()).toBe(false)
    })

    it('does not open for a pointer only passing by', async () => {
      mountDropdown({ trigger: 'hover' })

      fire(trigger(), 'mouseenter')
      await vi.advanceTimersByTimeAsync(200)
      fire(trigger(), 'mouseleave')
      await vi.advanceTimersByTimeAsync(1000)

      expect(isOpen()).toBe(false)
    })

    it('stays open while the pointer moves on to the content', async () => {
      mountDropdown({ trigger: 'hover' })
      fire(trigger(), 'mouseenter')
      await vi.advanceTimersByTimeAsync(500)

      fire(trigger(), 'mouseleave')
      fire(content() as HTMLElement, 'mouseenter')
      await vi.advanceTimersByTimeAsync(1000)

      expect(isOpen()).toBe(true)
    })

    it('stays open while the keyboard focus is in the content, as the pointer leaves it', async () => {
      mountDropdown({ trigger: 'hover' })
      scope.openMenu()
      await nextTick()
      const link = content()?.querySelector('a') as HTMLElement
      link.focus()
      const keyboard = vi.spyOn(link, 'matches').mockReturnValue(true)

      fire(content() as HTMLElement, 'mouseenter')
      fire(content() as HTMLElement, 'mouseleave')
      await vi.advanceTimersByTimeAsync(1000)

      expect(isOpen()).toBe(true)

      // Focused by a click, not the keyboard: leaving closes it.
      keyboard.mockReturnValue(false)
      fire(content() as HTMLElement, 'mouseleave')
      await vi.advanceTimersByTimeAsync(300)

      expect(isOpen()).toBe(false)
    })

    it('stays open while the keyboard focus is in the content, as the pointer leaves the trigger', async () => {
      mountDropdown({ trigger: 'hover' })
      fire(trigger(), 'mouseenter')
      await vi.advanceTimersByTimeAsync(500)
      const link = content()?.querySelector('a') as HTMLElement
      link.focus()
      const keyboard = vi.spyOn(link, 'matches').mockReturnValue(true)

      fire(trigger(), 'mouseleave')
      await vi.advanceTimersByTimeAsync(1000)

      expect(isOpen()).toBe(true)

      // Focused by a click, not the keyboard: leaving closes it.
      keyboard.mockReturnValue(false)
      fire(trigger(), 'mouseleave')
      await vi.advanceTimersByTimeAsync(300)

      expect(isOpen()).toBe(false)
    })

    it('follows a changed trigger', async () => {
      const wrapper = mountDropdown()

      await wrapper.setProps({ trigger: 'hover' })
      fire(trigger(), 'mouseenter')
      await vi.advanceTimersByTimeAsync(500)

      expect(isOpen()).toBe(true)

      scope.closeMenu()
      await wrapper.setProps({ trigger: 'click' })
      fire(trigger(), 'mouseenter')
      await vi.advanceTimersByTimeAsync(1000)

      expect(isOpen()).toBe(false)
    })

    it('opens nothing by hover with trigger click', async () => {
      mountDropdown()

      fire(trigger(), 'mouseenter')
      await vi.advanceTimersByTimeAsync(1000)

      expect(isOpen()).toBe(false)
    })

    it('makes a part of the trigger the hover trigger through hoverListeners', async () => {
      mountDropdown(
        {},
        {
          default: (slotProps) => {
            scope = slotProps
            return [
              h('a', { href: '#profile', class: 'name', ...on(slotProps) }, 'Name'),
              h('span', { class: 'date' }, 'Date'),
            ]
          },
        },
      )
      const name = document.querySelector('.name') as HTMLElement
      const date = document.querySelector('.date') as HTMLElement

      fire(date, 'mouseenter')
      await vi.advanceTimersByTimeAsync(1000)

      expect(isOpen()).toBe(false)

      fire(name, 'mouseenter')
      await vi.advanceTimersByTimeAsync(500)

      expect(isOpen()).toBe(true)

      fire(name, 'mouseleave')
      await vi.advanceTimersByTimeAsync(300)

      expect(isOpen()).toBe(false)
    })
  })

  describe('one at a time, and when it goes', () => {
    it('closes when another one opens', async () => {
      const first = mountDropdown()
      const firstScope = scope
      mountDropdown()
      // Each slot sets `scope` again when it renders.
      const secondScope = scope
      firstScope.openMenu()
      await nextTick()

      secondScope.openMenu()
      await nextTick()

      expect(changes(first)).toStrictEqual([[true], [false]])
    })

    it('says it is closed when it goes while open', async () => {
      const wrapper = mountDropdown()
      scope.openMenu()
      await nextTick()

      const said = vi.fn<(open: boolean) => void>()
      await wrapper.setProps({ 'onUpdate:open': said })

      wrapper.unmount()
      wrappers.splice(0)

      expect(said).toHaveBeenCalledWith(false)
    })

    it('says nothing when it goes while closed', () => {
      const wrapper = mountDropdown()

      wrapper.unmount()
      wrappers.splice(0)

      expect(changes(wrapper)).toStrictEqual([])
    })
  })

  describe('in a cached view (KeepAlive)', () => {
    it('catches no click outside while its view is left, and again once back', async () => {
      const shown = ref(true)
      const Host = {
        render: () =>
          h(KeepAlive, null, [
            shown.value
              ? h(
                  OsDropdown,
                  { key: 'dropdown', open: true },
                  { default: () => h('button', 'Menu'), content: () => 'Entry' },
                )
              : h('p', { key: 'other' }, 'Other'),
          ]),
      }
      const wrapper = mount(Host, { attachTo: document.body })
      wrappers.push(wrapper)
      await nextTick()
      const clickOutside = () => {
        const click = new MouseEvent('click', { bubbles: true, cancelable: true })
        document.body.dispatchEvent(click)
        return click.defaultPrevented
      }

      shown.value = false
      await nextTick()

      expect(clickOutside()).toBe(false)

      shown.value = true
      await nextTick()
      await nextTick()

      expect(clickOutside()).toBe(true)
    })

    it('does not open, nor catch clicks, behind the view left while beforeOpen was waiting', async () => {
      const shown = ref(true)
      let agree: (value: boolean) => void = () => undefined
      let held: DropdownSlotProps | undefined
      const Host = {
        render: () =>
          h(KeepAlive, null, [
            shown.value
              ? h(
                  OsDropdown,
                  {
                    key: 'dropdown',
                    beforeOpen: async () =>
                      // eslint-disable-next-line promise/avoid-new -- a hook that is still waiting
                      new Promise<boolean>((resolve) => {
                        agree = resolve
                      }),
                  },
                  {
                    default: (slotProps: DropdownSlotProps) => {
                      held = slotProps
                      return h('button', 'Menu')
                    },
                    content: () => 'Entry',
                  },
                )
              : h('p', { key: 'other' }, 'Other'),
          ]),
      }
      const wrapper = mount(Host, { attachTo: document.body })
      wrappers.push(wrapper)
      held?.openMenu()

      shown.value = false
      await nextTick()
      agree(true)
      // The hook's answer first, then the tick after which a listener would come.
      await vi.advanceTimersByTimeAsync(0)
      await nextTick()
      const click = new MouseEvent('click', { bubbles: true, cancelable: true })
      document.body.dispatchEvent(click)

      expect(click.defaultPrevented).toBe(false)
    })
  })

  describe('keyboard accessibility', () => {
    const escape = () =>
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })

    it('tells the trigger whether it is open', async () => {
      mountDropdown()
      const button = trigger().querySelector('button') as HTMLElement

      expect(button.getAttribute('aria-expanded')).toBe('false')

      button.click()
      await nextTick()

      expect(button.getAttribute('aria-expanded')).toBe('true')
    })

    it('closes on Esc, persistent too', async () => {
      const wrapper = mountDropdown({ persistent: true })
      scope.openMenu()
      await nextTick()

      document.dispatchEvent(escape())
      await nextTick()

      expect(isOpen()).toBe(false)
      expect(changes(wrapper)).toStrictEqual([[true], [false]])
    })

    it("opens on the keyboard's focus with trigger hover, not on a click's", async () => {
      mountDropdown({ trigger: 'hover' })
      const button = trigger().querySelector('button') as HTMLElement

      focusFrom(button, false)
      await vi.advanceTimersByTimeAsync(1000)

      expect(isOpen()).toBe(false)

      focusFrom(button, true)
      await vi.advanceTimersByTimeAsync(500)

      expect(isOpen()).toBe(true)
    })

    it('stays open while the focus moves on to the content, and closes once it left both', async () => {
      mountDropdown({ trigger: 'hover' })
      const button = trigger().querySelector('button') as HTMLElement
      focusFrom(button, true)
      await vi.advanceTimersByTimeAsync(500)
      const entry = content()?.querySelector('a') as HTMLElement

      focusLeaves(button, entry)
      await vi.advanceTimersByTimeAsync(1000)

      expect(isOpen()).toBe(true)

      focusLeaves(entry, document.body)
      await vi.advanceTimersByTimeAsync(300)

      expect(isOpen()).toBe(false)
    })

    it('leaves a menu open when the focus leaves its content with trigger click', async () => {
      mountDropdown()
      scope.openMenu()
      await nextTick()

      focusLeaves(content()?.querySelector('a') as HTMLElement, document.body)
      await vi.advanceTimersByTimeAsync(1000)

      expect(isOpen()).toBe(true)
    })
  })
})
