import { describe, expect, it } from 'vitest'

import { cappedCount } from './cappedCount'

describe(cappedCount, () => {
  it.each([
    [0, '0'],
    [99, '99'],
    [100, '99+'],
    [Number.NaN, '99+'],
  ])('shows %i as %s', (count, text) => {
    expect(cappedCount(count)).toBe(text)
  })
})
