import { defineBranding, setBranding } from '@ocelot-social/branding'
import { mount } from '@vue/test-utils'
import Logo from './Logo.vue'

const localVue = global.localVue

describe('Logo.vue', () => {
  let mocks, propsData, wrapper

  beforeEach(() => {
    mocks = {
      $t: jest.fn(),
    }
    propsData = {
      logoType: 'header',
    }
  })

  describe('mount', () => {
    const Wrapper = () => {
      return mount(Logo, { mocks, localVue, propsData })
    }

    beforeEach(() => {
      wrapper = Wrapper()
    })

    it('renders', () => {
      expect(wrapper.findAll('.ds-logo')).toHaveLength(1)
    })
  })

  describe('non-header logo type without tablet/mobile width defaults', () => {
    // welcome/signup/logout/passwordReset only define widthDefault; tablet + mobile must fall back to
    // it instead of emitting an invalid `width: undefined;`.
    const Wrapper = () => mount(Logo, { mocks, localVue, propsData: { logoType: 'welcome' } })

    it('falls back to widthDefault for tablet and mobile widths', () => {
      wrapper = Wrapper()
      for (const selector of ['.ds-logo-desktop', '.ds-logo-tablet', '.ds-logo-mobile']) {
        const style = wrapper.find(selector).attributes('style')
        expect(style).toContain('200px') // welcome widthDefault
        expect(style).not.toContain('undefined')
      }
    })
  })

  describe('logos of a theme', () => {
    const mountWith = (logos, logoType = 'header') => {
      setBranding(defineBranding({ logos }))
      return mount(Logo, { mocks, localVue, propsData: { logoType } })
    }
    const sources = (find) => find.wrappers.map((img) => img.attributes('src'))

    afterEach(() => {
      setBranding(undefined)
    })

    it('shows one image per size, whatever the theme, when no theme has a logo of its own', () => {
      wrapper = mountWith({ headerPath: '/a.svg', headerMobilePath: '/m.svg' })
      expect(wrapper.findAll('img')).toHaveLength(3)
      expect(wrapper.findAll('.ds-logo-for-light')).toHaveLength(0)
      expect(wrapper.findAll('.ds-logo-for-dark')).toHaveLength(0)
    })

    describe('a header logo for the dark theme', () => {
      beforeEach(() => {
        wrapper = mountWith({
          headerPath: '/a.svg',
          headerMobilePath: '/m.svg',
          dark: { headerPath: '/a-dark.svg' },
        })
      })

      it('shows the light and the dark image on the desktop and the tablet, where the logo follows the desktop one', () => {
        expect(sources(wrapper.findAll('.ds-logo-desktop'))).toEqual(['/a.svg', '/a-dark.svg'])
        expect(sources(wrapper.findAll('.ds-logo-tablet'))).toEqual(['/a.svg', '/a-dark.svg'])
      })

      it('marks which image belongs to which theme', () => {
        expect(wrapper.find('.ds-logo-desktop.ds-logo-for-light').attributes('src')).toBe('/a.svg')
        expect(wrapper.find('.ds-logo-desktop.ds-logo-for-dark').attributes('src')).toBe(
          '/a-dark.svg',
        )
      })

      it('keeps one image for the mobile logo, which has no dark one of its own', () => {
        expect(sources(wrapper.findAll('.ds-logo-mobile'))).toEqual(['/m.svg'])
        expect(wrapper.find('.ds-logo-mobile').classes()).not.toContain('ds-logo-for-light')
      })

      it('gives both images of a size the same alt text and width', () => {
        const [light, dark] = wrapper.findAll('.ds-logo-desktop').wrappers
        expect(dark.attributes('alt')).toBe(light.attributes('alt'))
        expect(dark.attributes('style')).toBe(light.attributes('style'))
      })
    })

    it('shows the mobile logo of the dark theme too when the brand names one', () => {
      wrapper = mountWith({
        headerMobilePath: '/m.svg',
        dark: { headerMobilePath: '/m-dark.svg' },
      })
      expect(sources(wrapper.findAll('.ds-logo-mobile'))).toEqual(['/m.svg', '/m-dark.svg'])
    })

    it('keeps a tablet logo of its own in the dark theme, as it is for both', () => {
      wrapper = mountWith({
        headerPath: '/a.svg',
        headerTabletPath: '/t.svg',
        dark: { headerPath: '/a-dark.svg' },
      })
      expect(sources(wrapper.findAll('.ds-logo-tablet'))).toEqual(['/t.svg'])
    })

    it('works for the logo of a page, in every size', () => {
      wrapper = mountWith({ signupPath: '/s.svg', dark: { signupPath: '/s-dark.svg' } }, 'signup')
      expect(wrapper.findAll('.ds-logo-for-light')).toHaveLength(3)
      expect(wrapper.findAll('.ds-logo-for-dark')).toHaveLength(3)
      expect(sources(wrapper.findAll('.ds-logo-for-dark'))).toEqual(Array(3).fill('/s-dark.svg'))
    })

    it('shows a theme logo equal to the plain one once', () => {
      wrapper = mountWith({ signupPath: '/s.svg', dark: { signupPath: '/s.svg' } }, 'signup')
      expect(wrapper.findAll('img')).toHaveLength(3)
    })
  })
})
