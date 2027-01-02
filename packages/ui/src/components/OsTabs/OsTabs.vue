<script lang="ts">
  import {
    defineComponent,
    getCurrentInstance,
    h,
    isVue2,
    onBeforeUnmount,
    onMounted,
    onUpdated,
    ref,
    warn,
  } from 'vue-demi'

  import OsBadge from '#src/components/OsBadge/OsBadge.vue'
  import OsIcon from '#src/components/OsIcon/OsIcon.vue'
  import OsNumber from '#src/components/OsNumber/OsNumber.vue'
  import { createTooltip } from '#src/components/OsTooltip'
  import { cn } from '#src/utils'
  import { elementData } from '#src/utils/elementData'

  import { TITLE_LEAST_EM, titleFits } from './fit'

  import type { Tooltip } from '#src/components/OsTooltip'
  import type { TabsOption, TabsSize } from './types'
  import type { Component, PropType, StyleValue, VNode } from 'vue-demi'

  /** Attributes OsTabs sets on a tab's button itself; `option.attrs` cannot override them. */
  const MANAGED_ATTRS = new Set([
    'type',
    'role',
    'aria-selected',
    'aria-disabled',
    'aria-label',
    'aria-description',
    'tabindex',
    // Present, it would disable the button whatever `option.disabled` says.
    'disabled',
    'data-os-tab-value',
  ])

  /*
   * The compact tabs' least widths, as custom properties on the row: a tab at its least is its
   * symbol and the room beside it; with a count, that as well.
   */
  const LEAST = 'calc(1.2em + 1rem)'
  const LEAST_COUNTED = 'calc(var(--os-tabs-least) + 0.25rem + 1.75em)'

  // The three states of a tab, the same in both sizes: a soft line on hover, the line in the
  // primary colour on the open tab, none on a disabled one.
  const LINE_CLASS = 'border-0 border-b-2 border-solid border-transparent'
  const LINE_HOVER_CLASS = 'hover:border-(--border-color-soft)'
  const LINE_SELECTED_CLASS = 'border-(--color-primary)'
  // As OsButton's: dashed, thin, in the text's colour, so it never reads as the solid line in the
  // primary colour. 4px in, clear of the open tab's line under it.
  const FOCUS_CLASS =
    'focus-visible:outline-1 focus-visible:-outline-offset-4 focus-visible:outline-current focus-visible:outline-dashed'

  const LG_ROOT_CLASS = 'os-tabs os-tabs--lg m-0 flex h-full p-0'
  const LG_TAB_CLASS =
    'os-tabs__tab flex-1 cursor-pointer bg-transparent p-0 text-center text-inherit [font:inherit]'
  const LG_DISABLED_CLASS = 'cursor-not-allowed opacity-50'
  const LG_COUNT_CLASS = 'text-(--color-primary)'

  const SM_ROOT_CLASS = 'os-tabs os-tabs--sm flex min-w-0 flex-auto self-stretch'
  const SM_CELL_CLASS =
    'os-tabs__cell relative flex min-w-(--os-tabs-least) flex-auto overflow-hidden'
  const SM_COUNTED_CLASS = 'min-w-(--os-tabs-least-counted)'
  // The open tab does not give way; it takes at most what the others leave at their least, and
  // only beyond that is its title cut.
  const SM_SELECTED_CELL_CLASS = 'max-w-[calc(100%-var(--os-tabs-others))] shrink-0'
  // The unseen copy and the tab hold the same, laid out alike.
  const SM_CONTENT_CLASS = 'flex items-center gap-1 px-2 py-0.5'
  const SM_SIZER_CLASS = 'os-tabs__sizer invisible flex-none font-semibold'
  const SM_TAB_CLASS =
    'os-tabs__tab absolute inset-0 cursor-pointer justify-center border-0 bg-transparent text-(--text-color-base) font-[inherit] [font-size:inherit] [font-style:inherit] [font-variant:inherit] leading-[inherit]'
  const SM_DISABLED_CLASS = 'cursor-not-allowed text-(--text-color-disabled)'
  const SM_LABEL_CLASS = 'os-tabs__label min-w-0 truncate  '

  /**
   * A row of tabs, one of them open. Two sizes:
   * - `lg`: the tabs of a page, sharing the width, a large number in the primary colour above
   *   each title (OsNumber)
   * - `sm`: one line high, for a narrow row; a symbol, the title and a round count (OsBadge). Each
   *   tab is as wide as it asks, room beyond that shared out. Short of room the open tab comes
   *   first: the others give way down to their symbol (and count) before its title is cut. A title
   *   is shown whole, cut with "…" while some 3em of it are left, or not at all.
   *
   * Keyboard follows the WAI-ARIA tabs pattern: the row is ONE tab stop (the open tab, else the
   * first that can be opened); the arrow keys and Home/End move along it, wrapping at the ends, and
   * open the tab they reach. A disabled tab is reached but not opened, so its description is heard.
   *
   * With v-model (Vue 3 `v-model`, Vue 2 `v-model` as well).
   *
   * @event update:modelValue - A tab was opened. Payload: its `value`
   */
  // @vue/component -- vue-demi hides defineComponent from eslint-plugin-vue
  export default defineComponent({
    name: 'OsTabs',
    inheritAttrs: false,
    // Vue 2's v-model: the same prop and event as Vue 3's.
    ...({ model: { prop: 'modelValue', event: 'update:modelValue' } } as object),
    props: {
      /** The tabs, in order. */
      options: {
        type: Array as PropType<TabsOption[]>,
        required: true,
      },
      /** The `value` of the open tab, or null when none is. */
      modelValue: {
        type: String as PropType<string | null>,
        default: null,
      },
      /** `lg` for the tabs of a page, `sm` for a narrow row. */
      size: {
        type: String as PropType<TabsSize>,
        default: 'lg',
      },
      /** What the row of tabs chooses: its accessible name. */
      ariaLabel: {
        type: String,
        default: undefined,
      },
      /** The large numbers (`lg`) count up to their value. */
      animated: {
        type: Boolean,
        default: false,
      },
    },
    emits: ['update:modelValue'],
    setup(props, { attrs, emit }) {
      const root = ref<HTMLElement | null>(null)
      // The compact tabs too narrow for the least of their title: their symbol (and count) alone.
      const compact = ref<string[]>([])

      /* v8 ignore start -- Vue 2 only */
      const instance = isVue2 ? getCurrentInstance() : null
      /* v8 ignore stop */

      // Only asked for once mounted.
      function rootElement(): HTMLElement {
        /* v8 ignore start -- Vue 2 keeps a string ref in $refs, not in the setup ref */
        return (root.value ??
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (instance?.proxy as any)?.$refs?.root) as HTMLElement
        /* v8 ignore stop */
      }

      function tabButtons(): HTMLElement[] {
        return [...rootElement().querySelectorAll<HTMLElement>('[role="tab"]')]
      }

      if (!props.ariaLabel) {
        warn('OsTabs: a row of tabs needs `ariaLabel`, what it chooses')
      }

      /** The one tab in the tab order: the open one, else the first that can be opened. */
      function tabStop(): string | undefined {
        const open = props.options.find((option) => option.value === props.modelValue)
        return (open ?? props.options.find((option) => !option.disabled) ?? props.options[0])?.value
      }

      function open(option: TabsOption) {
        if (option.disabled) {
          return
        }
        emit('update:modelValue', option.value)
      }

      function onKeydown(event: KeyboardEvent, option: TabsOption) {
        // With a modifier the keys are the browser's (Alt+Left: back), not the row's.
        if (event.altKey || event.ctrlKey || event.metaKey) {
          return
        }
        const all = props.options
        const index = all.indexOf(option)
        let target: number
        switch (event.key) {
          case 'ArrowRight':
            target = (index + 1) % all.length
            break
          case 'ArrowLeft':
            target = (index - 1 + all.length) % all.length
            break
          case 'Home':
            target = 0
            break
          case 'End':
            target = all.length - 1
            break
          default:
            return
        }
        event.preventDefault()
        // The tabs render in option order, so an option's index is its button's index.
        tabButtons()[target]?.focus() // eslint-disable-line security/detect-object-injection
        open(all[target] as TabsOption) // eslint-disable-line security/detect-object-injection
      }

      /** The caller's attributes for a tab's button, without the ones OsTabs manages. */
      function ownAttrs(option: TabsOption): Record<string, string> {
        return Object.fromEntries(
          Object.entries(option.attrs ?? {}).filter(([name]) => !MANAGED_ATTRS.has(name)),
        )
      }

      // --- The compact tabs' titles: shown while their tab has room for the least of them ---

      let cellObserver: ResizeObserver | null = null

      function sizers(): HTMLElement[] {
        return [...rootElement().querySelectorAll<HTMLElement>('[data-os-tabs-sizer]')]
      }

      function fitTitles() {
        const tooNarrow: string[] = []
        for (const sizer of sizers()) {
          const label = sizer.querySelector('[data-os-tabs-label]') as HTMLElement
          const cell = sizer.parentElement as HTMLElement
          const fontSize = Number.parseFloat(getComputedStyle(sizer).fontSize) || 16
          const fits = titleFits({
            room: cell.clientWidth,
            whole: sizer.offsetWidth,
            title: label.offsetWidth,
            least: TITLE_LEAST_EM * fontSize,
          })
          if (!fits) {
            tooNarrow.push(sizer.dataset.osTabsSizer as string)
          }
        }
        // Value by value, not joined: a value may itself hold the joining comma. Values are unique.
        const current = compact.value
        if (
          tooNarrow.length !== current.length ||
          tooNarrow.some((value) => !current.includes(value))
        ) {
          compact.value = tooNarrow
        }
      }

      // Each cell's width against what its unseen copy holds. Hiding a title changes no cell's
      // width (the copy keeps it), so this settles at once.
      function observeCells() {
        if (props.size !== 'sm' || typeof ResizeObserver === 'undefined') {
          cellObserver?.disconnect()
          cellObserver = null
          return
        }
        // Not `??=`: the webapp's Babel leaves it as it is, and Nuxt 2's webpack cannot read it.
        if (!cellObserver) {
          cellObserver = new ResizeObserver(fitTitles)
        }
        cellObserver.disconnect()
        for (const sizer of sizers()) {
          cellObserver.observe(sizer.parentElement as HTMLElement)
        }
      }

      // --- Tooltips: one per tab with a `tooltip`, on its button ---

      const tooltips = new Map<string, { element: HTMLElement; tooltip: Tooltip }>()

      function syncTooltips() {
        const buttons = tabButtons()
        const wanted = new Set<string>()
        props.options.forEach((option, index) => {
          const element = buttons[index] // eslint-disable-line security/detect-object-injection
          if (!option.tooltip || !element) {
            return
          }
          wanted.add(option.value)
          const value = { content: option.tooltip, placement: 'bottom' as const, narrow: true }
          const existing = tooltips.get(option.value)
          if (existing?.element === element) {
            existing.tooltip.update(value)
            return
          }
          existing?.tooltip.destroy()
          tooltips.set(option.value, { element, tooltip: createTooltip(element, value) })
        })
        for (const [key, { tooltip }] of tooltips) {
          if (!wanted.has(key)) {
            tooltip.destroy()
            tooltips.delete(key)
          }
        }
      }

      onMounted(() => {
        observeCells()
        syncTooltips()
      })
      onUpdated(() => {
        observeCells()
        syncTooltips()
      })
      onBeforeUnmount(() => {
        cellObserver?.disconnect()
        for (const { tooltip } of tooltips.values()) {
          tooltip.destroy()
        }
        tooltips.clear()
      })

      // --- Rendering ---

      /** A library component's vnode, its props in the place each Vue version takes them. */
      function component(
        type: Component,
        componentProps: Record<string, unknown>,
        className?: string,
      ): VNode {
        /* v8 ignore start -- Vue 2 branch tested in webapp Jest tests */
        if (isVue2) {
          return h(type, { class: className, props: componentProps })
        }
        /* v8 ignore stop */
        return h(type, { class: className, ...componentProps })
      }

      // Vue 2's h() does NOT convert onClick → on.click.
      function listeners(events: Record<string, (event: never) => void>): Record<string, unknown> {
        /* v8 ignore start -- Vue 2 branch */
        if (isVue2) {
          return { on: events }
        }
        /* v8 ignore stop */
        return Object.fromEntries(
          Object.entries(events).map(([name, fn]) => [
            `on${name.charAt(0).toUpperCase()}${name.slice(1)}`,
            fn,
          ]),
        )
      }

      function tabData(option: TabsOption, selected: boolean, className: string) {
        return elementData({
          ...ownAttrs(option),
          type: 'button',
          role: 'tab',
          // The caller's class joins the tab's own, as its other attributes do.
          class: cn(className, option.attrs?.class),
          'aria-selected': String(selected),
          'aria-disabled': option.disabled ? 'true' : undefined,
          // Named by what it shows, title and count, so a screen reader hears the count and voice
          // control finds the tab by the word on it; the longer name comes first in its description.
          // With a tooltip, the tooltip is the description: its `aria-describedby` would win over
          // `aria-description` anyway, and both would read out the same twice.
          'aria-description': option.tooltip
            ? undefined
            : [option.ariaLabel, option.description].filter(Boolean).join(': ') || undefined,
          tabindex: option.value === tabStop() ? 0 : -1,
          'data-os-tab-value': option.value,
          ...listeners({
            click: () => open(option),
            keydown: (event: KeyboardEvent) => onKeydown(event, option),
          }),
        })
      }

      function lineClass(option: TabsOption, selected: boolean): string {
        return cn(
          LINE_CLASS,
          selected && LINE_SELECTED_CLASS,
          !selected && !option.disabled && LINE_HOVER_CLASS,
        )
      }

      function largeTab(option: TabsOption): VNode {
        const selected = option.value === props.modelValue
        const content =
          option.count === undefined
            ? h('span', option.label)
            : component(
                OsNumber as Component,
                { count: option.count, label: option.label, animated: props.animated },
                // The number in the primary colour, as a link's; its title stays soft.
                LG_COUNT_CLASS,
              )
        return h(
          'button',
          {
            key: option.value,
            ...tabData(
              option,
              selected,
              cn(
                LG_TAB_CLASS,
                lineClass(option, selected),
                FOCUS_CLASS,
                option.disabled && LG_DISABLED_CLASS,
              ),
            ),
          },
          [h('div', { class: 'my-4' }, [content])],
        )
      }

      /** What a compact tab holds: its symbol, its title and its count. */
      function compactContent(option: TabsOption, inSizer: boolean): VNode[] {
        // Only beside a symbol: without one, the title is all there is to see of the tab, cut.
        const hidden = !inSizer && option.icon !== undefined && compact.value.includes(option.value)
        const children: VNode[] = []
        if (option.icon) {
          children.push(
            component(OsIcon as Component, { icon: option.icon }, 'os-tabs__icon flex-none'),
          )
        }
        children.push(
          h(
            'span',
            elementData({
              // Out of sight, still the tab's name.
              class: cn(SM_LABEL_CLASS, hidden && 'sr-only'),
              'data-os-tabs-label': inSizer ? '' : undefined,
            }),
            option.label,
          ),
        )
        if (option.count !== undefined && option.count > 0) {
          children.push(
            component(OsBadge as Component, {
              count: option.count,
              variant: option.countVariant ?? 'danger',
            }),
          )
        }
        return children
      }

      function compactTab(option: TabsOption): VNode {
        const selected = option.value === props.modelValue
        const counted = option.count !== undefined && option.count > 0
        // What the tab holds, unseen, with the title in bold as when open: it gives the cell the
        // width the tab asks for. The tab itself lies over it and fills the cell.
        const sizer = h(
          'span',
          elementData({
            class: cn(SM_CONTENT_CLASS, SM_SIZER_CLASS),
            'aria-hidden': 'true',
            'data-os-tabs-sizer': option.value,
          }),
          compactContent(option, true),
        )
        const tab = h(
          'button',
          tabData(
            option,
            selected,
            cn(
              SM_CONTENT_CLASS,
              SM_TAB_CLASS,
              FOCUS_CLASS,
              // Not the `font` shorthand, which would reset the weight after font-semibold.
              selected ? 'font-semibold' : '[font-weight:inherit]',
              option.disabled && SM_DISABLED_CLASS,
            ),
          ),
          compactContent(option, false),
        )
        return h(
          'div',
          elementData({
            key: option.value,
            role: 'presentation',
            class: cn(
              SM_CELL_CLASS,
              counted && SM_COUNTED_CLASS,
              lineClass(option, selected),
              selected && SM_SELECTED_CELL_CLASS,
            ),
          }),
          [sizer, tab],
        )
      }

      /** How much room the tabs beside the open one take at the least. */
      function othersLeast(): string {
        const others = props.options.filter((option) => option.value !== props.modelValue)
        const counted = others.filter((option) => (option.count ?? 0) > 0).length
        return `calc(var(--os-tabs-least) * ${String(others.length - counted)} + var(--os-tabs-least-counted) * ${String(counted)})`
      }

      return () => {
        const small = props.size === 'sm'
        const items = props.options.map((option) => (small ? compactTab(option) : largeTab(option)))
        const rootClass = small ? SM_ROOT_CLASS : LG_ROOT_CLASS
        const style = small
          ? {
              '--os-tabs-least': LEAST,
              '--os-tabs-least-counted': LEAST_COUNTED,
              '--os-tabs-others': othersLeast(),
            }
          : undefined

        /* v8 ignore start -- Vue 2 branch tested in webapp Jest tests */
        if (isVue2) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const proxy = instance?.proxy as any
          const parentClass = proxy?.$vnode?.data?.staticClass || ''
          const parentDynClass = proxy?.$vnode?.data?.class
          return h(
            'div',
            {
              ref: 'root',
              class: cn(rootClass, parentClass, parentDynClass),
              style,
              attrs: { ...attrs, role: 'tablist', 'aria-label': props.ariaLabel },
            },
            items,
          )
        }
        /* v8 ignore stop */

        return h(
          'div',
          {
            ...attrs,
            ref: root,
            class: cn(rootClass, attrs.class as string),
            // The caller's style too, which the spread above would lose.
            style: [attrs.style as StyleValue, style],
            role: 'tablist',
            'aria-label': props.ariaLabel,
          },
          items,
        )
      }
    },
  })
</script>
