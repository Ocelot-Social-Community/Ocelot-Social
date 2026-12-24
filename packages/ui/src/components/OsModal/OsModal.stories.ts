import { ref } from 'vue'

import OsButton from '#src/components/OsButton/OsButton.vue'
import { IconCheck, IconClose } from '#src/components/OsIcon'

import OsModal from './OsModal.vue'

import type { ModalSize } from './modal.variants'
import type { Meta, StoryObj } from '@storybook/vue3-vite'

const meta: Meta<typeof OsModal> = {
  title: 'Components/OsModal',
  component: OsModal,
  tags: ['autodocs'],
}

export default meta
type Story = StoryObj<typeof OsModal>

// The actions of a typical modal, from its footer slot: the modal brings none of its own.
const ACTIONS = `
  <template #footer="{ confirm, cancel }">
    <OsButton appearance="ghost" data-testid="os-modal-cancel" @click="cancel">
      <template #icon><IconClose /></template>Cancel
    </OsButton>
    <OsButton variant="primary" data-testid="os-modal-confirm" @click="confirm">
      <template #icon><IconCheck /></template>Confirm
    </OsButton>
  </template>`
const withActions = { OsModal, OsButton, IconCheck, IconClose }

interface PlaygroundArgs {
  title: string
  size: ModalSize
  closeLabel: string
  content: string
}

export const Playground: StoryObj<PlaygroundArgs> = {
  argTypes: {
    title: { control: 'text' },
    size: { control: 'select', options: ['sm', 'md', 'lg'] },
    closeLabel: { control: 'text' },
    content: { control: 'text' },
  },
  args: {
    title: 'Modal Title',
    size: 'md',
    closeLabel: 'Close',
    content: 'This is the modal body content.',
  },
  // Opened from a button and bound with v-model, like it is used: Escape, the backdrop and both
  // buttons close it, and it starts closed so the docs page it is rendered on stays usable.
  render: (args) => ({
    components: withActions,
    setup() {
      const open = ref(false)
      return { args, open }
    },
    template: `
      <div>
        <OsButton variant="primary" @click="open = true">Open modal</OsButton>
        <OsModal
          v-model:open="open"
          :title="args.title"
          :size="args.size"
          :close-label="args.closeLabel"
        >{{ args.content }}${ACTIONS}</OsModal>
      </div>
    `,
  }),
}

// An open modal covers the page it is rendered on. On the autodocs page the stories render
// inline by default, and an open modal would lay its backdrop, focus trap and scroll lock over
// the docs themselves — and, with nobody listening to update:open, stay there. So the open
// stories get an iframe of their own there, high enough for the modal they show.
const ownFrame = (iframeHeight: number) => ({ docs: { story: { inline: false, iframeHeight } } })

export const DefaultSize: Story = {
  parameters: ownFrame(360),
  render: () => ({
    components: withActions,
    template: `
      <div data-testid="default-size">
        <OsModal :open="true" title="Default Size Modal" close-label="Close">
          <p>This is a modal with default size (max-width: 31.25rem).</p>
          <p>It contains the standard cancel and confirm buttons.</p>${ACTIONS}
        </OsModal>
      </div>
    `,
  }),
}

export const SmallSize: Story = {
  parameters: ownFrame(320),
  render: () => ({
    components: withActions,
    template: `
      <div data-testid="small-size">
        <OsModal :open="true" size="sm" title="Small Modal" close-label="Close">
          <p>A small modal (max-width: 25rem) for short questions.</p>${ACTIONS}
        </OsModal>
      </div>
    `,
  }),
}

export const LargeSize: Story = {
  parameters: ownFrame(320),
  render: () => ({
    components: withActions,
    template: `
      <div data-testid="large-size">
        <OsModal :open="true" size="lg" title="Large Modal" close-label="Close">
          <p>A large modal (max-width: 43.75rem) for forms with more room, such as a report dialog.</p>${ACTIONS}
        </OsModal>
      </div>
    `,
  }),
}

// Starts closed, so it needs no frame of its own on the docs page.
export const WithTrigger: Story = {
  render: () => ({
    components: withActions,
    setup() {
      const open = ref(false)
      return { open }
    },
    template: `
      <div data-testid="with-trigger">
        <OsButton data-testid="open-modal" @click="open = true">Open modal</OsButton>
        <OsModal v-model:open="open" title="Opened from a button" close-label="Close">
          <p>Focus moves into the dialog and returns to the button when it closes.</p>${ACTIONS}
        </OsModal>
      </div>
    `,
  }),
}

export const CustomFooter: Story = {
  parameters: ownFrame(320),
  render: () => ({
    components: { OsModal, OsButton },
    template: `
      <div data-testid="custom-footer">
        <OsModal :open="true" title="Custom Footer" close-label="Close">
          <p>This modal has a custom footer with different buttons.</p>
          <template #footer="{ confirm, cancel }">
            <OsButton variant="danger" appearance="outline" @click="cancel">Delete</OsButton>
            <OsButton variant="primary" @click="confirm">Save Changes</OsButton>
          </template>
        </OsModal>
      </div>
    `,
  }),
}

export const ScrollableContent: Story = {
  // The content area is capped at half the viewport, so this frame shows it scrolling.
  parameters: ownFrame(520),
  render: () => ({
    components: withActions,
    template: `
      <div data-testid="scrollable-content">
        <OsModal :open="true" title="Scrollable Content" close-label="Close">
          <div>
            <p>This modal has a lot of content that will scroll.</p>
            <p v-for="i in 20" :key="i">Paragraph {{ i }}: Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.</p>
          </div>${ACTIONS}
        </OsModal>
      </div>
    `,
  }),
}
