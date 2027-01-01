const MAX = 99

/** A count as a small badge shows it: at most two digits, `99+` above. */
export function cappedCount(count: number): string {
  return count <= MAX ? String(count) : `${String(MAX)}+`
}
