import type { DropdownContext } from '#src/utils/dropdownContext'

const ENTRY = '.os-menu-item-link'
/** How often it is tried to give the focus to an entry: the dropdown has to be visible first. */
const FRAMES = 10

interface MenuKeyboard {
  /** Moves the focus into the menu, once it is visible. */
  takeFocus: () => void
  onKeydown: (event: KeyboardEvent) => void
  /** The name of the button the menu belongs to. */
  label: () => string | undefined
  stop: () => void
}

/** The keyboard in a menu that is the content of a dropdown. */
export function useMenuKeyboard(dropdown: DropdownContext): MenuKeyboard {
  let frame = 0

  // Of all menus in the dropdown: for the keyboard they are one.
  const entries = () => {
    const content = dropdown.content()
    return content ? [...content.querySelectorAll<HTMLElement>(ENTRY)] : []
  }

  // Without scrolling: just opened, the dropdown is not at its place yet.
  const focus = (entry: HTMLElement | undefined) => {
    entry?.focus({ preventScroll: true })
  }

  function takeFocus() {
    if (!dropdown.takesFocus()) {
      return
    }
    let left = FRAMES
    const attempt = () => {
      const all = entries()
      if (dropdown.content()?.contains(document.activeElement) || left-- === 0) {
        return
      }
      focus(all.find((entry) => entry.hasAttribute('aria-current')) ?? all[0])
      frame = requestAnimationFrame(attempt)
    }
    frame = requestAnimationFrame(attempt)
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Tab') {
      // Goes on from the button: the content is at the end of <body>, far from it.
      dropdown.closeAndReturnFocus()
      return
    }
    const all = entries()
    const at = all.indexOf(document.activeElement as HTMLElement)
    const target = new Map([
      ['ArrowDown', (at + 1) % all.length],
      ['ArrowUp', (Math.max(at, 0) - 1 + all.length) % all.length],
      ['Home', 0],
      ['End', all.length - 1],
    ]).get(event.key)
    if (target === undefined) {
      return
    }
    // Not the page, which the same keys scroll.
    event.preventDefault()
    all.slice(target)[0]?.focus()
  }

  return {
    takeFocus,
    onKeydown,
    label: () => {
      const control = dropdown.control()
      const name = control?.getAttribute('aria-label') ?? control?.textContent.trim()
      return name === '' ? undefined : name
    },
    stop: () => {
      cancelAnimationFrame(frame)
    },
  }
}
