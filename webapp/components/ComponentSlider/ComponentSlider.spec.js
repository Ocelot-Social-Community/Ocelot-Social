import Vue from 'vue'
import { mount } from '@vue/test-utils'
import ComponentSlider from './ComponentSlider.vue'
import { ocelotIcons } from '@ocelot-social/ui/ocelot'

const localVue = global.localVue

describe('ComponentSlider.vue', () => {
  let wrapper
  let mocks
  let propsData

  beforeEach(() => {
    mocks = {
      $t: jest.fn(),
    }
    propsData = {
      sliderData: {
        sliderIndex: 0,
        sliderSelectorCallback: jest.fn().mockResolvedValue(true),
        sliders: [
          {
            validated: true,
            button: {
              icon: ocelotIcons.arrowRight,
              callback: jest.fn().mockResolvedValue(true),
              sliderCallback: jest.fn().mockResolvedValue(true),
            },
          },
          {
            validated: true,
            button: {
              icon: ocelotIcons.check,
              callback: jest.fn().mockResolvedValue(true),
              sliderCallback: jest.fn().mockResolvedValue(true),
            },
          },
        ],
      },
    }
  })

  describe('mount', () => {
    const Wrapper = () => {
      return mount(ComponentSlider, {
        mocks,
        localVue,
        propsData,
      })
    }

    beforeEach(() => {
      wrapper = Wrapper()
    })

    it('renders', () => {
      expect(wrapper.element.tagName).toBe('DIV')
    })

    it('click on next Button', async () => {
      await wrapper.find('button[data-test="next-button"]').trigger('click')
      await wrapper.vm.$nextTick()
      expect(propsData.sliderData.sliderSelectorCallback).toHaveBeenCalled()
    })

    // The slide's own callback may wait for the server; another slide chosen meanwhile is not
    // to be left by its answer.
    it('does not move on from a slide chosen while the callback ran', async () => {
      propsData.sliderData = Vue.observable(propsData.sliderData)
      wrapper = Wrapper()
      const [first, second] = propsData.sliderData.sliders
      propsData.sliderData.sliderIndex = 1
      second.button.sliderCallback.mockImplementation(async () => {
        propsData.sliderData.sliderIndex = 0
        return true
      })

      await wrapper.vm.onNextClick()

      expect(first.button.callback).not.toHaveBeenCalled()
      expect(propsData.sliderData.sliderSelectorCallback).not.toHaveBeenCalled()
    })
  })
})
