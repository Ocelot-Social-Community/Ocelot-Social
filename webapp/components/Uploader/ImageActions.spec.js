import { mount } from '@vue/test-utils'
import ImageActions from './ImageActions.vue'

const localVue = global.localVue

describe('ImageActions.vue', () => {
  let wrapper

  const Wrapper = (propsData = {}) =>
    mount(ImageActions, {
      localVue,
      propsData,
      mocks: { $t: (key) => key },
      slots: { default: '<div data-test="image-setting">setting</div>' },
    })
  const button = (name) => wrapper.find(`[data-test="${name}"]`)

  it('frames the actions under a legend that names the image', () => {
    wrapper = Wrapper()
    expect(wrapper.element.tagName).toBe('FIELDSET')
    expect(wrapper.find('legend').text()).toBe('contribution.teaserImage.actions')
  })

  describe('beside an image', () => {
    it('offers deleting and the image settings, but no cropping', () => {
      wrapper = Wrapper()
      expect(button('delete-button').exists()).toBe(true)
      expect(button('image-setting').exists()).toBe(true)
      expect(button('crop-button').exists()).toBe(false)
      expect(button('crop-confirm-button').exists()).toBe(false)
    })

    it('offers cropping when the image can be cropped', () => {
      wrapper = Wrapper({ canCrop: true })
      expect(button('crop-button').exists()).toBe(true)
    })

    it.each([
      ['crop-button', 'crop'],
      ['delete-button', 'delete'],
    ])('emits %s as %s', async (name, event) => {
      wrapper = Wrapper({ canCrop: true })
      await button(name).trigger('click')
      expect(wrapper.emitted(event)).toHaveLength(1)
    })
  })

  describe('while cropping', () => {
    beforeEach(() => {
      wrapper = Wrapper({ canCrop: true, cropping: true })
    })

    it('offers only confirm and cancel', () => {
      expect(button('crop-confirm-button').exists()).toBe(true)
      expect(button('crop-cancel-button').exists()).toBe(true)
      expect(button('crop-button').exists()).toBe(false)
      expect(button('delete-button').exists()).toBe(false)
      expect(button('image-setting').exists()).toBe(false)
    })

    it.each([
      ['crop-confirm-button', 'confirm'],
      ['crop-cancel-button', 'cancel'],
    ])('emits %s as %s', async (name, event) => {
      await button(name).trigger('click')
      expect(wrapper.emitted(event)).toHaveLength(1)
    })
  })
})
