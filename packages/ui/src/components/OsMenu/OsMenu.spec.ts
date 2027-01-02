import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import { IconCheck, OsIcon } from '#src/components/OsIcon'

import OsMenu from './OsMenu.vue'
import OsMenuItem from './OsMenuItem.vue'

const routes = [
  { name: 'Home', path: '/' },
  { name: 'Settings', path: '/settings' },
  { name: 'Profile', path: '/profile' },
]

const nestedRoutes = [
  { name: 'Home', path: '/' },
  {
    name: 'Posts',
    path: '/posts',
    children: [
      { name: 'All', path: '/posts/all' },
      { name: 'Drafts', path: '/posts/drafts' },
    ],
  },
]

describe('osMenu', () => {
  it('renders a nav element with os-menu class', () => {
    const wrapper = mount(OsMenu, { props: { routes } })

    expect(wrapper.find('nav.os-menu').exists()).toBe(true)
  })

  it('renders a ul.os-menu-list', () => {
    const wrapper = mount(OsMenu, { props: { routes } })

    expect(wrapper.find('ul.os-menu-list').exists()).toBe(true)
  })

  it('renders menu items for each route', () => {
    const wrapper = mount(OsMenu, { props: { routes } })
    const items = wrapper.findAll('.os-menu-item')

    expect(items).toHaveLength(3)
  })

  it('renders the links as "a" by default', () => {
    const wrapper = mount(OsMenu, { props: { routes } })
    const links = wrapper.findAll('.os-menu-item-link')

    expect(links[0].element.tagName).toBe('A')
  })

  it('renders the links as another element, the menu stays a nav', () => {
    const wrapper = mount(OsMenu, {
      props: { routes, as: 'button' },
    })
    const links = wrapper.findAll('.os-menu-item-link')

    expect((wrapper.element as HTMLElement).tagName).toBe('NAV')
    expect(links[0].element.tagName).toBe('BUTTON')
  })

  it('applies custom nameParser', () => {
    const wrapper = mount(OsMenu, {
      props: {
        routes: [{ name: 'test', path: '/test' }],
        nameParser: () => 'Custom Name',
      },
    })

    expect(wrapper.find('.os-menu-item-link').text()).toBe('Custom Name')
  })

  it('renders an entry that leads nowhere as a button', () => {
    const wrapper = mount(OsMenu, {
      props: { routes: [{ name: 'Mute' }, { name: 'A', path: '/a' }] },
    })
    const [mute, page] = wrapper.findAll('.os-menu-item-link')

    expect(mute.element.tagName).toBe('BUTTON')
    expect(mute.attributes('type')).toBe('button')
    expect(mute.attributes('href')).toBeUndefined()
    expect(page.element.tagName).toBe('A')
  })

  it('names an entry by its label, else by its name, with its icon before it', () => {
    const wrapper = mount(OsMenu, {
      props: { routes: [{ name: 'mute', label: 'Mute', icon: IconCheck }, { name: 'Edit' }] },
    })
    const [mute, edit] = wrapper.findAll('.os-menu-item-link')

    expect(mute.text()).toBe('Mute')
    expect(mute.findComponent(OsIcon).exists()).toBe(true)
    expect(edit.text()).toBe('Edit')
    expect(edit.findComponent(OsIcon).exists()).toBe(false)
  })

  it('default nameParser falls back to "" when route has no name', () => {
    const wrapper = mount(OsMenu, {
      props: { routes: [{ path: '/test' }] },
    })

    expect(wrapper.find('.os-menu-item-link').text()).toBe('')
  })

  it('applies matcher for active state', () => {
    const wrapper = mount(OsMenu, {
      props: {
        routes,
        matcher: (_url: string, route: Record<string, unknown>) => route.path === '/settings',
      },
    })
    const items = wrapper.findAll('.os-menu-item-link')
    const settingsLink = items[1]

    expect(settingsLink.classes()).toContain('os-menu-item--active')
  })

  it('renders menuitem scoped slot', () => {
    const wrapper = mount(OsMenu, {
      props: { routes },
      slots: {
        menuitem: `<template #menuitem="{ route, name }">
          <li class="custom-item">{{ name }}</li>
        </template>`,
      },
    })

    expect(wrapper.findAll('.custom-item')).toHaveLength(3)
  })

  it('renders its default slot instead of routes', () => {
    const wrapper = mount(OsMenu, {
      props: { routes },
      slots: { default: '<li class="custom">Custom</li>' },
    })

    expect(wrapper.find('li.custom').exists()).toBe(true)
    expect(wrapper.findAll('.os-menu-item')).toHaveLength(0)
  })

  it('renders an empty list without routes or slot', () => {
    const wrapper = mount(OsMenu)

    expect(wrapper.find('ul.os-menu-list').element.children).toHaveLength(0)
  })

  it('marks the dropdown look', () => {
    const wrapper = mount(OsMenu, { props: { routes, dropdown: true } })

    expect(wrapper.find('nav').classes()).toContain('os-menu--dropdown')
  })

  it('lets a class from outside win over its own', () => {
    const wrapper = mount(OsMenu, { props: { routes }, attrs: { class: 'extra' } })

    expect(wrapper.find('nav').classes()).toStrictEqual(['os-menu', 'extra'])
  })

  it('emits select with the route, once per click', async () => {
    const wrapper = mount(OsMenu, { props: { routes } })

    await wrapper.find('.os-menu-item-link').trigger('click')

    expect(wrapper.emitted('select')).toHaveLength(1)
    expect(wrapper.emitted('select')?.[0]?.[0]).toStrictEqual(routes[0])
  })

  describe('keyboard accessibility', () => {
    it('menu items are rendered as focusable links', () => {
      const wrapper = mount(OsMenu, { props: { routes } })
      const links = wrapper.findAll('.os-menu-item-link')

      expect(links.length).toBeGreaterThan(0)

      links.forEach((link) => {
        expect(link.element.tagName).toBe('A')
      })
    })
  })
})

