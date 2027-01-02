import { mount } from '@vue/test-utils'
import { OsEmptyState } from '@ocelot-social/ui'

// The library's own tests run it with Vue 3; here it runs with the Vue 2 of the webapp.
describe('OsEmptyState in Vue 2', () => {
  const Wrapper = (template, data = {}) =>
    mount({ components: { OsEmptyState }, template, data: () => data })

  it('renders the picture, the message and what is below it', () => {
    const wrapper = Wrapper(
      '<os-empty-state src="/img/empty/docs.svg" message="Nothing" data-test="it" class="mine"><b>More</b></os-empty-state>',
    )
    expect(wrapper.find('img').attributes()).toMatchObject({ src: '/img/empty/docs.svg', alt: '' })
    expect(wrapper.find('.os-empty-state__message').text()).toBe('Nothing')
    expect(wrapper.find('.os-empty-state__more b').text()).toBe('More')
    expect(wrapper.attributes('data-test')).toBe('it')
    expect(wrapper.classes()).toEqual(expect.arrayContaining(['os-empty-state', 'mine']))
  })

  it('shows the inline picture while there is one, else the one of src', async () => {
    const wrapper = Wrapper(
      '<os-empty-state src="/img/empty/docs.svg"><template #image><i v-if="inline" /></template></os-empty-state>',
      { inline: true },
    )
    expect(wrapper.find('.os-empty-state__image[aria-hidden="true"] i').exists()).toBe(true)
    expect(wrapper.find('img').exists()).toBe(false)
    await wrapper.setData({ inline: false })
    expect(wrapper.find('i').exists()).toBe(false)
    expect(wrapper.find('img').exists()).toBe(true)
  })

  it('leaves out what it has nothing for', () => {
    const wrapper = Wrapper('<os-empty-state><b v-if="false" /></os-empty-state>')
    expect(wrapper.find('.os-empty-state__more').exists()).toBe(false)
    expect(wrapper.find('.os-empty-state__message').exists()).toBe(false)
  })
})
