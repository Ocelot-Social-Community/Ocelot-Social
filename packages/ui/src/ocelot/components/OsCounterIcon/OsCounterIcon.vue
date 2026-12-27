<script lang="ts">
  import { computed, defineComponent, h, isVue2 } from 'vue-demi'

  import OsIcon from '#src/components/OsIcon/OsIcon.vue'
  import { cn } from '#src/utils'

  import type { Component, PropType } from 'vue-demi'

  // `will-change-transform` gives the count its own layer: otherwise the browser rounds pill and
  // number to whole pixels separately, and the number is off-centre depending on the position
  const COUNT_CLASS =
    'os-counter-icon__count absolute -top-1 right-0 translate-x-1/2 will-change-transform inline-flex items-center justify-center h-3.5 min-w-3.5 box-border rounded-full'
  // Centred by the height of the digits, not by the font's ascent and descent. The space beside the
  // number is `em` of its whole-pixel text size, so it is whole pixels too, at any root font size
  const COUNT_TEXT_CLASS = 'mx-[0.2em] text-2xs/none [text-box:trim-both_cap_alphabetic]'

  const COUNT_COLORS = {
    primary:
      'text-[var(--os-counter-icon-color,var(--color-primary-contrast))] bg-[var(--os-counter-icon-bg,var(--color-primary-fill,var(--color-primary)))]',
    danger:
      'os-counter-icon__count--danger text-[var(--os-counter-icon-color,var(--color-primary-contrast))] bg-[var(--os-counter-icon-danger-bg,var(--color-danger-fill,var(--color-danger)))]',
    soft: 'os-counter-icon__count--soft text-[var(--os-counter-icon-soft-color,var(--color-text-soft))] bg-[var(--os-counter-icon-soft-bg,var(--color-default))]',
  }

  /**
   * Icon with a positioned counter badge.
   * Used for notification counts, comment counts, and similar indicators.
   * The badge appears only when count > 0 and caps at 99+.
   */
  // @vue/component -- vue-demi hides defineComponent from eslint-plugin-vue
  export default defineComponent({
    name: 'OsCounterIcon',
    props: {
      /** Icon component or render function */
      icon: { type: [Object, Function] as PropType<Component>, required: true },
      /** Number to display in the badge */
      count: { type: Number, required: true },
      /** Use danger color for the badge */
      danger: { type: Boolean, default: false },
      /** Use soft/muted color for the badge */
      soft: { type: Boolean, default: false },
    },
    setup(props) {
      const cappedCount = computed(() => (props.count <= 99 ? String(props.count) : '99+'))

      const countClass = computed(() => {
        if (props.soft) {
          return cn(COUNT_CLASS, COUNT_COLORS.soft)
        }
        return cn(COUNT_CLASS, props.danger ? COUNT_COLORS.danger : COUNT_COLORS.primary)
      })

      return () => {
        const icon = h(
          OsIcon,
          /* v8 ignore next -- Vue 2 */ isVue2
            ? { props: { icon: props.icon } }
            : { icon: props.icon },
        )

        const children = [icon]

        if (props.count > 0) {
          children.push(
            h('span', { class: countClass.value }, [
              h(
                'span',
                { class: COUNT_TEXT_CLASS },
                /* v8 ignore next -- Vue 2 */ isVue2 ? [cappedCount.value] : cappedCount.value,
              ),
            ]),
          )
        }

        return h('span', { class: 'os-counter-icon relative inline-flex' }, children)
      }
    },
  })
</script>
