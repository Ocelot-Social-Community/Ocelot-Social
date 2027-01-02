/* eslint-disable import-x/no-relative-packages, import-x/no-relative-parent-imports, n/file-extension-in-import --
   The webapp's own token files, so the scheme cannot drift from the app. As text: they are plain
   CSS for browsers, and apply only while the scheme is chosen. */
import ocelotUiVariables from '../../../webapp/assets/css/ocelot-ui-variables.css?raw'
import ocelotRootTokens from '../../../webapp/assets/css/root-tokens.css?raw'
/* eslint-enable import-x/no-relative-packages, import-x/no-relative-parent-imports, n/file-extension-in-import */

// eslint-disable-next-line import-x/no-unassigned-import
import './colour-schemes.css'

// The tokens each scheme puts over those of storybook.css, which are the watercolour scheme.
const TOKENS = new Map([
  ['watercolour', ''],
  ['ocelot', `${ocelotRootTokens}\n${ocelotUiVariables}`],
])

// An adopted stylesheet comes after all others of the page, so its `:root` wins over storybook.css.
const sheet = new CSSStyleSheet()
document.adoptedStyleSheets.push(sheet)

let current = 'watercolour'

export const applyColourScheme = (name = 'watercolour'): void => {
  const scheme = TOKENS.has(name) ? name : 'watercolour'
  if (scheme === current) {
    return
  }
  current = scheme
  // eslint-disable-next-line n/no-sync -- a browser API: the story is to render in the new colours
  sheet.replaceSync(TOKENS.get(scheme) ?? '')
  document.documentElement.dataset.colourScheme = scheme
}
