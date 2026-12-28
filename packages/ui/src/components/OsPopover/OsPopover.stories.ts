import { ref } from 'vue'

import OsPopover from './OsPopover.vue'

import type { PopoverPlacement } from './types'
import type { Meta, StoryObj } from '@storybook/vue3-vite'

const meta: Meta<typeof OsPopover> = {
  title: 'Components/OsPopover',
  component: OsPopover,
  tags: ['autodocs'],
}

export default meta
type Story = StoryObj<typeof OsPopover>

const BUTTON_STYLE =
  'padding: 6px 12px; border: 1px solid #b1abba; border-radius: 4px; background: var(--background-color-base); color: inherit; font: inherit; cursor: pointer;'

/** Room around the trigger, so an open popover falls inside the screenshot. */
const stage = (testId: string, body: string, style = 'padding: 96px 160px; gap: 160px;') => `
  <div data-testid="${testId}" style="display: inline-flex; ${style}">${body}</div>
`

interface PlaygroundArgs {
  placement: PopoverPlacement
  offset: number
  closeOnOutsideClick: boolean
}

export const Playground: StoryObj<PlaygroundArgs> = {
  argTypes: {
    placement: {
      control: 'select',
      options: ['top', 'top-start', 'right', 'bottom', 'bottom-start', 'bottom-end', 'left'],
    },
  },
  args: {
    placement: 'bottom',
    offset: 0,
    closeOnOutsideClick: true,
  },
  render: (args) => ({
    components: { OsPopover },
    setup: () => ({ args, open: ref(false), style: BUTTON_STYLE }),
    template: `
      <div style="padding: 160px;">
        <OsPopover v-bind="args" v-model:open="open">
          <button type="button" :style="style" @click="open = !open">Open the popover</button>
          <template #content>What the popover shows</template>
        </OsPopover>
      </div>
    `,
  }),
}

/** The four sides, each popover held open for the picture. */
export const Placements: Story = {
  render: () => ({
    components: { OsPopover },
    setup: () => ({
      placements: ['top', 'right', 'bottom', 'left'],
      style: BUTTON_STYLE,
    }),
    template: stage(
      'placements',
      `
        <OsPopover v-for="placement in placements" :key="placement" :placement="placement" :open="true">
          <button type="button" :style="style">{{ placement }}</button>
          <template #content>{{ placement }}</template>
        </OsPopover>
      `,
    ),
  }),
}

/** A menu: opened by a click on its button, closed by Esc, a click outside, or a choice. */
export const Menu: Story = {
  render: () => ({
    components: { OsPopover },
    setup: () => ({ open: ref(false), style: BUTTON_STYLE }),
    template: stage(
      'menu',
      `
        <OsPopover v-model:open="open" placement="bottom-start" :offset="4">
          <button type="button" :style="style" @click="open = !open">Actions</button>
          <template #content>
            <ul style="margin: 0; padding: 0; list-style: none; display: grid; gap: 8px;">
              <li><a href="#edit" @click="open = false">Edit</a></li>
              <li><a href="#share" @click="open = false">Share</a></li>
              <li><a href="#delete" @click="open = false">Delete</a></li>
            </ul>
          </template>
        </OsPopover>
      `,
      'padding: 24px 24px 160px; gap: 0;',
    ),
  }),
}
