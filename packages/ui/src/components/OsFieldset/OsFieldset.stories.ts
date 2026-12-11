import { computed } from 'vue'

import OsFieldset from './OsFieldset.vue'

import type { Meta, StoryObj } from '@storybook/vue3-vite'

const meta: Meta<typeof OsFieldset> = {
  title: 'Components/OsFieldset',
  component: OsFieldset,
  tags: ['autodocs'],
}

export default meta
type Story = StoryObj<typeof OsFieldset>

interface PlaygroundArgs {
  legend: string
  framed: boolean
}

export const Playground: StoryObj<PlaygroundArgs> = {
  argTypes: {
    legend: { control: 'text' },
    framed: { control: 'boolean' },
  },
  args: {
    legend: 'Notifications',
    framed: false,
  },
  render: (args) => ({
    components: { OsFieldset },
    setup() {
      const fieldsetProps = computed(() => ({ legend: args.legend, framed: args.framed }))
      return { fieldsetProps }
    },
    template: `
      <div style="max-width: 320px">
        <OsFieldset v-bind="fieldsetProps">
          <label style="display: block"><input type="checkbox" checked /> On comments</label>
          <label style="display: block"><input type="checkbox" /> On mentions</label>
        </OsFieldset>
      </div>
    `,
  }),
}

export const Plain: Story = {
  render: () => ({
    components: { OsFieldset },
    template: `
      <div data-testid="plain" class="flex flex-col gap-4" style="max-width: 320px">
        <OsFieldset legend="Posts">
          <label style="display: block"><input type="checkbox" checked /> Create posts</label>
          <label style="display: block"><input type="checkbox" /> Pin posts</label>
        </OsFieldset>
        <OsFieldset legend="Members">
          <label style="display: block"><input type="checkbox" checked /> Invite members</label>
        </OsFieldset>
      </div>
    `,
  }),
}

export const Framed: Story = {
  render: () => ({
    components: { OsFieldset },
    template: `
      <div data-testid="framed" style="max-width: 220px">
        <OsFieldset legend="Image" framed>
          <div class="flex flex-col gap-2">
            <button type="button">Crop</button>
            <button type="button">Delete</button>
            <label><input type="checkbox" /> Blur the image</label>
          </div>
        </OsFieldset>
      </div>
    `,
  }),
}

export const LegendSlot: Story = {
  render: () => ({
    components: { OsFieldset },
    template: `
      <div data-testid="legend-slot" style="max-width: 220px">
        <OsFieldset framed>
          <template #legend>
            <span aria-hidden="true">★</span>
            Favourites
          </template>
          <label style="display: block"><input type="checkbox" checked /> Show first</label>
        </OsFieldset>
      </div>
    `,
  }),
}
