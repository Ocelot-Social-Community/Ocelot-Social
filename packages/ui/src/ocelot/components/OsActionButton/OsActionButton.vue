<script lang="ts">
  import { computed, defineComponent, h, isVue2 } from 'vue-demi'

  import OsButton from '#src/components/OsButton/OsButton.vue'
  import OsIcon from '#src/components/OsIcon/OsIcon.vue'
  import { useCallerClass } from '#src/utils/callerClass'
  import { elementData } from '#src/utils/elementData'

  import type { ButtonSize, ButtonVariants } from '#src/components/OsButton/button.variants'
  import type { Component, PropType } from 'vue-demi'

  // The wrapper takes the button's text size, so the badge scales with the button in `em`: its text
  // is 0.72em of the button's, its diameter 2.08em of its own text (1.5em of the button's): 18px at
  // 'sm', 24px at 'md', 27px at 'lg', 30px at 'xl'
  const WRAPPER_TEXT: Record<ButtonSize, string> = {
    sm: 'text-xs',
    md: 'text-base',
    lg: 'text-lg',
    xl: 'text-xl',
  }

  const BADGE_CLASS = [
    'os-action-button__count',
    'absolute top-0 -right-2.25 -translate-y-1/2 flex items-center justify-center select-none',
    'h-[2.08em] min-w-[2.08em] px-0.5 rounded-full border text-[0.72em]',
    'text-[var(--os-action-button-color,var(--color-primary))]',
    'border-[var(--os-action-button-color,var(--color-primary))]',
    'bg-[var(--os-action-button-bg,var(--color-primary-contrast))]',
  ].join(' ')

  /**
   * Circular icon button with a count badge.
   * Used for actions like "shout" or "observe" where a count is displayed.
   *
   * @slot icon - Custom icon content (overrides the `icon` prop)
   * @event click - The button was clicked. No payload
   */
  // @vue/component -- vue-demi hides defineComponent from eslint-plugin-vue
  export default defineComponent({
    name: 'OsActionButton',
    inheritAttrs: false,
    props: {
      /** Number displayed in the badge */
      count: { type: Number, required: true },
      /** Accessible label for screen readers (icon-only button) */
      ariaLabel: { type: String, required: true },
      /** Icon component or render function */
      icon: { type: [Object, Function] as PropType<Component>, required: true },
      /** Button size, same scale as OsButton's own `size` prop */
      size: { type: String as PropType<ButtonVariants['size']>, default: 'md' },
      /**
       * The state of a toggle: announced as `aria-pressed`, and shown as filled or outline. Leave it
       * out for a button that toggles nothing.
       */
      pressed: { type: Boolean, default: undefined },
      /** Fill style: `filled`, `outline` or `ghost`. Without it, `pressed` decides. */
      appearance: { type: String as PropType<ButtonVariants['appearance']>, default: undefined },
      /** Disables the button */
      disabled: { type: Boolean, default: false },
      /** Shows loading spinner */
      loading: { type: Boolean, default: false },
    },
    // eslint-disable-next-line vue/no-shadow-native-events -- declared in emits, so no native fallthrough (#11642)
    emits: ['click'],
    setup(props, { slots, attrs, emit }) {
      const callerClass = useCallerClass(attrs)

      const appearance = computed(() => props.appearance ?? (props.pressed ? 'filled' : 'outline'))
      // As a string: Vue 2 drops an attribute that is `false`, and the button would no longer be a toggle
      const ariaPressed = computed(() =>
        typeof props.pressed === 'boolean' ? String(props.pressed) : undefined,
      )

      return () => {
        const iconSlot = slots.icon?.() || [
          h(
            OsIcon,
            /* v8 ignore next -- Vue 2 */ isVue2
              ? { props: { icon: props.icon } }
              : { icon: props.icon },
          ),
        ]

        const button = h(
          OsButton,
          /* v8 ignore start -- Vue 2 branch tested in webapp Jest tests */
          isVue2
            ? {
                props: {
                  variant: 'primary',
                  appearance: appearance.value,
                  size: props.size,
                  loading: props.loading,
                  disabled: props.disabled,
                  circle: true,
                },
                attrs: { 'aria-label': props.ariaLabel, 'aria-pressed': ariaPressed.value },
                // eslint-disable-next-line vue/no-shadow-native-events -- declared in emits, so no native fallthrough (#11642)
                on: { click: () => emit('click') },
              }
            : /* v8 ignore stop */ {
                variant: 'primary',
                appearance: appearance.value,
                size: props.size,
                loading: props.loading,
                disabled: props.disabled,
                circle: true,
                'aria-label': props.ariaLabel,
                'aria-pressed': ariaPressed.value,
                // eslint-disable-next-line vue/no-shadow-native-events -- declared in emits, so no native fallthrough (#11642)
                onClick: () => emit('click'),
              },
          /* v8 ignore next -- Vue 2 */ isVue2 ? iconSlot : { icon: () => iconSlot },
        )

        const badge = h(
          'div',
          // The label names the count already
          elementData({ class: BADGE_CLASS, 'aria-hidden': 'true' }),
          /* v8 ignore next -- Vue 2 */ isVue2 ? [String(props.count)] : String(props.count),
        )

        return h(
          'div',
          elementData({
            ...attrs,
            class: callerClass(
              'os-action-button relative inline-flex items-center justify-center',
              WRAPPER_TEXT[props.size as ButtonSize],
            ),
          }),
          [button, badge],
        )
      }
    },
  })
</script>
