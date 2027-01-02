<script lang="ts">
  import {
    computed,
    defineComponent,
    getCurrentInstance,
    h,
    isVue2,
    onActivated,
    onBeforeUnmount,
    onDeactivated,
    onMounted,
    provide,
    ref,
    watch,
  } from 'vue-demi'

  import { OsPopover } from '#src/components/OsPopover'
  import { DROPDOWN_CONTEXT } from '#src/utils/dropdownContext'
  import { elementData } from '#src/utils/elementData'
  import { triggerControl } from '#src/utils/triggerControl'

  import type {
    DropdownDelay,
    DropdownHoverListeners,
    DropdownPlacement,
    DropdownSlotProps,
    DropdownStrategy,
    DropdownTrigger,
  } from './types'
  import type { PropType } from 'vue-demi'

  /** The bit of a component instance read here, the same in Vue 2 and Vue 3. */
  interface ComponentProxy {
    $el?: unknown
  }

  const DELAY = { open: 500, close: 300 }

  /**
   * A dropdown: a menu, or a popover with details, that opens next to its trigger. Built on
   * `OsPopover`, whose closing on Esc and one-open-at-a-time it shares, and its layer: above the
   * dialog its trigger sits in, below dialogs elsewhere.
   *
   * Both slots get `toggleMenu`, `openMenu`, `closeMenu`, `isOpen` and `hoverListeners`.
   * `openMenu(true)` and `closeMenu(true)` wait for the delay. While the pointer is on the
   * content, it stays open; leaving the content closes it after the close delay.
   *
   * A click outside closes it, and goes no further: it does not also act on what was under it.
   *
   * With `trigger="hover"`, the pointer resting on the trigger or the keyboard's focus on it opens
   * it, and leaving closes it after the close delay unless the pointer or the focus moved onto the
   * content. For a part of the trigger only, bind `hoverListeners` there with `v-on` instead.
   *
   * An `OsMenu` in its content is its menu: opened by a click, it takes the focus, the arrow keys
   * move in it, and choosing an entry closes the dropdown.
   *
   * Its content is wrapped in `.os-dropdown__content`, e.g. for `body:has(…)` while it is open.
   * The content slot is rendered only while it is open: a page of closed menus holds none of their
   * entries.
   *
   * @slot default - The trigger
   * @slot content - What the dropdown shows
   * @event update:open - It opened or closed. Payload: whether it is open, for `v-model:open` (Vue 2: `:open.sync`)
   */
  // @vue/component -- vue-demi hides defineComponent from eslint-plugin-vue
  export default defineComponent({
    name: 'OsDropdown',
    props: {
      /** Whether it is open; left out, the dropdown keeps that itself. */
      open: {
        type: Boolean,
        default: undefined,
      },
      /** Where it sits; it flips and shifts at the screen's edges. */
      placement: {
        type: String as PropType<DropdownPlacement>,
        default: 'bottom-end',
      },
      /** Gap in pixels between the arrow's tip and the trigger. */
      offset: {
        type: Number,
        default: 0,
      },
      /** `fixed`: stays where it is on the screen, e.g. over something fixed itself. */
      strategy: {
        type: String as PropType<DropdownStrategy>,
        default: 'absolute',
      },
      /** Opens no more while set. */
      disabled: {
        type: Boolean,
        default: false,
      },
      /** Closes only on a click outside or Esc: `closeMenu` and leaving do nothing. */
      persistent: {
        type: Boolean,
        default: false,
      },
      /** `hover`: the pointer resting on the trigger, or the keyboard's focus on it, opens it. */
      trigger: {
        type: String as PropType<DropdownTrigger>,
        default: 'click',
      },
      /** Milliseconds before opening and closing: one number for both, or `{ open, close }`. */
      delay: {
        type: [Number, Object] as PropType<DropdownDelay>,
        default: () => ({ ...DELAY }),
      },
      /** Run before it opens, e.g. to load what it shows; `false` or an error keeps it closed. */
      beforeOpen: {
        type: Function as PropType<() => unknown>,
        default: undefined,
      },
    },
    emits: ['update:open'],
    setup(props, { slots, emit }) {
      const instance = getCurrentInstance()
      // A template ref, not an id: a counted id would differ between the server and the browser.
      const contentRef = ref<HTMLElement | null>(null)

      const ownOpen = ref(false)
      const isOpen = computed(() => props.open ?? ownOpen.value)

      let openTimer: ReturnType<typeof setTimeout> | undefined
      let closeTimer: ReturnType<typeof setTimeout> | undefined
      // Raised by every close: an opening that waited for `beforeOpen` sees it was overtaken.
      let attempt = 0
      let listening: AbortController | undefined

      const root = () => (instance?.proxy as ComponentProxy | undefined)?.$el as HTMLElement
      // Set on mount; it moves under <body> while open, and is still the same element there.
      let triggerElement: HTMLElement | null = null
      let contentElement: HTMLElement | null = null
      const within = (node: unknown) =>
        node instanceof Node && (root().contains(node) || !!contentElement?.contains(node))

      function delays() {
        const { delay } = props
        return typeof delay === 'number' ? { open: delay, close: delay } : { ...DELAY, ...delay }
      }

      function clearTimers() {
        clearTimeout(openTimer)
        clearTimeout(closeTimer)
      }

      function setOpen(open: boolean) {
        if (open === isOpen.value) {
          return
        }
        ownOpen.value = open
        emit('update:open', open)
      }

      function openNow() {
        // Disabled while it waited for the open delay.
        if (props.disabled) {
          return
        }
        const current = ++attempt
        const { beforeOpen } = props
        if (!beforeOpen) {
          setOpen(true)
          return
        }
        // Opens once it is done, unless it said no, failed, or something closed it meanwhile.
        void Promise.resolve()
          .then(beforeOpen)
          .then((result) => result !== false)
          .catch(() => false)
          .then((agreed) => {
            const stillWanted = agreed && current === attempt && !props.disabled
            if (stillWanted) {
              setOpen(true)
            }
            return stillWanted
          })
      }

      function openMenu(delayed?: boolean) {
        if (props.disabled) {
          return
        }
        clearTimers()
        if (delayed === true) {
          if (!isOpen.value) {
            openTimer = setTimeout(openNow, delays().open)
          }
          return
        }
        openNow()
      }

      // Every way out of it: what is still waiting to open, opens no more.
      function closeNow() {
        attempt++
        clearTimers()
        setOpen(false)
      }

      function closeMenu(delayed?: boolean) {
        if (props.persistent || props.disabled) {
          return
        }
        attempt++
        clearTimers()
        if (delayed === true) {
          if (isOpen.value) {
            closeTimer = setTimeout(closeNow, delays().close)
          }
          return
        }
        closeNow()
      }

      function toggleMenu() {
        if (isOpen.value) {
          closeMenu()
        } else {
          openMenu()
        }
      }

      // --- For an OsMenu in the content ---
      const control = () => triggerControl(triggerElement)

      function closeAndReturnFocus() {
        const focused = document.activeElement
        // On the body: Safari gives the focus to no link or button that is clicked.
        if (focused === document.body || contentElement?.contains(focused)) {
          control()?.focus({ preventScroll: true })
        }
        closeMenu()
      }

      provide(DROPDOWN_CONTEXT, {
        content: () => contentElement,
        control,
        takesFocus: () => props.trigger === 'click',
        closeAndReturnFocus,
      })

      // --- Hover and focus ---
      // The keyboard's focus is on it, the trigger or the content: the pointer leaving must not
      // close it and hide what has the focus. The focus leaving closes it then.
      function keyboardHolds() {
        const focused = document.activeElement
        return (
          props.trigger === 'hover' &&
          !!focused &&
          within(focused) &&
          focused.matches(':focus-visible')
        )
      }

      function leaving(event: FocusEvent) {
        // The focus moved on within the trigger or onto the content: still with it.
        if (within(event.relatedTarget)) {
          return
        }
        closeMenu(true)
      }

      const hoverListeners: DropdownHoverListeners = {
        mouseenter: () => {
          openMenu(true)
        },
        mouseleave: () => {
          if (!keyboardHolds()) {
            closeMenu(true)
          }
        },
        // Only the keyboard's focus: a click on a link focuses it too, and opens nothing.
        focusin: (event) => {
          if ((event.target as Element).matches(':focus-visible')) {
            openMenu(true)
          }
        },
        focusout: leaving,
      }

      // The pointer on the content keeps it open, as long as it stays there.
      function onContentEnter() {
        clearTimeout(closeTimer)
      }

      function onContentLeave() {
        if (!keyboardHolds()) {
          closeMenu(true)
        }
      }

      function onContentFocusout(event: FocusEvent) {
        if (props.trigger === 'hover') {
          leaving(event)
        }
      }

      // --- A click outside: closes it, and nothing else ---
      function onOutsideClick(event: MouseEvent) {
        if (within(event.target)) {
          return
        }
        event.stopPropagation()
        event.preventDefault()
        closeNow()
      }

      function listen(open: boolean) {
        listening?.abort()
        listening = undefined
        if (!open) {
          return
        }
        listening = new AbortController()
        const { signal } = listening
        // In the capture phase, before anything under it. At once: the click that opened it has
        // already passed the document's capture phase, so it cannot close it again.
        document.addEventListener('click', onOutsideClick, { capture: true, signal })
      }

      watch(isOpen, listen)

      // With `trigger="hover"`, the trigger itself has the hover listeners.
      function hoverOnTrigger(on: boolean) {
        Object.entries(hoverListeners).forEach(([type, listener]) => {
          triggerElement?.removeEventListener(type, listener as EventListener)
          if (on) {
            triggerElement?.addEventListener(type, listener as EventListener)
          }
        })
      }

      watch(
        () => props.trigger,
        (trigger) => {
          hoverOnTrigger(trigger === 'hover')
        },
      )

      onMounted(() => {
        triggerElement = root().firstElementChild as HTMLElement
        contentElement = contentRef.value
        contentElement?.addEventListener('mouseenter', onContentEnter)
        contentElement?.addEventListener('mouseleave', onContentLeave)
        contentElement?.addEventListener('focusout', onContentFocusout)
        hoverOnTrigger(props.trigger === 'hover')
        listen(isOpen.value)
      })

      // In a cached view (`KeepAlive`): left, OsPopover hides it, and a click outside must not be
      // caught for it any more; back, it listens again if it is still open.
      onDeactivated(() => {
        clearTimers()
        listen(false)
      })
      onActivated(() => {
        listen(isOpen.value)
      })

      onBeforeUnmount(() => {
        clearTimers()
        listen(false)
        contentElement?.removeEventListener('mouseenter', onContentEnter)
        contentElement?.removeEventListener('mouseleave', onContentLeave)
        contentElement?.removeEventListener('focusout', onContentFocusout)
        hoverOnTrigger(false)
        // Whoever held still while it was open must not wait for good.
        if (isOpen.value) {
          ownOpen.value = false
          emit('update:open', false)
        }
      })

      const scope = (): DropdownSlotProps => ({
        toggleMenu,
        openMenu,
        closeMenu,
        isOpen: isOpen.value,
        hoverListeners,
      })

      const renderContent = () => [
        h(
          'div',
          elementData({ class: 'os-dropdown__content', ref: contentRef }),
          isOpen.value ? slots.content?.(scope()) : undefined,
        ),
      ]

      return () => {
        /* v8 ignore start -- Vue 2 branch tested in webapp Jest tests */
        if (isVue2) {
          return h(OsPopover, {
            class: 'os-dropdown',
            props: {
              open: isOpen.value,
              placement: props.placement,
              offset: props.offset,
              strategy: props.strategy,
              closeOnOutsideClick: false,
            },
            on: { 'update:open': closeNow },
            scopedSlots: { default: () => slots.default?.(scope()), content: renderContent },
          })
        }
        /* v8 ignore stop */
        return h(
          OsPopover,
          {
            class: 'os-dropdown',
            open: isOpen.value,
            placement: props.placement,
            offset: props.offset,
            strategy: props.strategy,
            closeOnOutsideClick: false,
            'onUpdate:open': closeNow,
          },
          { default: () => slots.default?.(scope()), content: renderContent },
        )
      }
    },
  })
</script>
