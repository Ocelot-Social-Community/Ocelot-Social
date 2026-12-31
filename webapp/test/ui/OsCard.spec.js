import { mount, RouterLinkStub } from '@vue/test-utils'
import { OsCard } from '@ocelot-social/ui'

// The library tests its Vue 3 branch; this is the Vue 2 one, as the webapp renders it.
describe('OsCard under Vue 2', () => {
  it('renders as a component, which gets the class, the props and the content', () => {
    const wrapper = mount(OsCard, {
      propsData: { as: RouterLinkStub },
      attrs: { to: '/post/1', 'aria-label': 'A post' },
      slots: { default: '<p>Card content</p>' },
    })

    expect(wrapper.element.tagName).toBe('A')
    expect(wrapper.findComponent(RouterLinkStub).props('to')).toBe('/post/1')
    expect(wrapper.attributes('aria-label')).toBe('A post')
    expect(wrapper.classes()).toContain('os-card')
    expect(wrapper.find('p').text()).toBe('Card content')
  })
})
