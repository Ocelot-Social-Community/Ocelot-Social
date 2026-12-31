<script lang="ts">
  import { computed, defineComponent, h, isVue2 } from 'vue-demi'

  import { cn } from '#src/utils'
  import { useCallerClass } from '#src/utils/callerClass'
  import { cappedCount } from '#src/utils/cappedCount'
  import { elementData } from '#src/utils/elementData'
  import { useRequiredIcon } from '#src/utils/iconNodes'

  import type { Component, PropType } from 'vue-demi'

  // `will-change-transform` gives the count its own layer: otherwise the browser rounds pill and
  // number to whole pixels separately, and the number is off-centre depending on the position
  const COUNT_CLASS =
    'os-counter-icon__count absolute -top-1 right-0 translate-x-1/2 will-change-transform inline-flex items-center justify-center h-3.5 min-w-3.5 box-border rounded-full'
  // Centred by the height of the digits, not by the font's ascent and descent. The space beside the
  // number is `em` of its whole-pixel text size, so it is whole pixels too, at any root font size
  const COUNT_TEXT_CLASS = 'mx-[0.2em] text-2xs/none [text-box:trim-both_cap_alphabetic]'

  export type CounterIconVariant = 'default' | 'primary' | 'danger'

  const COUNT_COLORS: Record<CounterIconVariant, string> = {
    primary:
      'text-[var(--os-counter-icon-color,var(--color-primary-contrast))] bg-[var(--os-counter-icon-bg,var(--color-primary-fill,var(--color-primary)))]',
    danger:
      'os-counter-icon__count--danger text-[var(--os-counter-icon-color,var(--color-primary-contrast))] bg-[var(--os-counter-icon-danger-bg,var(--color-danger-fill,var(--color-danger)))]',
    // `soft` in the class and the variables is the prop's former name: brands may style with them
    default:
      'os-counter-icon__count--soft text-[var(--os-counter-icon-soft-color,var(--color-text-soft))] bg-[var(--os-counter-icon-soft-bg,var(--color-default))]',
  }

  /**
   * Icon with a positioned counter badge.
   * Used for notification counts, comment counts, and similar indicators.
   * The badge appears only when count > 0 and caps at 99+.
   *
   * @slot icon - The icon; replaces the `icon` prop. One of the two is needed
   */
  // @vue/component -- vue-demi hides defineComponent from eslint-plugin-vue
  export default defineComponent({
    name: 'OsCounterIcon',
    inheritAttrs: false,
    props: {
      /** Icon component or render function, a shorthand for the slot `icon` */
      icon: { type: [Object, Function] as PropType<Component>, default: undefined },
      /** Number to display in the badge */
      count: { type: Number, required: true },
      /** Colour of the badge: `primary`, `danger` for what is unread, `default` (neutral) for figures. */
      variant: { type: String as PropType<CounterIconVariant>, default: 'primary' },
    },
    setup(props, { slots, attrs }) {
      const callerClass = useCallerClass(attrs)
      const requiredIcon = useRequiredIcon('OsCounterIcon')

      const countClass = computed(() => cn(COUNT_CLASS, COUNT_COLORS[props.variant]))

      return () => {
        const children = [...requiredIcon(slots.icon, props.icon)]

        if (props.count > 0) {
          const text = cappedCount(props.count)
          children.push(
            h('span', { class: countClass.value }, [
              h(
                'span',
                { class: COUNT_TEXT_CLASS },
                /* v8 ignore next -- Vue 2 */ isVue2 ? [text] : text,
              ),
            ]),
          )
        }

        return h(
          'span',
          elementData({ ...attrs, class: callerClass('os-counter-icon relative inline-flex') }),
          children,
        )
      }
    },
  })
</script>
