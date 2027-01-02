import { computed } from 'vue'

import { OsButton } from '#src/components/OsButton'
import { IconWarning, OsIcon } from '#src/components/OsIcon'

import OsEmptyState from './OsEmptyState.vue'

import type { EmptyStateAppearance, EmptyStateSize } from './empty-state.variants'
import type { Meta, StoryObj } from '@storybook/vue3-vite'

const PICTURE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='130' fill='none'%3E%3Crect x='14' y='8' width='92' height='114' rx='8' stroke='%23dedede' stroke-width='8'/%3E%3Ccircle cx='45' cy='55' r='5' fill='%239b9b9b'/%3E%3Ccircle cx='75' cy='55' r='5' fill='%239b9b9b'/%3E%3Cpath d='M48 86c6-8 18-8 24 0' stroke='%239b9b9b' stroke-width='5' stroke-linecap='round'/%3E%3C/svg%3E"

const meta: Meta<typeof OsEmptyState> = {
  title: 'Components/OsEmptyState',
  component: OsEmptyState,
  tags: ['autodocs'],
}

export default meta
type Story = StoryObj<typeof OsEmptyState>

interface PlaygroundArgs {
  message: string
  picture: boolean
  size: EmptyStateSize
  appearance: EmptyStateAppearance
}

export const Playground: StoryObj<PlaygroundArgs> = {
  argTypes: {
    message: { control: 'text' },
    picture: { control: 'boolean' },
    size: { control: 'select', options: ['sm', 'md', 'lg', 'xl'] },
    appearance: { control: 'select', options: ['ghost', 'outline'] },
  },
  args: { message: 'No posts found.', picture: true, size: 'lg', appearance: 'ghost' },
  render: (args) => ({
    components: { OsEmptyState },
    setup() {
      const emptyStateProps = computed(() => ({
        message: args.message,
        src: args.picture ? PICTURE : undefined,
        size: args.size,
        appearance: args.appearance,
      }))
      return { emptyStateProps }
    },
    template: '<OsEmptyState v-bind="emptyStateProps" />',
  }),
}

export const WithPicture: Story = {
  render: () => ({
    components: { OsEmptyState },
    setup: () => ({ PICTURE }),
    template: `
      <div data-testid="with-picture">
        <OsEmptyState :src="PICTURE" message="No posts found." />
      </div>
    `,
  }),
}

/** What can be done about it, or why it is empty, goes below the message. */
export const WithAction: Story = {
  render: () => ({
    components: { OsButton, OsEmptyState },
    setup: () => ({ PICTURE }),
    template: `
      <div data-testid="with-action">
        <OsEmptyState :src="PICTURE" message="The posts could not be loaded.">
          <OsButton variant="primary">Try again</OsButton>
        </OsEmptyState>
      </div>
    `,
  }),
}

/** An inline picture is there without a connection, when one with a URL could not be loaded. */
export const InlinePicture: Story = {
  render: () => ({
    components: { OsEmptyState, OsIcon },
    setup: () => ({ IconWarning }),
    template: `
      <div data-testid="inline-picture">
        <OsEmptyState message="You are offline.">
          <template #image><OsIcon :icon="IconWarning" size="2xl" /></template>
        </OsEmptyState>
      </div>
    `,
  }),
}

/** A frame marks the place of what is missing, e.g. of a table within a page. */
export const Appearances: Story = {
  render: () => ({
    components: { OsEmptyState },
    setup: () => ({ PICTURE }),
    template: `
      <div data-testid="appearances" class="flex flex-col gap-4">
        <OsEmptyState appearance="ghost" message="No users found." />
        <OsEmptyState appearance="outline" message="No users found." />
        <OsEmptyState appearance="outline" :src="PICTURE" message="Comments are disabled." />
      </div>
    `,
  }),
}

export const AllSizes: Story = {
  render: () => ({
    components: { OsEmptyState },
    template: `
      <div data-testid="all-sizes" class="flex flex-col gap-4">
        <OsEmptyState appearance="outline" size="sm" message="sm" />
        <OsEmptyState appearance="outline" size="md" message="md" />
        <OsEmptyState appearance="outline" size="lg" message="lg" />
        <OsEmptyState appearance="outline" size="xl" message="xl" />
      </div>
    `,
  }),
}
