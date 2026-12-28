<script lang="ts">
  import { computed, defineComponent, getCurrentInstance, h, isVue2 } from 'vue-demi'

  import OsSpinner from '#src/components/OsSpinner/OsSpinner.vue'
  import { cn, shownNodes } from '#src/utils'

  import { buttonVariants, DISABLED_LINK_CLASSES } from './button.variants'

  import type { ButtonAppearance, ButtonSize, ButtonVariants } from './button.variants'
  import type { Component, PropType } from 'vue-demi'

  /**
   * Flexible button component with optional icon slot.
   *
   * Use the `as` prop to render as a different element or component (e.g. nuxt-link)
   * without creating a dependency on any router library:
   *
   * ```vue
   * <os-button :as="NuxtLink" to="/groups">Groups</os-button>
   * <os-button as="a" href="/external">External</os-button>
   * ```
   *
   * @slot default - Button content (text or HTML)
   * @slot icon - Optional icon (rendered left of text). Use aria-label for icon-only buttons.
   * @slot suffix - Optional trailing content (rendered right of text). Icons, badges, chevrons etc.
   */

  // Fixed in both directions: a round button never grows with its content
  const CIRCLE_SIZES: Record<ButtonSize, string> = {
    sm: 'h-6.5 w-6.5',
    md: 'h-9 min-h-0 w-9',
    lg: 'h-12 min-h-0 w-12',
    xl: 'h-14 min-h-0 w-14',
  }

  // An icon alone in a round button follows the button, about half its height; next to text or a
  // suffix it stays `1.2em` of the text, which grows slower than the button (26px → 56px, text
  // 12px → 20px). A text size rather than a height, so everything sized in `em` follows: a bare SVG, OsIcon and
  // an OsIcon with an explicit size (1.2em: 14 / 19 / 24 / 29px)
  const CIRCLE_ICON_CLASS: Record<ButtonSize, string> = {
    sm: 'text-xs',
    md: 'text-base',
    lg: 'text-xl',
    xl: 'text-2xl',
  }

  const SLOT_BASE =
    'inline-flex items-center shrink-0 h-[1.2em] [&>svg]:h-full [&>svg]:w-auto [&>svg]:fill-current'
  const ICON_CLASS = `os-button__icon ${SLOT_BASE}`
  const SUFFIX_CLASS = `os-button__suffix ${SLOT_BASE}`

  const SPINNER_PX: Record<ButtonSize, number> = { sm: 24, md: 32, lg: 40, xl: 46 }

  // Decorative: the button keeps its own text. Vue 2 reads attributes only from `attrs`; a
  // top-level `aria-hidden` never reached the spinner there, which then counted as semantic.
  const DECORATIVE = { 'aria-hidden': 'true' }

  // For a disabled link: runs first, in the capture phase, so neither the browser, nor the router,
  // nor the caller's own listener acts on the click. Enter on the link is a click, too.
  function blockClick(event: Event) {
    event.preventDefault()
    event.stopImmediatePropagation()
  }

  function createSpinner(px: number, center: string) {
    return h(OsSpinner, {
      class: `os-button__spinner absolute ${center}`,
      style: `width:${px}px;height:${px}px`,
      .../* v8 ignore next -- Vue 2 */ (isVue2 ? { attrs: DECORATIVE } : DECORATIVE),
    })
  }

  // @vue/component -- vue-demi hides defineComponent from eslint-plugin-vue
  export default defineComponent({
    name: 'OsButton',
    inheritAttrs: false,
    props: {
      /**
       * Element or component to render as (e.g. 'a', NuxtLink, RouterLink).
       * Note: `type` applies only when as="button" (default).
       */
      as: {
        type: [String, Object, Function] as PropType<string | Component>,
        default: 'button',
      },
      /** Semantic colour: `default`, `primary`, `secondary`, `danger`, `warning`, `success`, `info`. */
      variant: {
        type: String as PropType<ButtonVariants['variant']>,
        default: 'default',
      },
      /** Fill style: `filled` (solid background), `outline` (border only) or `ghost` (text only). */
      appearance: {
        type: String as PropType<ButtonVariants['appearance']>,
        default: 'filled',
      },
      /** Minimum height, padding and font size: `sm`, `md`, `lg`, `xl`; `sm` keeps its label on one line. */
      size: {
        type: String as PropType<ButtonVariants['size']>,
        default: 'md',
      },
      /** Stretches the button to the width of its container. */
      fullWidth: {
        type: Boolean,
        default: false,
      },
      /** Native button type; applies only when rendered as a `button`. */
      type: {
        type: String as PropType<'button' | 'submit' | 'reset'>,
        default: 'button',
      },
      /**
       * Disables the button. A link has no `disabled`: it gets `aria-disabled` and the same look, and
       * a click on it does nothing. It stays in the tab order, so it can still be found.
       */
      disabled: {
        type: Boolean,
        default: false,
      },
      /** Round, square-sized button for an icon alone; give it an `aria-label`. */
      circle: {
        type: Boolean,
        default: false,
      },
      /** Shows a spinner over the content and disables the button meanwhile, as `disabled` does. */
      loading: {
        type: Boolean,
        default: false,
      },
    },
    setup(props, { slots, attrs }) {
      const variantClasses = computed(() =>
        buttonVariants({
          variant: props.variant,
          appearance: props.appearance,
          size: props.size,
          fullWidth: props.fullWidth,
        }),
      )

      /* v8 ignore start -- Vue 2 only */
      const instance = isVue2 ? getCurrentInstance() : null
      /* v8 ignore stop */

      return () => {
        // Only what shows counts: a slot whose `v-if` is false still hands back a comment (and
        // the line breaks around it), and the wrapper with its gap would render around nothing.
        const iconContent = shownNodes(slots.icon?.())
        const defaultContent = slots.default?.()
        const suffixContent = shownNodes(slots.suffix?.())
        const hasIcon = iconContent.length > 0
        const hasSuffix = suffixContent.length > 0
        const hasText = shownNodes(defaultContent).length > 0

        const size = props.size as ButtonSize
        const spinnerPx = SPINNER_PX[size] // eslint-disable-line security/detect-object-injection
        const isSmall = props.circle || size === 'sm'
        const isLoading = props.loading
        const isDisabled = props.disabled || isLoading

        // --- Build inner children (icon + text) ---
        const innerChildren: ReturnType<typeof h>[] = []

        if (hasIcon) {
          const iconChildren = isLoading
            ? [
                ...iconContent,
                createSpinner(spinnerPx, 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2'),
              ]
            : iconContent
          innerChildren.push(
            h(
              'span',
              {
                class: cn(
                  ICON_CLASS,
                  props.circle && !hasText && !hasSuffix && CIRCLE_ICON_CLASS[size], // eslint-disable-line security/detect-object-injection
                  !isSmall && (hasText || hasSuffix ? '-ml-1' : '-mx-1'),
                  isLoading && 'relative overflow-visible',
                ),
              },
              iconChildren,
            ),
          )
        }

        // Filtered only to ask whether there is text; rendered as given. Unlike the icon and suffix,
        // whose wrappers hold nothing else, the label's comments and spaces are part of how the
        // caller wrote it — dropping the blank text between two words' elements would join them.
        if (defaultContent && hasText) {
          innerChildren.push(...(defaultContent as ReturnType<typeof h>[]))
        }

        if (hasSuffix) {
          innerChildren.push(
            h(
              'span',
              {
                class: cn(
                  SUFFIX_CLASS,
                  !isSmall && (hasText || hasIcon ? '-mr-1' : '-mx-1'),
                  isLoading && 'relative overflow-visible',
                ),
              },
              suffixContent,
            ),
          )
        }

        const contentWrapper = h(
          'span',
          {
            class: cn(
              'inline-flex items-center',
              (((hasIcon || hasSuffix) && hasText) || (hasIcon && hasSuffix)) &&
                (isSmall ? 'gap-1' : 'gap-2'),
            ),
          },
          innerChildren,
        )

        const children =
          isLoading && !hasIcon
            ? [contentWrapper, createSpinner(spinnerPx, 'inset-0 m-auto')]
            : [contentWrapper]

        const tag = props.as
        const isNativeButton = tag === 'button'
        const isDisabledLink = isDisabled && !isNativeButton

        const buttonClass = cn(
          'os-button',
          variantClasses.value,
          props.circle && 'rounded-full p-0',
          props.circle && CIRCLE_SIZES[size], // eslint-disable-line security/detect-object-injection
          isDisabledLink && DISABLED_LINK_CLASSES[props.appearance as ButtonAppearance],
        )

        const buttonData: Record<string, unknown> = {
          'data-variant': props.variant,
          'data-appearance': props.appearance,
          'aria-busy': isLoading || undefined,
        }

        if (isNativeButton) {
          buttonData.type = props.type
          buttonData.disabled = isDisabled || undefined
        } else if (isDisabled) {
          buttonData['aria-disabled'] = 'true'
        }

        /* v8 ignore start -- Vue 2 branch tested in webapp Jest tests */
        if (isVue2) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const proxy = instance?.proxy as any
          const listeners = proxy?.$listeners || {}
          const parentClass = proxy?.$vnode?.data?.staticClass || ''
          const parentDynClass = proxy?.$vnode?.data?.class
          // A component (`nuxt-link`, `RouterLink`) hears native events only through `nativeOn`, and an
          // element must not have that
          const isElement = typeof tag === 'string' && /^[a-z]+$/.test(tag)
          const blocked = isElement
            ? { on: { ...listeners, '!click': blockClick } }
            : { nativeOn: { '!click': blockClick } }

          return h(
            tag,
            {
              // Merged like the Vue 3 branch below, not just listed: the caller's utilities must
              // win over the button's own. Listed, `absolute` from the caller sat beside the base
              // `relative`, and the stylesheet's order let `relative` win — a modal's close
              // button dropped from its corner onto a line of its own.
              class: cn(buttonClass, parentClass, parentDynClass),
              attrs: { ...buttonData, ...attrs },
              on: listeners,
              ...(isDisabledLink && blocked),
            },
            children,
          )
        }
        /* v8 ignore stop */

        const { class: attrClass, ...restAttrs } = attrs as Record<string, unknown>
        const nodeProps = {
          ...buttonData,
          class: cn(buttonClass, attrClass || ''),
          ...restAttrs,
          ...(isDisabledLink ? { onClickCapture: blockClick } : {}),
        }
        // Components expect slot functions; HTML elements accept VNode arrays
        return typeof tag === 'string'
          ? h(tag, nodeProps, children)
          : h(tag, nodeProps, { default: () => children })
      }
    },
  })
</script>
