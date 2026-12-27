import { mount } from '@vue/test-utils'
import CustomButton from './CustomButton.vue'

const localVue = global.localVue

describe('CustomButton.vue', () => {
  const mocks = { $t: (key) => key }
  const stubs = { NuxtLink: true }

  const mountButton = (settings) =>
    mount(CustomButton, {
      mocks,
      localVue,
      stubs,
      propsData: {
        settings: {
          toolTipIdent: 'actions.save',
          iconAltText: 'Icon',
          url: 'https://example.test',
          ...settings,
        },
      },
    })

  const sources = (wrapper) => wrapper.findAll('img').wrappers.map((img) => img.attributes('src'))

  it('is described by its tooltip, the text of its label', () => {
    const wrapper = mountButton({ iconPath: '/icon.svg' })
    const tooltip = document.getElementById(
      wrapper.find('.custom-button').attributes('aria-describedby'),
    )
    expect(tooltip.getAttribute('role')).toBe('tooltip')
    expect(tooltip.textContent).toBe('actions.save')
  })

  it('shows one icon when the icon is the same for both themes', () => {
    const wrapper = mountButton({ iconPath: '/icon.svg' })
    expect(sources(wrapper)).toEqual(['/icon.svg'])
    expect(wrapper.find('.custom-button-for-light').exists()).toBe(false)
    expect(wrapper.find('.custom-button-for-dark').exists()).toBe(false)
  })

  it('shows one icon when both themes name the same one', () => {
    const wrapper = mountButton({
      iconPath: '/icon.svg',
      light: { iconPath: '/icon.svg' },
      dark: { iconPath: '/icon.svg' },
    })
    expect(sources(wrapper)).toEqual(['/icon.svg'])
  })

  it('shows the icon of each theme, the other one hidden by its class', () => {
    const wrapper = mountButton({ iconPath: '/icon.svg', dark: { iconPath: '/icon-dark.svg' } })
    expect(sources(wrapper)).toEqual(['/icon.svg', '/icon-dark.svg'])
    expect(wrapper.find('img.custom-button-for-light').attributes('src')).toBe('/icon.svg')
    expect(wrapper.find('img.custom-button-for-dark').attributes('src')).toBe('/icon-dark.svg')
  })

  it('shows an icon named for the light theme only in the light theme', () => {
    const wrapper = mountButton({ light: { iconPath: '/l.svg' } })
    expect(sources(wrapper)).toEqual(['/l.svg'])
    expect(wrapper.find('img').classes()).toContain('custom-button-for-light')
  })

  it('shows an icon named for the dark theme only in the dark theme, and no image without one', () => {
    const wrapper = mountButton({ dark: { iconPath: '/d.svg' } })
    expect(sources(wrapper)).toEqual(['/d.svg'])
    expect(wrapper.find('img').classes()).toContain('custom-button-for-dark')
    expect(sources(mountButton({}))).toEqual([])
  })

  it('takes the icons of the themes alone', () => {
    const wrapper = mountButton({ light: { iconPath: '/l.svg' }, dark: { iconPath: '/d.svg' } })
    expect(sources(wrapper)).toEqual(['/l.svg', '/d.svg'])
  })

  it('gives both icons the alt text and the width', () => {
    const wrapper = mountButton({
      iconPath: '/icon.svg',
      iconWidth: '28px',
      dark: { iconPath: '/icon-dark.svg' },
    })
    for (const img of wrapper.findAll('img').wrappers) {
      expect(img.attributes('alt')).toBe('Icon')
      expect(img.attributes('style')).toContain('width: 28px')
    }
  })
})
