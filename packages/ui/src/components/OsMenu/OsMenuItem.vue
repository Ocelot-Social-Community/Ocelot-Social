<script lang="ts">
  import { defineComponent, getCurrentInstance, h, inject, isVue2 } from 'vue-demi'

  import OsIcon from '#src/components/OsIcon/OsIcon.vue'
  import { cn } from '#src/utils'
  import { DROPDOWN_CONTEXT } from '#src/utils/dropdownContext'
  import { elementData } from '#src/utils/elementData'

  import { defaultLabel } from './label'
  import { menuItemVariantClass } from './menu.variants'

  import type { MenuItemVariant } from './menu.variants'
  import type { Component, PropType } from 'vue-demi'

  /**
   * An entry of an OsMenu, by its `route`: `label` (or `name`), `icon`, `variant` and where it leads
   * (`path`, or `name` with `params`). Leading nowhere, it is a button: an entry that does something.
   *
   * Injects `$parentMenu` to access menu-level configuration.
   *
   * @slot default - The entry's content instead of its icon and its label
   * @event click - The item was clicked. Payload: the native event and the item's `route`
   */
  // @vue/component -- vue-demi hides defineComponent from eslint-plugin-vue
  export default defineComponent({
    name: 'OsMenuItem',
    inject: {
      $parentMenu: {
        default: null,
      },
    },
    inheritAttrs: false,
    props: {
      /** The entry: `label` or `name`, `icon`, `variant`, `path` or `name` with `params`, `children` */
      route: {
        type: Object as PropType<Record<string, unknown>>,
        default: null,
      },
      /** Parent routes for nesting level calculation */
      parents: {
        type: Array as PropType<Record<string, unknown>[]>,
        default: () => [],
      },
      /**
       * Colour by what the item does: `warning` touches others and can be undone, `danger` ends
       * something. Without it, the route's `variant`, else `default`.
       */
      variant: {
        type: String as PropType<MenuItemVariant>,
        default: null,
      },
      /** Element or component to render this item as; without it, the menu's `as`, or a button */
      as: {
        type: [String, Object, Function] as PropType<string | Component>,
        default: null,
      },
    },
    // eslint-disable-next-line vue/no-shadow-native-events -- declared in emits, so no native fallthrough (#11642)
    emits: ['click'],
    setup(props, { slots, attrs }) {
      const instance = /* v8 ignore next -- Vue 2 only */ isVue2 ? getCurrentInstance() : null
      const dropdown = inject(DROPDOWN_CONTEXT, null)

      // We need access to component instance for inject, so use render in setup
      return () => {
        // Access component instance for inject values
        const proxy = instance?.proxy as Record<string, unknown> | undefined
        const vm = /* v8 ignore next -- Vue 2 only */ (
          isVue2 ? proxy : getCurrentInstance()?.proxy
        ) as Record<string, unknown>

        if (!vm || !props.route) {
          return null
        }

        const resolvedAs = vm.resolvedAs as string | Component
        const matcherResult = vm.matcherResult as boolean
        const exact = vm.isExact as boolean
        const inPopup = !!dropdown && !!vm.$parentMenu
        const name = vm.name as string
        const level = vm.level as number
        const bindings: Record<string, unknown> = {
          ...(vm.bindings as Record<string, unknown>),
          ...(inPopup ? { role: 'menuitem' } : {}),
          ...(matcherResult ? { 'aria-current': resolvedAs === 'button' ? 'true' : 'page' } : {}),
        }
        const hasSubmenu = vm.hasSubmenu as boolean
        const handleClick = vm.handleClick as (e: Event) => void

        // Build link element
        const linkClass = cn(
          'os-menu-item-link',
          matcherResult && 'os-menu-item--active',
          menuItemVariantClass(vm.resolvedVariant),
        )

        const defaultSlotContent = slots.default?.()
        const { icon } = props.route
        const ownContent = icon
          ? [
              h(OsIcon, /* v8 ignore next -- Vue 2 */ isVue2 ? { props: { icon } } : { icon }),
              ` ${name}`,
            ]
          : [name]
        const linkChildren = defaultSlotContent || ownContent

        let linkNode: ReturnType<typeof h>
        /* v8 ignore start -- Vue 2 branch tested in webapp Jest tests */
        if (isVue2) {
          linkNode = h(
            resolvedAs,
            {
              class: linkClass,
              props: { ...bindings, exact },
              attrs: bindings,
              ref: 'link',
            },
            linkChildren,
          )
        } else {
          /* v8 ignore stop */
          linkNode = h(
            resolvedAs,
            {
              class: linkClass,
              ...bindings,
              ...(typeof resolvedAs === 'string' ? {} : { exact }),
              ref: 'link',
            },
            // A link component (NuxtLink, RouterLink) takes its content as a slot function.
            typeof resolvedAs === 'string' ? linkChildren : { default: () => linkChildren },
          )
        }

        // Build submenu if children exist
        const children: ReturnType<typeof h>[] = [linkNode]
        if (hasSubmenu) {
          const OsMenuItemSelf = vm.$options as Component
          const submenuItems = (props.route.children as Record<string, unknown>[]).map((child) => {
            const childProps = {
              route: child,
              parents: [...props.parents, props.route],
            }
            /* v8 ignore start -- Vue 2 branch tested in webapp Jest tests */
            if (isVue2) {
              return h(OsMenuItemSelf, { key: child.name as string, props: childProps })
            }
            /* v8 ignore stop */
            return h(OsMenuItemSelf, { key: child.name as string, ...childProps })
          })
          children.push(
            h(
              'ul',
              elementData({
                class: 'os-menu-item-submenu',
                ...(inPopup ? { role: 'group', 'aria-label': name } : {}),
              }),
              submenuItems,
            ),
          )
        }

        // Build li wrapper
        const liClass = cn('os-menu-item', `os-menu-item-level-${String(level)}`)

        /* v8 ignore start -- Vue 2 branch tested in webapp Jest tests */
        if (isVue2) {
          const parentClass =
            (proxy?.$vnode as Record<string, Record<string, unknown>> | undefined)?.data
              ?.staticClass || ''
          const parentDynClass = (
            proxy?.$vnode as Record<string, Record<string, unknown>> | undefined
          )?.data?.class
          const listeners = (proxy as Record<string, unknown>)?.$listeners as
            | Record<string, unknown>
            | undefined

          return h(
            'li',
            {
              // Merged, not listed: the caller's utilities must win (see OsButton).
              class: cn(liClass, parentClass as string, parentDynClass as string),
              attrs: inPopup ? { role: 'none', ...attrs } : attrs,
              on: {
                ...(listeners || {}),
                click: handleClick,
              },
            },
            children,
          )
        }
        /* v8 ignore stop */

        const { class: attrClass, ...restAttrs } = attrs as Record<string, unknown>
        return h(
          'li',
          {
            class: cn(liClass, (attrClass as string) || ''),
            // On the item and not on its link, which is within: on both, a click would count twice.
            onClick: handleClick,
            ...(inPopup ? { role: 'none' } : {}),
            ...restAttrs,
          },
          children,
        )
      }
    },
    computed: {
      resolvedAs(): string | Component {
        if (this.as) {
          return this.as
        }
        if (!this.leadsSomewhere) {
          return 'button'
        }
        const menu = this.$parentMenu as Record<string, unknown> | null
        return (menu?.as as string | Component) || 'a'
      },
      resolvedVariant(): unknown {
        return this.variant || this.route?.variant
      },
      hasSubmenu(): boolean {
        const children = this.route?.children as unknown[] | undefined
        return Boolean(children && children.length)
      },
      isNamedRoute(): boolean {
        return Boolean(this.route?.name && this.route.params && !this.route.path)
      },
      leadsSomewhere(): boolean {
        return this.isNamedRoute || Boolean(this.url)
      },
      url(): string {
        const menu = this.$parentMenu as Record<string, unknown> | null
        const parser = menu?.urlParser as (
          r: Record<string, unknown>,
          p: Record<string, unknown>[],
        ) => string
        return parser ? parser(this.route, this.parents) : (this.route?.path as string) || ''
      },
      name(): string {
        const menu = this.$parentMenu as Record<string, unknown> | null
        const parser = menu?.nameParser as (
          r: Record<string, unknown>,
          p: Record<string, unknown>[],
        ) => string
        return parser ? parser(this.route, this.parents) : defaultLabel(this.route)
      },
      isExact(): boolean {
        const menu = this.$parentMenu as Record<string, unknown> | null
        const fn = menu?.isExact as ((url: string) => boolean) | undefined
        return fn ? fn(this.url) : this.url === '/'
      },
      matcherResult(): boolean {
        const menu = this.$parentMenu as Record<string, unknown> | null
        const fn = menu?.matcher as
          | ((url: string, route: Record<string, unknown>) => boolean)
          | undefined
        return fn ? fn(this.url, this.route) : false
      },
      level(): number {
        return this.parents.length
      },
      bindings(): Record<string, unknown> {
        const tag = this.resolvedAs
        if (tag === 'button') {
          return { type: 'button' }
        }
        if (tag === 'a') {
          return { href: this.url }
        }
        // A link component: { name, params } for vue-router, or the url
        const to = this.isNamedRoute
          ? { name: this.route.name, params: this.route.params }
          : this.url
        return { to }
      },
    },
    methods: {
      handleClick(event: Event) {
        // From an entry of its submenu: that one's click, not this one's.
        if ((event.target as Element).closest('.os-menu-item') !== event.currentTarget) {
          return
        }
        // eslint-disable-next-line vue/no-shadow-native-events -- declared in emits, so no native fallthrough (#11642)
        this.$emit('click', event, this.route)
        const menu = this.$parentMenu as Record<string, unknown> | null
        if (menu && typeof menu.handleSelect === 'function') {
          ;(menu.handleSelect as (route: unknown, event: Event) => void)(this.route, event)
        }
      },
    },
  })
</script>