describe('osMenuItem', () => {
  const parentMenu = {
    as: 'a',
    urlParser: (route: Record<string, unknown>) => (route.path as string) || '/',
    nameParser: (route: Record<string, unknown>) => (route.name as string) || '',
    matcher: () => false,
    isExact: (url: string) => url === '/',
    handleSelect: () => {},
  }

  it('renders an li with os-menu-item class', () => {
    const wrapper = mount(OsMenuItem, {
      props: { route: routes[0] },
      global: { provide: { $parentMenu: parentMenu } },
    })

    expect(wrapper.find('li.os-menu-item').exists()).toBe(true)
  })

  it('renders link with correct href', () => {
    const wrapper = mount(OsMenuItem, {
      props: { route: { name: 'Test', path: '/test' } },
      global: { provide: { $parentMenu: parentMenu } },
    })

    expect(wrapper.find('.os-menu-item-link').attributes('href')).toBe('/test')
  })

  it('displays route name', () => {
    const wrapper = mount(OsMenuItem, {
      props: { route: { name: 'My Item', path: '/item' } },
      global: { provide: { $parentMenu: parentMenu } },
    })

    expect(wrapper.find('.os-menu-item-link').text()).toBe('My Item')
  })

  it('applies level class based on parents', () => {
    const wrapper = mount(OsMenuItem, {
      props: {
        route: { name: 'Child', path: '/child' },
        parents: [{ name: 'Parent', path: '/parent' }],
      },
      global: { provide: { $parentMenu: parentMenu } },
    })

    expect(wrapper.find('.os-menu-item').classes()).toContain('os-menu-item-level-1')
  })

  it('emits click with route on click', async () => {
    const route = { name: 'Test', path: '/test' }
    const wrapper = mount(OsMenuItem, {
      props: { route },
      global: { provide: { $parentMenu: parentMenu } },
    })

    await wrapper.find('.os-menu-item-link').trigger('click')

    const clicks = wrapper.emitted('click')

    expect(clicks).toHaveLength(1)
    expect(clicks?.[0]?.[1]).toStrictEqual(route)
  })

  it('renders submenu for routes with children', () => {
    const wrapper = mount(OsMenuItem, {
      props: { route: nestedRoutes[1] },
      global: { provide: { $parentMenu: parentMenu } },
    })

    expect(wrapper.find('.os-menu-item-submenu').exists()).toBe(true)
    expect(wrapper.findAll('.os-menu-item-submenu .os-menu-item')).toHaveLength(2)
  })

  it('tells a click in its submenu as that of the entry there, not as its own', async () => {
    const wrapper = mount(OsMenu, { props: { routes: nestedRoutes } })

    await wrapper.find('.os-menu-item-submenu .os-menu-item-link').trigger('click')

    expect(wrapper.emitted('select')).toHaveLength(1)
    expect(wrapper.emitted('select')?.[0]?.[0]).toStrictEqual(nestedRoutes[1].children?.[0])
  })

  it('marks the active entry for screen readers, a button not as a page', () => {
    const wrapper = mount(OsMenu, {
      props: {
        routes: [{ name: 'A', path: '/a' }, { name: 'B' }, { name: 'C' }],
        matcher: (_url, { name }) => name !== 'C',
      },
    })
    const current = wrapper
      .findAll('.os-menu-item-link')
      .map((link) => link.attributes('aria-current'))

    expect(current).toStrictEqual(['page', 'true', undefined])
  })

  it('renders default slot content', () => {
    const wrapper = mount(OsMenuItem, {
      props: { route: { name: 'Test', path: '/test' } },
      global: { provide: { $parentMenu: parentMenu } },
      slots: { default: '<strong>Custom</strong>' },
    })

    expect(wrapper.find('.os-menu-item-link strong').text()).toBe('Custom')
  })

  it('adds active class when matcher returns true', () => {
    const activeMenu = {
      ...parentMenu,
      matcher: () => true,
    }
    const wrapper = mount(OsMenuItem, {
      props: { route: { name: 'Test', path: '/test' } },
      global: { provide: { $parentMenu: activeMenu } },
    })

    expect(wrapper.find('.os-menu-item-link').classes()).toContain('os-menu-item--active')
  })

  it('renders nothing without a route', () => {
    const wrapper = mount(OsMenuItem, { global: { provide: { $parentMenu: parentMenu } } })

    expect(wrapper.find('li').exists()).toBe(false)
  })

  it('prefers its own `as` over that of the menu', () => {
    const wrapper = mount(OsMenuItem, {
      props: { route: { name: 'Test', path: '/test' }, as: 'span' },
      global: { provide: { $parentMenu: parentMenu } },
    })

    expect(wrapper.find('.os-menu-item-link').element.tagName).toBe('SPAN')
  })

  describe('variant', () => {
    const linkOf = (props: Record<string, unknown>) =>
      mount(OsMenuItem, {
        props: { route: { name: 'Leave', path: '/leave' }, ...props },
        global: { provide: { $parentMenu: parentMenu } },
      }).find('.os-menu-item-link')

    it('keeps the menu colours without one', () => {
      const classes = linkOf({}).classes()

      expect(classes.some((name) => name.startsWith('[--os-menu-item'))).toBe(false)
    })

    it('colours a warning in the warning colour, on hover as well', () => {
      const classes = linkOf({ variant: 'warning' }).classes()

      expect(classes).toContain('[--os-menu-item-color:var(--color-warning)]')
      expect(classes).toContain('[--os-menu-item-hover-color:var(--color-warning)]')
    })

    it('colours a danger in the danger colour, on hover as well', () => {
      const classes = linkOf({ variant: 'danger' }).classes()

      expect(classes).toContain('[--os-menu-item-color:var(--color-danger)]')
      expect(classes).toContain('[--os-menu-item-hover-color:var(--color-danger)]')
    })

    it("takes the route's variant, and its own before it", () => {
      const route = { name: 'Leave', path: '/leave', variant: 'danger' }

      expect(linkOf({ route }).classes()).toContain('[--os-menu-item-color:var(--color-danger)]')
      expect(linkOf({ route, variant: 'warning' }).classes()).toContain(
        '[--os-menu-item-color:var(--color-warning)]',
      )
    })

    it('ignores a variant it does not know', () => {
      const classes = linkOf({
        route: { name: 'Leave', path: '/leave', variant: 'purple' },
      }).classes()

      expect(classes.some((name) => name.startsWith('[--os-menu-item'))).toBe(false)
    })

    it('colours the items of a menu by their routes', () => {
      const wrapper = mount(OsMenu, {
        props: { routes: [routes[0], { name: 'Log out', path: '/logout', variant: 'danger' }] },
      })
      const links = wrapper.findAll('.os-menu-item-link')

      expect(links[0].classes()).not.toContain('[--os-menu-item-color:var(--color-danger)]')
      expect(links[1].classes()).toContain('[--os-menu-item-color:var(--color-danger)]')
    })
  })

  describe('without a parent menu', () => {
    it('renders a link to the route path, named after the route', () => {
      const wrapper = mount(OsMenuItem, { props: { route: { name: 'Test', path: '/test' } } })
      const link = wrapper.find('.os-menu-item-link')

      expect(link.element.tagName).toBe('A')
      expect(link.attributes('href')).toBe('/test')
      expect(link.text()).toBe('Test')
      expect(link.classes()).not.toContain('os-menu-item--active')
    })

    it('is a button with an empty name for an empty route', () => {
      const wrapper = mount(OsMenuItem, { props: { route: {} } })
      const link = wrapper.find('.os-menu-item-link')

      expect(link.element.tagName).toBe('BUTTON')
      expect(link.text()).toBe('')
    })

    it('still emits click', async () => {
      const route = { name: 'Test', path: '/test' }
      const wrapper = mount(OsMenuItem, { props: { route } })

      await wrapper.find('.os-menu-item-link').trigger('click')

      expect(wrapper.emitted('click')?.[0]?.[1]).toStrictEqual(route)
    })
  })

  describe('link bindings', () => {
    // Read from the computed: under Vue 3, `h('router-link')` does not resolve a component, the
    // webapp (Vue 2) renders these string tags; what the item hands them is the contract.
    function bindings(as: unknown, route: Record<string, unknown>) {
      const wrapper = mount(OsMenuItem, {
        props: { route, as: as as string },
        global: { provide: { $parentMenu: parentMenu } },
      })
      return (wrapper.vm as unknown as { bindings: unknown }).bindings
    }

    it('passes a named route with params to router-link and nuxt-link', () => {
      const route = { name: 'post', params: { id: '1' } }
      const to = { to: { name: 'post', params: { id: '1' } } }

      expect(bindings('router-link', route)).toStrictEqual(to)
      expect(bindings('nuxt-link', route)).toStrictEqual(to)
    })

    it('passes the url to router-link when the route has a path', () => {
      const route = { name: 'post', params: { id: '1' }, path: '/p/1' }

      expect(bindings('router-link', route)).toStrictEqual({ to: '/p/1' })
    })

    it('passes the url as `to` to a custom link component, with the name as its slot', () => {
      const MyLink = {
        name: 'MyLink',
        props: { to: { type: String, default: null } },
        template: '<a :href="to"><slot /></a>',
      }
      const route = { name: 'Test', path: '/test' }

      expect(bindings(MyLink, route)).toStrictEqual({ to: '/test' })

      const wrapper = mount(OsMenuItem, {
        props: { route, as: MyLink as unknown as string },
        global: { provide: { $parentMenu: parentMenu } },
      })

      expect(wrapper.find('a').attributes('href')).toBe('/test')
      expect(wrapper.find('a').text()).toBe('Test')
    })
  })

  describe('keyboard accessibility', () => {
    it('menu item links are focusable', () => {
      const wrapper = mount(OsMenuItem, {
        props: { route: { name: 'Test', path: '/test' } },
        global: { provide: { $parentMenu: parentMenu } },
      })
      const link = wrapper.find('.os-menu-item-link')

      expect(link.element.tagName).toBe('A')
    })
  })
})
