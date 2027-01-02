import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h, nextTick } from 'vue-demi'

import { OsMenu } from '#src/components/OsMenu'
import { useMenuKeyboard } from '#src/components/OsMenu/menuKeyboard'

import OsDropdown from './OsDropdown.vue'

import type { DropdownSlotProps } from './types'
import type { VueWrapper } from '@vue/test-utils'

const routes = [{ label: 'Mute' }, { label: 'Edit', path: '#edit' }, { label: 'Remove' }]

describe('an OsMenu in an OsDropdown', () => {
  let wrapper: VueWrapper

  const Wrapper = (menus = [{ routes } as Record<string, unknown>], props = {}) => {
    wrapper = mount(OsDropdown, {
      attachTo: document.body,
      props,
      slots: {
        default: ({ toggleMenu }: DropdownSlotProps) =>
          h('button', { onClick: toggleMenu }, ' Actions '),
        content: () => menus.map((menu) => h(OsMenu, menu)),
      },
    })
    return wrapper
  }
  const button = () => wrapper.find('button').element as HTMLButtonElement
  const open = async () => {
    button().focus()
    button().click()
    await nextTick()
    vi.advanceTimersByTime(50)
  }
  const menu = () => document.querySelector('[role="menu"]')
  const focused = () => document.activeElement?.textContent
  const press = (key: string) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    document.activeElement?.dispatchEvent(event)
    return event
  }

  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    wrapper.unmount()
    vi.useRealTimers()
  })

  it('is a menu and no navigation, named after the button, with the compact look', async () => {
    Wrapper()
    await open()

    expect(menu()?.getAttribute('aria-label')).toBe('Actions')
    expect(menu()?.closest('nav')).toBeNull()
    expect(menu()?.closest('.os-menu--dropdown')).not.toBeNull()
    expect(menu()?.querySelectorAll('li[role="none"] > [role="menuitem"]')).toHaveLength(3)
  })

  it('takes the name and the attributes of the caller', async () => {
    Wrapper([{ routes, 'aria-label': 'More', 'data-test': 'it' }])
    await open()

    expect(menu()?.getAttribute('aria-label')).toBe('More')
    expect(document.querySelector('[data-test="it"]')?.hasAttribute('aria-label')).toBe(false)
  })

  it('has no name rather than an empty one when the button has none', async () => {
    Wrapper()
    button().textContent = ''
    await open()

    expect(menu()?.hasAttribute('aria-label')).toBe(false)
  })

  it('groups a submenu', async () => {
    Wrapper([{ routes: [{ label: 'Share', path: '#share', children: [{ label: 'Mail' }] }] }])
    await open()

    expect(menu()?.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('Share')
  })

  it('takes the focus when it opens: its first entry, or the active one', async () => {
    Wrapper()
    await open()

    expect(focused()).toBe('Mute')

    wrapper.unmount()
    Wrapper([
      { routes, matcher: (_url: string, { label }: { label: string }) => label === 'Remove' },
    ])
    await open()

    expect(focused()).toBe('Remove')
  })

  it('leaves the focus where it is when it opens by hover', async () => {
    Wrapper(undefined, { trigger: 'hover' })
    await open()

    expect(focused()).toBe(' Actions ')
  })

  it('gives up on the focus when there is no entry to take it', async () => {
    Wrapper([{ routes: [] }])
    await open()
    vi.advanceTimersByTime(1000)

    expect(focused()).toBe(' Actions ')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('copes with a dropdown that is not mounted yet', () => {
    const keyboard = useMenuKeyboard({
      content: () => null,
      control: () => null,
      takesFocus: () => true,
      closeAndReturnFocus: () => undefined,
    })
    wrapper = mount({ template: '<div />' })
    keyboard.onKeydown(new KeyboardEvent('keydown', { key: 'Home' }))

    expect(keyboard.label()).toBeUndefined()
  })

  it('does not take the focus any more once it is gone', async () => {
    Wrapper()
    button().click()
    await nextTick()
    button().click()
    await nextTick()
    vi.advanceTimersByTime(1000)

    expect(document.activeElement).toBe(document.body)
  })

  it('moves the focus with the arrow keys, Home and End, across all its menus', async () => {
    Wrapper([{ routes }, { routes: [{ label: 'Log out' }] }])
    await open()
    const visited = ['ArrowUp', 'ArrowDown', 'ArrowDown', 'End', 'ArrowUp', 'Home'].map((key) => {
      expect(press(key).defaultPrevented).toBe(true)

      return focused()
    })

    expect(visited).toStrictEqual(['Log out', 'Mute', 'Edit', 'Log out', 'Remove', 'Mute'])
  })

  it('leaves other keys alone', async () => {
    Wrapper()
    await open()

    expect(press('a').defaultPrevented).toBe(false)
    expect(focused()).toBe('Mute')
  })

  it('closes on Tab, which goes on from the button', async () => {
    Wrapper()
    await open()

    expect(press('Tab').defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(button())

    await nextTick()

    expect(menu()).toBeNull()
  })

  it('tells what was chosen, closes, and gives the focus back to the button', async () => {
    const onSelect = vi.fn<(route: unknown, event: Event) => void>()
    Wrapper([{ routes, onSelect }])
    await open()
    ;(document.activeElement as HTMLElement).click()
    await nextTick()

    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect.mock.calls[0][0]).toStrictEqual(routes[0])
    expect(menu()).toBeNull()
    expect(document.activeElement).toBe(button())
  })

  it('gives the focus back from the page, too, where Safari leaves it after a click', async () => {
    Wrapper()
    await open()
    const entry = document.activeElement as HTMLElement
    entry.blur()
    entry.click()

    expect(document.activeElement).toBe(button())
  })

  it('leaves the focus where the choice has put it', async () => {
    const field = document.createElement('input')
    document.body.append(field)
    Wrapper([
      {
        routes,
        onSelect: () => {
          field.focus()
        },
      },
    ])
    await open()
    ;(document.activeElement as HTMLElement).click()

    expect(document.activeElement).toBe(field)

    field.remove()
  })
})
