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

  import { applyFloating, computeFloating } from '#src/utils/floating'

  import type { PopoverPlacement, PopoverStrategy } from './types'
  import type { PropType } from 'vue-demi'

  /** Half the arrow's base; keep in step with `--os-popover-arrow-size` in the styles. */
  const ARROW_SIZE = 7

  /** The bit of a component instance read here, the same in Vue 2 and Vue 3. */
  interface ComponentProxy {
    $el?: unknown
  }

  // What is focusable in the trigger: the control that opens the popover.
  const CONTROL = 'button, a[href], [role="button"], [tabindex]:not([tabindex="-1"])'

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
   * positioned by Floating UI. Its first focusable control in the trigger gets `aria-expanded`
   * and `aria-controls`. Focus is not moved into the content.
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
      let outsideTimer: ReturnType<typeof setTimeout> | undefined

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
        placed.style.position = props.strategy
        placed.classList.add('os-popover__content--open')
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
          // After the click that opened it, which must not close it again.
          outsideTimer = setTimeout(() => {
            document.addEventListener('click', onOutsideClick, { capture: true, signal })
          })
        }
      }

      function hide() {
        clearTimeout(outsideTimer)
        if (!shown) {
          return
        }
        shown = false
        content?.classList.remove('os-popover__content--open')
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
            h('div', { class: 'os-popover__content' }, [
              h('div', { class: 'os-popover__inner' }, slots.content?.()),
              h('div', { class: 'os-popover__arrow' }),
            ]),
          ]),
        ])
    },
  })
</script>
