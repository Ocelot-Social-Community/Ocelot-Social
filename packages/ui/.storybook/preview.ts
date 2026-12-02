// eslint-disable-next-line import-x/no-unassigned-import
import '@fontsource-variable/inter'

// eslint-disable-next-line import-x/no-relative-parent-imports
import '../src/styles/index.css'
// eslint-disable-next-line import-x/no-unassigned-import
import './storybook.css'

export const parameters = {
  controls: {
    matchers: {
      color: /(background|color)$/i,
      date: /Date$/i,
    },
  },
}

// The theme in the toolbar sets <html data-theme> as the webapp does (see storybook.css). "system"
// leaves it away: the story then follows prefers-color-scheme, which the visual tests emulate.
export const initialGlobals = {
  theme: 'system',
}

export const globalTypes = {
  theme: {
    description: 'Colour theme',
    toolbar: {
      title: 'Theme',
      icon: 'mirror',
      dynamicTitle: true,
      items: [
        { value: 'system', title: 'System' },
        { value: 'light', title: 'Light' },
        { value: 'dark', title: 'Dark' },
      ],
    },
  },
}

export const decorators = [
  (story: () => unknown, context: { globals: { theme?: string } }): unknown => {
    const { theme } = context.globals
    if (theme === 'light' || theme === 'dark') {
      document.documentElement.dataset.theme = theme
    } else {
      delete document.documentElement.dataset.theme
    }
    return story()
  },
]
