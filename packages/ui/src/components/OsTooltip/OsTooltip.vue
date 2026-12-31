<script lang="ts">
  import {
    defineComponent,
    getCurrentInstance,
    isVue2,
    onActivated,
    onBeforeUnmount,
    onDeactivated,
    onMounted,
    onUpdated,
    watch,
  } from 'vue-demi'

  import { createTooltip } from './tooltip'

  import type { Tooltip } from './tooltip'
  import type { TooltipOptions, TooltipPlacement } from './types'
  import type { PropType } from 'vue-demi'

  // Replaced by the consumer's bundler, as the library build leaves `process.env` alone.
  declare const process: { env: { NODE_ENV?: string } } | undefined

  /** The bit of a component instance read here, the same in Vue 2 and Vue 3. */
  interface ComponentProxy {
    /** The rendered root: here, the slot's element. */
    $el?: unknown
  }

  /** The bit of a slot's node read here: in Vue 3 its type, in Vue 2 the flag. */
  interface SlotNode {
    type?: unknown
    isComment?: boolean
  }

  // A `v-if` that is false leaves a comment in the slot: no element.
  const isComment = (node: SlotNode) => node.isComment === true || node.type === Symbol.for('v-cmt')

  /**
   * A tooltip on the one element in its slot, which it renders as is: no wrapper, so the
   * layout stays the same. For library components that show a tooltip on their own parts;
   * on a plain element, `v-os-tooltip` does the same.
   *
   * Shown below dialogs, and above the one the element sits in (an `OsModal`, an `OsDrawer`).
   *
   * A `disabled` button takes no focus, and browsers differ on whether it gets mouse events: a
   * tooltip on it (to say why it is disabled, say) reaches neither keyboard users nor every
   * pointer. Put the tooltip on a wrapper around it instead that the keyboard can
   * reach (`tabindex="0"`: a plain `<span>` takes no focus either), or use `aria-disabled` in
   * place of `disabled`, so that the button stays focusable.
   *
   * @slot default - Exactly one element, the one the tooltip describes
   */
  // @vue/component -- vue-demi hides defineComponent from eslint-plugin-vue
  export default defineComponent({
    name: 'OsTooltip',
    props: {
      /** The text. Empty: no tooltip. */
      content: {
        type: String,
        default: '',
      },
      /** Where the tooltip sits; it flips and shifts at the screen's edges. */
      placement: {
        type: String as PropType<TooltipPlacement>,
        default: 'top',
      },
      /** Keep the line breaks in `content`, left-aligned. */
      multiline: {
        type: Boolean,
        default: false,
      },
      /** Hold the tooltip to a narrow width, so a sentence wraps into a short block. */
      narrow: {
        type: Boolean,
        default: false,
      },
      /** Milliseconds before showing and hiding; one number for both. Default 750 / 50. */
      delay: {
        type: [Number, Object] as PropType<TooltipOptions['delay']>,
        default: undefined,
      },
      /**
       * Shows (`true`) or hides (`false`) the tooltip, instead of hover and focus.
       * Left out, hover and focus decide.
       */
      show: {
        type: Boolean,
        default: undefined,
      },
    },
    setup(props, { slots }) {
      const instance = getCurrentInstance()
      let tooltip: Tooltip | null = null
      let reference: Element | null = null
      let warnedAbout: unknown = null
      // The slot held more than one element at the last render.
      let several = false

      const options = (): TooltipOptions => ({
        content: props.content,
        placement: props.placement,
        multiline: props.multiline,
        narrow: props.narrow,
        delay: props.delay,
        trigger: props.show === undefined ? 'hover focus' : 'manual',
        show: props.show,
      })

      // The slot's element, which a re-render may replace (e.g. a `v-if` in the slot).
      function sync() {
        const el = (instance?.proxy as ComponentProxy | undefined)?.$el
        // Any element, an `<svg>` too; not text, not a comment.
        const next = !several && el instanceof Element ? el : null
        // Text or several elements: there is no one element to describe, and so no tooltip. Said
        // in development, once for each such content, to save the search for it. Not for nothing
        // at all (a comment, from a `v-if`): that is meant.
        if (
          (several || el instanceof Text) &&
          el !== warnedAbout &&
          typeof process !== 'undefined' &&
          // eslint-disable-next-line n/no-process-env -- left for the consumer's bundler to replace
          process.env.NODE_ENV !== 'production'
        ) {
          // eslint-disable-next-line no-console
          console.warn(
            '[@ocelot-social/ui] OsTooltip needs exactly one element in its slot; it shows no tooltip.',
          )
          warnedAbout = el
        }
        // The same element, re-rendered: the tooltip checks what the render may have replaced
        // (a bound `aria-describedby`).
        if (next === reference) {
          tooltip?.update(options())
          return
        }
        tooltip?.destroy()
        reference = next
        tooltip = reference ? createTooltip(reference, options()) : null
      }

      onMounted(sync)
      onUpdated(sync)
      watch(options, (value) => tooltip?.update(value))
      onBeforeUnmount(() => {
        tooltip?.destroy()
        tooltip = null
      })
      // In a cached view (`KeepAlive`): left, the tooltip goes with it; back, it comes anew, from
      // the props as they are, `show` included.
      onDeactivated(() => {
        tooltip?.destroy()
        tooltip = null
        reference = null
      })
      onActivated(sync)

      return () => {
        const nodes = (slots.default?.() ?? []) as SlotNode[]
        const elements = nodes.filter((node) => !isComment(node))
        several = elements.length > 1
        // Vue 3 renders them all, as a fragment. Vue 2 renders one root only: the first.
        /* v8 ignore start -- Vue 2 branch */
        if (several && isVue2) {
          return elements[0]
        }
        /* v8 ignore stop */
        if (several) {
          return elements
        }
        // One element, or nothing but a comment (a `v-if`), which renders as is.
        return elements[0] ?? nodes[0]
      }
    },
  })
</script>
