import { arrow, autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom'

import type { TooltipOptions, TooltipValue } from './types'

/** The delays the webapp's tooltips have always had. */
export const TOOLTIP_DELAY = { show: 750, hide: 50 } as const
const DEFAULT_OFFSET = 2
/** Half the arrow's base; keep in step with `--os-tooltip-arrow-size` in the styles. */
const ARROW_SIZE = 5
/** The least room kept between the tooltip and the screen's edge. */
const EDGE_PADDING = 5

let lastId = 0

/** A tooltip attached to an element. */
export interface Tooltip {
  /** Takes new content or options; an empty content removes the tooltip until it has text again. */
  update: (value: TooltipValue) => void
  /** Removes the tooltip and everything it put on the element. */
  destroy: () => void
}

/** The options behind a `v-os-tooltip` value: a string is the content alone. */
export function normalizeTooltipValue(value: TooltipValue): TooltipOptions {
  if (value === null || value === undefined) {
    return {}
  }
  return typeof value === 'string' ? { content: value } : value
}

function hasContent(options: TooltipOptions): boolean {
  return typeof options.content === 'string' && options.content.trim() !== ''
}

function delays(options: TooltipOptions): { show: number; hide: number } {
  const { delay } = options
  if (typeof delay === 'number') {
    return { show: delay, hide: delay }
  }
  return { show: delay?.show ?? TOOLTIP_DELAY.show, hide: delay?.hide ?? TOOLTIP_DELAY.hide }
}

function classNames(options: TooltipOptions): string {
  const extra = Array.isArray(options.classes) ? options.classes : [options.classes]
  return [
    'os-tooltip',
    options.multiline && 'os-tooltip--multiline',
    options.narrow && 'os-tooltip--narrow',
    ...extra,
  ]
    .filter(Boolean)
    .join(' ')
}

/** Whether focus came from the keyboard, not from a click (which focuses a button, too). */
function isFocusVisible(element: Element): boolean {
  return element.matches(':focus-visible')
}

function addToken(list: string | null, token: string): string {
  return [...(list ?? '').split(/\s+/).filter(Boolean), token].join(' ')
}

function hasToken(list: string | null, token: string): boolean {
  return (list ?? '').split(/\s+/).includes(token)
}

function removeToken(list: string | null, token: string): string {
  return (list ?? '')
    .split(/\s+/)
    .filter((t) => t && t !== token)
    .join(' ')
}

/**
 * Attaches a tooltip to `reference`: shown on hover and on keyboard focus after a delay, hidden
 * on leave, blur, click and Esc. The tooltip lives under `<body>`, so no ancestor's `overflow`
 * clips it, and is positioned by Floating UI. It stays in the document while it has content,
 * hidden, because `aria-describedby` on the element points at it.
 *
 * Framework-free: `v-os-tooltip` and `OsTooltip` are thin layers on top, for Vue 2 and Vue 3.
 */
export function createTooltip(reference: Element, value: TooltipValue): Tooltip {
  // A copy: a caller that changes its own object and passes it again must not have changed what
  // was applied before (whether it was manual, say).
  let options = { ...normalizeTooltipValue(value) }
  const id = `os-tooltip-${String(++lastId)}`

  let floating: HTMLElement | null = null
  let inner: HTMLElement | null = null
  let arrowElement: HTMLElement | null = null
  let rendered: string | null = null

  let visible = false
  let showTimer: ReturnType<typeof setTimeout> | undefined
  let hideTimer: ReturnType<typeof setTimeout> | undefined
  let stopAutoUpdate: (() => void) | undefined

  const isManual = () => options.trigger === 'manual'

  function clearTimers() {
    clearTimeout(showTimer)
    clearTimeout(hideTimer)
  }

  // Esc is listened for only while shown; aborting removes the listener.
  let escape: AbortController | undefined
  // On a wrapper: the child the keyboard focused, which the tooltip then describes as well, and
  // the one it does describe while shown.
  let focusedChild: Element | null = null
  let describedChild: Element | null = null

  function describeChild() {
    if (!focusedChild) {
      return
    }
    describedChild = focusedChild
    describedChild.setAttribute(
      'aria-describedby',
      addToken(describedChild.getAttribute('aria-describedby'), id),
    )
  }

  function keepDescribing(element: Element) {
    const describedBy = element.getAttribute('aria-describedby')
    if (!hasToken(describedBy, id)) {
      element.setAttribute('aria-describedby', addToken(describedBy, id))
    }
  }

  function undescribeChild() {
    if (!describedChild) {
      return
    }
    const describedBy = removeToken(describedChild.getAttribute('aria-describedby'), id)
    if (describedBy) {
      describedChild.setAttribute('aria-describedby', describedBy)
    } else {
      describedChild.removeAttribute('aria-describedby')
    }
    describedChild = null
  }

  // A manual tooltip whose element was taken out of the document waits for it to come back.
  // Floating UI does not see that by itself: a ResizeObserver reports nothing for an inline
  // element, and its layout-shift observer stops on an element without a size. So the document
  // is watched until the element is back, then Floating UI follows it anew.
  let awaitingReturn: MutationObserver | undefined
  // Set by `show()`: Floating UI follows the shown tooltip's element anew.
  let followAgain: (() => void) | undefined

  function stopAwaitingReturn() {
    awaitingReturn?.disconnect()
    awaitingReturn = undefined
  }

  function awaitReturn() {
    if (awaitingReturn) {
      return
    }
    awaitingReturn = new MutationObserver(() => {
      if (reference.isConnected) {
        stopAwaitingReturn()
        followAgain?.()
      }
    })
    awaitingReturn.observe(document, { childList: true, subtree: true })
  }

  // What keeps a shown tooltip up: the pointer on the element or on the tooltip, and the
  // keyboard's focus on the element. It goes once neither is left (WCAG 1.4.13): the pointer
  // leaving does not take away what the focus brought up, nor the focus leaving what the
  // pointer is on. A click and Esc dismiss it all the same.
  let pointerOn = false
  let keyboardOn = false

  // While the pointer counts as on, the pointer moving anywhere else ends that: an element taken
  // out under it gets no `mouseleave`, shown tooltip or not, and would count as hovered on its
  // return. `pointerover` comes on whatever the pointer moves onto.
  let pointerWatch: AbortController | undefined

  function setPointerOn(on: boolean) {
    pointerOn = on
    pointerWatch?.abort()
    pointerWatch = undefined
    if (!on) {
      return
    }
    pointerWatch = new AbortController()
    document.addEventListener(
      'pointerover',
      (event) => {
        const target = event.target as Node
        if (reference.contains(target) || floating?.contains(target)) {
          return
        }
        setPointerOn(false)
        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- called on an event, long after
        release()
      },
      { capture: true, signal: pointerWatch.signal },
    )
  }

  // The focused child stays known: a dismissed tooltip that the pointer shows again describes it
  // again. Only the focus leaving forgets it (`onBlur`).
  // What kept it up is over, too: only a new hover or focus brings it back.
  function hide() {
    clearTimers()
    setPointerOn(false)
    keyboardOn = false
    if (!visible) {
      return
    }
    visible = false
    undescribeChild()
    floating?.classList.remove('os-tooltip--visible')
    stopAutoUpdate?.()
    stopAutoUpdate = undefined
    stopAwaitingReturn()
    escape?.abort()
    escape = undefined
  }

  const px = (pixels: number) => `${String(pixels)}px`

  async function position(placed: HTMLElement, placedArrow: HTMLElement) {
    const { x, y, placement, middlewareData } = await computePosition(reference, placed, {
      strategy: 'fixed',
      placement: options.placement ?? 'top',
      middleware: [
        offset(ARROW_SIZE + (options.offset ?? DEFAULT_OFFSET)),
        // Neither side fits (a side placement on a narrow screen): above, or else below.
        flip({ fallbackAxisSideDirection: 'start' }),
        shift({ padding: EDGE_PADDING }),
        arrow({ element: placedArrow, padding: ARROW_SIZE }),
      ],
    })
    // Removed or hidden while Floating UI measured: nothing left to place.
    if (placed !== floating || !visible) {
      return
    }
    // Its element taken out of the document while shown, e.g. a cached view (`KeepAlive`) that
    // was left: there is nothing to point at. Hover and focus are over then. A manual tooltip
    // waits and shows again once its element is back.
    if (!reference.isConnected) {
      if (isManual()) {
        placed.classList.remove('os-tooltip--visible')
        awaitReturn()
      } else {
        hide()
      }
      return
    }
    placed.classList.add('os-tooltip--visible')
    placed.style.left = px(x)
    placed.style.top = px(y)
    placed.setAttribute('data-placement', placement)
    const arrowData = middlewareData.arrow
    placedArrow.style.left = arrowData?.x === undefined ? '' : px(arrowData.x)
    placedArrow.style.top = arrowData?.y === undefined ? '' : px(arrowData.y)
  }

  function show() {
    clearTimers()
    if (!floating || !arrowElement || visible) {
      return
    }
    visible = true
    const placed = floating
    const placedArrow = arrowElement
    placed.classList.add('os-tooltip--visible')
    // Floating UI follows the element while shown: scrolling, resizing, layout shifts.
    followAgain = () => {
      stopAutoUpdate?.()
      stopAutoUpdate = autoUpdate(reference, placed, () => {
        void position(placed, placedArrow)
      })
    }
    followAgain()
    describeChild()
    // A manual tooltip follows `show` alone: Esc hiding it would leave it hidden while `show`
    // still says shown.
    if (isManual()) {
      return
    }
    escape = new AbortController()
    // In the capture phase, before anything around it: the first Esc dismisses only the
    // tooltip, a second one what surrounds it (a modal, say).
    document.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          hide()
        }
      },
      { capture: true, signal: escape.signal },
    )
  }

  function scheduleShow() {
    clearTimeout(hideTimer)
    if (visible || !floating) {
      return
    }
    clearTimeout(showTimer)
    showTimer = setTimeout(show, delays(options).show)
  }

  function scheduleHide() {
    clearTimeout(showTimer)
    if (!visible) {
      return
    }
    clearTimeout(hideTimer)
    hideTimer = setTimeout(hide, delays(options).hide)
  }

  function release() {
    // The focused child was taken out of the page: browsers send no `focusout` for that.
    // `:focus-within`, not `document.activeElement`: inside a shadow root, that is the host.
    if (keyboardOn && !reference.matches(':focus-within')) {
      keyboardOn = false
    }
    if (!isManual() && !pointerOn && !keyboardOn) {
      scheduleHide()
    }
  }

  // --- The element's own events ---
  function onEnter() {
    setPointerOn(true)
    if (!isManual()) {
      scheduleShow()
    }
  }

  function onLeave() {
    setPointerOn(false)
    release()
  }

  // The focus left: the child it was on is no longer the one to describe, even when the
  // tooltip had not shown yet and a pointer shows it later. Its description goes at once, not
  // with the hiding: a tooltip turned manual while shown does not hide on a blur.
  function onBlur() {
    focusedChild = null
    undescribeChild()
    keyboardOn = false
    release()
  }

  // `focusin` bubbles: on a wrapper, the focus is on a child, which `:focus-visible` matches,
  // not the wrapper. So the element that took the focus is asked.
  function onFocus(event: Event) {
    const focused = event.target as Element
    if (!isManual() && isFocusVisible(focused)) {
      keyboardOn = true
      focusedChild = focused === reference ? null : focused
      // Already shown (by the pointer, or for the child before): the description moves along.
      if (visible) {
        undescribeChild()
        describeChild()
      }
      scheduleShow()
    }
  }

  function onClick() {
    if (!isManual()) {
      hide()
    }
  }

  // --- The tooltip's own: the pointer may move onto it without it going (WCAG 1.4.13) ---
  function onTooltipEnter() {
    setPointerOn(true)
    clearTimeout(hideTimer)
  }

  function onTooltipLeave() {
    setPointerOn(false)
    release()
  }

  function createElement() {
    floating = document.createElement('div')
    floating.id = id
    floating.setAttribute('role', 'tooltip')
    inner = document.createElement('div')
    inner.className = 'os-tooltip-inner'
    arrowElement = document.createElement('div')
    arrowElement.className = 'os-tooltip-arrow'
    floating.append(inner, arrowElement)
    floating.addEventListener('mouseenter', onTooltipEnter)
    floating.addEventListener('mouseleave', onTooltipLeave)
    document.body.append(floating)
    // `aria-describedby` on the element: render() below, on every update.
  }

  function removeElement() {
    hide()
    floating?.remove()
    floating = null
    inner = null
    arrowElement = null
    rendered = null
    const describedBy = removeToken(reference.getAttribute('aria-describedby'), id)
    if (describedBy) {
      reference.setAttribute('aria-describedby', describedBy)
    } else {
      reference.removeAttribute('aria-describedby')
    }
  }

  function render() {
    if (!hasContent(options)) {
      removeElement()
      return
    }
    if (!floating) {
      createElement()
    }
    // A bound `aria-describedby` that changed replaced the attribute, the tooltip's id with it:
    // on the element, and on the focused child it describes while shown.
    keepDescribing(reference)
    if (describedChild) {
      keepDescribing(describedChild)
    }
    // Always plain text: no markup gets in, whatever the content holds.
    const content = options.content as string
    if (rendered !== content) {
      ;(inner as HTMLElement).textContent = content
      rendered = content
    }
    ;(floating as HTMLElement).className = classNames(options)
    if (visible) {
      ;(floating as HTMLElement).classList.add('os-tooltip--visible')
      void position(floating as HTMLElement, arrowElement as HTMLElement)
    }
    if (isManual()) {
      if (options.show) {
        show()
      } else {
        hide()
      }
    }
  }

  reference.addEventListener('mouseenter', onEnter)
  reference.addEventListener('mouseleave', onLeave)
  reference.addEventListener('focusin', onFocus)
  reference.addEventListener('focusout', onBlur)
  reference.addEventListener('click', onClick)
  render()

  return {
    update(next) {
      const previouslyManual = isManual()
      options = { ...normalizeTooltipValue(next) }
      // Entering manual mode while shown: `show` decides from now on, so Esc no longer hides it.
      if (!previouslyManual && isManual()) {
        escape?.abort()
        escape = undefined
      }
      // Leaving manual mode hands the tooltip back to hover and focus, starting hidden.
      if (previouslyManual && !isManual()) {
        hide()
      }
      render()
    },
    destroy() {
      removeElement()
      reference.removeEventListener('mouseenter', onEnter)
      reference.removeEventListener('mouseleave', onLeave)
      reference.removeEventListener('focusin', onFocus)
      reference.removeEventListener('focusout', onBlur)
      reference.removeEventListener('click', onClick)
    },
  }
}
