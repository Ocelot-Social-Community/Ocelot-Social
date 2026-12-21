import { storiesOf } from '@storybook/vue'
import { defineBranding, setBranding } from '@ocelot-social/branding'
import Logo from './Logo.vue'
import helpers from '~/storybook/helpers'

helpers.init()

// Two plain marks instead of files, so the stories need no brand assets: a dark one for the light
// ground and a light one for the dark ground, the way a brand draws its logos.
const mark = (fill, text) =>
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="80" viewBox="0 0 260 80">` +
      `<rect width="260" height="80" rx="12" fill="${fill}"/>` +
      `<text x="130" y="50" font-family="sans-serif" font-size="28" text-anchor="middle" fill="${text}">` +
      `${fill === '#222' ? 'for dark' : 'for light'}</text></svg>`,
  )
const forLight = mark('#eee', '#222')
const forDark = mark('#222', '#eee')

// The logo reads the brand when it is created, and the brand is global: every story sets its own, so
// none of them shows what the one before it left behind.
const story = (logos, logoType) => () => {
  setBranding(defineBranding({ logos }))
  return {
    components: { Logo },
    data: () => ({ logoType }),
    template: '<logo :logo-type="logoType" logo-width="260px" />',
  }
}

storiesOf('Logo', module)
  .addDecorator(helpers.layout)
  .add('one logo for both themes', story({ headerPath: forLight }, 'header'))
  .add(
    'header logo for the dark theme',
    story({ headerPath: forLight, dark: { headerPath: forDark } }, 'header'),
  )
  .add(
    'logo of a page for the dark theme',
    story({ signupPath: forLight, dark: { signupPath: forDark } }, 'signup'),
  )
