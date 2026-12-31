import { mount } from '@vue/test-utils'
import { OsToggleGroup } from '@ocelot-social/ui'

// The library tests its Vue 3 branch; this is the Vue 2 one, as the webapp renders it.
describe('OsToggleGroup under Vue 2', () => {
  const Page = {
    components: { OsToggleGroup },
    data: () => ({
      current: 'public',
      options: [
        { value: 'public', label: 'Public' },
        { value: 'hidden', label: 'Secret' },
      ],
    }),
    template: '<os-toggle-group v-model="current" :options="options" />',
  }

  const checked = (wrapper) => wrapper.find('[aria-checked="true"]').text()

  it('follows v-model both ways', async () => {
    const wrapper = mount(Page)
    expect(checked(wrapper)).toBe('Public')

    await wrapper.findAll('[role="radio"]').at(1).trigger('click')
    expect(wrapper.vm.current).toBe('hidden')
    expect(checked(wrapper)).toBe('Secret')

    await wrapper.setData({ current: 'public' })
    expect(checked(wrapper)).toBe('Public')
  })
})
