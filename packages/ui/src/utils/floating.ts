import { arrow, computePosition, flip, offset, shift } from '@floating-ui/dom'

import type { ComputePositionReturn, Placement, Strategy } from '@floating-ui/dom'

/** The least room kept between a floating element (tooltip, popover) and the screen's edge. */
export const EDGE_PADDING = 5

/** How a floating element with an arrow sits next to its reference. */
export interface FloatingOptions {
  placement: Placement
  /** Gap in pixels between the arrow's tip and the reference. */
  gap: number
  /** Half the arrow's base, which is also how far it sticks out. */
  arrowSize: number
  strategy: Strategy
}

/**
 * Where `floating` goes next to `reference`: on the requested side, or the opposite one, or, when
 * neither side fits (a side placement on a narrow screen), above or else below; shifted to stay
 * on the screen, its arrow pointing at the reference.
 */
export async function computeFloating(
  reference: Element,
  floating: HTMLElement,
  arrowElement: HTMLElement,
  { placement, gap, arrowSize, strategy }: FloatingOptions,
): Promise<ComputePositionReturn> {
  return computePosition(reference, floating, {
    strategy,
    placement,
    middleware: [
      offset(arrowSize + gap),
      flip({ fallbackAxisSideDirection: 'start' }),
      shift({ padding: EDGE_PADDING }),
      arrow({ element: arrowElement, padding: arrowSize }),
    ],
  })
}

/**
 * Marks `floating` as above dialogs when `reference` sits in one (an OsModal, an OsDrawer:
 * `aria-modal`). It lives under `<body>`, below the dialogs' layer; there it would be hidden
 * behind the dialog its trigger is in. Elsewhere it stays below dialogs (`data-in-dialog` unset).
 */
export function markInDialog(floating: HTMLElement, reference: Element): void {
  floating.toggleAttribute('data-in-dialog', reference.closest('[aria-modal="true"]') !== null)
}

const px = (pixels: number) => `${String(pixels)}px`

/** Puts `floating` where `computeFloating` found: its place, its side (`data-placement`), its arrow. */
export function applyFloating(
  floating: HTMLElement,
  arrowElement: HTMLElement,
  { x, y, placement, middlewareData }: ComputePositionReturn,
): void {
  floating.style.left = px(x)
  floating.style.top = px(y)
  floating.setAttribute('data-placement', placement)
  const arrowData = middlewareData.arrow
  arrowElement.style.left = arrowData?.x === undefined ? '' : px(arrowData.x)
  arrowElement.style.top = arrowData?.y === undefined ? '' : px(arrowData.y)
}
