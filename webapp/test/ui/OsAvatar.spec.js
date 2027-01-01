import { mount } from '@vue/test-utils'
import { OsAvatar, OsIcon } from '@ocelot-social/ui'
import { avatarProps } from '~/utils/avatarProps'

// The library tests its Vue 3 branch; this is the Vue 2 one, as the webapp renders it.
describe('OsAvatar under Vue 2', () => {
  // A new one each time: setData() writes into the object
  const profile = () => ({ name: 'Matt Rider', avatar: { url: 'a.jpg', w320: 'a-320.jpg' } })

  const avatarOf = (user, attributes = '') =>
    mount({
      components: { OsAvatar },
      data: () => ({ user }),
      methods: { avatarProps },
      template: `<os-avatar v-bind="avatarProps(user)" ${attributes} />`,
    })

  it('renders an icon and no name without a profile', () => {
    const wrapper = avatarOf(null)
    expect(wrapper.findComponent(OsIcon).exists()).toBe(true)
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.attributes('role')).toBeUndefined()
  })

  it('renders the initials of a profile without a picture', () => {
    const wrapper = avatarOf({ name: 'Matt Rider' })
    expect(wrapper.find('.os-avatar__initials').text()).toBe('MR')
    expect(wrapper.attributes('role')).toBe('img')
    expect(wrapper.attributes('aria-label')).toBe('Matt Rider')
  })

  it('renders the picture, its title and the class of the caller', () => {
    const wrapper = avatarOf(profile(), 'size="xl" loading="eager" class="mine"')
    const image = wrapper.find('img')
    expect(image.attributes('src')).toBe('a.jpg')
    expect(image.attributes('srcset')).toBe('a-320.jpg 320w')
    expect(image.attributes('loading')).toBe('eager')
    expect(wrapper.attributes('title')).toBe('Matt Rider')
    expect(wrapper.classes()).toEqual(expect.arrayContaining(['mine', 'os-avatar', 'size-30']))
  })

  it('shows the picture once it has loaded, and never the previous one for a new profile', async () => {
    const wrapper = avatarOf(profile())
    const previous = wrapper.find('img').element
    expect(wrapper.find('img').classes()).toContain('opacity-0')
    await wrapper.find('img').trigger('load')
    expect(wrapper.find('img').classes()).toContain('opacity-100')
    await wrapper.setData({ user: { name: 'Else', avatar: { url: 'b.jpg', w320: null } } })
    expect(wrapper.find('img').element).not.toBe(previous)
    expect(wrapper.find('img').classes()).toContain('opacity-0')
  })

  it('falls back to the initials when the picture cannot be loaded', async () => {
    const wrapper = avatarOf(profile())
    await wrapper.find('img').trigger('error')
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.find('.os-avatar__initials').text()).toBe('MR')
  })
})
