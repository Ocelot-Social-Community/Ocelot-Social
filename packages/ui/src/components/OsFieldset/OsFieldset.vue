<script lang="ts">
  import { defineComponent, h } from 'vue-demi'

  import { cn } from '#src/utils'

  const FIELDSET_BASE = 'os-fieldset min-w-0 p-0 border-0'

  const FIELDSET_FRAMED =
    'os-fieldset--framed p-[16px] border border-solid border-[var(--border-color-soft,rgb(203,199,209))] rounded-[5px] bg-[var(--background-color-base,white)]'

  const LEGEND_BASE =
    'os-fieldset__legend flex items-center gap-[4px] p-0 font-bold text-[var(--color-text-soft)]'

  // Above a plain group the heading sets it apart: small capitals, as a section title
  const LEGEND_PLAIN = 'mb-[4px] text-[0.85em] uppercase tracking-[0.03em]'

  // On a frame's edge the border already sets the group apart: a quieter label, one line high, so
  // the border runs through its middle
  const LEGEND_FRAMED = 'h-[1em] leading-none px-[4px] text-[0.8em]'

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
  export default defineComponent({
    name: 'OsFieldset',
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
    setup(props, { slots }) {
      return () => {
        const legendContent = slots.legend?.() ?? props.legend
        const children = [...(slots.default?.() ?? [])]
        if (legendContent) {
          const legendClass = cn(LEGEND_BASE, props.framed ? LEGEND_FRAMED : LEGEND_PLAIN)
          children.unshift(h('legend', { class: legendClass }, legendContent))
        }

        return h(
          'fieldset',
          { class: cn(FIELDSET_BASE, props.framed && FIELDSET_FRAMED) },
          children,
        )
      }
    },
  })
</script>

<style>
  /* :where() keeps the reset at 0 specificity: a consumer spacing its groups (margin on its own
     class) wins outright, which a utility class would not let it. */
  :where(.os-fieldset) {
    margin: 0;
  }
</style>
