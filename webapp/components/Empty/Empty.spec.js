import { shallowMount } from '@vue/test-utils'

import Empty from './Empty.vue'
import OfflineIcon from '~/static/img/empty/offline.svg'

const localVue = global.localVue

describe('Empty.vue', () => {
  let propsData, wrapper

  beforeEach(() => {
    propsData = {}
  })

  const Wrapper = () => {
    return shallowMount(Empty, { propsData, localVue })
  }

  describe('shallowMount', () => {
    beforeEach(() => {
      wrapper = Wrapper()
    })

    it('renders an image with an alert icon as default', () => {
      expect(wrapper.find('img').attributes().src).toBe('/img/empty/alert.svg')
    })

    // The icon only illustrates the message next to it: a screen reader skips it, instead of
    // reading out "Empty" — which was wrong for an error anyway.
    it('marks the icon as decoration', () => {
      expect(wrapper.find('img').attributes().alt).toBe('')
    })

    describe('receives icon prop', () => {
      it.each(['messages', 'events', 'alert', 'tasks', 'docs', 'file', 'offline'])(
        'accepts %s',
        (icon) => {
          expect(Empty.props.icon.validator(icon)).toBeTruthy()
        },
      )

      // Offline, an image would have to come over the connection that is missing.
      it('renders the offline icon inline, not as an image to load', () => {
        propsData.icon = 'offline'
        wrapper = Wrapper()
        expect(wrapper.findComponent(OfflineIcon).exists()).toBe(true)
        expect(wrapper.findComponent(OfflineIcon).attributes('aria-hidden')).toBe('true')
        expect(wrapper.find('img').exists()).toBe(false)
      })

      it('rejects an icon it does not have', () => {
        expect(Empty.props.icon.validator('rocket')).toBeFalsy()
      })

      it('renders an image with that icon', () => {
        propsData.icon = 'messages'
        wrapper = Wrapper()
        expect(wrapper.find('img').attributes().src).toBe(`/img/empty/${propsData.icon}.svg`)
      })
    })

    describe('receives message prop', () => {
      it('renders that message', () => {
        propsData.message = 'this is a custom message for Empty component'
        wrapper = Wrapper()
        expect(wrapper.find('.hc-empty-message').text()).toEqual(propsData.message)
      })
    })

    describe('receives margin prop', () => {
      it('sets margin to that margin', () => {
        propsData.margin = 'xxx-small'
        wrapper = Wrapper()
        expect(wrapper.find('.hc-empty').classes()).toContain('ds-my-xxx-small')
      })
    })
  })
})
