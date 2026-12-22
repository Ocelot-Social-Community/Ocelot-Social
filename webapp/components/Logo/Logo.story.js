import { storiesOf } from '@storybook/vue'
import { defineBranding, setBranding } from '@ocelot-social/branding'
import Logo from './Logo.vue'
import helpers from '~/storybook/helpers'

helpers.init()

// The ocelot.social logos, as the framework ships them (static/img/custom), and the same logos for a
// dark ground (storybook/fixtures), recoloured: "SOCIAL" in white and "OCELOT" in a light green. That is
// what a brand draws as the logo of its dark theme, and it is clear in the pictures which one shows.
const horizontal = '/img/custom/logo-horizontal.svg'
const squared = '/img/custom/logo-squared.svg'
const horizontalDark = '/storybook-fixtures/logo-horizontal-dark.svg'
const squaredDark = '/storybook-fixtures/logo-squared-dark.svg'

// The logo reads the brand when it is created, and the brand is global: preview.js resets it before
// every story, and a story that wants one sets it here.
const story = (logos, logoType) => () => {
  if (logos) {
    setBranding(defineBranding({ logos }))
  }
  return {
    components: { Logo },
    data: () => ({ logoType }),
    template: '<logo :logo-type="logoType" logo-width="260px" />',
  }
}

storiesOf('Logo', module)
  .addDecorator(helpers.layout)
  // No brand at all: the framework's own logo, one for both themes.
  .add('one logo for both themes', story(null, 'header'))
  .add(
    'header logo for the dark theme',
    story({ headerPath: horizontal, dark: { headerPath: horizontalDark } }, 'header'),
  )
  .add(
    'logo of a page for the dark theme',
    story({ signupPath: squared, dark: { signupPath: squaredDark } }, 'signup'),
  )
