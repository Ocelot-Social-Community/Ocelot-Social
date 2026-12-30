<script lang="ts">
  import {
    computed,
    defineComponent,
    getCurrentInstance,
    h,
    isVue2,
    onMounted,
    ref,
    warn,
    watch,
  } from 'vue-demi'

  import { cn } from '#src/utils'
  import { renderCloseButton } from '#src/utils/closeButton'
  import { trapFocus, useBodyScrollLock, useDialogFocus, useEscapeKey } from '#src/utils/dialog'
  import { elementData } from '#src/utils/elementData'

  import { modalPanelVariants } from './modal.variants'

  import type { ModalSize } from './modal.variants'
  import type { PropType } from 'vue-demi'

  let lastId = 0

  /**
   * Modal dialog component with backdrop, focus trap, and body scroll lock.
   *
   * Focus moves into the dialog on open (to the element marked with `data-autofocus`,
   * otherwise to the panel itself), stays trapped inside while open, and returns to the
   * previously focused element on close.
   *
   * All texts are props, the library ships no translations: `closeLabel` always, `ariaLabel` when
   * there is no `title` (a development warning names the omission).
   *
   * The `footer` scoped slot holds the actions and receives `{ confirm, cancel }`; without it the
   * modal has no footer. For a plain yes/no question use `OsConfirmDialog`.
   *
   * Vue 2: `<os-modal :open.sync="show" />`
   * Vue 3: `<os-modal v-model:open="show" />`
   *
   * @slot default - Modal body content
   * @slot footer - Custom footer (scoped: { confirm, cancel })
   * @event update:open - With `false` when the modal closes, for `v-model:open` (Vue 2: `:open.sync`)
   * @event confirm - `confirm()` of the footer slot was called
   * @event cancel - The modal was cancelled: by `cancel()` of the footer slot, close button, Escape or backdrop
   * @event close - The modal closes. Payload: what closed it, `'confirm'`, `'cancel'`, `'close'` (button) or
   *   `'backdrop'` (also Escape)
   * @event opened - `open` became true, also when mounted open. Fires before the modal is rendered: wait for
   *   `nextTick` to reach its content
   */
  // @vue/component -- vue-demi hides defineComponent from eslint-plugin-vue
  export default defineComponent({
    name: 'OsModal',
    inheritAttrs: false,
    props: {
      /** Whether the modal is open */
      open: {
        type: Boolean,
        default: false,
      },
      /** Modal title displayed in the header */
      title: {
        type: String,
        default: null,
      },
      /** Accessible name of the dialog; needed when there is no visible `title` */
      ariaLabel: {
        type: String,
        default: undefined,
      },
      /** Accessible label of the close button */
      closeLabel: {
        type: String,
        required: true,
      },
      /** Maximum panel width in rem, so it follows the root font: sm (25rem), md (31.25rem), lg (43.75rem); 400/500/700px at a 16px root */
      size: {
        type: String as PropType<ModalSize>,
        default: 'md',
      },
    },
    emits: ['update:open', 'confirm', 'cancel', 'close', 'opened'],
    setup(props, { slots, attrs, emit }) {
      const panelClasses = computed(() => modalPanelVariants({ size: props.size }))

      const modalRef = ref<HTMLElement | null>(null)
      const isScrolled = ref(false)
      // Given once mounted, so only in the browser: the server renders no id, and hydration finds none
      // that differs. Its counter would run on from request to request.
      const titleId = ref<string>()
      onMounted(() => {
        titleId.value = `os-modal-title-${String(++lastId)}`
      })

      /* v8 ignore start -- Vue 2 only */
      const instance = isVue2 ? getCurrentInstance() : null
      // In Vue 2, global h() needs currentInstance; use $createElement for icon render fns
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const createElement = isVue2 ? (instance?.proxy as any)?.$createElement : h
      /* v8 ignore stop */

      // Vue 2's h() does NOT convert onClick → on.click. Helper to build event props.
      function eventProps(
        events: Record<string, (...args: unknown[]) => void>,
      ): Record<string, unknown> {
        /* v8 ignore start -- Vue 2 branch */
        if (isVue2) {
          return { on: events }
        }
        /* v8 ignore stop */
        const result: Record<string, unknown> = {}
        for (const [name, fn] of Object.entries(events)) {
          result[`on${name.charAt(0).toUpperCase()}${name.slice(1)}`] = fn
        }
        return result
      }

      let warned = false
      function warnWithoutName() {
        if (!warned) {
          warned = true
          warn('OsModal: a modal without `title` needs `ariaLabel`')
        }
      }

      // --- Scroll tracking for top fade ---
      function onContentScroll(e: Event) {
        const target = e.target as HTMLElement
        isScrolled.value = target.scrollTop > 0
      }

      // --- Actions ---
      function close(type: string) {
        emit('update:open', false)
        emit('close', type)
      }

      function confirm() {
        emit('confirm')
        close('confirm')
      }

      function cancel(type = 'cancel') {
        emit('cancel')
        close(type)
      }

      // --- Body scroll lock, ESC key ---
      useBodyScrollLock(() => props.open)
      useDialogFocus(() => props.open, modalRef)
      useEscapeKey(
        () => props.open,
        () => cancel('backdrop'),
      )
      watch(
        () => props.open,
        (show) => {
          if (show) {
            emit('opened')
          }
        },
        { immediate: true },
      )

      // --- Focus trap ---
      function onFocusTrap(e: KeyboardEvent) {
        trapFocus(modalRef.value, e)
      }

      return () => {
        if (!props.open) {
          // Render an empty wrapper so v-if consumers can still find the root element
          /* v8 ignore start -- Vue 2 branch */
          if (isVue2) {
            const proxy = instance?.proxy as any // eslint-disable-line @typescript-eslint/no-explicit-any
            const parentClass = proxy?.$vnode?.data?.staticClass || ''
            const parentDynClass = proxy?.$vnode?.data?.class
            return h('div', {
              class: ['os-modal-wrapper', parentClass, parentDynClass].filter(Boolean),
              attrs,
            })
          }
          /* v8 ignore stop */
          const { class: closedAttrClass } = attrs as Record<string, unknown>
          return h('div', { class: cn('os-modal-wrapper', (closedAttrClass as string) || '') })
        }

        // --- Close button ---
        const closeBtn = renderCloseButton({
          class: 'os-modal__close absolute top-3 right-3',
          label: props.closeLabel,
          testId: 'os-modal-close',
          onClick: () => cancel('close'),
          createElement,
        })

        // --- Header ---
        const headerChildren: ReturnType<typeof h>[] = []
        if (props.title) {
          headerChildren.push(
            h(
              'h2',
              elementData({
                class: 'os-modal__title text-2xl font-semibold m-0',
                id: titleId.value,
              }),
              props.title,
            ),
          )
        }
        headerChildren.push(closeBtn)

        // Top fade: only visible when content is scrolled down
        if (isScrolled.value) {
          headerChildren.push(
            h('div', {
              class:
                'absolute bottom-0 left-0 right-2.5 h-7.5 translate-y-full bg-linear-to-b from-[var(--background-color-base,white)] to-transparent pointer-events-none z-10',
            }),
          )
        }

        const header = h(
          'div',
          { class: 'os-modal__header relative px-6 pt-5 pb-2 pr-12' },
          headerChildren,
        )

        // --- Content ---
        const content = h(
          'div',
          elementData({
            class: 'os-modal__content px-6 pt-4 pb-6 overflow-y-auto max-h-[50vh]',
            tabindex: '0',
            ...eventProps({ scroll: onContentScroll as (...args: unknown[]) => void }),
          }),
          slots.default?.(),
        )

        // --- Footer: only with actions from the slot ---
        const footer = slots.footer
          ? h(
              'footer',
              {
                class:
                  'os-modal__footer bg-[var(--background-color-softer,#f5f5f5)] p-3 flex justify-end gap-2 rounded-b-lg shadow-[0_-20px_15px_-10px_var(--background-color-base,rgba(255,255,255,0.9))]',
              },
              // No parameters: `@click="cancel"` must not pass the click event as the close type
              slots.footer({ confirm: () => confirm(), cancel: () => cancel() }),
            )
          : null

        // --- Backdrop (click-to-close is handled on the overlay wrapper below) ---
        const backdrop = h(
          'div',
          elementData({
            class: 'os-modal__backdrop fixed inset-0 bg-black/70 z-[calc(var(--z-index-modal)-1)]',
            'data-testid': 'os-modal-backdrop',
          }),
        )

        // --- Panel (stops click propagation so overlay click only fires on backdrop area) ---
        const panelProps: Record<string, unknown> = {
          class: panelClasses.value,
          role: 'dialog',
          'aria-modal': 'true',
          'data-testid': 'os-modal-panel',
          // Focusable by script only: the fallback target when nothing inside asks for focus
          tabindex: '-1',
          ...eventProps({
            keydown: onFocusTrap as (...args: unknown[]) => void,
            click: (e: unknown) => (e as Event).stopPropagation(),
          }),
          ref: modalRef,
        }
        if (props.title) {
          panelProps['aria-labelledby'] = titleId.value
        } else {
          if (!props.ariaLabel) {
            warnWithoutName()
          }
          panelProps['aria-label'] = props.ariaLabel
        }

        const panel = h(
          'div',
          elementData(panelProps),
          footer ? [header, content, footer] : [header, content],
        )

        // --- Overlay: captures clicks outside the panel to close ---
        const overlayProps: Record<string, unknown> = {
          class:
            'os-modal__overlay fixed inset-0 z-[var(--z-index-modal)] flex items-center justify-center',
          ...eventProps({
            click: () => cancel('backdrop'),
          }),
        }

        const overlay = h('div', overlayProps, [panel])

        // --- Root wrapper ---
        /* v8 ignore start -- Vue 2 branch tested in webapp Jest tests */
        if (isVue2) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const proxy = instance?.proxy as any
          const listeners = proxy?.$listeners || {}
          const parentClass = proxy?.$vnode?.data?.staticClass || ''
          const parentDynClass = proxy?.$vnode?.data?.class

          return h(
            'div',
            {
              class: ['os-modal-wrapper', parentClass, parentDynClass].filter(Boolean),
              attrs,
              on: {
                ...listeners,
                keydown: onFocusTrap,
              },
            },
            [backdrop, overlay],
          )
        }
        /* v8 ignore stop */

        const { class: attrClass, ...restAttrs } = attrs as Record<string, unknown>
        return h(
          'div',
          {
            class: cn('os-modal-wrapper', (attrClass as string) || ''),
            ...restAttrs,
          },
          [backdrop, overlay],
        )
      }
    },
  })
</script>
