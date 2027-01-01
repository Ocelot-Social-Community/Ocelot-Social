<script lang="ts">
  import { autoUpdate } from '@floating-ui/dom'
  import {
    defineComponent,
    getCurrentInstance,
    h,
    onActivated,
    onBeforeUnmount,
    onDeactivated,
    onMounted,
    onUpdated,
    watch,
  } from 'vue-demi'

  import { applyFloating, computeFloating, markInDialog } from '#src/utils/floating'

  import type { PopoverPlacement, PopoverStrategy } from './types'
  import type { PropType } from 'vue-demi'

  /** Half the arrow's base; keep in step with `--os-popover-arrow-size` in POPOVER_CONTENT_CLASS. */
  const ARROW_SIZE = 7

  /*
   * The popover's look. Its content moves under <body> while open, so nothing around it styles it:
   * each value reads a per-use override (`--os-popover-*`), then the app's token, then a literal,
   * so it works without branding. Open, the content has `data-open`.
   */
  const POPOVER_CONTENT_CLASS = [
    'os-popover__content absolute top-0 left-0',
    // Below dialogs (`--z-index-modal`, 9999), as the webapp's layout expects; above the one its
    // trigger sits in.
    'z-[var(--os-popover-z-index,9997)]',
    'data-in-dialog:z-[var(--os-popover-z-index,calc(var(--z-index-modal,9999)+1))]',
    'invisible opacity-0 pointer-events-none transition-[opacity,visibility] duration-60 ease-[ease]',
    'data-open:visible data-open:opacity-100 data-open:pointer-events-auto',
    '[--os-popover-arrow-size:7px]',
    '[--os-popover-arrow-color:var(--os-popover-background,var(--background-color-soft,#faf9fa))]',
  ]

  const POPOVER_INNER_CLASS = [
    'os-popover__inner box-border',
    'px-[var(--space-small,16px)] py-[var(--space-x-small,8px)]',
    'rounded-[var(--os-popover-radius,var(--border-radius-base,4px))]',
    'bg-[var(--os-popover-background,var(--background-color-soft,#faf9fa))]',
    'text-(--os-popover-color,var(--text-color-base,#4b4554))',
    'shadow-[var(--os-popover-shadow,var(--box-shadow-x-large,0_15px_30px_0_rgba(0,0,0,0.11),0_5px_15px_0_rgba(0,0,0,0.08)))]',
  ]

  // A border triangle; Floating UI sets its offset along the edge, the side (`data-placement`) the rest.
  const POPOVER_ARROW_CLASS = [
    'os-popover__arrow absolute size-0 border-solid border-transparent',
    'border-(length:--os-popover-arrow-size)',
    '[[data-placement^=top]>&]:-bottom-[var(--os-popover-arrow-size)]',
    '[[data-placement^=top]>&]:border-t-(--os-popover-arrow-color)',
    '[[data-placement^=top]>&]:border-b-0',
    '[[data-placement^=bottom]>&]:-top-[var(--os-popover-arrow-size)]',
    '[[data-placement^=bottom]>&]:border-b-(--os-popover-arrow-color)',
    '[[data-placement^=bottom]>&]:border-t-0',
    '[[data-placement^=left]>&]:-right-[var(--os-popover-arrow-size)]',
    '[[data-placement^=left]>&]:border-l-(--os-popover-arrow-color)',
    '[[data-placement^=left]>&]:border-r-0',
    '[[data-placement^=right]>&]:-left-[var(--os-popover-arrow-size)]',
    '[[data-placement^=right]>&]:border-r-(--os-popover-arrow-color)',
    '[[data-placement^=right]>&]:border-l-0',
  ]

  /** The bit of a component instance read here, the same in Vue 2 and Vue 3. */
  interface ComponentProxy {
    $el?: unknown
  }

  // What the keyboard reaches in the trigger: the control that opens the popover. Not one left out
  // of the order of Tab or hidden from screen readers, e.g. a picture next to a name that leads to
  // the same place: the name is the control.
  const REACHED = ':not([tabindex="-1"]):not([aria-hidden="true"])'
  const CONTROL = ['button', 'a[href]', '[role="button"]', '[tabindex]']
    .map((selector) => selector + REACHED)
    .join(', ')

  let lastId = 0
  // Closes the one popover that is open: opening another one closes it first.
  let closeOpenOne: (() => void) | null = null

  /**
   * A popover: content in a box with an arrow next to a trigger, e.g. a menu. The trigger is the
   * default slot, the content the `content` slot. Whoever uses it says when it is open (`open`)
   * and hears when it wants to close (`update:open`): on Esc, on a click outside, and when
   * another popover opens, as only one is open at a time.
   *
   * The content lives under `<body>` while it is open, so no ancestor's `overflow` clips it, and is
   * positioned by Floating UI. The first control in the trigger the keyboard reaches (not one with
   * `tabindex="-1"` or `aria-hidden="true"`) gets `aria-expanded` and `aria-controls`, and the
   * focus back on Esc. Focus is not moved into the content.
   *
   * Its layer is below dialogs (`--z-index-modal`); with its trigger inside one (an `OsModal`, an
   * `OsDrawer`), above that. `--os-popover-z-index` sets it for one use, in both cases.
   *
   * Vue 2: `<os-popover :open.sync="open" />`
   * Vue 3: `<os-popover v-model:open="open" />`
   *
   * @slot default - The trigger, e.g. a button that toggles `open`
   * @slot content - What the popover shows
   * @event update:open - With `false` when the popover wants to close, for `v-model:open` (Vue 2: `:open.sync`)
   */
  // @vue/component -- vue-demi hides defineComponent from eslint-plugin-vue
  export default defineComponent({
    name: 'OsPopover',
    props: {
      /** Whether the popover is shown. */
      open: {
        type: Boolean,
        default: false,
      },
      /** Where the popover sits; it flips and shifts at the screen's edges. */
      placement: {
        type: String as PropType<PopoverPlacement>,
        default: 'bottom',
      },
      /** Gap in pixels between the arrow's tip and the trigger. */
      offset: {
        type: Number,
        default: 0,
      },
      /** `fixed`: stays where it is on the screen, e.g. over something fixed itself. */
      strategy: {
        type: String as PropType<PopoverStrategy>,
        default: 'absolute',
      },
      /** Whether a click outside the trigger and the popover asks to close it. */
      closeOnOutsideClick: {
        type: Boolean,
        default: true,
      },
    },
    emits: ['update:open'],
    setup(props, { slots, emit }) {
      const instance = getCurrentInstance()
      // Given once mounted, so only in the browser: the server renders no id, and hydration finds
      // none that differs. Its counter would run on from request to request.
      let id = ''

      let trigger: HTMLElement | null = null
      let content: HTMLElement | null = null
      let arrowElement: HTMLElement | null = null
      let shown = false
      let stopAutoUpdate: (() => void) | undefined
      // The document's listeners while open; aborting removes them.
      let listening: AbortController | undefined

      function close() {
        emit('update:open', false)
      }

      const control = (): Element | null => trigger?.querySelector(CONTROL) ?? null

      function describeControl() {
        const element = control()
        if (!element) {
          return
        }
        element.setAttribute('aria-expanded', String(props.open))
        element.setAttribute('aria-controls', id)
      }

      async function position(placed: HTMLElement, placedArrow: HTMLElement, reference: Element) {
        const result = await computeFloating(reference, placed, placedArrow, {
          placement: props.placement,
          gap: props.offset,
          arrowSize: ARROW_SIZE,
          strategy: props.strategy,
        })
        // Closed, or taken down, while Floating UI measured: nothing left to place.
        if (!shown || placed !== content) {
          return
        }
        // The trigger was taken out of the document (a list re-rendered): nothing to point at.
        if (!reference.isConnected) {
          close()
          return
        }
        applyFloating(placed, placedArrow, result)
      }

      function onKeydown(event: KeyboardEvent) {
        if (event.key !== 'Escape') {
          return
        }
        // Only the popover: a second Esc reaches what is around it (a modal, say).
        event.stopPropagation()
        // The focus was in the popover, which is going: back to the control that opened it.
        if (content?.contains(document.activeElement)) {
          ;(control() as HTMLElement | null)?.focus()
        }
        close()
      }

      function onOutsideClick(event: MouseEvent) {
        const target = event.target as Node
        if (trigger?.contains(target) || content?.contains(target)) {
          return
        }
        close()
      }

      function show() {
        if (shown) {
          return
        }
        shown = true
        closeOpenOne?.()
        closeOpenOne = close
        // Set on mount, before anything can show it.
        const placed = content as HTMLElement
        const placedArrow = arrowElement as HTMLElement
        const reference = trigger as HTMLElement
        document.body.append(placed)
        markInDialog(placed, reference)
        placed.style.position = props.strategy
        placed.setAttribute('data-open', '')
        // Floating UI follows the trigger while open: scrolling, resizing, layout shifts.
        stopAutoUpdate = autoUpdate(reference, placed, () => {
          void position(placed, placedArrow, reference)
        })
        listening = new AbortController()
        // In the capture phase, before anything around it.
        document.addEventListener('keydown', onKeydown, {
          capture: true,
          signal: listening.signal,
        })
        if (props.closeOnOutsideClick) {
          const { signal } = listening
          // At once: the click that opened it has already passed the document's capture phase,
          // so it cannot close it again.
          document.addEventListener('click', onOutsideClick, { capture: true, signal })
        }
      }

      function hide() {
        if (!shown) {
          return
        }
        shown = false
        content?.removeAttribute('data-open')
        stopAutoUpdate?.()
        stopAutoUpdate = undefined
        listening?.abort()
        listening = undefined
        if (closeOpenOne === close) {
          closeOpenOne = null
        }
      }

      function sync() {
        describeControl()
        if (props.open) {
          show()
        } else {
          hide()
        }
      }

      onMounted(() => {
        const root = (instance?.proxy as ComponentProxy | undefined)?.$el as HTMLElement
        trigger = root.firstElementChild as HTMLElement
        content = root.lastElementChild?.firstElementChild as HTMLElement
        arrowElement = content.lastElementChild as HTMLElement
        id = `os-popover-${String(++lastId)}`
        content.id = id
        sync()
      })
      // The trigger re-rendered: its control may be a new one.
      onUpdated(describeControl)
      watch(() => props.open, sync)
      // A changed placement or strategy: placed anew while open.
      watch(
        () => [props.placement, props.offset, props.strategy],
        () => {
          if (shown) {
            hide()
            show()
          }
        },
      )
      onBeforeUnmount(() => {
        hide()
        // Under <body> once shown, where taking down the component does not reach.
        content?.remove()
        content = null
      })
      // In a cached view (`KeepAlive`): left, the popover goes with it; back, it comes again if
      // it is still to be open.
      onDeactivated(hide)
      onActivated(sync)

      return () =>
        h('div', { class: 'os-popover' }, [
          h('div', { class: 'os-popover__trigger inline-block' }, slots.default?.()),
          // The content's place before it is first shown; it moves under <body> then.
          h('div', { class: 'os-popover__holder' }, [
            h('div', { class: POPOVER_CONTENT_CLASS }, [
              h('div', { class: POPOVER_INNER_CLASS }, slots.content?.()),
              h('div', { class: POPOVER_ARROW_CLASS }),
            ]),
          ]),
        ])
    },
  })
</script>
