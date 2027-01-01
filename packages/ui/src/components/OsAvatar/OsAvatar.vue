<script lang="ts">
  import { computed, defineComponent, h, onMounted, ref, watch } from 'vue-demi'

  import { IconEyeSlash } from '#src/components/OsIcon'
  import { useCallerClass } from '#src/utils/callerClass'
  import { elementData } from '#src/utils/elementData'
  import { eventProps } from '#src/utils/eventProps'
  import { iconNodes } from '#src/utils/iconNodes'

  import { AVATAR_IMAGE_SIZES, avatarVariants } from './avatar.variants'
  import { initials } from './initials'

  import type { AvatarSize } from './avatar.variants'
  import type { PropType } from 'vue-demi'

  // Centred by the height of the capitals, not by the font's ascent and descent. The avatar centres
  // it as a flexbox: moved by half its size (`-translate-1/2`), it was rounded up to a pixel too low
  const INITIALS_CLASS = 'os-avatar__initials [text-box:trim-both_cap_alphabetic]'
  const IMAGE_CLASS =
    'os-avatar__image absolute inset-0 size-full object-cover object-center bg-[var(--background-color-base,white)] transition-opacity duration-300'

  /**
   * Round picture of a person or a group. Without a picture, and until it has loaded, it shows
   * the initials of the name; without a name, an icon.
   *
   * @slot icon - Shown when there is no name; replaces the default icon
   */
  // @vue/component -- vue-demi hides defineComponent from eslint-plugin-vue
  export default defineComponent({
    name: 'OsAvatar',
    inheritAttrs: false,
    props: {
      /**
       * Whom the avatar shows: its accessible name, and the source of the initials. Without it the
       * avatar stands for someone unnamed and is decorative, unless it has an `aria-label`.
       */
      name: { type: String, default: undefined },
      /** URL of the picture */
      src: { type: String, default: undefined },
      /** Further sizes of the picture, as in `<img srcset>`, with widths (`a.jpg 320w`) */
      srcset: { type: String, default: undefined },
      /** Size of the avatar: `sm`, `md` (default), `lg` or `xl` */
      size: { type: String as PropType<AvatarSize>, default: 'md' },
      /**
       * `lazy` defers the picture until it is near the screen; `eager` is for an avatar that starts
       * hidden (`display: none`), where a deferred picture would never load.
       */
      loading: { type: String as PropType<'lazy' | 'eager'>, default: 'lazy' },
    },
    setup(props, { slots, attrs }) {
      const callerClass = useCallerClass(attrs)
      const image = ref<HTMLImageElement | null>(null)
      const loadedSrc = ref<string>()
      const failedSrc = ref<string>()

      const showImage = computed(() => !!props.src && failedSrc.value !== props.src)
      const loaded = computed(() => showImage.value && loadedSrc.value === props.src)

      watch(
        () => props.src,
        () => {
          // A new URL deserves a fresh attempt, also one that failed before
          loadedSrc.value = undefined
          failedSrc.value = undefined
        },
      )

      onMounted(() => {
        // A picture from the server's markup may have loaded before its listeners were attached
        if (image.value?.complete && image.value.naturalWidth > 0) {
          loadedSrc.value = props.src
        }
      })

      const renderImage = () => {
        const { src } = props
        return h(
          'img',
          elementData({
            // A reused <img> keeps showing the previous picture until the new one has loaded, and
            // for a host that never answers that is the previous person's face
            key: src,
            ref: image,
            class: [IMAGE_CLASS, loaded.value ? 'opacity-100' : 'opacity-0'],
            src,
            srcset: props.srcset,
            sizes: props.srcset ? AVATAR_IMAGE_SIZES[props.size] : undefined,
            // The avatar itself carries the name
            alt: '',
            loading: props.loading,
            fetchpriority: 'low',
            ...eventProps({
              // Only for the current picture: a replaced one may still report late
              load: () => {
                if (props.src === src) {
                  loadedSrc.value = src
                }
              },
              error: () => {
                if (props.src === src) {
                  failedSrc.value = src
                }
              },
            }),
          }),
        )
      }

      const renderFallback = () =>
        props.name
          ? h(
              'span',
              elementData({
                class: INITIALS_CLASS,
                'aria-hidden': 'true',
              }),
              [initials(props.name)],
            )
          : h('span', { class: 'os-avatar__icon inline-flex' }, iconNodes(slots.icon, IconEyeSlash))

      return () => {
        const label = (attrs['aria-label'] as string | undefined) ?? props.name
        return h(
          'span',
          elementData({
            ...(label ? { role: 'img', 'aria-label': label } : {}),
            ...attrs,
            class: callerClass(
              'os-avatar',
              // For brands, as are the classes of the initials and the icon
              !loaded.value && 'os-avatar--no-image',
              avatarVariants({ size: props.size, loaded: loaded.value }),
            ),
          }),
          [renderFallback(), ...(showImage.value ? [renderImage()] : [])],
        )
      }
    },
  })
</script>
