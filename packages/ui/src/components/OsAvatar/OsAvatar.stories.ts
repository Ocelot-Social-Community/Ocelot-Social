import { computed } from 'vue'

import { IconQuestionCircle, OsIcon } from '#src/components/OsIcon'

import OsAvatar from './OsAvatar.vue'

import type { AvatarSize } from './avatar.variants'
import type { Meta, StoryObj } from '@storybook/vue3-vite'

const PICTURE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='320' height='320'%3E%3Crect fill='%23cfe3f1' width='320' height='320'/%3E%3Ccircle cx='160' cy='125' r='60' fill='%23387598'/%3E%3Cellipse cx='160' cy='300' rx='110' ry='95' fill='%23387598'/%3E%3C/svg%3E"

const WHITE_PICTURE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='320' height='320'%3E%3Crect fill='%23ffffff' width='320' height='320'/%3E%3Ccircle cx='160' cy='160' r='70' fill='%23387598'/%3E%3C/svg%3E"

const meta: Meta<typeof OsAvatar> = {
  title: 'Components/OsAvatar',
  component: OsAvatar,
  tags: ['autodocs'],
}

export default meta
type Story = StoryObj<typeof OsAvatar>

interface PlaygroundArgs {
  name: string
  size: AvatarSize
  picture: boolean
}

export const Playground: StoryObj<PlaygroundArgs> = {
  argTypes: {
    name: { control: 'text' },
    size: { control: 'select', options: ['sm', 'md', 'lg', 'xl'] },
    picture: { control: 'boolean' },
  },
  args: { name: 'Matt Rider', size: 'md', picture: true },
  render: (args) => ({
    components: { OsAvatar },
    setup() {
      const avatarProps = computed(() => ({
        name: args.name,
        size: args.size,
        src: args.picture ? PICTURE : undefined,
      }))
      return { avatarProps }
    },
    template: '<OsAvatar v-bind="avatarProps" />',
  }),
}

export const AllSizes: Story = {
  render: () => ({
    components: { OsAvatar },
    setup: () => ({ PICTURE }),
    template: `
      <div data-testid="all-sizes" class="flex flex-col gap-3">
        <div class="flex items-end gap-3">
          <OsAvatar size="sm" name="Matt Rider" :src="PICTURE" />
          <OsAvatar size="md" name="Matt Rider" :src="PICTURE" />
          <OsAvatar size="lg" name="Matt Rider" :src="PICTURE" />
          <OsAvatar size="xl" name="Matt Rider" :src="PICTURE" />
        </div>
        <div class="flex items-end gap-3">
          <OsAvatar size="sm" name="Ana Paula Marques" />
          <OsAvatar size="md" name="Ana Paula Marques" />
          <OsAvatar size="lg" name="Ana Paula Marques" />
          <OsAvatar size="xl" name="Ana Paula Marques" />
        </div>
        <div class="flex items-end gap-3">
          <OsAvatar size="sm" />
          <OsAvatar size="md" />
          <OsAvatar size="lg" />
          <OsAvatar size="xl" />
        </div>
      </div>
    `,
  }),
}

/** The dark ground of the initials is gone once the picture is there: no rim around a white one. */
export const WhitePicture: Story = {
  render: () => ({
    components: { OsAvatar },
    setup: () => ({ WHITE_PICTURE }),
    template: `
      <div data-testid="white-picture" class="inline-block p-3">
        <OsAvatar size="xl" name="Matt Rider" :src="WHITE_PICTURE" />
      </div>
    `,
  }),
}

/** A picture that cannot be loaded leaves the initials, as legible as without one. */
export const BrokenPicture: Story = {
  render: () => ({
    components: { OsAvatar },
    template: `
      <div data-testid="broken-picture" class="inline-block p-3">
        <OsAvatar size="lg" name="Matt Rider" src="data:image/png;base64,broken" />
      </div>
    `,
  }),
}

export const CustomIcon: Story = {
  render: () => ({
    components: { OsAvatar, OsIcon },
    setup: () => ({ IconQuestionCircle }),
    template: `
      <div data-testid="custom-icon" class="inline-block p-3">
        <OsAvatar size="lg" aria-label="Unknown">
          <template #icon><OsIcon :icon="IconQuestionCircle" /></template>
        </OsAvatar>
      </div>
    `,
  }),
}
