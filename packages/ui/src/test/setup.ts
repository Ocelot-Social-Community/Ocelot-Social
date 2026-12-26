import { config, enableAutoUnmount } from '@vue/test-utils'
import { afterEach } from 'vitest'

import { takeVueWarnings, vueWarnings } from './vueWarnings'

// Collected, not thrown: Vue's warn() holds a reentrancy lock that it releases only after the
// handler returns. A handler that throws leaves the lock (and paused dependency tracking) behind,
// so every later warning in the same spec file was swallowed. The test fails afterwards instead.
config.global.config.warnHandler = (msg) => {
  vueWarnings.push(msg)
}

config.global.config.errorHandler = (err) => {
  throw err instanceof Error ? err : new Error(`[Vue error]: ${String(err)}`)
}

afterEach(() => {
  const warnings = takeVueWarnings()
  if (warnings.length > 0) {
    throw new Error(`[Vue warn]: ${warnings.join('\n[Vue warn]: ')}`)
  }
})

// Every test's components go when it ends: one left open would hold on to what it shares with the
// next test — the page's scroll lock (utils/dialog.ts) counts every dialog still open.
// Registered last, so it runs first (after-hooks run in reverse): a warning while unmounting is
// still collected by the check above.
enableAutoUnmount(afterEach)
