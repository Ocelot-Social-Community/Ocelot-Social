import { mount } from '@vue/test-utils'
import MenuLegend from './MenuLegend'

const localVue = global.localVue

// Renders the legend's popover right away instead of on a click.
const OsDropdown = {
  template: '<div><slot :toggleMenu="() => {}" /><slot name="content" /></div>',
}

describe('MenuLegend.vue', () => {
  let wrapper

  it('names the keys that edit a chosen hashtag or mention and keep typed text as text', () => {
    wrapper = mount(MenuLegend, {
      mocks: { $t: (key) => key },
      localVue,
      stubs: { OsDropdown },
    })

    expect(shortcutFor('editor.legend.editHashtagOrMention')).toBe('editor.legend.keys.backspace')
    expect(shortcutFor('editor.legend.keepTypedText')).toBe('editor.legend.keys.escape')
    // "@Abc" over "#Abc" stands in the round button of both.
    const buttons = wrapper.findAll('.legend-lines')
    expect(buttons.length).toBe(2)
    expect(buttons.at(0).text()).toBe('@Abc#Abc')
  })

  const shortcutFor = (name) =>
    wrapper
      .findAll('.legend-table')
      .filter((row) => row.text().includes(name))
      .at(0)
      .find('.tool-shortcut')
      .text()

  it.each([
    ['Win32', 'editor.legend.keys.ctrl'],
    ['MacIntel', 'editor.legend.keys.cmd'],
    ['iPhone', 'editor.legend.keys.cmd'],
    ['iPad', 'editor.legend.keys.cmd'],
    ['iPod', 'editor.legend.keys.cmd'],
    ['Linux x86_64', 'editor.legend.keys.ctrl'],
  ])('shows correct shortcuts on %s', (platform, modifier) => {
    const platformSpy = jest.spyOn(window.navigator, 'platform', 'get').mockReturnValue(platform)

    try {
      wrapper = mount(MenuLegend, {
        mocks: { $t: (key) => key },
        localVue,
        stubs: { OsDropdown },
      })

      expect(shortcutFor('editor.legend.bold')).toBe(`${modifier} + B`)
      expect(shortcutFor('editor.legend.italic')).toBe(`${modifier} + I`)
      expect(shortcutFor('editor.legend.underline')).toBe(`${modifier} + U`)
      expect(shortcutFor('editor.legend.link')).toBe(`${modifier} + K`)
      expect(shortcutFor('editor.legend.heading3')).toBe('### + editor.legend.keys.space')
      expect(shortcutFor('editor.legend.quote')).toBe('> + editor.legend.keys.space')
    } finally {
      platformSpy.mockRestore()
    }
  })
})
