import { mount, RouterLinkStub } from '@vue/test-utils'
import { OsButton } from '@ocelot-social/ui'

const localVue = global.localVue

// The Vue 2 half of packages/ui's OsButton tests: Vue 2 marks a comment with a flag rather than a
// type, and its template compiler keeps the line breaks between two elements as text. A slot whose
// every `v-if` is false then hands back a comment, a blank text node and another comment — which
// is not content, so no wrapper and no gap may render around it.
describe('OsButton in Vue 2, given slots that show nothing', () => {
  const Button = (slots) =>
    mount(
      {
        components: { OsButton },
        data: () => ({ shown: false }),
        template: `<os-button>${slots}</os-button>`,
      },
      { localVue },
    )

  it('renders no suffix wrapper', () => {
    const wrapper = Button(`Role
      <template #suffix>
        <span v-if="shown" class="lock" />
        <span v-if="shown" class="dot" />
      </template>`)

    expect(wrapper.find('.os-button__suffix').exists()).toBe(false)
  })

  it('renders no icon wrapper', () => {
    const wrapper = Button(`Save
      <template #icon>
        <span v-if="shown" class="icon" />
      </template>`)

    expect(wrapper.find('.os-button__icon').exists()).toBe(false)
  })

  it('renders the wrapper as soon as something shows', async () => {
    const wrapper = Button(`Role
      <template #suffix>
        <span v-if="shown" class="lock" />
        <span v-if="shown" class="dot" />
      </template>`)
    await wrapper.setData({ shown: true })

    expect(wrapper.find('.os-button__suffix .lock').exists()).toBe(true)
  })
})

describe('OsButton in Vue 2, as a disabled link', () => {
  const click = (element) => {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true })
    element.dispatchEvent(event)
    return event
  }

  it.each([
    ['a plain link', 'a', { href: '#test' }],
    ['a link component', RouterLinkStub, { to: '/test' }],
  ])('%s says so and does nothing on a click', (_, as, attrs) => {
    const onClick = jest.fn()
    const wrapper = mount(OsButton, {
      localVue,
      propsData: { as, disabled: true },
      attrs,
      listeners: { click: onClick },
      slots: { default: 'Link' },
    })

    expect(wrapper.attributes('aria-disabled')).toBe('true')
    expect(click(wrapper.find('span').element).defaultPrevented).toBe(true)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('a plain link acts on a click again once enabled', async () => {
    const onClick = jest.fn()
    const wrapper = mount(OsButton, {
      localVue,
      propsData: { as: 'a', disabled: true },
      attrs: { href: '#test' },
      listeners: { click: onClick },
      slots: { default: 'Link' },
    })
    await wrapper.setProps({ disabled: false })

    expect(click(wrapper.find('span').element).defaultPrevented).toBe(false)
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
