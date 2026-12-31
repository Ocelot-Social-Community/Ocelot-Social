<script lang="ts">
  import { computed, defineComponent, h, isVue2 } from 'vue-demi'

  import OsButton from '#src/components/OsButton/OsButton.vue'
  import OsIcon from '#src/components/OsIcon/OsIcon.vue'
  import { useCallerClass } from '#src/utils/callerClass'
  import { elementData } from '#src/utils/elementData'

  import type { ButtonVariants } from '#src/components/OsButton/button.variants'
  import type { Component, PropType } from 'vue-demi'

  /**
   * Circular button with a label below it.
   * Used for filter toggles and categorized actions.
   *
   * @slot icon - Custom icon content (overrides the `icon` prop)
   * @event click - The button was clicked. Payload: the native event
   */
  // @vue/component -- vue-demi hides defineComponent from eslint-plugin-vue
  export default defineComponent({
    name: 'OsLabeledButton',
    inheritAttrs: false,
    props: {
      /** Icon component or render function */
      icon: { type: [Object, Function] as PropType<Component>, required: true },
      /** Text label displayed below the button */
      label: { type: String, required: true },
      /**
       * The state of a toggle: announced as `aria-pressed`, and shown as filled or outline. Leave it
       * out for a button that toggles nothing.
       */
      pressed: { type: Boolean, default: undefined },
      /** Fill style: `filled`, `outline` or `ghost`. Without it, `pressed` decides. */
      appearance: { type: String as PropType<ButtonVariants['appearance']>, default: undefined },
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
                  circle: true,
                },
                attrs: { 'aria-label': props.label, 'aria-pressed': ariaPressed.value },
                // eslint-disable-next-line vue/no-shadow-native-events -- declared in emits, so no native fallthrough (#11642)
                on: { click: (e: Event) => emit('click', e) },
              }
            : /* v8 ignore stop */ {
                variant: 'primary',
                appearance: appearance.value,
                circle: true,
                'aria-label': props.label,
                'aria-pressed': ariaPressed.value,
                // eslint-disable-next-line vue/no-shadow-native-events -- declared in emits, so no native fallthrough (#11642)
                onClick: (e: Event) => emit('click', e),
              },
          /* v8 ignore next -- Vue 2 */ isVue2 ? iconSlot : { icon: () => iconSlot },
        )

        const label = h(
          'span',
          // Read once: the button carries the label as its name
          elementData({
            class: 'os-labeled-button__label mt-2 text-sm text-center',
            'aria-hidden': 'true',
          }),
          /* v8 ignore next -- Vue 2 */ isVue2 ? [props.label] : props.label,
        )

        return h(
          'div',
          elementData({
            ...attrs,
            class: callerClass('os-labeled-button flex flex-col items-center'),
          }),
          [button, label],
        )
      }
    },
  })
</script>
