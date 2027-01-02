import { mount } from '@vue/test-utils'
import { OsDropdown, OsMenu } from '@ocelot-social/ui'

// As router-link, which takes the target as `to`.
const Link = {
  props: ['to'],
  render(h) {
    return h('a', { attrs: { href: this.to } }, this.$slots.default)
  },
}

// The Vue 2 branches of OsMenu in OsDropdown; everything else is tested in packages/ui.
const Menu = {
  components: { OsDropdown, OsMenu },
  data: () => ({
    chosen: [],
    link: Link,
    routes: [
      { label: 'Edit', path: '/edit' },
      { label: 'Mute', name: 'mute' },
    ],
  }),
  template: `
    <os-dropdown>
      <template #default="{ toggleMenu }">
        <button class="trigger" @click="toggleMenu()">Actions</button>
      </template>
      <template #content>
        <os-menu
          class="popover"
          data-test="menu"
          :as="link"
          :routes="routes"
          :matcher="(url, route) => route.name === 'mute'"
          @select="(route, event) => chosen.push([route, event.type])"
        />
      </template>
    </os-dropdown>`,
}

describe('OsMenu in an OsDropdown', () => {
  let wrapper
  const trigger = () => wrapper.find('.trigger')
  const entries = () => wrapper.findAll('[role="menuitem"]')

  beforeEach(async () => {
    wrapper = mount(Menu, { attachTo: document.body })
    await trigger().trigger('click')
  })

  afterEach(() => wrapper.destroy())

  it('is a menu, named after the button, with the attributes of the caller', () => {
    const menu = wrapper.find('[data-test="menu"]')
    expect(menu.element.tagName).toBe('DIV')
    expect(menu.classes()).toEqual(expect.arrayContaining(['popover', 'os-menu--dropdown']))
    expect(menu.find('[role="menu"]').attributes('aria-label')).toBe('Actions')
  })

  it('renders what leads to a page as the link, and what does something as a button', () => {
    expect(wrapper.findComponent(Link).props('to')).toBe('/edit')
    expect(entries().at(1).element.tagName).toBe('BUTTON')
    expect(entries().at(1).attributes('aria-current')).toBeTruthy()
  })

  it('moves the focus with the arrow keys', async () => {
    entries().at(0).element.focus()
    await entries().at(0).trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(entries().at(1).element)
  })

  it('tells once what was chosen, closes, and gives the focus back to the button', async () => {
    entries().at(1).element.focus()
    await entries().at(1).trigger('click')
    expect(wrapper.vm.chosen).toEqual([[wrapper.vm.routes[1], 'click']])
    expect(trigger().attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(trigger().element)
  })
})
