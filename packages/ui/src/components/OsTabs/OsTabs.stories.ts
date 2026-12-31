import { ref } from 'vue'

import { IconCheck, IconPlus, IconQuestionCircle } from '#src/components/OsIcon'

import OsTabs from './OsTabs.vue'

import type { TabsOption, TabsSize } from './types'
import type { Meta, StoryObj } from '@storybook/vue3-vite'

const meta: Meta<typeof OsTabs> = {
  title: 'Components/OsTabs',
  component: OsTabs,
  tags: ['autodocs'],
}

export default meta
type Story = StoryObj<typeof OsTabs>

const PAGE_TABS: TabsOption[] = [
  { value: 'posts', label: 'Posts', count: 12 },
  { value: 'comments', label: 'Commented', count: 3 },
  { value: 'shouts', label: 'Shouted', count: 0, disabled: true },
]

const ROW_TABS: TabsOption[] = [
  {
    value: 'people',
    label: 'People',
    icon: IconPlus,
    count: 4,
    countVariant: 'default',
    tooltip: 'People – who is in the call',
    description: 'who is in the call',
  },
  {
    value: 'call',
    label: 'Call',
    ariaLabel: 'Call chat',
    icon: IconCheck,
    count: 2,
    tooltip: 'Call chat – only the call’s participants read it',
    description: 'only the call’s participants read it',
  },
  {
    value: 'group',
    label: 'Group',
    ariaLabel: 'Group chat',
    icon: IconQuestionCircle,
    tooltip: 'Group chat – you may not read it',
    description: 'you may not read it',
    disabled: true,
  },
]

/**
 * Below the tabs, what the open one shows: a page has content there, a `tabpanel` named by its
 * tab, which says it controls the panel (`attrs`). The ids carry the story's, as the docs page
 * shows the stories together. Outside what the visual tests take: the screenshots show the tabs.
 */
const PANEL = `
  <div
    :id="story + '-panel'"
    role="tabpanel"
    :aria-labelledby="story + '-tab-' + value"
    tabindex="0"
    style="margin-top: 16px; padding: 24px; border: 1px dashed #b1abba; border-radius: 4px;"
  >
    Content of: {{ options.find((option) => option.value === value)?.label ?? 'none' }}
  </div>
`

/** The tabs of a story, each saying it controls the story's panel. */
const withPanel = (options: TabsOption[], story: string): TabsOption[] =>
  options.map((option) => ({
    ...option,
    attrs: { id: `${story}-tab-${option.value}`, 'aria-controls': `${story}-panel` },
  }))

/** Tabs that keep their own value, the way a page would. */
const interactive = (
  options: TabsOption[],
  initial: string | null,
  size: TabsSize,
  testId: string,
  width?: string,
) => ({
  components: { OsTabs },
  setup() {
    const value = ref(initial)
    return { options: withPanel(options, testId), story: testId, value, size, testId, width }
  },
  template: `
    <div :style="{ width: width ?? '480px' }">
      <!-- The compact row is a flex item, as in a toolbar; the large one fills a block. -->
      <div :data-testid="testId" :style="size === 'sm' ? 'display: flex;' : ''">
        <OsTabs v-model="value" :options="options" :size="size" aria-label="Choose" />
      </div>
      ${PANEL}
    </div>
  `,
})

interface PlaygroundArgs {
  size: TabsSize
  animated: boolean
}

export const Playground: StoryObj<PlaygroundArgs> = {
  argTypes: {
    size: { control: 'select', options: ['lg', 'sm'] },
    animated: { control: 'boolean' },
  },
  args: { size: 'lg', animated: false },
  render: (args) => ({
    components: { OsTabs },
    setup() {
      const value = ref<string | null>('posts')
      return { args, options: withPanel(PAGE_TABS, 'playground'), story: 'playground', value }
    },
    template: `
      <div>
        <OsTabs v-model="value" :options="options" :size="args.size" :animated="args.animated" aria-label="Choose" />
        ${PANEL}
      </div>
    `,
  }),
}

export const Large: Story = {
  render: () => interactive(PAGE_TABS, 'posts', 'lg', 'large'),
}

export const LargeOpenDisabled: Story = {
  render: () =>
    interactive(
      [{ ...PAGE_TABS[0], count: 0, disabled: true }, PAGE_TABS[1]],
      'posts',
      'lg',
      'large-open-disabled',
    ),
}

export const Compact: Story = {
  render: () => interactive(ROW_TABS, 'call', 'sm', 'compact'),
}

export const CompactNarrow: Story = {
  render: () => interactive(ROW_TABS, 'call', 'sm', 'compact-narrow', '180px'),
}
