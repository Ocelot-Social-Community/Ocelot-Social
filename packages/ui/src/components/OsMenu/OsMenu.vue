<script lang="ts">
  import { defineComponent, getCurrentInstance, h, isVue2 } from 'vue-demi'

  import { cn } from '#src/utils'

  import OsMenuItem from './OsMenuItem.vue'

  import type { Component, PropType } from 'vue-demi'

  /**
   * Navigation menu component that renders a list of route items.
   *
   * Use the `menuitem` scoped slot to customize how each item is rendered.
   * Pass `as` to control which element or component renders the links (e.g. `'nuxt-link'`).
   *
   * Styles are defined in src/styles/index.css and included in the style.css build.
   *
   * @slot default - Override entire menu content
   * @slot menuitem - Custom menu item template (scoped: { route, parents, name })
   * @event navigate - An OsMenuItem was clicked, e.g. to close the dropdown around the menu. Anything else in a
   *   slot does not fire it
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
    inheritAttrs: false,
    props: {
      /** Array of route objects to display */
      routes: {
        type: Array as PropType<Record<string, unknown>[]>,
        default: null,
      },
      /** Display as compact dropdown menu (smaller padding, hover border accent) */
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
          return (route.path as string) || '/'
        },
      },
      /** Function to extract display name from a route */
      nameParser: {
        type: Function as PropType<
          (route: Record<string, unknown>, parents: Record<string, unknown>[]) => string
        >,
        default: (route: Record<string, unknown>) => {
          return (route.name as string) || ''
        },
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
    emits: ['navigate'],
    setup(props, { slots, attrs }) {
      const instance = /* v8 ignore next -- Vue 2 only */ isVue2 ? getCurrentInstance() : null

      return () => {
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
        const list = h('ul', { class: 'os-menu-list' }, listChildren)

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
            'nav',
            {
              // Merged, not listed: the caller's utilities must win (see OsButton).
              class: cn(
                'os-menu',
                props.dropdown && 'os-menu--dropdown',
                parentClass as string,
                parentDynClass as string,
              ),
              attrs,
            },
            [list],
          )
        }
        /* v8 ignore stop */

        const { class: attrClass, ...restAttrs } = attrs as Record<string, unknown>
        return h(
          'nav',
          {
            class: cn(
              'os-menu',
              props.dropdown && 'os-menu--dropdown',
              (attrClass as string) || '',
            ),
            ...restAttrs,
          },
          [list],
        )
      }
    },
    methods: {
      handleNavigate() {
        this.$emit('navigate')
      },
    },
  })
</script>
