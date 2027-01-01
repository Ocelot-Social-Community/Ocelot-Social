<script lang="ts">
  import { defineComponent, h, isVue2 } from 'vue-demi'

  import { useCallerClass } from '#src/utils/callerClass'
  import { elementData } from '#src/utils/elementData'

  // `[:where(&)]:relative` has no specificity: a consumer that positions the ribbon itself (e.g. the
  // webapp's `.post-detail-ribbon { position: absolute }`) always wins. It is only the fallback that
  // anchors the fold below to the ribbon.
  const RIBBON_CLASS = [
    'os-ribbon [:where(&)]:relative',
    'p-[var(--os-ribbon-padding,6px)] rounded-l-[var(--os-ribbon-radius,2px)]',
    'text-[color:var(--os-ribbon-color,rgb(255,255,255))]',
    'text-[length:var(--os-ribbon-font-size,0.7rem)] font-[number:var(--os-ribbon-font-weight,600)]',
  ].join(' ')

  // The folded corner: a triangle of borders right below the ribbon, in its own text colour.
  // Borders are in px like Tailwind's: the browser rounds them down to whole pixels, in rem the
  // fold would lose a third of its size at the webapp's 15px root
  const FOLD_CLASS = [
    'before:absolute before:top-full before:right-0 before:border-solid',
    'before:border-[length:var(--os-ribbon-shadow-size,3px)] before:border-r-4',
    'before:border-transparent before:border-t-current before:border-l-current',
  ].join(' ')

  // The literal fallbacks are only seen without the app's tokens (Storybook, axe). Those of article
  // and event are deliberately darker than the app's --color-ribbon-* colours, which are under 4.5:1
  // with white text.
  // Pinned reads --color-ribbon-announcement and its shadow; both default to the shared warning
  // colour, so a brand overriding that re-themes this ribbon too.
  const COLORS = {
    article:
      'bg-[var(--os-ribbon-bg,var(--color-ribbon-article,rgb(0,119,182)))] before:text-[color:var(--os-ribbon-bg-shadow,var(--color-ribbon-article-shadow,#0064a3))]',
    event:
      'bg-[var(--os-ribbon-event-bg,var(--color-ribbon-event,rgb(111,66,193)))] before:text-[color:var(--os-ribbon-event-bg-shadow,var(--color-ribbon-event-shadow,#6001ff))]',
    pinned:
      'bg-[var(--os-ribbon-pinned-bg,var(--color-ribbon-announcement,var(--color-warning,rgb(230,121,25))))] before:text-[color:var(--os-ribbon-pinned-bg-shadow,var(--color-ribbon-announcement-shadow,color-mix(in_srgb,var(--color-warning,rgb(230,121,25)),black_20%)))]',
  }

  function colorsOf(props: { type: string; pinned: boolean }) {
    if (props.pinned) {
      return COLORS.pinned
    }
    return props.type === 'Event' ? COLORS.event : COLORS.article
  }

  /**
   * Small corner ribbon indicating a post's type (e.g. "Article", "Event").
   * Pure presentation — background color and the diagonal shadow triangle are
   * driven by the `type`/`pinned` props. Positioning within the host layout
   * (e.g. absolute placement on a card corner) is left to the consumer, via
   * its own class/style on the component root.
   */
  // @vue/component -- vue-demi hides defineComponent from eslint-plugin-vue
  export default defineComponent({
    name: 'OsRibbon',
    inheritAttrs: false,
    props: {
      /** The word on the ribbon */
      label: { type: String, required: true },
      /** Post type driving the ribbon's background color (e.g. 'Event') */
      type: { type: String, default: '' },
      /** Pinned/announcement styling — takes precedence over `type` */
      pinned: { type: Boolean, default: false },
    },
    setup(props, { attrs }) {
      const callerClass = useCallerClass(attrs)

      return () =>
        h(
          // Not <aside> — that carries an implicit "complementary" landmark
          // role, and a feed with dozens of post teasers would then expose
          // dozens of meaningless landmarks to screen-reader landmark
          // navigation. This is a purely decorative type badge, not a region.
          'div',
          elementData({
            ...attrs,
            // `ribbon`, `--pinned` and `eventBg` are what the webapp's own Ribbon carried before this
            // component replaced it. A brand stylesheet written against them (`.ribbon.--pinned`,
            // `.ribbon.eventBg`) keeps working; new styling belongs in the --color-ribbon-* tokens.
            class: callerClass(
              RIBBON_CLASS,
              FOLD_CLASS,
              colorsOf(props),
              'ribbon',
              props.type === 'Event' && 'os-ribbon--event eventBg',
              props.pinned && 'os-ribbon--pinned --pinned',
            ),
          }),
          [
            h(
              'p',
              { class: 'os-ribbon__text m-0' },
              /* v8 ignore next -- Vue 2 */ isVue2 ? [props.label] : props.label,
            ),
          ],
        )
    },
  })
</script>
