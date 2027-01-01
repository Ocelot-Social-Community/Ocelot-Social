import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h, nextTick, ref } from 'vue'

import { IconCheck } from '#src/components/OsIcon'
import { takeVueWarnings } from '#src/test/vueWarnings'

import { titleFits } from './fit'
import OsTabs from './OsTabs.vue'

import type { TabsOption } from './types'

const PAGE: TabsOption[] = [
  { value: 'posts', label: 'Posts', count: 12, attrs: { 'data-testid': 'tab-posts' } },
  { value: 'comments', label: 'Commented', count: 3, attrs: { 'data-testid': 'tab-comments' } },
  {
    value: 'shouts',
    label: 'Shouted',
    count: 0,
    disabled: true,
    attrs: { 'data-testid': 'tab-shouts' },
  },
]

const ROW: TabsOption[] = [
  {
    value: 'people',
    label: 'People',
    icon: IconCheck,
    count: 4,
    countVariant: 'default',
    tooltip: 'People – who is in the call',
    description: 'who is in the call',
  },
  { value: 'call', label: 'Call', ariaLabel: 'Call chat', count: 2, tooltip: 'Call chat' },
  { value: 'group', label: 'Group', disabled: true },
]

type Wrapper = ReturnType<typeof mount>

const tabs = (wrapper: Wrapper) => wrapper.findAll('[role="tab"]')
const tab = (wrapper: Wrapper, value: string) => wrapper.find(`[data-os-tab-value="${value}"]`)
const tooltips = () => [...document.body.querySelectorAll('[role="tooltip"]')]

/** Tabs that keep their own value, the way a page would. */
function host(options: TabsOption[], initial: string | null, size: 'sm' | 'lg' = 'lg') {
  const value = ref<string | null>(initial)
  const render = () =>
    h(OsTabs, {
      options,
      size,
      ariaLabel: 'Choose',
      modelValue: value.value,
      'onUpdate:modelValue': (next: string) => {
        value.value = next
      },
    })
  return { value, wrapper: mount(render, { attachTo: document.body }) }
}

