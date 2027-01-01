<script lang="ts">
  import { defineComponent, h } from 'vue-demi'

  import { cn, shownNodes } from '#src/utils'
  import { useCallerClass } from '#src/utils/callerClass'
  import { elementData } from '#src/utils/elementData'

  const FIELDSET_BASE = 'os-fieldset min-w-0 p-0 border-0'

  const FIELDSET_FRAMED =
    'os-fieldset--framed p-4 border border-solid border-[var(--border-color-soft,rgb(203,199,209))] rounded-md bg-[var(--background-color-base,white)]'

  const LEGEND_BASE =
    'os-fieldset__legend flex items-center gap-1 p-0 font-bold text-[var(--color-text-soft)]'

  // Above a plain group the heading sets it apart: small capitals, as a section title
  const LEGEND_PLAIN = 'mb-1 text-[0.85em] uppercase tracking-wide'

  // On a frame's edge the border already sets the group apart: a quieter label, one line high, so
  // the border runs through its middle
  const LEGEND_FRAMED = 'h-[1em] leading-none px-1 text-[0.8em]'

  /**
   * A group of related controls under a heading: a native `<fieldset>` with its `<legend>`, so the
   * heading names the group for assistive technology too.
   *
   * Plain by default — only the heading sets the group apart. `framed` draws a border around the
   * group with the heading on its top edge, for controls that act on something beside them.
   *
   * @slot default - The grouped controls
   * @slot legend - The heading, e.g. with an icon; replaces the `legend` prop
   */
  // @vue/component -- vue-demi hides defineComponent from eslint-plugin-vue
  export default defineComponent({
    name: 'OsFieldset',
    inheritAttrs: false,
    props: {
      /**
       * The heading of the group. Use the `legend` slot for richer content such as an icon.
       */
      legend: {
        type: String,
        default: null,
      },
      /**
       * Draws a border around the group, with the heading on its top edge.
       */
      framed: {
        type: Boolean,
        default: false,
      },
    },
    setup(props, { slots, attrs }) {
      const callerClass = useCallerClass(attrs)

      return () => {
        // A legend slot that renders nothing (e.g. a false v-if) falls back to the prop
        const legendSlot = shownNodes(slots.legend?.())
        const legendContent = legendSlot.length ? legendSlot : props.legend
        const children = [...(slots.default?.() ?? [])]
        if (legendContent) {
          const legendClass = cn(LEGEND_BASE, props.framed ? LEGEND_FRAMED : LEGEND_PLAIN)
          children.unshift(h('legend', { class: legendClass }, legendContent))
        }

        return h(
          'fieldset',
          elementData({
            ...attrs,
            class: callerClass(FIELDSET_BASE, props.framed && FIELDSET_FRAMED),
          }),
          children,
        )
      }
    },
  })
</script>
