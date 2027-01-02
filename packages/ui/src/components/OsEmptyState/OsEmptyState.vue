<script lang="ts">
  import { defineComponent, h } from 'vue-demi'

  import { useCallerClass } from '#src/utils/callerClass'
  import { elementData } from '#src/utils/elementData'
  import { shownNodes } from '#src/utils/slotContent'

  import { emptyStateVariants } from './empty-state.variants'

  import type { EmptyStateAppearance, EmptyStateSize } from './empty-state.variants'
  import type { PropType } from 'vue-demi'

  /**
   * Stands where content would be: a list without entries, a search without results, or something
   * that could not be loaded. A picture, a message, and what can be done about it.
   *
   * The picture is decoration, the message says it all: screen readers skip it.
   *
   * @slot image - An inline picture instead of `src`, e.g. one that has to show without a connection
   * @slot default - Below the message, e.g. the cause or a button
   */
  // @vue/component -- vue-demi hides defineComponent from eslint-plugin-vue
  export default defineComponent({
    name: 'OsEmptyState',
    inheritAttrs: false,
    props: {
      /** What is missing, or what went wrong */
      message: { type: String, default: undefined },
      /** URL of a picture above the message */
      src: { type: String, default: undefined },
      /** The space above and below it: `sm`, `md`, `lg` (default) or `xl` */
      size: { type: String as PropType<EmptyStateSize>, default: 'lg' },
      /** `outline` draws a dashed frame on a soft ground around it, `ghost` (default) nothing */
      appearance: { type: String as PropType<EmptyStateAppearance>, default: 'ghost' },
    },
    setup(props, { slots, attrs }) {
      const callerClass = useCallerClass(attrs)

      const renderPicture = () => {
        const picture = shownNodes(slots.image?.())
        if (picture.length > 0) {
          return [
            h(
              'span',
              elementData({ class: 'os-empty-state__image inline-flex', 'aria-hidden': 'true' }),
              picture,
            ),
          ]
        }
        return props.src
          ? [
              h(
                'img',
                elementData({ class: 'os-empty-state__image w-20', src: props.src, alt: '' }),
              ),
            ]
          : []
      }

      return () => {
        const picture = renderPicture()
        const more = shownNodes(slots.default?.())
        return h(
          'div',
          elementData({
            ...attrs,
            class: callerClass(
              'os-empty-state',
              emptyStateVariants({ size: props.size, appearance: props.appearance }),
            ),
          }),
          [
            ...picture,
            ...(props.message
              ? [
                  h(
                    'p',
                    {
                      class: [
                        'os-empty-state__message m-0 text-[var(--text-color-soft,inherit)]',
                        picture.length > 0 && 'mt-4',
                      ],
                    },
                    [props.message],
                  ),
                ]
              : []),
            ...(more.length > 0 ? [h('div', { class: 'os-empty-state__more mt-4' }, more)] : []),
          ],
        )
      }
    },
  })
</script>
