import { getCurrentInstance, isVue2 } from 'vue-demi'

import { cn } from './cn'

import type { ClassValue } from 'clsx'

/** What a Vue 2 instance knows of the classes its caller set, missing in Vue 3's types. */
interface Vue2Instance {
  $vnode?: { data?: { staticClass?: string; class?: ClassValue } }
}

/**
 * For the root element of a component: merges its own classes with those the caller sets on it, so
 * that the caller's win (`p-2` replaces the component's `p-4`, instead of both being there and the
 * order in the stylesheet deciding). Call it in `setup()`, the result in the render function.
 *
 * Meant for a component with `inheritAttrs: false`, which renders its `attrs` itself:
 * `h('div', elementData({ ...attrs, class: callerClass('os-x p-4') }))`.
 */
export function useCallerClass(attrs: Record<string, unknown>): (...own: ClassValue[]) => string {
  /* v8 ignore start -- Vue 2 keeps the caller's class on the component's node, not in `attrs`. It
     also puts it on the root element itself, and updates it there without rendering this component
     again. So only the own classes that remain are returned: a copy of the caller's would go stale */
  if (isVue2) {
    const proxy = getCurrentInstance()?.proxy as Vue2Instance | null | undefined
    return (...own) => {
      const data = proxy?.$vnode?.data
      const merged = new Set(cn(own, data?.staticClass, data?.class).split(' '))
      return cn(own)
        .split(' ')
        .filter((name) => merged.has(name))
        .join(' ')
    }
  }
  /* v8 ignore stop */
  return (...own) => cn(own, attrs.class as ClassValue)
}
