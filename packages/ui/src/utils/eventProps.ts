import { isVue2 } from 'vue-demi'

/**
 * Listeners for `h()` by event name, e.g. `h('div', { ...eventProps({ click: close }) })`. Vue 3
 * takes them as `onClick` among the props, Vue 2 only under `on`.
 */
export function eventProps(
  events: Record<string, (...args: never[]) => void>,
): Record<string, unknown> {
  /* v8 ignore start -- Vue 2 branch */
  if (isVue2) {
    return { on: events }
  }
  /* v8 ignore stop */
  return Object.fromEntries(
    Object.entries(events).map(([name, listener]) => [
      `on${name.charAt(0).toUpperCase()}${name.slice(1)}`,
      listener,
    ]),
  )
}
