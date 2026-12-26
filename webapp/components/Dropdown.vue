<template>
  <v-popover
    :open.sync="isPopoverOpen"
    :open-group="Math.random().toString()"
    :placement="placement"
    :disabled="disabled"
    trigger="manual"
    :offset="offset"
    boundaries-element="viewport"
    :popper-options="popperOptions"
    @auto-hide="isPopoverOpen = false"
  >
    <slot :toggleMenu="toggleMenu" :openMenu="openMenu" :closeMenu="closeMenu" :isOpen="isOpen" />
    <div slot="popover" @mouseover="popoverMouseEnter" @mouseleave="popoverMouseLeave">
      <slot
        name="popover"
        :toggleMenu="toggleMenu"
        :openMenu="openMenu"
        :closeMenu="closeMenu"
        :isOpen="isOpen"
      />
    </div>
  </v-popover>
</template>

<script>
let mouseEnterTimer = null
let mouseLeaveTimer = null

export default {
  props: {
    placement: { type: String, default: 'bottom-end' },
    disabled: { type: Boolean, default: false },
    offset: { type: [String, Number], default: '16' },
    noMouseLeaveClosing: { type: Boolean, default: false },
    // Fixed rather than absolute: what sticks out past the viewport's edge does not widen the
    // page then. Firefox on a phone widens the page for it, and a call fixed over it with it.
    positionFixed: { type: Boolean, default: false },
  },
  data() {
    return {
      isPopoverOpen: false,
      // Reactive so Vue invalidates `popperOptions` when the scrollbar width
      // actually changes (resize, content-driven scrollbar appear/disappear).
      scrollbarWidth: 0,
    }
  },
  computed: {
    isOpen() {
      return this.isPopoverOpen
    },
    popperOptions() {
      return {
        positionFixed: this.positionFixed,
        modifiers: {
          preventOverflow: {
            boundariesElement: 'viewport',
            padding: this.scrollbarWidth,
          },
        },
      }
    },
  },
  watch: {
    isPopoverOpen: {
      handler(isOpen) {
        // For whoever needs to hold still while the menu is open.
        this.$emit('open-change', isOpen)
        if (typeof document === 'undefined') return
        if (isOpen) {
          document.body.classList.add('dropdown-open')
          this.addOverlayClickHandler()
        } else {
          document.body.classList.remove('dropdown-open')
          this.removeOverlayClickHandler()
        }
      },
    },
  },
  mounted() {
    this.measureScrollbar()
    window.addEventListener('resize', this.measureScrollbar)
  },
  beforeDestroy() {
    clearTimeout(mouseEnterTimer)
    clearTimeout(mouseLeaveTimer)
    this.removeOverlayClickHandler()
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.measureScrollbar)
    }
    if (this.isPopoverOpen) {
      this.isPopoverOpen = false
      // Told here: the watcher above no longer runs once the component is being destroyed, and
      // whoever held still for the open menu would wait for good.
      this.$emit('open-change', false)
      if (typeof document !== 'undefined') {
        document.body.classList.remove('dropdown-open')
      }
    }
  },
  methods: {
    measureScrollbar() {
      if (typeof window === 'undefined') return
      // window.innerWidth includes the scrollbar, clientWidth excludes it.
      // The difference is the actual scrollbar width for the user's device/browser.
      const width = window.innerWidth - document.documentElement.clientWidth
      this.scrollbarWidth = width > 0 ? width : 0
    },
    toggleMenu() {
      this.isPopoverOpen ? this.closeMenu(false) : this.openMenu(false)
    },
    openMenu(useTimeout) {
      if (this.disabled) {
        return
      }
      this.clearTimeouts()
      if (useTimeout === true) {
        this.popoverMouseEnter()
      } else {
        this.isPopoverOpen = true
      }
    },
    closeMenu(useTimeout) {
      if (this.noMouseLeaveClosing || this.disabled) {
        return
      }
      this.clearTimeouts()
      if (useTimeout === true) {
        this.popoverMouseLeave()
      } else {
        this.isPopoverOpen = false
      }
    },
    popoverMouseEnter() {
      if (this.disabled) {
        return
      }
      this.clearTimeouts()
      if (!this.isPopoverOpen) {
        mouseEnterTimer = setTimeout(() => {
          this.isPopoverOpen = true
        }, 500)
      }
    },
    popoverMouseLeave() {
      if (this.noMouseLeaveClosing || this.disabled) {
        return
      }
      this.clearTimeouts()
      if (this.isPopoverOpen) {
        mouseLeaveTimer = setTimeout(() => {
          this.isPopoverOpen = false
        }, 300)
      }
    },
    clearTimeouts() {
      clearTimeout(mouseEnterTimer)
      clearTimeout(mouseLeaveTimer)
    },
    addOverlayClickHandler() {
      this.overlayClickHandler = (e) => {
        // Allow clicks inside the popover content (rendered under <body> by v-tooltip)
        if (e.target.closest('.tooltip-inner, .popover-inner')) return
        // Allow clicks on the trigger itself
        if (this.$el.contains(e.target)) return
        e.stopPropagation()
        e.preventDefault()
        this.isPopoverOpen = false
      }
      // Capture phase fires before any other handler
      setTimeout(() => {
        if (this.isPopoverOpen && this.overlayClickHandler) {
          document.addEventListener('click', this.overlayClickHandler, true)
        }
      }, 0)
    },
    removeOverlayClickHandler() {
      if (!this.overlayClickHandler) return
      document.removeEventListener('click', this.overlayClickHandler, true)
      this.overlayClickHandler = null
    },
  },
}
</script>
