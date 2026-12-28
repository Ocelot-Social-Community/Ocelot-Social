import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { Comment, Text, defineComponent, h, markRaw } from 'vue-demi'

import { IconPlus } from '#src/components/OsIcon'
import OsIcon from '#src/components/OsIcon/OsIcon.vue'

import OsButton from './OsButton.vue'

describe('osButton', () => {
  it('renders slot content', () => {
    const wrapper = mount(OsButton, {
      slots: { default: 'Click me' },
    })

    expect(wrapper.text()).toBe('Click me')
  })

  describe('variant prop', () => {
    it('applies default variant classes by default', () => {
      const wrapper = mount(OsButton)

      // Default variant with filled appearance
      expect(wrapper.classes()).toContain('bg-[var(--color-default)]')
    })

    it('applies primary variant classes', () => {
      const wrapper = mount(OsButton, {
        props: { variant: 'primary' },
      })

      expect(wrapper.classes()).toContain('bg-[var(--color-primary-fill,var(--color-primary))]')
    })

    it('applies danger variant classes', () => {
      const wrapper = mount(OsButton, {
        props: { variant: 'danger' },
      })

      expect(wrapper.classes()).toContain('bg-[var(--color-danger-fill,var(--color-danger))]')
    })
  })

  describe('appearance prop', () => {
    it('applies filled appearance by default', () => {
      const wrapper = mount(OsButton)

      expect(wrapper.classes()).toContain('inset-ring')
    })

    it('applies outline appearance classes', () => {
      const wrapper = mount(OsButton, {
        props: { appearance: 'outline', variant: 'primary' },
      })

      expect(wrapper.classes()).toContain('bg-transparent')
      expect(wrapper.classes()).toContain('border-[var(--color-primary)]')
      expect(wrapper.classes()).toContain('text-[var(--color-primary)]')
    })

    it('applies ghost appearance classes', () => {
      const wrapper = mount(OsButton, {
        props: { appearance: 'ghost', variant: 'primary' },
      })

      expect(wrapper.classes()).toContain('bg-transparent')
      expect(wrapper.classes()).toContain('text-[var(--color-primary)]')
      expect(wrapper.classes()).not.toContain('border-[var(--color-primary)]')
    })
  })

  describe('size prop', () => {
    it('applies md size by default', () => {
      const wrapper = mount(OsButton)

      expect(wrapper.classes()).toContain('min-h-9')
      expect(wrapper.classes()).toContain('text-base/tight')
    })

    it('applies sm size classes', () => {
      const wrapper = mount(OsButton, {
        props: { size: 'sm' },
      })

      expect(wrapper.classes()).toContain('h-6.5')
      expect(wrapper.classes()).toContain('text-xs')
    })

    it('applies lg size classes', () => {
      const wrapper = mount(OsButton, {
        props: { size: 'lg' },
      })

      expect(wrapper.classes()).toContain('min-h-12')
    })

    it('has min-width matching height for each size', () => {
      const sizes = {
        sm: 'min-w-6.5',
        md: 'min-w-9',
        lg: 'min-w-12',
        xl: 'min-w-14',
      } as const
      for (const [size, expected] of Object.entries(sizes)) {
        const wrapper = mount(OsButton, { props: { size: size as keyof typeof sizes } })

        expect(wrapper.classes()).toContain(expected)
      }
    })
  })

  it('applies fullWidth class', () => {
    const wrapper = mount(OsButton, {
      props: { fullWidth: true },
    })

    expect(wrapper.classes()).toContain('w-full')
  })

  it('merges custom classes', () => {
    const wrapper = mount(OsButton, {
      attrs: { class: 'my-custom-class' },
    })

    expect(wrapper.classes()).toContain('my-custom-class')
  })

  // in Tailwind v4 the inset ring is its own box-shadow layer: `shadow-none` leaves it,
  // `inset-ring-0` replaces it
  it('lets a caller remove the inset ring of a filled button with inset-ring-0', () => {
    const wrapper = mount(OsButton, {
      attrs: { class: 'inset-ring-0' },
    })

    expect(wrapper.classes()).toContain('inset-ring-0')
    expect(wrapper.classes()).not.toContain('inset-ring')
  })

  it('sets disabled attribute', () => {
    const wrapper = mount(OsButton, {
      props: { disabled: true },
    })

    expect(wrapper.attributes('disabled')).toBeDefined()
  })

  it('defaults to type="button"', () => {
    const wrapper = mount(OsButton)

    expect(wrapper.attributes('type')).toBe('button')
  })

  it('sets button type', () => {
    const wrapper = mount(OsButton, {
      props: { type: 'submit' },
    })

    expect(wrapper.attributes('type')).toBe('submit')
  })

  it('sets data-variant attribute', () => {
    const wrapper = mount(OsButton, {
      props: { variant: 'danger' },
    })

    expect(wrapper.attributes('data-variant')).toBe('danger')
  })

  it('sets data-appearance attribute', () => {
    const wrapper = mount(OsButton, {
      props: { appearance: 'outline' },
    })

    expect(wrapper.attributes('data-appearance')).toBe('outline')
  })

  it('emits click event', async () => {
    const wrapper = mount(OsButton)
    await wrapper.trigger('click')

    expect(wrapper.emitted('click')).toHaveLength(1)
  })

  describe('focus styles', () => {
    it('default variant has dashed outline focus style using currentColor', () => {
      const wrapper = mount(OsButton)

      expect(wrapper.classes()).toContain('focus-visible:outline-dashed')
      expect(wrapper.classes()).toContain('focus-visible:outline-current')
      expect(wrapper.classes()).toContain('focus-visible:outline-1')
    })

    it('colored variants have dashed outline focus style', () => {
      const wrapper = mount(OsButton, {
        props: { variant: 'primary' },
      })

      expect(wrapper.classes()).toContain('focus-visible:outline-dashed')
      expect(wrapper.classes()).toContain('focus-visible:outline-1')
    })
  })

  describe('icon slot', () => {
    it('renders icon slot content in .os-button__icon wrapper', () => {
      const wrapper = mount(OsButton, {
        slots: { icon: '<svg data-testid="icon"></svg>' },
      })
      const iconWrapper = wrapper.find('.os-button__icon')

      expect(iconWrapper.exists()).toBe(true)
      expect(iconWrapper.find('[data-testid="icon"]').exists()).toBe(true)
    })

    it('renders both icon and text', () => {
      const wrapper = mount(OsButton, {
        slots: {
          icon: '<svg data-testid="icon"></svg>',
          default: 'Save',
        },
      })

      expect(wrapper.find('.os-button__icon').exists()).toBe(true)
      expect(wrapper.text()).toContain('Save')
    })

    it('adds gap-2 class when icon and text are present', () => {
      const wrapper = mount(OsButton, {
        slots: {
          icon: '<svg></svg>',
          default: 'Save',
        },
      })
      const contentSpan = wrapper.find('button > span')

      expect(contentSpan.classes()).toContain('gap-2')
    })

    it('adds gap-1 class for small sizes with icon and text', () => {
      const wrapper = mount(OsButton, {
        props: { size: 'sm' },
        slots: {
          icon: '<svg></svg>',
          default: 'Save',
        },
      })
      const contentSpan = wrapper.find('button > span')

      expect(contentSpan.classes()).toContain('gap-1')
      expect(contentSpan.classes()).not.toContain('gap-2')
    })

    it('does not add gap-2 for icon-only button', () => {
      const wrapper = mount(OsButton, {
        slots: { icon: '<svg></svg>' },
      })
      const contentSpan = wrapper.find('button > span')

      expect(contentSpan.classes()).not.toContain('gap-2')
    })

    it('treats whitespace-only text as icon-only', () => {
      const wrapper = mount(OsButton, {
        slots: {
          icon: '<svg></svg>',
          default: '   ',
        },
      })
      const contentSpan = wrapper.find('button > span')

      expect(contentSpan.classes()).not.toContain('gap-2')
      expect(wrapper.find('.os-button__icon').classes()).toContain('-mx-1')
    })

    it('does not add gap-2 without icon', () => {
      const wrapper = mount(OsButton, {
        slots: { default: 'Click me' },
      })
      const contentSpan = wrapper.find('button > span')

      expect(contentSpan.classes()).not.toContain('gap-2')
    })

    it('renders without icon slot (backward compat)', () => {
      const wrapper = mount(OsButton, {
        slots: { default: 'Click me' },
      })

      expect(wrapper.find('.os-button__icon').exists()).toBe(false)
      expect(wrapper.text()).toBe('Click me')
    })

    it('renders icon-only button without text', () => {
      const wrapper = mount(OsButton, {
        slots: { icon: '<svg></svg>' },
      })

      expect(wrapper.find('.os-button__icon').exists()).toBe(true)
      expect(wrapper.text()).toBe('')
    })
  })

  describe('suffix slot', () => {
    it('renders suffix slot content in .os-button__suffix wrapper', () => {
      const wrapper = mount(OsButton, {
        slots: { suffix: '<svg data-testid="suffix"></svg>' },
      })
      const suffixWrapper = wrapper.find('.os-button__suffix')

      expect(suffixWrapper.exists()).toBe(true)
      expect(suffixWrapper.find('[data-testid="suffix"]').exists()).toBe(true)
    })

    it('renders both suffix and text', () => {
      const wrapper = mount(OsButton, {
        slots: {
          suffix: '<svg data-testid="suffix"></svg>',
          default: 'Next',
        },
      })

      expect(wrapper.find('.os-button__suffix').exists()).toBe(true)
      expect(wrapper.text()).toContain('Next')
    })

    it('adds gap-2 class when suffix and text are present', () => {
      const wrapper = mount(OsButton, {
        slots: {
          suffix: '<svg></svg>',
          default: 'Next',
        },
      })
      const contentSpan = wrapper.find('button > span')

      expect(contentSpan.classes()).toContain('gap-2')
    })

    it('adds gap-1 class for small sizes with suffix and text', () => {
      const wrapper = mount(OsButton, {
        props: { size: 'sm' },
        slots: {
          suffix: '<svg></svg>',
          default: 'Next',
        },
      })
      const contentSpan = wrapper.find('button > span')

      expect(contentSpan.classes()).toContain('gap-1')
      expect(contentSpan.classes()).not.toContain('gap-2')
    })

    it('renders icon + text + suffix together', () => {
      const wrapper = mount(OsButton, {
        slots: {
          icon: '<svg data-testid="icon"></svg>',
          default: 'Save',
          suffix: '<svg data-testid="suffix"></svg>',
        },
      })

      expect(wrapper.find('.os-button__icon').exists()).toBe(true)
      expect(wrapper.find('.os-button__suffix').exists()).toBe(true)
      expect(wrapper.text()).toContain('Save')
    })

    it('suffix has -mr-1 margin (mirrored from icon -ml-1)', () => {
      const wrapper = mount(OsButton, {
        slots: {
          suffix: '<svg></svg>',
          default: 'Next',
        },
      })
      const suffixWrapper = wrapper.find('.os-button__suffix')

      expect(suffixWrapper.classes()).toContain('-mr-1')
    })

    it('adds relative overflow-visible when loading with suffix', () => {
      const wrapper = mount(OsButton, {
        props: { loading: true },
        slots: {
          suffix: '<svg></svg>',
          default: 'Save',
        },
      })
      const suffixWrapper = wrapper.find('.os-button__suffix')

      expect(suffixWrapper.classes()).toContain('relative')
      expect(suffixWrapper.classes()).toContain('overflow-visible')
    })

    it('suffix-only button (no icon, no text) has -mx-1', () => {
      const wrapper = mount(OsButton, {
        slots: { suffix: '<svg></svg>' },
      })
      const suffixWrapper = wrapper.find('.os-button__suffix')

      expect(suffixWrapper.classes()).toContain('-mx-1')
    })

    it('icon + suffix without text: icon has -ml-1 but no -mr-1', () => {
      const wrapper = mount(OsButton, {
        slots: {
          icon: '<svg></svg>',
          suffix: '<svg></svg>',
        },
      })
      const iconWrapper = wrapper.find('.os-button__icon')

      expect(iconWrapper.classes()).toContain('-ml-1')
      expect(iconWrapper.classes()).not.toContain('-mr-1')
    })

    it('icon + suffix without text: suffix has -mr-1 but no -ml-1', () => {
      const wrapper = mount(OsButton, {
        slots: {
          icon: '<svg></svg>',
          suffix: '<svg></svg>',
        },
      })
      const suffixWrapper = wrapper.find('.os-button__suffix')

      expect(suffixWrapper.classes()).toContain('-mr-1')
      expect(suffixWrapper.classes()).not.toContain('-ml-1')
    })

    it('icon + suffix without text has gap-2', () => {
      const wrapper = mount(OsButton, {
        slots: {
          icon: '<svg></svg>',
          suffix: '<svg></svg>',
        },
      })
      const contentSpan = wrapper.find('button > span')

      expect(contentSpan.classes()).toContain('gap-2')
    })

    it('icon + suffix without text has gap-1 for small size', () => {
      const wrapper = mount(OsButton, {
        props: { size: 'sm' },
        slots: {
          icon: '<svg></svg>',
          suffix: '<svg></svg>',
        },
      })
      const contentSpan = wrapper.find('button > span')

      expect(contentSpan.classes()).toContain('gap-1')
      expect(contentSpan.classes()).not.toContain('gap-2')
    })
  })

  // A slot whose `v-if` is false still hands back a comment, and the line breaks around it a blank
  // text node. Neither may count as content: the wrapper and the gap would render around nothing.
  describe('slots that show nothing', () => {
    const empty = () => [h(Comment, 'v-if'), h(Text, '\n  '), h(Comment, 'v-if')]

    it('renders no suffix wrapper for a suffix slot that shows nothing', () => {
      const wrapper = mount(OsButton, { slots: { default: 'Role', suffix: empty } })

      expect(wrapper.find('.os-button__suffix').exists()).toBe(false)
      expect(wrapper.find('.gap-1, .gap-2').exists()).toBe(false)
    })

    it('renders no icon wrapper for an icon slot that shows nothing', () => {
      const wrapper = mount(OsButton, { slots: { default: 'Save', icon: empty } })

      expect(wrapper.find('.os-button__icon').exists()).toBe(false)
    })

    it('treats a default slot that shows nothing as no text', () => {
      const wrapper = mount(OsButton, {
        slots: { default: empty, icon: () => h('svg') },
      })

      // Icon only: no gap after the icon, and the icon keeps both negative margins.
      expect(wrapper.find('.gap-1, .gap-2').exists()).toBe(false)
      expect(wrapper.find('.os-button__icon').classes()).toContain('-mx-1')
    })
  })

  describe('circle prop', () => {
    it('renders as round button with rounded-full and p-0', () => {
      const wrapper = mount(OsButton, {
        props: { circle: true },
        slots: { icon: '<svg></svg>' },
        attrs: { 'aria-label': 'Add' },
      })

      expect(wrapper.classes()).toContain('rounded-full')
      expect(wrapper.classes()).toContain('p-0')
    })

    it('applies w-9 width for md size (default)', () => {
      const wrapper = mount(OsButton, {
        props: { circle: true },
        slots: { icon: '<svg></svg>' },
        attrs: { 'aria-label': 'Add' },
      })

      expect(wrapper.classes()).toContain('w-9')
      expect(wrapper.classes()).toContain('h-9')
      expect(wrapper.classes()).not.toContain('min-h-9')
    })

    it('applies w-6.5 width for sm size', () => {
      const wrapper = mount(OsButton, {
        props: { circle: true, size: 'sm' },
        slots: { icon: '<svg></svg>' },
        attrs: { 'aria-label': 'Add' },
      })

      expect(wrapper.classes()).toContain('w-6.5')
    })

    it('applies w-12 width for lg size', () => {
      const wrapper = mount(OsButton, {
        props: { circle: true, size: 'lg' },
        slots: { icon: '<svg></svg>' },
        attrs: { 'aria-label': 'Add' },
      })

      expect(wrapper.classes()).toContain('w-12')
      expect(wrapper.classes()).toContain('h-12')
      expect(wrapper.classes()).not.toContain('min-h-12')
    })

    it('applies w-14 width for xl size', () => {
      const wrapper = mount(OsButton, {
        props: { circle: true, size: 'xl' },
        slots: { icon: '<svg></svg>' },
        attrs: { 'aria-label': 'Add' },
      })

      expect(wrapper.classes()).toContain('w-14')
      expect(wrapper.classes()).toContain('h-14')
      expect(wrapper.classes()).not.toContain('min-h-14')
    })

    it('is combinable with primary variant', () => {
      const wrapper = mount(OsButton, {
        props: { circle: true, variant: 'primary' },
        slots: { icon: '<svg></svg>' },
        attrs: { 'aria-label': 'Add' },
      })

      expect(wrapper.classes()).toContain('rounded-full')
      expect(wrapper.classes()).toContain('bg-[var(--color-primary-fill,var(--color-primary))]')
    })

    it('is combinable with ghost appearance', () => {
      const wrapper = mount(OsButton, {
        props: { circle: true, appearance: 'ghost', variant: 'primary' },
        slots: { icon: '<svg></svg>' },
        attrs: { 'aria-label': 'Add' },
      })

      expect(wrapper.classes()).toContain('rounded-full')
      expect(wrapper.classes()).toContain('bg-transparent')
    })

    it('icon has no negative margin in circle mode', () => {
      const wrapper = mount(OsButton, {
        props: { circle: true },
        slots: { icon: '<svg></svg>' },
        attrs: { 'aria-label': 'Add' },
      })
      const iconWrapper = wrapper.find('.os-button__icon')

      expect(iconWrapper.classes()).not.toContain('-ml-1')
      expect(iconWrapper.classes()).not.toContain('-mr-1')
      expect(iconWrapper.classes()).not.toContain('-mx-1')
    })

    it.each([
      ['sm', 'text-xs'],
      ['md', 'text-base'],
      ['lg', 'text-xl'],
      ['xl', 'text-2xl'],
    ] as const)(
      'sizes the icon of a %s circle to about half the button (%s)',
      (size, textClass) => {
        const wrapper = mount(OsButton, {
          props: { circle: true, size },
          slots: { icon: '<svg></svg>' },
          attrs: { 'aria-label': 'Add' },
        })

        expect(wrapper.find('.os-button__icon').classes()).toContain(textClass)
      },
    )

    it('scales an OsIcon in a circle through the text size, as its height is in em', () => {
      const wrapper = mount(OsButton, {
        props: { circle: true, size: 'xl' },
        slots: { icon: () => h(OsIcon, { icon: markRaw(IconPlus) }) },
        attrs: { 'aria-label': 'Add' },
      })
      const iconWrapper = wrapper.find('.os-button__icon')

      expect(iconWrapper.classes()).toContain('text-2xl')
      expect(iconWrapper.classes()).toContain('h-[1.2em]')
      expect(iconWrapper.find('.os-icon').classes()).toContain('h-[1.2em]')
    })

    it.each([
      ['a button with text', { size: 'xl' }, { default: 'Add' }],
      ['a circle with text', { size: 'xl', circle: true }, { default: 'Add' }],
      ['a circle with a suffix', { size: 'xl', circle: true }, { suffix: '<svg></svg>' }],
    ] as const)('keeps the icon of %s at 1.2em of the text', (_, props, slots) => {
      const wrapper = mount(OsButton, {
        props,
        slots: { icon: '<svg></svg>', ...slots },
        attrs: { 'aria-label': 'Add' },
      })
      const iconWrapper = wrapper.find('.os-button__icon')

      expect(iconWrapper.classes()).toContain('h-[1.2em]')
      expect(iconWrapper.classes()).not.toContain('text-2xl')
    })

    it('uses gap-1 for circle with icon and text', () => {
      const wrapper = mount(OsButton, {
        props: { circle: true },
        slots: {
          icon: '<svg></svg>',
          default: 'Add',
        },
      })
      const contentSpan = wrapper.find('button > span')

      expect(contentSpan.classes()).toContain('gap-1')
      expect(contentSpan.classes()).not.toContain('gap-2')
    })

    it('does not apply circle classes when circle is false', () => {
      const wrapper = mount(OsButton, {
        props: { circle: false },
        slots: { default: 'Click me' },
      })

      expect(wrapper.classes()).not.toContain('rounded-full')
      expect(wrapper.classes()).not.toContain('p-0')
    })
  })

  describe('loading prop', () => {
    it('renders spinner SVG when loading=true', () => {
      const wrapper = mount(OsButton, {
        props: { loading: true },
        slots: { default: 'Save' },
      })

      expect(wrapper.find('.os-button__spinner').exists()).toBe(true)
      expect(wrapper.find('svg').exists()).toBe(true)
    })

    it('disables button when loading=true', () => {
      const wrapper = mount(OsButton, {
        props: { loading: true },
        slots: { default: 'Save' },
      })

      expect(wrapper.attributes('disabled')).toBeDefined()
    })

    it('sets aria-busy="true" when loading', () => {
      const wrapper = mount(OsButton, {
        props: { loading: true },
        slots: { default: 'Save' },
      })

      expect(wrapper.attributes('aria-busy')).toBe('true')
    })

    it('keeps content visible when loading', () => {
      const wrapper = mount(OsButton, {
        props: { loading: true },
        slots: { default: 'Save' },
      })
      const contentSpan = wrapper.find('span')

      expect(contentSpan.classes()).not.toContain('opacity-0')
      expect(wrapper.text()).toContain('Save')
    })

    it('does not render spinner when loading=false (default)', () => {
      const wrapper = mount(OsButton, {
        slots: { default: 'Save' },
      })

      expect(wrapper.find('.os-button__spinner').exists()).toBe(false)
    })

    it('does not set aria-busy when not loading', () => {
      const wrapper = mount(OsButton, {
        slots: { default: 'Save' },
      })

      expect(wrapper.attributes('aria-busy')).toBeUndefined()
    })

    it('loading + disabled: button remains disabled', () => {
      const wrapper = mount(OsButton, {
        props: { loading: true, disabled: true },
        slots: { default: 'Save' },
      })

      expect(wrapper.attributes('disabled')).toBeDefined()
    })

    it('does not emit click when loading', async () => {
      const wrapper = mount(OsButton, {
        props: { loading: true },
        slots: { default: 'Save' },
      })
      await wrapper.trigger('click')

      expect(wrapper.emitted('click')).toBeUndefined()
    })

    it('renders spinner inside icon wrapper when icon is present', () => {
      const wrapper = mount(OsButton, {
        props: { loading: true },
        slots: {
          icon: '<svg data-testid="icon"></svg>',
          default: 'Save',
        },
      })
      const iconWrapper = wrapper.find('.os-button__icon')

      expect(iconWrapper.exists()).toBe(true)
      expect(iconWrapper.find('.os-button__spinner').exists()).toBe(true)
    })

    it('keeps icon visible when loading with icon', () => {
      const wrapper = mount(OsButton, {
        props: { loading: true },
        slots: {
          icon: '<svg data-testid="icon"></svg>',
          default: 'Save',
        },
      })
      const iconWrapper = wrapper.find('.os-button__icon')

      expect(iconWrapper.classes()).not.toContain('[&>*]:invisible')
    })

    it('renders spinner as direct button child when no icon', () => {
      const wrapper = mount(OsButton, {
        props: { loading: true },
        slots: { default: 'Save' },
      })
      // Spinner is a direct child of button, not inside content wrapper
      const spinner = wrapper.find('button > .os-button__spinner')

      expect(spinner.exists()).toBe(true)
    })

    it('does not render button-level spinner when icon is present', () => {
      const wrapper = mount(OsButton, {
        props: { loading: true },
        slots: {
          icon: '<svg></svg>',
          default: 'Save',
        },
      })
      // No spinner as direct child of button — it's inside the icon wrapper
      const buttonSpinner = wrapper.find('button > .os-button__spinner')

      expect(buttonSpinner.exists()).toBe(false)
    })

    it('keeps icon visible and shows spinner for icon-only loading', () => {
      const wrapper = mount(OsButton, {
        props: { loading: true },
        slots: { icon: '<svg data-testid="icon"></svg>' },
      })
      const iconWrapper = wrapper.find('.os-button__icon')

      expect(iconWrapper.exists()).toBe(true)
      expect(iconWrapper.find('[data-testid="icon"]').exists()).toBe(true)
      expect(iconWrapper.find('.os-button__spinner').exists()).toBe(true)
      expect(iconWrapper.classes()).not.toContain('[&>*]:invisible')
    })

    it('works with circle prop', () => {
      const wrapper = mount(OsButton, {
        props: { loading: true, circle: true },
        slots: { icon: '<svg></svg>' },
        attrs: { 'aria-label': 'Add' },
      })

      expect(wrapper.classes()).toContain('rounded-full')
      expect(wrapper.find('.os-button__spinner').exists()).toBe(true)
      expect(wrapper.attributes('disabled')).toBeDefined()
      expect(wrapper.attributes('aria-busy')).toBe('true')
    })
  })

  describe('as prop', () => {
    it('renders as <button> by default', () => {
      const wrapper = mount(OsButton)

      expect((wrapper.element as HTMLElement).tagName).toBe('BUTTON')
      expect(wrapper.attributes('type')).toBe('button')
    })

    it('renders as <a> when as="a"', () => {
      const wrapper = mount(OsButton, {
        props: { as: 'a' },
        attrs: { href: '/test' },
        slots: { default: 'Link' },
      })

      expect((wrapper.element as HTMLElement).tagName).toBe('A')
      expect(wrapper.attributes('href')).toBe('/test')
      expect(wrapper.attributes('type')).toBeUndefined()
    })

    it('renders a component passed as as', () => {
      const FakeLink = markRaw(
        defineComponent({
          props: { to: { type: String, default: undefined } },
          setup(props, { slots }) {
            return () => h('a', { href: props.to }, slots.default?.())
          },
        }),
      )
      const wrapper = mount(OsButton, {
        props: { as: FakeLink },
        attrs: { to: '/groups' },
        slots: { default: () => 'Groups' },
      })

      expect((wrapper.element as HTMLElement).tagName).toBe('A')
      expect(wrapper.text()).toBe('Groups')
    })

    describe('as a disabled link', () => {
      const mountLink = (props: Record<string, unknown>, onClick = vi.fn<() => void>()) =>
        mount(OsButton, {
          props: { as: 'a', ...props },
          attrs: { href: '#test', onClick },
          slots: { default: 'Link' },
          attachTo: document.body,
        })
      const click = (wrapper: ReturnType<typeof mountLink>) => {
        const event = new MouseEvent('click', { bubbles: true, cancelable: true })
        // On what lies inside the link, as a pointer does
        wrapper.find('span').element.dispatchEvent(event)
        return event
      }

      it.each(['disabled', 'loading'])('says so with %s, and stays in the tab order', (prop) => {
        const wrapper = mountLink({ [prop]: true })

        expect(wrapper.attributes('aria-disabled')).toBe('true')
        expect(wrapper.attributes('disabled')).toBeUndefined()
        expect(wrapper.attributes('tabindex')).toBeUndefined()
        expect(wrapper.attributes('href')).toBe('#test')

        wrapper.unmount()
      })

      it('does nothing on a click', () => {
        const onClick = vi.fn<() => void>()
        const wrapper = mountLink({ disabled: true }, onClick)

        expect(click(wrapper).defaultPrevented).toBe(true)
        expect(onClick).not.toHaveBeenCalled()

        wrapper.unmount()
      })

      it('acts on a click again once enabled', async () => {
        const onClick = vi.fn<() => void>()
        const wrapper = mountLink({ disabled: true }, onClick)
        await wrapper.setProps({ disabled: false })

        expect(wrapper.attributes('aria-disabled')).toBeUndefined()
        expect(click(wrapper).defaultPrevented).toBe(false)
        expect(onClick).toHaveBeenCalledTimes(1)

        wrapper.unmount()
      })

      it.each([
        [
          'filled',
          'bg-[var(--color-disabled)]',
          'bg-[var(--color-primary-fill,var(--color-primary))]',
        ],
        ['outline', 'border-[var(--color-disabled)]', 'border-[var(--color-primary)]'],
        ['ghost', 'text-[var(--color-disabled)]', 'text-[var(--color-primary)]'],
      ])('looks disabled, %s', (appearance, disabledClass, variantClass) => {
        const wrapper = mountLink({ disabled: true, variant: 'primary', appearance })

        expect(wrapper.classes()).toContain(disabledClass)
        expect(wrapper.classes()).not.toContain(variantClass)

        wrapper.unmount()
      })
    })

    it('applies variant classes regardless of as', () => {
      const wrapper = mount(OsButton, {
        props: { as: 'a', variant: 'primary', appearance: 'filled' },
      })

      expect(wrapper.classes()).toContain('os-button')
      expect(wrapper.classes()).toContain('bg-[var(--color-primary-fill,var(--color-primary))]')
    })
  })

  describe('keyboard accessibility', () => {
    it('renders as native button element for keyboard support', () => {
      const wrapper = mount(OsButton)

      // Native button elements have built-in Enter/Space key support
      expect((wrapper.element as HTMLElement).tagName).toBe('BUTTON')
    })

    it('is focusable by default', () => {
      const wrapper = mount(OsButton)

      // No tabindex=-1 means button is in natural tab order
      expect(wrapper.attributes('tabindex')).toBeUndefined()
    })

    it('remains focusable when disabled via aria', () => {
      const wrapper = mount(OsButton, {
        props: { disabled: true },
      })

      // Disabled buttons have disabled attribute which browsers handle correctly
      expect(wrapper.attributes('disabled')).toBeDefined()
    })

    it('icon-only button is focusable with aria-label', () => {
      const wrapper = mount(OsButton, {
        slots: { icon: '<svg></svg>' },
        attrs: { 'aria-label': 'Close' },
      })

      expect(wrapper.attributes('aria-label')).toBe('Close')
      expect(wrapper.attributes('tabindex')).toBeUndefined()
    })

    it('can receive focus programmatically', () => {
      const wrapper = mount(OsButton, { attachTo: document.body })
      const button = wrapper.element as HTMLButtonElement
      button.focus()

      expect(document.activeElement).toBe(button)

      wrapper.unmount()
    })
  })
})
