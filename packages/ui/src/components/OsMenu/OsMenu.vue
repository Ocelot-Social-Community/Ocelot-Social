<script lang="ts">
  import {
    defineComponent,
    getCurrentInstance,
    h,
    inject,
    isVue2,
    onBeforeUnmount,
    onMounted,
  } from 'vue-demi'

  import { cn } from '#src/utils'
  import { DROPDOWN_CONTEXT } from '#src/utils/dropdownContext'
  import { elementData } from '#src/utils/elementData'
  import { eventProps } from '#src/utils/eventProps'

  import { defaultLabel } from './label'
  import { useMenuKeyboard } from './menuKeyboard'
  import OsMenuItem from './OsMenuItem.vue'

  import type { DropdownContext } from '#src/utils/dropdownContext'
  import type { Component, PropType } from 'vue-demi'

  /**
   * A menu: a list of entries, each with a label, an optional icon, and a page it leads to or
   * something it does (`select` tells which was chosen).
   *
   * On a page, it is its navigation (`<nav>`). In the content of an OsDropdown, it is the
   * dropdown's menu: opened by a click, the focus goes to the entry that is active, or the first
   * one. The arrow keys, Home and End move it, also across several menus in the same dropdown; Tab
   * goes on from the button that opened it. Choosing an entry closes the dropdown.
   *
   * Use the `menuitem` scoped slot to customize how each item is rendered.
   * Pass `as` to control which element or component renders the links (e.g. `'nuxt-link'`).
   *
   * Styles are defined in src/styles/index.css and included in the style.css build.
   *
   * @slot default - Override entire menu content
   * @slot menuitem - Custom menu item template (scoped: { route, parents, name })
   * @event select - An entry was chosen. Payload: its `route` and the native event. Anything else in
   *   a slot than an OsMenuItem does not fire it
   */
  // @vue/component -- vue-demi hides defineComponent from eslint-plugin-vue
  export default defineComponent({
    name: 'OsMenu',
    components: { OsMenuItem },
    provide() {
      return {
        $parentMenu: this,
      }
    },
    inject: {
      $dropdown: { from: DROPDOWN_CONTEXT as symbol, default: null },
    },
    inheritAttrs: false,
    props: {
      /** The entries: `label` or `name`, `icon`, `variant`, `path` or `name` with `params`, `children` */
      routes: {
        type: Array as PropType<Record<string, unknown>[]>,
        default: null,
      },
      /** The compact look of a menu in a dropdown; in an OsDropdown, it has that by itself */
      dropdown: {
        type: Boolean,
        default: false,
      },
      /** Element or component to render the links as (e.g. 'a', NuxtLink); the menu stays a `<nav>` */
      as: {
        type: [String, Object, Function] as PropType<string | Component>,
        default: 'a',
      },
      /** Function to extract URL from a route */
      urlParser: {
        type: Function as PropType<
          (route: Record<string, unknown>, parents: Record<string, unknown>[]) => string
        >,
        default: (route: Record<string, unknown>) => {
          return (route.path as string) || ''
        },
      },
      /** Function to extract display name from a route */
      nameParser: {
        type: Function as PropType<
          (route: Record<string, unknown>, parents: Record<string, unknown>[]) => string
        >,
        default: defaultLabel,
      },
      /** Custom matcher function for active state */
      matcher: {
        type: Function as PropType<(url: string, route: Record<string, unknown>) => boolean>,
        default: () => false,
      },
      /** Function to check if URL must match exactly */
      isExact: {
        type: Function as PropType<(url: string) => boolean>,
        default: (url: string) => url === '/',
      },
    },
    // eslint-disable-next-line vue/no-shadow-native-events -- declared in emits, so no native fallthrough (#11642)
    emits: ['select'],
    setup(props, { slots, attrs }) {
      const instance = /* v8 ignore next -- Vue 2 only */ isVue2 ? getCurrentInstance() : null
      const dropdown = inject(DROPDOWN_CONTEXT, null)
      const keyboard = dropdown ? useMenuKeyboard(dropdown) : null
      if (keyboard) {
        onMounted(keyboard.takeFocus)
        onBeforeUnmount(keyboard.stop)
      }

      // As a popup, it is no navigation of the page, and its list is the menu.
      const tag = dropdown ? 'div' : 'nav'
      const listeners = keyboard ? eventProps({ keydown: keyboard.onKeydown }) : {}
      // The name of the menu: the caller's, or else that of the button that opened it.
      const listAttrs = (ariaLabel: unknown) =>
        dropdown ? { role: 'menu', 'aria-label': ariaLabel || keyboard?.label() } : {}

      return () => {
        const compact = props.dropdown || !!dropdown
        // Build menu items from routes
        let menuItems: unknown[] = []

        if (slots.default) {
          // Wrapped, because Vue 2 returns undefined for a slot without content; flat() and the
          // null filter below remove it
          menuItems = [slots.default()]
        } else if (props.routes) {
          menuItems = props.routes.map((route, index) => {
            if (slots.menuitem) {
              const name = props.nameParser(route, [])
              return slots.menuitem({ route, parents: [], name })
            }
            const key = (route.path as string) || index

            /* v8 ignore start -- Vue 2 branch tested in webapp Jest tests */
            if (isVue2) {
              return h(OsMenuItem, { key, props: { route } })
            }
            /* v8 ignore stop */
            return h(OsMenuItem, { key, route })
          })
        }

        const listChildren = menuItems
          .flat(Infinity)
          .filter((item): item is ReturnType<typeof h> => item != null)
        const { 'aria-label': ariaLabel, ...ownAttrs } = attrs as Record<string, unknown>
        const rootAttrs = dropdown ? ownAttrs : attrs
        const list = h(
          'ul',
          elementData({ class: 'os-menu-list', ...listAttrs(ariaLabel) }),
          listChildren,
        )

        /* v8 ignore start -- Vue 2 branch tested in webapp Jest tests */
        if (isVue2) {
          const proxy = instance?.proxy as Record<string, unknown> | undefined
          const parentClass =
            (proxy?.$vnode as Record<string, Record<string, unknown>> | undefined)?.data
              ?.staticClass || ''
          const parentDynClass = (
            proxy?.$vnode as Record<string, Record<string, unknown>> | undefined
          )?.data?.class

          return h(
            tag,
            {
              // Merged, not listed: the caller's utilities must win (see OsButton).
              class: cn(
                'os-menu',
                compact && 'os-menu--dropdown',
                parentClass as string,
                parentDynClass as string,
              ),
              attrs: rootAttrs,
              ...listeners,
            },
            [list],
          )
        }
        /* v8 ignore stop */

        const { class: attrClass, ...restAttrs } = rootAttrs as Record<string, unknown>
        return h(
          tag,
          {
            class: cn('os-menu', compact && 'os-menu--dropdown', (attrClass as string) || ''),
            ...restAttrs,
            ...listeners,
          },
          [list],
        )
      }
    },
    methods: {
      handleSelect(route: Record<string, unknown>, event: Event) {
        // eslint-disable-next-line vue/no-shadow-native-events -- declared in emits, so no native fallthrough (#11642)
        this.$emit('select', route, event)
        ;(this.$dropdown as DropdownContext | null)?.closeAndReturnFocus()
      },
    },
  })
</script>
