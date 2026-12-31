import { describe, expect, it, vi } from 'vitest'

import { eventProps } from './eventProps'

describe(eventProps, () => {
  it('names the listeners the way Vue 3 takes them', () => {
    const click = vi.fn<() => void>()
    const keydown = vi.fn<() => void>()

    expect(eventProps({ click, keydown })).toStrictEqual({ onClick: click, onKeydown: keydown })
  })
})
