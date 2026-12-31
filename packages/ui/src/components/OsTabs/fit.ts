/** How much of a title a compact tab shows at the least, in em of its font; a shorter one whole. */
export const TITLE_LEAST_EM = 3

/** What a compact tab holds, measured on its unseen copy. */
export interface TabMeasure {
  /** The width of the tab's cell. */
  room: number
  /** What the tab holds with all of its title. */
  whole: number
  /** The title's own width. */
  title: number
  /** The least of the title it shows (TITLE_LEAST_EM). */
  least: number
}

/**
 * Whether a compact tab shows its title: without it, it needs `whole - title`; with it, at least
 * `least` of the title, or all of a shorter one. Otherwise its symbol (and count) stand alone.
 */
export function titleFits({ room, whole, title, least }: TabMeasure): boolean {
  return room >= whole - title + Math.min(title, least)
}
