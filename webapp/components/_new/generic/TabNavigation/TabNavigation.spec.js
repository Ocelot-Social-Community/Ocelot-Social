import { mount } from '@vue/test-utils'
import TabNavigation from './TabNavigation'

const localVue = global.localVue

describe('TabNavigation', () => {
  let mocks, propsData, wrapper
  const Wrapper = () => {
    return mount(TabNavigation, { mocks, localVue, propsData, attachTo: document.body })
  }

  afterEach(() => {
    wrapper.destroy()
  })

  beforeEach(() => {
    mocks = {
      $t: jest.fn(),
    }
    propsData = {
      tabs: [
        {
          type: 'Post',
          title: 'Posts',
          count: 12,
          disabled: false,
        },
        {
          type: 'User',
          title: 'Users',
          count: 9,
          disabled: false,
        },
        {
          type: 'Hashtag',
          title: 'Hashtags',
          count: 0,
          disabled: true,
        },
      ],
      activeTab: 'Post',
      ariaLabel: 'Choose kind of results',
      panelId: 'results-panel',
    }
    wrapper = Wrapper()
  })

  describe('mount', () => {
    it('renders tab-navigation component', () => {
      expect(wrapper.find('.tab-navigation').exists()).toBe(true)
    })

    it('is a tab list named by what it chooses', () => {
      const list = wrapper.find('[role="tablist"]')
      expect(list.attributes('aria-label')).toBe('Choose kind of results')
      expect(list.findAll('[role="tab"]')).toHaveLength(3)
    })

    it('names each tab after the panel it controls', () => {
      const tabs = wrapper.findAll('[role="tab"]').wrappers
      expect(tabs.map((tab) => tab.attributes('id'))).toEqual([
        'results-panel-tab-Post',
        'results-panel-tab-User',
        'results-panel-tab-Hashtag',
      ])
      expect(tabs.map((tab) => tab.attributes('aria-controls'))).toEqual([
        'results-panel',
        'results-panel',
        'results-panel',
      ])
    })

    describe('displays', () => {
      beforeEach(() => {
        jest.useFakeTimers()
        // Re-mount with fake timers so requestAnimationFrame is captured
        wrapper = Wrapper()
        jest.advanceTimersByTime(1600)
      })

      afterEach(() => {
        jest.useRealTimers()
      })

      it('shows tab with 12 posts', () => {
        expect(wrapper.find('[data-test="Post-tab"]').text()).toContain('12')
      })

      it('shows tab with 9 users', () => {
        expect(wrapper.find('[data-test="User-tab"]').text()).toContain('9')
      })

      it('shows the numbers in the primary colour', () => {
        expect(wrapper.find('[data-test="Post-tab"] .os-number').classes()).toContain(
          'text-(--color-primary)',
        )
      })

      it('shows tab with 0 hashtags', () => {
        expect(wrapper.find('[data-test="Hashtag-tab"]').text()).toContain('0')
      })

      describe('basic props setting', () => {
        it('has post tab as active tab', () => {
          expect(wrapper.find('[data-test="Post-tab"]').attributes('aria-selected')).toBe('true')
        })

        it('has user tab inactive', () => {
          expect(wrapper.find('[data-test="User-tab"]').attributes('aria-selected')).toBe('false')
        })

        it('has hashtag tab disabled', () => {
          expect(wrapper.find('[data-test="Hashtag-tab"]').attributes('aria-disabled')).toBe('true')
        })
      })
    })

    describe('interactions', () => {
      it('emits "switch-tab" with "User" after clicking on user tab', () => {
        wrapper.find('[data-test="User-tab"]').trigger('click')
        expect(wrapper.emitted('switch-tab')).toEqual([['User']])
      })

      it('emits "switch-tab" with "User" on the right arrow key', () => {
        wrapper.find('[data-test="Post-tab"]').trigger('keydown', { key: 'ArrowRight' })
        expect(wrapper.emitted('switch-tab')).toEqual([['User']])
      })

      it('emits no "switch-tab" after clicking on inactiv hashtag tab', () => {
        wrapper.find('[data-test="Hashtag-tab"]').trigger('click')
        expect(wrapper.emitted('switch-tab')).toBeFalsy()
      })
    })
  })
})
