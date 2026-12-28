import OsDropdown from './OsDropdown.vue'

import type { DropdownPlacement, DropdownTrigger } from './types'
import type { Meta, StoryObj } from '@storybook/vue3-vite'

const meta: Meta<typeof OsDropdown> = {
  title: 'Components/OsDropdown',
  component: OsDropdown,
  tags: ['autodocs'],
}

export default meta
type Story = StoryObj<typeof OsDropdown>

const BUTTON_STYLE =
  'padding: 6px 12px; border: 1px solid #b1abba; border-radius: 4px; background: var(--background-color-base); color: inherit; font: inherit; cursor: pointer;'

const LIST_STYLE = 'margin: 0; padding: 0; list-style: none; display: grid; gap: 8px;'

/** Room around the trigger, so an open dropdown falls inside the screenshot. */
const stage = (testId: string, body: string, style: string) => `
  <div data-testid="${testId}" style="display: inline-flex; ${style}">${body}</div>
`

interface PlaygroundArgs {
  placement: DropdownPlacement
  offset: number
  trigger: DropdownTrigger
  persistent: boolean
  disabled: boolean
}

export const Playground: StoryObj<PlaygroundArgs> = {
  argTypes: {
    placement: {
      control: 'select',
      options: ['top', 'top-start', 'right', 'bottom', 'bottom-start', 'bottom-end', 'left'],
    },
    trigger: { control: 'inline-radio', options: ['click', 'hover'] },
  },
  args: {
    placement: 'bottom-end',
    offset: 4,
    trigger: 'click',
    persistent: false,
    disabled: false,
  },
  render: (args) => ({
    components: { OsDropdown },
    setup: () => ({ args, style: BUTTON_STYLE }),
    template: `
      <div style="padding: 160px;">
        <OsDropdown v-bind="args">
          <template #default="{ toggleMenu }">
            <button type="button" :style="style" @click="toggleMenu">Open the dropdown</button>
          </template>
          <template #content>What the dropdown shows</template>
        </OsDropdown>
      </div>
    `,
  }),
}

/** A menu: its button toggles it; a choice, Esc or a click outside closes it. */
export const Menu: Story = {
  render: () => ({
    components: { OsDropdown },
    setup: () => ({ style: BUTTON_STYLE, list: LIST_STYLE }),
    template: stage(
      'menu',
      `
        <OsDropdown placement="bottom-start" :offset="4">
          <template #default="{ toggleMenu }">
            <button type="button" :style="style" @click="toggleMenu">Actions</button>
          </template>
          <template #content="{ closeMenu }">
            <ul :style="list">
              <li><a href="#edit" @click="closeMenu()">Edit</a></li>
              <li><a href="#share" @click="closeMenu()">Share</a></li>
              <li><a href="#delete" @click="closeMenu()">Delete</a></li>
            </ul>
          </template>
        </OsDropdown>
      `,
      'padding: 24px 24px 160px;',
    ),
  }),
}

/**
 * Details on hover: the pointer resting on the name, or the keyboard's focus on it, opens them;
 * the pointer may move onto them.
 */
export const HoverDetails: Story = {
  render: () => ({
    components: { OsDropdown },
    template: stage(
      'hover-details',
      `
        <OsDropdown trigger="hover" placement="bottom-start" :offset="4">
          <a href="#profile">Jenny Rostock</a>
          <template #content>
            <p style="margin: 0 0 8px;">Jenny Rostock, Berlin</p>
            <a href="#profile">Open the profile</a>
          </template>
        </OsDropdown>
      `,
      'padding: 24px 240px 160px 24px;',
    ),
  }),
}
