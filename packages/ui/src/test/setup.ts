import { config, enableAutoUnmount } from '@vue/test-utils'
import { afterEach } from 'vitest'

// Every test's components go when it ends: one left open would hold on to what it shares with the
// next test — the page's scroll lock (utils/dialog.ts) counts every dialog still open.
enableAutoUnmount(afterEach)

config.global.config.warnHandler = (msg) => {
  throw new Error(`[Vue warn]: ${msg}`)
}

config.global.config.errorHandler = (err) => {
  throw err instanceof Error ? err : new Error(`[Vue error]: ${String(err)}`)
}
