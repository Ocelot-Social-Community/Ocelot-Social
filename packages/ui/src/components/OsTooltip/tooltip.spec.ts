import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createTooltip, normalizeTooltipValue } from './tooltip'

import type { Tooltip } from './tooltip'
import type { TooltipValue } from './types'

describe(normalizeTooltipValue, () => {
  it('reads a string as the content', () => {
    expect(normalizeTooltipValue('Delete')).toStrictEqual({ content: 'Delete' })
  })

  it('reads null and undefined as no options', () => {
    expect(normalizeTooltipValue(null)).toStrictEqual({})
    expect(normalizeTooltipValue(undefined)).toStrictEqual({})
  })

  it('passes options through', () => {
    const options = { content: 'Delete', placement: 'left' as const }

    expect(normalizeTooltipValue(options)).toBe(options)
  })
})

describe(createTooltip, () => {
  let reference: HTMLButtonElement
  let tooltip: Tooltip | undefined

  const attach = (value: TooltipValue) => {
    tooltip = createTooltip(reference, value)
    return tooltip
  }
  const tooltipElement = () => document.body.querySelector<HTMLElement>('[role="tooltip"]')
  const isShown = () => tooltipElement()?.hasAttribute('data-open') ?? false
  const fire = (target: EventTarget, type: string) => target.dispatchEvent(new Event(type))
  // Focus as the keyboard gives it (`:focus-visible`), or as a click does.
  const focusFrom = (keyboard: boolean) => {
    vi.spyOn(reference, 'matches').mockReturnValue(keyboard)
    // Really focused, which sends `focusin`.
    reference.focus()
  }

  beforeEach(() => {
    vi.useFakeTimers()
    reference = document.createElement('button')
    document.body.append(reference)
  })

  afterEach(() => {
    tooltip?.destroy()
    tooltip = undefined
    reference.remove()
    vi.useRealTimers()
  })

  describe('rendering', () => {
    it('puts a hidden tooltip under <body> that the element is described by', () => {
      attach('Delete')

      const el = tooltipElement()

      expect(el?.parentElement).toBe(document.body)
      expect(el?.id).toMatch(/^os-tooltip-\d+$/)
      expect(el?.textContent).toBe('Delete')
      expect(reference.getAttribute('aria-describedby')).toBe(el?.id)
      expect(isShown()).toBe(false)
    })

    it('gives each tooltip its own id', () => {
      attach('One')
      const other = document.createElement('button')
      const second = createTooltip(other, 'Two')

      expect(other.getAttribute('aria-describedby')).not.toBe(
        reference.getAttribute('aria-describedby'),
      )

      second.destroy()
    })

    it('keeps the ids the element was already described by', () => {
      reference.setAttribute('aria-describedby', 'hint')
      attach('Delete')

      const { id } = tooltipElement() as HTMLElement

      expect(reference.getAttribute('aria-describedby')).toBe(`hint ${id}`)

      tooltip?.destroy()
      tooltip = undefined

      expect(reference.getAttribute('aria-describedby')).toBe('hint')
    })

    it.each([[''], ['   '], [null], [undefined], [{}], [{ content: null }]])(
      'renders nothing for %j',
      (value) => {
        attach(value)

        expect(tooltipElement()).toBeNull()
        expect(reference.hasAttribute('aria-describedby')).toBe(false)
      },
    )

    it('sets the content as plain text by default', () => {
      attach('<b>Mic</b>')

      const inner = tooltipElement()?.querySelector('.os-tooltip-inner')

      expect(inner?.textContent).toBe('<b>Mic</b>')
      expect(inner?.querySelector('b')).toBeNull()
    })

    it('keeps the content plain text, even when asked for HTML', () => {
      // An option that is gone, still passed by an old caller: no markup gets in.
      attach({ content: '<b>Mic</b>', html: true } as TooltipValue)

      expect(tooltipElement()?.querySelector('b')).toBeNull()
      expect(tooltipElement()?.textContent).toBe('<b>Mic</b>')
    })

    // A re-render that sets a bound `aria-describedby` anew replaces the tooltip's id with it.
    it('keeps describing the element when its own description changes', () => {
      reference.setAttribute('aria-describedby', 'first-hint')
      const instance = attach('Delete')
      const id = tooltipElement()?.id ?? ''

      reference.setAttribute('aria-describedby', 'second-hint')
      instance.update('Delete')

      expect(reference.getAttribute('aria-describedby')).toBe(`second-hint ${id}`)

      instance.update('Delete')

      expect(reference.getAttribute('aria-describedby')).toBe(`second-hint ${id}`)
    })

    it('has an arrow', () => {
      attach('Delete')

      expect(tooltipElement()?.querySelector('.os-tooltip-arrow')).not.toBeNull()
    })

    it.each([
      [{ multiline: true }, ['os-tooltip--multiline']],
      [{ narrow: true }, ['os-tooltip--narrow']],
      [{ classes: 'extra' }, ['extra']],
      [{ classes: ['one', 'two'] }, ['one', 'two']],
    ])('sets the classes for %j', (options, classes) => {
      attach({ content: 'Delete', ...options })

      expect(tooltipElement()?.classList).toContain('os-tooltip')

      for (const name of classes) {
        expect(tooltipElement()?.classList).toContain(name)
      }
    })
  })

  describe('hover', () => {
    it('shows after 750 ms and hides 50 ms after leaving', () => {
      attach('Delete')

      fire(reference, 'mouseenter')
      vi.advanceTimersByTime(749)

      expect(isShown()).toBe(false)

      vi.advanceTimersByTime(1)

      expect(isShown()).toBe(true)

      fire(reference, 'mouseleave')
      vi.advanceTimersByTime(49)

      expect(isShown()).toBe(true)

      vi.advanceTimersByTime(1)

      expect(isShown()).toBe(false)
    })

    it('does not show when the pointer leaves before the delay is over', () => {
      attach('Delete')

      fire(reference, 'mouseenter')
      vi.advanceTimersByTime(500)
      fire(reference, 'mouseleave')
      vi.advanceTimersByTime(1000)

      expect(isShown()).toBe(false)
    })

    it('stays when the pointer comes back in time', () => {
      attach('Delete')
      fire(reference, 'mouseenter')
      vi.advanceTimersByTime(750)

      fire(reference, 'mouseleave')
      fire(reference, 'mouseenter')
      vi.advanceTimersByTime(1000)

      expect(isShown()).toBe(true)
    })

    it('stays while the pointer is on the tooltip itself', () => {
      attach('Delete')
      fire(reference, 'mouseenter')
      vi.advanceTimersByTime(750)

      fire(reference, 'mouseleave')
      fire(tooltipElement() as HTMLElement, 'mouseenter')
      vi.advanceTimersByTime(1000)

      expect(isShown()).toBe(true)

      fire(tooltipElement() as HTMLElement, 'mouseleave')
      vi.advanceTimersByTime(50)

      expect(isShown()).toBe(false)
    })

    it('takes one delay for both', () => {
      attach({ content: 'Delete', delay: 100 })

      fire(reference, 'mouseenter')
      vi.advanceTimersByTime(100)

      expect(isShown()).toBe(true)

      fire(reference, 'mouseleave')
      vi.advanceTimersByTime(99)

      expect(isShown()).toBe(true)

      vi.advanceTimersByTime(1)

      expect(isShown()).toBe(false)
    })

    it('takes separate delays, the default for one left out', () => {
      attach({ content: 'Delete', delay: { show: 0 } })

      fire(reference, 'mouseenter')
      vi.advanceTimersByTime(0)

      expect(isShown()).toBe(true)

      fire(reference, 'mouseleave')
      vi.advanceTimersByTime(49)

      expect(isShown()).toBe(true)
    })

    it('stays while the pointer moves within the element or onto the tooltip', () => {
      const icon = document.createElement('span')
      reference.append(icon)
      attach('Delete')
      fire(reference, 'mouseenter')
      vi.advanceTimersByTime(750)
      focusFrom(true)

      icon.dispatchEvent(new Event('pointerover', { bubbles: true }))
      ;(tooltipElement() as HTMLElement).dispatchEvent(new Event('pointerover', { bubbles: true }))
      fire(reference, 'focusout')
      vi.advanceTimersByTime(1000)

      expect(isShown()).toBe(true)
    })

    // An element taken out under the pointer gets no `mouseleave`: hovered too briefly to show,
    // or with nothing to show yet, it would count as hovered on its return.
    it.each([
      ['hovered too briefly to show', 'Delete', 300],
      ['with nothing to show yet', '', 1000],
    ])(
      'forgets the pointer that moved elsewhere from an element taken out, %s',
      (_, content, hovered) => {
        attach(content)
        fire(reference, 'mouseenter')
        vi.advanceTimersByTime(hovered)

        reference.remove()
        document.body.dispatchEvent(new Event('pointerover', { bubbles: true }))
        document.body.append(reference)
        tooltip?.update('Delete')
        focusFrom(true)
        vi.advanceTimersByTime(750)

        expect(isShown()).toBe(true)

        fire(reference, 'focusout')
        vi.advanceTimersByTime(50)

        expect(isShown()).toBe(false)
      },
    )

    it('hides at once on a click, and does not come up after it', () => {
      attach('Delete')
      fire(reference, 'mouseenter')
      vi.advanceTimersByTime(750)

      fire(reference, 'click')

      expect(isShown()).toBe(false)

      fire(reference, 'mouseenter')
      vi.advanceTimersByTime(100)
      fire(reference, 'click')
      vi.advanceTimersByTime(1000)

      expect(isShown()).toBe(false)
    })
  })

  describe('keyboard accessibility', () => {
    it('shows on keyboard focus and hides on blur', () => {
      attach('Delete')

      focusFrom(true)
      vi.advanceTimersByTime(750)

      expect(isShown()).toBe(true)
      expect(reference.matches).toHaveBeenCalledWith(':focus-visible')

      fire(reference, 'focusout')
      vi.advanceTimersByTime(50)

      expect(isShown()).toBe(false)
    })

    it('stays while the focus is on the element, when the pointer comes and goes', () => {
      attach('Delete')
      focusFrom(true)
      vi.advanceTimersByTime(750)

      fire(reference, 'mouseenter')
      fire(reference, 'mouseleave')
      fire(tooltipElement() as HTMLElement, 'mouseenter')
      fire(tooltipElement() as HTMLElement, 'mouseleave')
      vi.advanceTimersByTime(1000)

      expect(isShown()).toBe(true)

      fire(reference, 'focusout')
      vi.advanceTimersByTime(50)

      expect(isShown()).toBe(false)
    })

    it('stays while the pointer is on the element, when the focus goes', () => {
      attach('Delete')
      fire(reference, 'mouseenter')
      focusFrom(true)
      vi.advanceTimersByTime(750)

      fire(reference, 'focusout')
      vi.advanceTimersByTime(1000)

      expect(isShown()).toBe(true)

      fire(reference, 'mouseleave')
      vi.advanceTimersByTime(50)

      expect(isShown()).toBe(false)
    })

    it('goes on Esc and on a click, though the focus and the pointer stay', () => {
      attach('Delete')
      fire(reference, 'mouseenter')
      focusFrom(true)
      vi.advanceTimersByTime(750)

      fire(reference, 'click')

      expect(isShown()).toBe(false)

      fire(reference, 'mouseleave')
      fire(reference, 'mouseenter')
      vi.advanceTimersByTime(750)
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

      expect(isShown()).toBe(false)
    })

    // On a wrapper, the keyboard's focus is on a child: `focusin` bubbles up to the wrapper,
    // and the child is the one that matches `:focus-visible`.
    it('goes with the next hover, once the focused child was taken out of the page', () => {
      const child = document.createElement('a')
      child.href = '#'
      reference.append(child)
      attach('Delete')
      vi.spyOn(child, 'matches').mockReturnValue(true)
      child.focus()
      vi.advanceTimersByTime(750)

      expect(isShown()).toBe(true)

      // Taken out, the browser sends no `focusout` for it.
      child.remove()

      fire(reference, 'mouseenter')
      fire(reference, 'mouseleave')
      vi.advanceTimersByTime(50)

      expect(isShown()).toBe(false)
    })

    it('stays while the focus is on it inside a shadow root, when the pointer comes and goes', () => {
      const host = document.createElement('div')
      document.body.append(host)
      const button = document.createElement('button')
      host.attachShadow({ mode: 'open' }).append(button)
      tooltip = createTooltip(button, 'Delete')
      const matches = button.matches.bind(button)
      vi.spyOn(button, 'matches').mockImplementation((selector) =>
        selector === ':focus-visible' ? true : matches(selector),
      )
      button.focus()
      vi.advanceTimersByTime(750)

      fire(button, 'mouseenter')
      fire(button, 'mouseleave')
      vi.advanceTimersByTime(1000)

      expect(isShown()).toBe(true)
    })

    it('shows on keyboard focus on a child of the element', () => {
      const child = document.createElement('a')
      child.href = '#'
      reference.append(child)
      attach('Delete')
      vi.spyOn(reference, 'matches').mockReturnValue(false)
      vi.spyOn(child, 'matches').mockReturnValue(true)

      child.dispatchEvent(new Event('focusin', { bubbles: true }))
      vi.advanceTimersByTime(750)

      expect(isShown()).toBe(true)
      expect(child.matches).toHaveBeenCalledWith(':focus-visible')
    })

    // A screen reader reads the description at the focused control: on a wrapper, the child.
    it('describes the focused child while shown, and stops when hidden', () => {
      const child = document.createElement('a')
      child.href = '#'
      child.setAttribute('aria-describedby', 'own-hint')
      reference.append(child)
      attach('Delete')
      vi.spyOn(child, 'matches').mockReturnValue(true)

      child.dispatchEvent(new Event('focusin', { bubbles: true }))
      vi.advanceTimersByTime(750)

      expect(child.getAttribute('aria-describedby')).toBe(`own-hint ${tooltipElement()?.id ?? ''}`)

      child.dispatchEvent(new Event('focusout', { bubbles: true }))
      vi.advanceTimersByTime(50)

      expect(isShown()).toBe(false)
      expect(child.getAttribute('aria-describedby')).toBe('own-hint')
    })

    it('keeps describing the focused child when its own description changes', () => {
      const child = document.createElement('a')
      child.href = '#'
      child.setAttribute('aria-describedby', 'first-hint')
      reference.append(child)
      const instance = attach('Delete')
      vi.spyOn(child, 'matches').mockReturnValue(true)
      child.dispatchEvent(new Event('focusin', { bubbles: true }))
      vi.advanceTimersByTime(750)

      child.setAttribute('aria-describedby', 'second-hint')
      instance.update('Delete')

      expect(child.getAttribute('aria-describedby')).toBe(
        `second-hint ${tooltipElement()?.id ?? ''}`,
      )
    })

    it('does not describe a child the focus left before the tooltip showed', () => {
      const child = document.createElement('a')
      child.href = '#'
      reference.append(child)
      attach('Delete')
      vi.spyOn(child, 'matches').mockReturnValue(true)

      child.dispatchEvent(new Event('focusin', { bubbles: true }))
      child.dispatchEvent(new Event('focusout', { bubbles: true }))
      reference.dispatchEvent(new Event('mouseenter'))
      vi.advanceTimersByTime(750)

      expect(isShown()).toBe(true)
      expect(child.hasAttribute('aria-describedby')).toBe(false)
    })

    it('describes the focused child again when the pointer shows a dismissed tooltip', () => {
      const child = document.createElement('a')
      child.href = '#'
      reference.append(child)
      attach('Delete')
      vi.spyOn(child, 'matches').mockReturnValue(true)
      child.dispatchEvent(new Event('focusin', { bubbles: true }))
      vi.advanceTimersByTime(750)
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

      reference.dispatchEvent(new Event('mouseenter'))
      vi.advanceTimersByTime(750)

      expect(isShown()).toBe(true)
      expect(child.getAttribute('aria-describedby')).toBe(tooltipElement()?.id)
    })

    it('stops describing a child the focus left, after the tooltip turned manual', () => {
      const child = document.createElement('a')
      child.href = '#'
      child.setAttribute('aria-describedby', 'own-hint')
      reference.append(child)
      const instance = attach('Delete')
      vi.spyOn(child, 'matches').mockReturnValue(true)
      child.dispatchEvent(new Event('focusin', { bubbles: true }))
      vi.advanceTimersByTime(750)
      instance.update({ content: 'Delete', trigger: 'manual', show: true })

      child.dispatchEvent(new Event('focusout', { bubbles: true }))
      vi.advanceTimersByTime(50)

      expect(isShown()).toBe(true)
      expect(child.getAttribute('aria-describedby')).toBe('own-hint')
    })

    // Manual: the focus is not followed, so the child it goes on to is not described either.
    it('describes neither child when the focus moves on, after the tooltip turned manual', () => {
      const first = document.createElement('a')
      const second = document.createElement('a')
      reference.append(first, second)
      const instance = attach('Delete')
      vi.spyOn(first, 'matches').mockReturnValue(true)
      vi.spyOn(second, 'matches').mockReturnValue(true)
      first.dispatchEvent(new Event('focusin', { bubbles: true }))
      vi.advanceTimersByTime(750)
      instance.update({ content: 'Delete', trigger: 'manual', show: true })

      first.dispatchEvent(new Event('focusout', { bubbles: true }))
      second.dispatchEvent(new Event('focusin', { bubbles: true }))
      vi.advanceTimersByTime(750)

      expect(isShown()).toBe(true)
      expect(first.hasAttribute('aria-describedby')).toBe(false)
      expect(second.hasAttribute('aria-describedby')).toBe(false)
    })

    it('moves the description to the child the focus goes on to', () => {
      const first = document.createElement('a')
      const second = document.createElement('a')
      reference.append(first, second)
      attach('Delete')
      vi.spyOn(first, 'matches').mockReturnValue(true)
      vi.spyOn(second, 'matches').mockReturnValue(true)

      first.dispatchEvent(new Event('focusin', { bubbles: true }))
      vi.advanceTimersByTime(750)
      first.dispatchEvent(new Event('focusout', { bubbles: true }))
      second.dispatchEvent(new Event('focusin', { bubbles: true }))

      expect(isShown()).toBe(true)
      expect(first.hasAttribute('aria-describedby')).toBe(false)
      expect(second.getAttribute('aria-describedby')).toBe(tooltipElement()?.id)
    })

    it('does not show on the focus a click gives', () => {
      attach('Delete')

      focusFrom(false)
      vi.advanceTimersByTime(1000)

      expect(isShown()).toBe(false)
    })

    it('hides at once on Esc', () => {
      attach('Delete')
      focusFrom(true)
      vi.advanceTimersByTime(750)

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))

      expect(isShown()).toBe(true)

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

      expect(isShown()).toBe(false)
    })

    // The first Esc dismisses only the tooltip, a second one what surrounds it (a modal).
    it('keeps the Esc that hides it from what is around it', () => {
      const modal = vi.fn<(event: Event) => void>()
      reference.addEventListener('keydown', modal)
      attach('Delete')
      focusFrom(true)
      vi.advanceTimersByTime(750)

      reference.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))

      expect(isShown()).toBe(false)
      expect(modal).not.toHaveBeenCalled()

      reference.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))

      expect(modal).toHaveBeenCalledTimes(1)

      reference.removeEventListener('keydown', modal)
    })
  })

  describe('manual trigger', () => {
    it('follows `show`, not hover and focus', () => {
      const instance = attach({ content: 'Leave', trigger: 'manual', show: true })

      expect(isShown()).toBe(true)

      fire(reference, 'mouseleave')
      fire(reference, 'focusout')
      fire(reference, 'click')
      vi.advanceTimersByTime(1000)

      expect(isShown()).toBe(true)

      instance.update({ content: 'Leave', trigger: 'manual', show: false })

      expect(isShown()).toBe(false)

      fire(reference, 'mouseenter')
      vi.spyOn(reference, 'matches').mockReturnValue(true)
      fire(reference, 'focusin')
      vi.advanceTimersByTime(1000)

      expect(isShown()).toBe(false)
    })

    // `show` decides: Esc hiding it would leave it hidden while `show` still says shown.
    it('stays shown on Esc once it turned manual while shown', () => {
      const instance = attach({ content: 'Leave' })
      fire(reference, 'mouseenter')
      vi.advanceTimersByTime(750)

      instance.update({ content: 'Leave', trigger: 'manual', show: true })
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

      expect(isShown()).toBe(true)
    })

    // What was applied is a copy: the caller's own object changed and passed again is a change.
    it('starts hidden when a changed options object leaves manual mode', () => {
      const options: TooltipValue = { content: 'Leave', trigger: 'manual', show: true }
      const instance = attach(options)

      options.trigger = 'hover focus'
      instance.update(options)

      expect(isShown()).toBe(false)
    })

    it('stays shown on Esc', () => {
      attach({ content: 'Leave', trigger: 'manual', show: true })

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

      expect(isShown()).toBe(true)
    })

    it('keeps the tooltip when the pointer leaves it', () => {
      attach({ content: 'Leave', trigger: 'manual', show: true })

      fire(tooltipElement() as HTMLElement, 'mouseleave')
      vi.advanceTimersByTime(1000)

      expect(isShown()).toBe(true)
    })

    it('stays shown when told to show again', () => {
      const instance = attach({ content: 'Leave', trigger: 'manual', show: true })

      instance.update({ content: 'Stay', trigger: 'manual', show: true })

      expect(isShown()).toBe(true)
      expect(tooltipElement()?.textContent).toBe('Stay')
    })

    it('hands back to hover and focus, starting hidden', () => {
      const instance = attach({ content: 'Leave', trigger: 'manual', show: true })

      instance.update('Leave')

      expect(isShown()).toBe(false)

      fire(reference, 'mouseenter')
      vi.advanceTimersByTime(750)

      expect(isShown()).toBe(true)
    })
  })

  describe('update', () => {
    it('changes the content in place', () => {
      const instance = attach('Delete')
      const el = tooltipElement()

      instance.update({ content: 'Remove', narrow: true })

      expect(tooltipElement()).toBe(el)
      expect(el?.textContent).toBe('Remove')
      expect(el?.classList).toContain('os-tooltip--narrow')
    })

    it('leaves the text alone when it has not changed', () => {
      const instance = attach('Delete')
      const text = tooltipElement()?.querySelector('.os-tooltip-inner')?.firstChild

      instance.update('Delete')

      expect(tooltipElement()?.querySelector('.os-tooltip-inner')?.firstChild).toBe(text)
    })

    it('stays shown through a change while shown', () => {
      const instance = attach('Delete')
      fire(reference, 'mouseenter')
      vi.advanceTimersByTime(750)

      instance.update('Remove')

      expect(isShown()).toBe(true)
    })

    it('removes the tooltip while the content is empty, and brings it back', () => {
      const instance = attach('Delete')
      fire(reference, 'mouseenter')
      vi.advanceTimersByTime(750)

      instance.update('')

      expect(tooltipElement()).toBeNull()
      expect(reference.hasAttribute('aria-describedby')).toBe(false)

      fire(reference, 'mouseleave')
      fire(reference, 'mouseenter')
      vi.advanceTimersByTime(1000)

      expect(tooltipElement()).toBeNull()

      instance.update('Remove')

      expect(tooltipElement()?.textContent).toBe('Remove')
      expect(reference.getAttribute('aria-describedby')).toBe(tooltipElement()?.id)
    })
  })

  describe('positioning', () => {
    it('places the tooltip and its arrow, and names the side it ended up on', async () => {
      attach({ content: 'Delete', placement: 'bottom' })

      fire(reference, 'mouseenter')
      await vi.advanceTimersByTimeAsync(750)

      const el = tooltipElement() as HTMLElement

      expect(el.getAttribute('data-placement')).toBe('bottom')
      expect(el.style.left).toMatch(/px$/)
      expect(el.style.top).toMatch(/px$/)
      // Above or below, the arrow moves along the edge only.
      expect((el.querySelector('.os-tooltip-arrow') as HTMLElement).style.top).toBe('')
    })

    it('places above by default', async () => {
      attach('Delete')

      fire(reference, 'mouseenter')
      await vi.advanceTimersByTimeAsync(750)

      expect(tooltipElement()?.getAttribute('data-placement')).toBe('top')
    })

    it('moves the arrow along the side edge for a tooltip at the side', async () => {
      attach({ content: 'Delete', placement: 'right' })

      fire(reference, 'mouseenter')
      await vi.advanceTimersByTimeAsync(750)

      const arrowElement = tooltipElement()?.querySelector('.os-tooltip-arrow') as HTMLElement

      expect(arrowElement.style.left).toBe('')
      expect(arrowElement.style.top).toMatch(/px$/)
    })

    // 320px wide: a 240px tooltip fits neither left nor right of a button in the middle.
    it('goes above when a side placement fits on neither side', async () => {
      const html = document.documentElement
      Object.defineProperty(html, 'clientWidth', { configurable: true, value: 320 })
      Object.defineProperty(html, 'clientHeight', { configurable: true, value: 640 })
      vi.spyOn(reference, 'getBoundingClientRect').mockReturnValue(
        DOMRect.fromRect({ x: 140, y: 300, width: 40, height: 20 }),
      )
      attach({ content: 'Delete', placement: 'right' })
      const placed = tooltipElement() as HTMLElement
      Object.defineProperty(placed, 'offsetWidth', { configurable: true, value: 240 })
      Object.defineProperty(placed, 'offsetHeight', { configurable: true, value: 30 })

      fire(reference, 'mouseenter')
      await vi.advanceTimersByTimeAsync(750)

      Reflect.deleteProperty(html, 'clientWidth')
      Reflect.deleteProperty(html, 'clientHeight')

      expect(placed.getAttribute('data-placement')).toBe('top')
    })

    it('does nothing when the tooltip went while it was being measured', async () => {
      const instance = attach({ content: 'Delete', trigger: 'manual', show: true })

      instance.destroy()
      tooltip = undefined
      await vi.advanceTimersByTimeAsync(0)

      expect(tooltipElement()).toBeNull()
    })
  })

  // A dialog (OsModal, OsDrawer) sits above the tooltips' layer; a tooltip in one goes above it.
  describe('in a dialog', () => {
    let dialog: HTMLDivElement
    const isInDialog = () => tooltipElement()?.hasAttribute('data-in-dialog') ?? false
    const hover = () => {
      fire(reference, 'mouseenter')
      vi.advanceTimersByTime(750)
    }
    const leave = () => {
      fire(reference, 'mouseleave')
      vi.advanceTimersByTime(50)
    }

    beforeEach(() => {
      dialog = document.createElement('div')
      dialog.setAttribute('aria-modal', 'true')
      document.body.append(dialog)
    })

    afterEach(() => {
      dialog.remove()
    })

    it('goes above the dialog the element sits in, on hover', () => {
      dialog.append(reference)
      attach('Delete')
      hover()

      expect(isShown()).toBe(true)
      expect(isInDialog()).toBe(true)
      expect(tooltipElement()?.className).toContain(
        'data-in-dialog:z-[var(--os-tooltip-z-index,calc(var(--z-index-modal,9999)+1))]',
      )
    })

    it('goes above the dialog the element sits in, on keyboard focus', () => {
      dialog.append(reference)
      attach('Delete')
      focusFrom(true)
      vi.advanceTimersByTime(750)

      expect(isShown()).toBe(true)
      expect(isInDialog()).toBe(true)
    })

    it('stays below dialogs when the element is in none', () => {
      attach('Delete')
      hover()

      expect(isShown()).toBe(true)
      expect(isInDialog()).toBe(false)
    })

    it('goes back below once the element left the dialog', () => {
      dialog.append(reference)
      attach('Delete')
      hover()
      leave()
      document.body.append(reference)
      hover()

      expect(isShown()).toBe(true)
      expect(isInDialog()).toBe(false)
    })
  })

  // Floating UI measures again when the element's size changes, which includes being taken out of
  // the document and put back. jsdom has no ResizeObserver: a stand-in, which the test calls.
  describe('an element taken out of the document while shown', () => {
    let remeasure: () => void

    beforeEach(() => {
      const observers: ((entries: unknown[]) => void)[] = []
      remeasure = () => {
        observers.forEach((observer) => {
          observer([])
        })
      }
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(observer: (entries: unknown[]) => void) {
            observers.push(observer)
          }

          observe() {
            return undefined
          }

          unobserve() {
            return undefined
          }

          disconnect() {
            return undefined
          }
        },
      )
    })

    afterEach(() => {
      vi.unstubAllGlobals()
    })

    it('hides a tooltip that hover showed, for good', async () => {
      attach('Delete')
      fire(reference, 'mouseenter')
      await vi.advanceTimersByTimeAsync(750)

      reference.remove()
      remeasure()
      await vi.advanceTimersByTimeAsync(0)

      expect(isShown()).toBe(false)

      document.body.append(reference)
      remeasure()
      await vi.advanceTimersByTimeAsync(0)

      expect(isShown()).toBe(false)
    })

    it('does not count the pointer as still on an element back after it was taken away under it', async () => {
      attach('Delete')
      fire(reference, 'mouseenter')
      await vi.advanceTimersByTimeAsync(750)

      reference.remove()
      remeasure()
      await vi.advanceTimersByTimeAsync(0)
      document.body.append(reference)
      vi.spyOn(reference, 'matches').mockReturnValue(true)
      fire(reference, 'focusin')
      await vi.advanceTimersByTimeAsync(750)
      remeasure()
      await vi.advanceTimersByTimeAsync(0)

      expect(isShown()).toBe(true)

      fire(reference, 'focusout')
      await vi.advanceTimersByTimeAsync(750)

      expect(isShown()).toBe(false)
    })

    // Putting the element back is enough: nothing measures again by itself (an inline element,
    // which a ResizeObserver reports nothing for).
    it('hides a manual tooltip until its element is back', async () => {
      attach({ content: 'Delete', trigger: 'manual', show: true })
      await vi.advanceTimersByTimeAsync(0)

      reference.remove()
      remeasure()
      await vi.advanceTimersByTimeAsync(0)
      // Measured again while away, and something else changed in the document: still waiting.
      remeasure()
      await vi.advanceTimersByTimeAsync(0)
      const other = document.createElement('p')
      document.body.append(other)
      await vi.advanceTimersByTimeAsync(0)

      expect(isShown()).toBe(false)

      document.body.append(reference)
      await vi.advanceTimersByTimeAsync(0)
      other.remove()

      expect(isShown()).toBe(true)
    })

    it('takes the layer of where the element of a manual tooltip is back', async () => {
      const dialog = document.createElement('div')
      dialog.setAttribute('aria-modal', 'true')
      document.body.append(dialog)
      dialog.append(reference)
      attach({ content: 'Delete', trigger: 'manual', show: true })
      await vi.advanceTimersByTimeAsync(0)

      expect(tooltipElement()?.hasAttribute('data-in-dialog')).toBe(true)

      reference.remove()
      remeasure()
      await vi.advanceTimersByTimeAsync(0)
      document.body.append(reference)
      await vi.advanceTimersByTimeAsync(0)
      dialog.remove()

      expect(isShown()).toBe(true)
      expect(tooltipElement()?.hasAttribute('data-in-dialog')).toBe(false)
    })

    it('stops waiting for the element when the manual tooltip goes', async () => {
      const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect')
      const instance = attach({ content: 'Delete', trigger: 'manual', show: true })
      await vi.advanceTimersByTimeAsync(0)
      reference.remove()
      remeasure()
      await vi.advanceTimersByTimeAsync(0)

      instance.destroy()
      tooltip = undefined

      expect(disconnect).toHaveBeenCalledTimes(1)

      document.body.append(reference)
      await vi.advanceTimersByTimeAsync(0)

      expect(tooltipElement()).toBeNull()

      disconnect.mockRestore()
    })
  })

  describe('fullscreen', () => {
    afterEach(() => {
      Reflect.deleteProperty(document, 'fullscreenElement')
    })

    it('shows inside the element in fullscreen, where the browser shows nothing else', () => {
      const stage = document.createElement('div')
      document.body.append(stage)
      stage.append(reference)
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: stage })
      attach('Exit fullscreen')

      fire(reference, 'mouseenter')
      vi.advanceTimersByTime(750)

      expect(tooltipElement()?.parentElement).toBe(stage)
      expect(tooltipElement()?.textContent).toBe('Exit fullscreen')

      stage.remove()
    })

    it('stays under <body> outside fullscreen', () => {
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null })
      attach('Enter fullscreen')

      fire(reference, 'mouseenter')
      vi.advanceTimersByTime(750)

      expect(tooltipElement()?.parentElement).toBe(document.body)
    })
  })

  describe('destroy', () => {
    it('removes the tooltip and stops listening', () => {
      const instance = attach('Delete')

      instance.destroy()
      tooltip = undefined
      fire(reference, 'mouseenter')
      vi.advanceTimersByTime(1000)

      expect(tooltipElement()).toBeNull()
      expect(reference.hasAttribute('aria-describedby')).toBe(false)
    })
  })
})
