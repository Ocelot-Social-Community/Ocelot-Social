import { ref } from 'vue'

import { IconCheck, IconClose, IconEyeSlash, IconPlus } from '#src/components/OsIcon'
import { OsMenu } from '#src/components/OsMenu'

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

/**
 * A menu: an OsMenu in the content. It takes the focus, the arrow keys move in it, and a choice,
 * Esc or a click outside closes the dropdown.
 */
export const Menu: Story = {
  render: () => ({
    components: { OsDropdown, OsMenu },
    setup() {
      const chosen = ref('')
      const choose = (route: Record<string, unknown>) => {
        chosen.value = route.label as string
      }
      const routes = [
        { label: 'Approve', icon: IconCheck },
        { label: 'Add', icon: IconPlus },
        { label: 'Hide', icon: IconEyeSlash, variant: 'warning' },
        { label: 'Delete', icon: IconClose, variant: 'danger' },
      ]
      return { style: BUTTON_STYLE, routes, chosen, choose }
    },
    template: stage(
      'menu',
      `
        <OsDropdown placement="bottom-start" :offset="4">
          <template #default="{ toggleMenu }">
            <button type="button" :style="style" @click="toggleMenu">Actions</button>
          </template>
          <template #content>
            <OsMenu :routes="routes" @select="choose" />
          </template>
        </OsDropdown>
        <output>{{ chosen }}</output>
      `,
      'padding: 24px 24px 200px;',
    ),
  }),
}

/** A choice of one, the active entry marked: its `matcher` tells which. */
export const Choice: Story = {
  render: () => ({
    components: { OsDropdown, OsMenu },
    setup() {
      const chosen = ref('Deutsch')
      const routes = ['Deutsch', 'English', 'Français'].map((label) => ({ label }))
      const choose = ({ label }: { label: string }) => {
        chosen.value = label
      }
      const matcher = (_url: string, { label }: { label: string }) => label === chosen.value
      return { style: BUTTON_STYLE, routes, chosen, choose, matcher }
    },
    template: stage(
      'choice',
      `
        <OsDropdown placement="bottom-start" :offset="4">
          <template #default="{ toggleMenu }">
            <button type="button" :style="style" @click="toggleMenu">{{ chosen }}</button>
          </template>
          <template #content>
            <OsMenu :routes="routes" :matcher="matcher" aria-label="Language" @select="choose" />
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
