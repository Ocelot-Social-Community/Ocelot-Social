import { describe, expect, it } from 'vitest'

import { initials } from './initials'

describe(initials, () => {
  it.each([
    ['Matt Rider', 'MR'],
    ['matt', 'M'],
    ['Ana Paula Nunes Marques', 'APN'],
    ['Team 42', 'T4'],
    ['Éric team', 'ÉT'],
    ['東京東京', '東'],
    // The vowel signs are combining marks: they belong to the word, they do not split it
    ['राम कुमार', 'रक'],
    ['  (Jo)  ', 'J'],
    ['---', ''],
    ['', ''],
  ])('takes from "%s" the initials "%s"', (name, expected) => {
    expect(initials(name)).toBe(expected)
  })
})
