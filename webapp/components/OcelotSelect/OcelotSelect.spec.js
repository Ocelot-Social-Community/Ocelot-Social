import { mount } from '@vue/test-utils'
import OcelotSelect from './OcelotSelect.vue'

const localVue = global.localVue

describe('OcelotSelect', () => {
  const Wrapper = (propsData = {}) =>
    mount(OcelotSelect, {
      localVue,
      propsData: { options: [], value: '', placeholder: 'Pick one', ...propsData },
    })

  // Text typed into the search but never selected, once the select has closed again.
  const typeAndClose = async (wrapper, text) => {
    wrapper.vm.openAndFocus()
    wrapper.vm.searchString = text
    wrapper.vm.closeAndBlur()
    await wrapper.vm.$nextTick()
  }

  describe('closed with typed but unselected text', () => {
    it('shows the placeholder by default', async () => {
      const wrapper = Wrapper()
      await typeAndClose(wrapper, '7112 Duvin')

      expect(wrapper.find('.ds-select-placeholder').text()).toBe('Pick one')
      expect(wrapper.find('.ds-select-value').text()).not.toContain('7112 Duvin')
    })

    it('shows the typed text instead with keepSearchVisible', async () => {
      const wrapper = Wrapper({ keepSearchVisible: true })
      await typeAndClose(wrapper, '7112 Duvin')

      expect(wrapper.find('.ds-select-placeholder').exists()).toBe(false)
      expect(wrapper.find('.ds-select-value').text()).toBe('7112 Duvin')
    })

    it('still shows a selected value over the typed text', async () => {
      const wrapper = Wrapper({ keepSearchVisible: true, value: 'Berlin' })
      await typeAndClose(wrapper, 'Hamb')

      expect(wrapper.find('.ds-select-value').text()).toBe('Berlin')
    })
  })

  describe('click outside', () => {
    let wrapper, outside

    beforeEach(() => {
      outside = document.createElement('div')
      document.body.appendChild(outside)
      wrapper = mount(OcelotSelect, {
        localVue,
        attachTo: document.body,
        propsData: { options: ['Berlin'], value: '' },
      })
      wrapper.vm.openAndFocus()
    })

    afterEach(() => {
      wrapper.destroy()
      outside.remove()
    })

    const press = (target, button = 0) =>
      target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button }))
    const release = (target, button = 0) =>
      target.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button }))
    const click = (target) => target.dispatchEvent(new MouseEvent('click', { bubbles: true }))

    it('closes the select when pressed and released outside', () => {
      press(outside)
      click(outside)

      expect(wrapper.vm.isOpen).toBe(false)
      expect(wrapper.vm.focus).toBe(false)
    })

    it('keeps the select open when a text selection is released outside', () => {
      // A drag from the input to outside: the click lands on a common ancestor.
      press(wrapper.find('input').element)
      click(document.body)

      expect(wrapper.vm.isOpen).toBe(true)
      expect(wrapper.vm.focus).toBe(true)
    })

    it('keeps it open as well when the release comes first, as it does in a browser', () => {
      jest.useFakeTimers()
      press(wrapper.find('input').element)
      release(document.body)
      click(document.body)
      jest.runAllTimers()
      jest.useRealTimers()

      expect(wrapper.vm.isOpen).toBe(true)
      expect(wrapper.vm.focus).toBe(true)
    })

    // A press inside that ends without a click — another button, or released beyond the window —
    // must not swallow the next click outside, say one a key triggers on a button.
    it('closes on an outside click after a press inside that ended without a click', () => {
      jest.useFakeTimers()
      press(wrapper.find('input').element, 2)
      release(wrapper.find('input').element, 2)
      jest.runAllTimers()
      jest.useRealTimers()
      click(outside)

      expect(wrapper.vm.isOpen).toBe(false)
      expect(wrapper.vm.focus).toBe(false)
    })

    it('closes on the next real outside click after such a selection', () => {
      press(wrapper.find('input').element)
      click(document.body)
      press(outside)
      click(outside)

      expect(wrapper.vm.isOpen).toBe(false)
    })

    it('stops listening once destroyed', () => {
      const closeAndBlur = jest.spyOn(wrapper.vm, 'closeAndBlur')
      wrapper.destroy()
      press(outside)
      release(outside)
      click(outside)

      expect(closeAndBlur).not.toHaveBeenCalled()
    })
  })
})
