import { createTooltip } from './tooltip'

import type { Tooltip } from './tooltip'
import type { TooltipOptions } from './types'

/** Tooltips made from the `title` attributes in a container. */
export interface TitleTooltips {
  /** Stops watching, removes every tooltip made, and gives the titles back. */
  destroy: () => void
}

/**
 * Turns every `title` attribute in `container` into a tooltip, now and later: for markup built by
 * someone else, such as mapbox-gl's map controls, which set (and change) `title` themselves. The
 * attribute is removed, so the browser's own tooltip does not show as well; a new value turns into
 * new content, and an element that leaves the container takes its tooltip with it and gets its
 * title back, to be taken up again should it return. Where the title was the element's only name,
 * it stays its name as `aria-label` while it is a tooltip (a tooltip only describes).
 */
export function tooltipsFromTitles(
  container: HTMLElement,
  options: Omit<TooltipOptions, 'content'> = {},
): TitleTooltips {
  // Each element's tooltip, and the title it was made from.
  const tooltips = new Map<Element, { tooltip: Tooltip; title: string }>()
  // Elements whose name is their title, with the name given: it follows a new title, as long as
  // nobody else gave the element another one.
  const named = new WeakMap<Element, string>()
  const ownName = (element: Element) =>
    named.has(element) && element.getAttribute('aria-label') === named.get(element)

  function adopt(element: Element) {
    const title = element.getAttribute('title')
    // A title given to an element that has just left: it is taken up should the element return.
    if (title === null || !container.contains(element)) {
      return
    }
    element.removeAttribute('title')
    if (
      ownName(element) ||
      !(element.hasAttribute('aria-label') || element.hasAttribute('aria-labelledby'))
    ) {
      element.setAttribute('aria-label', title)
      named.set(element, title)
    } else {
      named.delete(element)
    }
    const value = { ...options, content: title }
    const existing = tooltips.get(element)
    if (existing) {
      existing.tooltip.update(value)
      existing.title = title
    } else {
      tooltips.set(element, { tooltip: createTooltip(element, value), title })
    }
  }

  // As it was before: its title back, and no name of ours. A title or a name someone gave it
  // since, not seen yet, stays.
  function giveBack(element: Element, { tooltip, title }: { tooltip: Tooltip; title: string }) {
    tooltip.destroy()
    if (!element.hasAttribute('title')) {
      element.setAttribute('title', title)
    }
    if (ownName(element)) {
      element.removeAttribute('aria-label')
    }
    named.delete(element)
  }

  function adoptAll(root: Element) {
    adopt(root)
    root.querySelectorAll('[title]').forEach(adopt)
  }

  function release(root: Node) {
    for (const [element, made] of tooltips) {
      if (root === element || root.contains(element)) {
        giveBack(element, made)
        tooltips.delete(element)
      }
    }
  }

  container.querySelectorAll('[title]').forEach(adopt)

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'attributes') {
        adopt(record.target as Element)
        continue
      }
      record.removedNodes.forEach((node) => {
        // Moved within the container rather than removed: it keeps its tooltip.
        if (!container.contains(node)) {
          release(node)
        }
      })
      record.addedNodes.forEach((node) => {
        if (node instanceof Element) {
          adoptAll(node)
        }
      })
    }
  })
  observer.observe(container, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['title'],
  })

  return {
    destroy() {
      observer.disconnect()
      tooltips.forEach((made, element) => {
        giveBack(element, made)
      })
      tooltips.clear()
    },
  }
}
