import { state, mutations, getters } from './reload'

describe('store/reload', () => {
  it('starts with no reload waiting', () => {
    expect(state()).toEqual({ pending: false })
  })

  it('SET_PENDING coerces to a boolean, and the getter reads it', () => {
    const s = state()
    mutations.SET_PENDING(s, 1)
    expect(getters.pending(s)).toBe(true)
    mutations.SET_PENDING(s, undefined)
    expect(getters.pending(s)).toBe(false)
  })
})
