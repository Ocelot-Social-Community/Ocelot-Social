import OsMenu from './OsMenu.vue'
import OsMenuItem from './OsMenuItem.vue'

import type { Meta, StoryObj } from '@storybook/vue3-vite'

const meta: Meta<typeof OsMenuItem> = {
  title: 'Components/OsMenuItem',
  component: OsMenuItem,
  tags: ['!autodocs', '!dev'],
}

export default meta

const routes = [
  { name: 'Edit', path: '/edit', label: 'Edit Item' },
  { name: 'Delete', path: '/delete', label: 'Delete Item' },
  { name: 'Share', path: '/share', label: 'Share Item' },
]

export const InDropdown: StoryObj = {
  render: () => ({
    components: { OsMenu, OsMenuItem },
    setup() {
      return { routes }
    },
    template: `
      <div style="width: 200px; background: var(--background-color-base, white); border: 1px solid light-dark(#ddd, #3a3740); border-radius: 4px; padding: 4px 0;">
        <OsMenu dropdown :routes="routes">
          <template #menuitem="{ route, parents }">
            <OsMenuItem :route="route" :parents="parents">
              <strong>{{ route.label }}</strong>
            </OsMenuItem>
          </template>
        </OsMenu>
      </div>
    `,
  }),
}

// An item's colour by what it does: `warning` touches others and can be undone, `danger` ends
// something. Without a variant, the menu's own colours.
const variantRoutes = [
  { name: 'Pin', path: '/pin' },
  { name: 'Mute everyone', path: '/mute', variant: 'warning' },
  { name: 'Log out', path: '/logout', variant: 'danger' },
]

export const Variants: StoryObj = {
  render: () => ({
    components: { OsMenu },
    setup() {
      return { routes: variantRoutes }
    },
    template: `
      <div style="width: 200px; background: var(--background-color-base, white); border: 1px solid light-dark(#ddd, #3a3740); border-radius: 4px; padding: 4px 0;">
        <OsMenu dropdown :routes="routes" />
      </div>
    `,
  }),
}
