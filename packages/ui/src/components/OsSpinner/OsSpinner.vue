<script lang="ts">
  import { defineComponent, getCurrentInstance, h, isVue2 } from 'vue-demi'

  import { cn, devWarn } from '#src/utils'

  import { SPINNER_SIZES } from './spinner.variants'

  import type { Size } from '#src/types'
  import type { ClassValue } from 'clsx'
  import type { PropType } from 'vue-demi'

  const SVG_ATTRS = {
    viewBox: '0 0 50 50',
    xmlns: 'http://www.w3.org/2000/svg',
  }

  const CIRCLE_ATTRS = {
    cx: '25',
    cy: '25',
    r: '20',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '4',
    'stroke-linecap': 'round',
  }

  const CIRCLE_STYLE =
    'transform-origin:25px 25px;animation:os-spinner-rotate 16s linear infinite,os-spinner-dash 1.5s ease-in-out infinite'

  function vueAttrs(attrs: Record<string, string>, style: string): Record<string, unknown> {
    /* v8 ignore start -- Vue 2 branch tested in webapp Jest tests */
    return isVue2 ? { attrs, style } : { ...attrs, style }
    /* v8 ignore stop */
  }

  function createSvg() {
    const circle = h('circle', vueAttrs(CIRCLE_ATTRS, CIRCLE_STYLE))
    return h('svg', vueAttrs(SVG_ATTRS, 'width:100%;height:100%;overflow:hidden'), [circle])
  }

  /**
   * Animated loading spinner with configurable size.
   * Inherits color from parent via `currentColor`.
   *
   * Semantic by default (`role="status"`), named by `aria-label`, which the app translates:
   * `<OsSpinner :aria-label="$t('loading')" />`. Without it a development warning names the
   * omission. Pass `aria-hidden="true"` to make it decorative (no role, no label).
   */
  // @vue/component -- vue-demi hides defineComponent from eslint-plugin-vue
  export default defineComponent({
    name: 'OsSpinner',
    inheritAttrs: false,
    props: {
      /** Accessible name of a semantic spinner, e.g. "Loading"; not used when decorative */
      ariaLabel: {
        type: String,
        default: undefined,
      },
      /** Spinner size (xs/sm/md/lg/xl/2xl) */
      size: {
        type: String as PropType<Size>,
        default: 'md',
      },
    },
    setup(props, { attrs }) {
      /* v8 ignore start -- Vue 2 only */
      const instance = isVue2 ? getCurrentInstance() : null
      /* v8 ignore stop */

      let warned = false
      function warnWithoutLabel(isDecorative: boolean) {
        if (!isDecorative && !props.ariaLabel && !warned) {
          warned = true
          devWarn(
            'OsSpinner',
            'a semantic spinner needs `aria-label`; pass `aria-hidden="true"` if it is decorative',
          )
        }
      }

      return () => {
        const sizeClass = SPINNER_SIZES[props.size]
        const svg = createSvg()

        /* v8 ignore start -- Vue 2 branch tested in webapp Jest tests */
        if (isVue2) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const proxy = instance?.proxy as any
          const parentClass = proxy?.$vnode?.data?.staticClass || ''
          const parentDynClass = proxy?.$vnode?.data?.class
          const parentAttrs = proxy?.$vnode?.data?.attrs || {}

          const isDecorative =
            String(parentAttrs['aria-hidden']) === 'true' || String(attrs['aria-hidden']) === 'true'
          const a11yAttrs = isDecorative
            ? { 'aria-hidden': 'true' }
            : { role: 'status', 'aria-label': props.ariaLabel }
          warnWithoutLabel(isDecorative)

          return h(
            'span',
            {
              class: cn('os-spinner inline-flex shrink-0', sizeClass, parentClass, parentDynClass),
              attrs: { ...parentAttrs, ...attrs, ...a11yAttrs },
            },
            [svg],
          )
        }
        /* v8 ignore stop */

        const {
          class: attrClass,
          'aria-hidden': ariaHidden,
          ...restAttrs
        } = attrs as Record<string, unknown>

        const isDecorative = String(ariaHidden) === 'true'
        const a11yAttrs = isDecorative
          ? { 'aria-hidden': 'true' as const }
          : { role: 'status' as const, 'aria-label': props.ariaLabel }
        warnWithoutLabel(isDecorative)

        return h(
          'span',
          {
            class: cn('os-spinner inline-flex shrink-0', sizeClass, attrClass as ClassValue),
            ...restAttrs,
            ...a11yAttrs,
          },
          [svg],
        )
      }
    },
  })
</script>
