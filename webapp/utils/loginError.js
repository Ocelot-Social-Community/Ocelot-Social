// The auth store could not read the auth cookie back after logging in: the browser does not
// accept cookies (store/auth.js). The store wraps what it caught as `new Error(String(err))`, so
// the message is the stringified original.
export const isNoCookieError = (error) => error?.message === 'Error: no-cookie'
