import { isNoCookieError } from './loginError'

describe('isNoCookieError', () => {
  it('tells the error of a cookie that could not be set, as the auth store throws it', () => {
    expect(isNoCookieError(new Error(String(new Error('no-cookie'))))).toBe(true)
  })

  it.each([
    ['another error', new Error('Error: Incorrect email address or password.')],
    ['the unwrapped error', new Error('no-cookie')],
    ['nothing', undefined],
  ])('is false for %s', (_case, error) => {
    expect(isNoCookieError(error)).toBe(false)
  })
})
