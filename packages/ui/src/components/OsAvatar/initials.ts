const MAX_INITIALS = 3

/**
 * The first letter or digit of each word, in any script (`Éric team` → ÉT, `東京` → 東,
 * `राम कुमार` → रक), three at most; a name of only punctuation, such as `---`, has none. Combining
 * marks (\p{M}, e.g. Devanagari vowel signs) belong to their word, but never are its initial.
 */
export function initials(name: string): string {
  return name
    .normalize('NFC')
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .map((word) => /[\p{L}\p{N}]/u.exec(word)?.[0] ?? '')
    .filter(Boolean)
    .slice(0, MAX_INITIALS)
    .join('')
    .toUpperCase()
}