describe('osTabs', () => {
  let wrapper: Wrapper | undefined

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    document.body.innerHTML = ''
  })

  describe('rendering', () => {
    it('is a tab list with an accessible name, its tabs in order', () => {
      wrapper = mount(OsTabs, {
        props: { options: PAGE, modelValue: 'posts', ariaLabel: 'Choose' },
      })

      expect(wrapper.attributes('role')).toBe('tablist')
      expect(wrapper.attributes('aria-label')).toBe('Choose')
      expect(tabs(wrapper).map((button) => button.attributes('data-os-tab-value'))).toStrictEqual([
        'posts',
        'comments',
        'shouts',
      ])
    })

    it('warns without an accessible name', () => {
      wrapper = mount(OsTabs, { props: { options: PAGE, modelValue: 'posts' } })

      expect(takeVueWarnings()).toStrictEqual([
        expect.stringContaining('OsTabs: a row of tabs needs `ariaLabel`'),
      ])
    })

    it('marks the open tab, and only it', () => {
      wrapper = mount(OsTabs, { props: { options: PAGE, modelValue: 'comments', ariaLabel: 'x' } })

      expect(tab(wrapper, 'comments').attributes('aria-selected')).toBe('true')
      expect(tab(wrapper, 'comments').classes()).toContain('border-(--color-primary)')
      expect(tab(wrapper, 'posts').attributes('aria-selected')).toBe('false')
      expect(tab(wrapper, 'posts').classes()).toContain('hover:border-(--border-color-soft)')
    })

    it('greys a disabled tab, without the line on hover', () => {
      wrapper = mount(OsTabs, { props: { options: PAGE, modelValue: 'posts', ariaLabel: 'x' } })

      const shouts = tab(wrapper, 'shouts')

      expect(shouts.attributes('aria-disabled')).toBe('true')
      expect(shouts.classes()).toContain('opacity-50')
      expect(shouts.classes()).not.toContain('hover:border-(--border-color-soft)')
      expect(tab(wrapper, 'posts').attributes('aria-disabled')).toBeUndefined()
    })

    it('keeps the line on an open tab that is disabled', () => {
      wrapper = mount(OsTabs, {
        props: {
          options: [{ ...PAGE[2], value: 'empty' }],
          modelValue: 'empty',
          ariaLabel: 'x',
        },
      })

      expect(tabs(wrapper)[0]?.classes()).toContain('border-(--color-primary)')
    })

    it('shows the large number above the title, the title alone without a count', () => {
      wrapper = mount(OsTabs, {
        props: {
          options: [PAGE[0], { value: 'plain', label: 'Plain' }],
          modelValue: 'posts',
          ariaLabel: 'x',
        },
      })

      expect(tab(wrapper, 'posts').find('.os-number').exists()).toBe(true)
      expect(tab(wrapper, 'posts').find('.os-number').classes()).toContain('text-(--color-primary)')
      expect(tab(wrapper, 'posts').text()).toContain('12')
      expect(tab(wrapper, 'plain').find('.os-number').exists()).toBe(false)
      expect(tab(wrapper, 'plain').text()).toBe('Plain')
    })

    it('keeps the attributes it manages, whatever the caller passes', () => {
      wrapper = mount(OsTabs, {
        props: {
          options: [
            {
              value: 'posts',
              label: 'Posts',
              attrs: { 'data-testid': 'mine', role: 'button', tabindex: '5', 'aria-selected': 'x' },
            },
          ],
          modelValue: 'posts',
          ariaLabel: 'x',
        },
      })

      const posts = wrapper.find('[data-testid="mine"]')

      expect(posts.attributes('role')).toBe('tab')
      expect(posts.attributes('tabindex')).toBe('0')
      expect(posts.attributes('aria-selected')).toBe('true')
    })

    it('adds the class of the caller to its own', () => {
      wrapper = mount(OsTabs, {
        props: {
          options: [{ value: 'posts', label: 'Posts', attrs: { class: 'custom-tab' } }],
          modelValue: 'posts',
          ariaLabel: 'x',
        },
      })

      expect(tab(wrapper, 'posts').classes()).toContain('custom-tab')
      expect(tab(wrapper, 'posts').classes()).toContain('os-tabs__tab')
    })

    it('leaves a disabled attribute out, which would disable the button', () => {
      wrapper = mount(OsTabs, {
        props: {
          options: [{ value: 'posts', label: 'Posts', attrs: { disabled: 'false' } }],
          modelValue: 'posts',
          ariaLabel: 'x',
        },
      })

      expect(tab(wrapper, 'posts').attributes('disabled')).toBeUndefined()
    })

    it('passes the caller’s class and attributes on to the row', () => {
      wrapper = mount(OsTabs, {
        props: { options: PAGE, modelValue: 'posts', ariaLabel: 'x' },
        attrs: { class: 'mine', 'data-testid': 'row' },
      })

      expect(wrapper.classes()).toContain('mine')
      expect(wrapper.classes()).toContain('os-tabs--lg')
      expect(wrapper.attributes('data-testid')).toBe('row')
    })

    it('keeps the caller’s style beside its own', () => {
      wrapper = mount(OsTabs, {
        props: { options: ROW, modelValue: 'call', size: 'sm', ariaLabel: 'x' },
        attrs: { style: 'width: 180px' },
      })

      expect(wrapper.attributes('style')).toContain('width: 180px')
      expect(wrapper.attributes('style')).toContain('--os-tabs-least')
    })
  })

  describe('compact (sm)', () => {
    it('shows the symbol and the title', () => {
      wrapper = mount(OsTabs, {
        props: { options: ROW, modelValue: 'call', size: 'sm', ariaLabel: 'x' },
      })

      const people = tab(wrapper, 'people')

      expect(wrapper.classes()).toContain('os-tabs--sm')
      expect(people.find('.os-tabs__icon').exists()).toBe(true)
      expect(people.find('.os-tabs__label').text()).toBe('People')
    })

    it('sets the open tab bold and lets the others inherit the weight, never the font shorthand', () => {
      wrapper = mount(OsTabs, {
        props: { options: ROW, modelValue: 'call', size: 'sm', ariaLabel: 'x' },
      })

      // The shorthand would reset the weight wherever the stylesheet puts it after font-semibold.
      expect(tab(wrapper, 'call').classes()).toContain('font-semibold')
      expect(tab(wrapper, 'call').classes()).not.toContain('[font:inherit]')
      expect(tab(wrapper, 'people').classes()).toContain('[font-weight:inherit]')
      expect(tab(wrapper, 'people').classes()).not.toContain('font-semibold')

      // What the shorthand inherited besides the weight, one by one, as the sizer measures it.
      for (const inherited of [
        'font-[inherit]',
        '[font-size:inherit]',
        '[font-style:inherit]',
        '[font-variant:inherit]',
        'leading-[inherit]',
      ]) {
        expect(tab(wrapper, 'people').classes()).toContain(inherited)
      }
    })

    it('shows the round count, in its colour', () => {
      wrapper = mount(OsTabs, {
        props: { options: ROW, modelValue: 'call', size: 'sm', ariaLabel: 'x' },
      })

      const people = tab(wrapper, 'people')

      expect(people.find('.os-badge').text()).toBe('4')
      expect(people.find('.os-badge').attributes('class')).toContain('--color-default')
      expect(tab(wrapper, 'call').find('.os-badge').attributes('class')).toContain('--color-danger')
      // No count at 0 or without one.
      expect(tab(wrapper, 'group').find('.os-badge').exists()).toBe(false)
    })

    it('gives the tab its accessible name and description', () => {
      wrapper = mount(OsTabs, {
        props: { options: ROW, modelValue: 'call', size: 'sm', ariaLabel: 'x' },
      })

      // Named by what it shows; with a tooltip, the tooltip is its description, nothing else.
      expect(tab(wrapper, 'call').attributes('aria-label')).toBeUndefined()
      expect(tab(wrapper, 'call').text()).toBe('Call2')
      expect(tab(wrapper, 'call').attributes('aria-description')).toBeUndefined()
      expect(tab(wrapper, 'people').attributes('aria-description')).toBeUndefined()
      expect(tab(wrapper, 'people').attributes('aria-describedby')).toMatch(/^os-tooltip-/)
    })

    it('reads the longer name before the description', () => {
      wrapper = mount(OsTabs, {
        props: {
          options: [
            { value: 'g', label: 'Group', ariaLabel: 'Group chat', description: 'read only' },
          ],
          modelValue: 'g',
          size: 'sm',
          ariaLabel: 'x',
        },
      })

      expect(tab(wrapper, 'g').attributes('aria-description')).toBe('Group chat: read only')
    })

    it('holds an unseen copy of each tab, which sizes its cell', () => {
      wrapper = mount(OsTabs, {
        props: { options: ROW, modelValue: 'call', size: 'sm', ariaLabel: 'x' },
      })

      const sizers = wrapper.findAll('[data-os-tabs-sizer]')

      expect(sizers.map((sizer) => sizer.attributes('data-os-tabs-sizer'))).toStrictEqual([
        'people',
        'call',
        'group',
      ])
      expect(sizers[0]?.attributes('aria-hidden')).toBe('true')
      expect(sizers[0]?.classes()).toContain('invisible')
    })

    it('lets the open tab take what the others leave at their least', () => {
      wrapper = mount(OsTabs, {
        props: { options: ROW, modelValue: 'call', size: 'sm', ariaLabel: 'x' },
      })

      // Beside the call: the people with a count, the group without.
      expect(wrapper.attributes('style')).toContain(
        '--os-tabs-others: calc(var(--os-tabs-least) * 1 + var(--os-tabs-least-counted) * 1)',
      )

      const callCell = tab(wrapper, 'call').element.parentElement as HTMLElement

      expect(callCell.className).toContain('shrink-0')

      const peopleCell = tab(wrapper, 'people').element.parentElement as HTMLElement

      expect(peopleCell.className).toContain('min-w-(--os-tabs-least-counted)')
    })
  })

  describe('titles of compact tabs', () => {
    let observed: Element[]
    let notify: () => void
    let disconnects: number
    const original = globalThis.ResizeObserver

    beforeEach(() => {
      observed = []
      disconnects = 0
      globalThis.ResizeObserver = class {
        constructor(onResize: () => void) {
          notify = onResize
        }
        observe(element: Element) {
          observed.push(element)
        }
        unobserve() {}
        disconnect() {
          disconnects += 1
          observed = []
        }
      } as unknown as typeof ResizeObserver
    })

    afterEach(() => {
      globalThis.ResizeObserver = original
    })

    /** Lays out each sizer: its cell `room` wide, holding `whole`, of it `title` the title. */
    function layout(wrapperToLay: Wrapper, sizes: Record<string, [number, number, number]>) {
      for (const sizer of wrapperToLay.findAll('[data-os-tabs-sizer]')) {
        const [room, whole, title] = sizes[sizer.attributes('data-os-tabs-sizer') as string] ?? [
          500, 100, 50,
        ]
        Object.defineProperty(sizer.element, 'offsetWidth', { configurable: true, value: whole })
        Object.defineProperty(sizer.element.parentElement, 'clientWidth', {
          configurable: true,
          value: room,
        })
        const label = sizer.element.querySelector('[data-os-tabs-label]') as HTMLElement
        Object.defineProperty(label, 'offsetWidth', { configurable: true, value: title })
      }
    }

    it('observes the cells, and hides a title its tab has no room for', async () => {
      wrapper = mount(OsTabs, {
        props: { options: ROW, modelValue: 'call', size: 'sm', ariaLabel: 'x' },
      })

      expect(observed).toHaveLength(3)

      // 16px font: the least of a title is 48px. People: 40 + 48 = 88 > 60.
      layout(wrapper, { people: [60, 100, 60] })
      notify()
      await nextTick()

      expect(tab(wrapper, 'people').find('.os-tabs__label').classes()).toContain('sr-only')
      expect(tab(wrapper, 'call').find('.os-tabs__label').classes()).not.toContain('sr-only')
      // The unseen copy keeps the title: the cell's width does not change with it.
      expect(wrapper.find('[data-os-tabs-sizer="people"] .os-tabs__label').classes()).not.toContain(
        'sr-only',
      )

      // The same measures again change nothing.
      notify()
      await nextTick()

      expect(tab(wrapper, 'people').find('.os-tabs__label').classes()).toContain('sr-only')
    })

    it('tells apart sets of hidden titles whose values join alike', async () => {
      wrapper = mount(OsTabs, {
        props: {
          options: [
            { value: 'a,b', label: 'Both', icon: IconCheck },
            { value: 'a', label: 'First', icon: IconCheck },
            { value: 'b', label: 'Second', icon: IconCheck },
          ],
          modelValue: 'a',
          size: 'sm',
          ariaLabel: 'x',
        },
      })
      const hidden = (value: string) =>
        tab(wrapper as Wrapper, value)
          .find('.os-tabs__label')
          .classes()
          .includes('sr-only')

      layout(wrapper, { 'a,b': [60, 100, 60] })
      notify()
      await nextTick()

      expect([hidden('a,b'), hidden('a'), hidden('b')]).toStrictEqual([true, false, false])

      layout(wrapper, { 'a,b': [500, 100, 50], a: [60, 100, 60], b: [60, 100, 60] })
      notify()
      await nextTick()

      expect([hidden('a,b'), hidden('a'), hidden('b')]).toStrictEqual([false, true, true])
    })

    it('keeps the title of a tab without a symbol, cut', async () => {
      wrapper = mount(OsTabs, {
        props: {
          options: [{ value: 'a', label: 'Announcements' }, ROW[1]],
          modelValue: 'call',
          size: 'sm',
          ariaLabel: 'x',
        },
      })

      layout(wrapper, { a: [30, 100, 60] })
      notify()
      await nextTick()

      expect(tab(wrapper, 'a').find('.os-tabs__label').classes()).not.toContain('sr-only')
    })

    it('stops observing when unmounted', () => {
      wrapper = mount(OsTabs, {
        props: { options: ROW, modelValue: 'call', size: 'sm', ariaLabel: 'x' },
      })

      wrapper.unmount()
      wrapper = undefined

      expect(disconnects).toBeGreaterThan(0)
    })

    it('stops observing when the tabs become large', async () => {
      wrapper = mount(OsTabs, {
        props: { options: ROW, modelValue: 'call', size: 'sm', ariaLabel: 'x' },
      })

      expect(observed).toHaveLength(3)

      await wrapper.setProps({ size: 'lg' })

      expect(observed).toHaveLength(0)
    })

    it('does without where there is no ResizeObserver', () => {
      // @ts-expect-error -- a browser without it
      globalThis.ResizeObserver = undefined
      wrapper = mount(OsTabs, {
        props: { options: ROW, modelValue: 'call', size: 'sm', ariaLabel: 'x' },
      })

      expect(tab(wrapper, 'people').find('.os-tabs__label').classes()).not.toContain('sr-only')
    })

    it('measures with 16px where the font size reads as nothing', async () => {
      const spy = vi
        .spyOn(window, 'getComputedStyle')
        .mockReturnValue({ fontSize: '' } as CSSStyleDeclaration)
      wrapper = mount(OsTabs, {
        props: {
          options: [{ value: 'a', label: 'A', icon: IconCheck }],
          modelValue: 'a',
          size: 'sm',
          ariaLabel: 'x',
        },
      })
      // 48px for the least of the title: 100 - 50 + 48 = 98 fits in 98, not in 97.
      layout(wrapper, { a: [98, 100, 50] })
      notify()
      await nextTick()

      expect(tab(wrapper, 'a').find('.os-tabs__label').classes()).not.toContain('sr-only')

      layout(wrapper, { a: [97, 100, 50] })
      notify()
      await nextTick()

      expect(tab(wrapper, 'a').find('.os-tabs__label').classes()).toContain('sr-only')

      spy.mockRestore()
    })
  })

  describe(titleFits, () => {
    it('fits with the whole of a short title, or the least of a long one', () => {
      expect(titleFits({ room: 70, whole: 70, title: 30, least: 48 })).toBe(true)
      expect(titleFits({ room: 69, whole: 70, title: 30, least: 48 })).toBe(false)
      expect(titleFits({ room: 88, whole: 140, title: 100, least: 48 })).toBe(true)
      expect(titleFits({ room: 87, whole: 140, title: 100, least: 48 })).toBe(false)
    })
  })

  describe('tooltips', () => {
    it('gives a tab with a tooltip its tooltip, no other tab', () => {
      wrapper = mount(OsTabs, {
        props: { options: ROW, modelValue: 'call', size: 'sm', ariaLabel: 'x' },
        attachTo: document.body,
      })

      const contents = tooltips().map((element) => element.textContent)

      expect(contents).toStrictEqual(['People – who is in the call', 'Call chat'])
      expect(tab(wrapper, 'people').attributes('aria-describedby')).toBe(tooltips()[0]?.id)
      expect(tab(wrapper, 'group').attributes('aria-describedby')).toBeUndefined()
    })

    it('follows a changed tooltip, and takes it away with its tab', async () => {
      wrapper = mount(OsTabs, {
        props: { options: ROW, modelValue: 'call', size: 'sm', ariaLabel: 'x' },
        attachTo: document.body,
      })

      await wrapper.setProps({
        options: [{ ...ROW[0], tooltip: 'Changed' } as TabsOption, ROW[2]],
      })

      expect(tooltips().map((element) => element.textContent)).toStrictEqual(['Changed'])

      wrapper.unmount()
      wrapper = undefined

      expect(tooltips()).toHaveLength(0)
    })

    it('moves a tooltip to the tab’s new button', async () => {
      const round = ref(0)
      const render = () =>
        h(OsTabs, {
          // A new key renders new buttons: the tooltip has to follow.
          key: round.value,
          options: ROW,
          modelValue: 'call',
          size: 'sm',
          ariaLabel: 'x',
        })
      wrapper = mount(render, { attachTo: document.body })

      round.value = 1
      await nextTick()

      expect(tooltips()).toHaveLength(2)
      expect(tab(wrapper, 'people').attributes('aria-describedby')).toBe(
        tooltips().find((element) => element.textContent === 'People – who is in the call')?.id,
      )
    })
  })

  describe('pointer', () => {
    it('opens a tab that is clicked', async () => {
      const { value, wrapper: mounted } = host(PAGE, 'posts')
      wrapper = mounted

      await tab(wrapper, 'comments').trigger('click')

      expect(value.value).toBe('comments')
    })

    it('does not open a disabled tab', async () => {
      const { value, wrapper: mounted } = host(PAGE, 'posts')
      wrapper = mounted

      await tab(wrapper, 'shouts').trigger('click')

      expect(value.value).toBe('posts')
    })
  })

  describe('keyboard accessibility', () => {
    it('is one tab stop: the open tab', () => {
      wrapper = mount(OsTabs, { props: { options: PAGE, modelValue: 'comments', ariaLabel: 'x' } })

      expect(tabs(wrapper).map((button) => button.attributes('tabindex'))).toStrictEqual([
        '-1',
        '0',
        '-1',
      ])
    })

    it('without an open tab, the first that can be opened', () => {
      wrapper = mount(OsTabs, {
        props: { options: [PAGE[2], PAGE[1]], ariaLabel: 'x' },
      })

      expect(tab(wrapper, 'comments').attributes('tabindex')).toBe('0')
    })

    it('without one that can be opened, the first', () => {
      wrapper = mount(OsTabs, { props: { options: [PAGE[2]], ariaLabel: 'x' } })

      expect(tab(wrapper, 'shouts').attributes('tabindex')).toBe('0')
    })

    it('with no tabs, renders an empty row', () => {
      wrapper = mount(OsTabs, { props: { options: [], ariaLabel: 'x' } })

      expect(tabs(wrapper)).toHaveLength(0)
    })

    it('opens the next and the previous tab with the arrow keys, wrapping at the ends', async () => {
      const { value, wrapper: mounted } = host(PAGE.slice(0, 2), 'posts')
      wrapper = mounted

      await tab(wrapper, 'posts').trigger('keydown', { key: 'ArrowRight' })

      expect(value.value).toBe('comments')
      expect(document.activeElement).toBe(tab(wrapper, 'comments').element)

      await tab(wrapper, 'comments').trigger('keydown', { key: 'ArrowRight' })

      expect(value.value).toBe('posts')

      await tab(wrapper, 'posts').trigger('keydown', { key: 'ArrowLeft' })

      expect(value.value).toBe('comments')
      expect(document.activeElement).toBe(tab(wrapper, 'comments').element)
    })

    it('reaches a disabled tab without opening it', async () => {
      const { value, wrapper: mounted } = host(PAGE, 'comments')
      wrapper = mounted

      await tab(wrapper, 'comments').trigger('keydown', { key: 'ArrowRight' })

      expect(document.activeElement).toBe(tab(wrapper, 'shouts').element)
      expect(value.value).toBe('comments')
    })

    it('goes to the first and the last tab with Home and End', async () => {
      const { value, wrapper: mounted } = host(PAGE.slice(0, 2), 'comments')
      wrapper = mounted

      await tab(wrapper, 'comments').trigger('keydown', { key: 'Home' })

      expect(value.value).toBe('posts')

      await tab(wrapper, 'posts').trigger('keydown', { key: 'End' })

      expect(value.value).toBe('comments')
    })

    it('leaves other keys alone', async () => {
      const { value, wrapper: mounted } = host(PAGE, 'posts')
      wrapper = mounted

      await tab(wrapper, 'posts').trigger('keydown', { key: 'Enter' })

      expect(value.value).toBe('posts')
    })

    it('leaves the arrow keys with a modifier to the browser', async () => {
      const { value, wrapper: mounted } = host(PAGE.slice(0, 2), 'posts')
      wrapper = mounted

      await tab(wrapper, 'posts').trigger('keydown', { key: 'ArrowRight', altKey: true })
      await tab(wrapper, 'posts').trigger('keydown', { key: 'ArrowRight', ctrlKey: true })
      await tab(wrapper, 'posts').trigger('keydown', { key: 'ArrowRight', metaKey: true })

      expect(value.value).toBe('posts')
    })

    it('shows a focus ring for the keyboard only', () => {
      wrapper = mount(OsTabs, { props: { options: PAGE, modelValue: 'posts', ariaLabel: 'x' } })

      expect(tab(wrapper, 'posts').classes()).toContain('focus-visible:outline-dashed')
    })
  })
})
