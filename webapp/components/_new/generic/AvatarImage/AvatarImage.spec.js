import { mount } from '@vue/test-utils'
import { OsAvatar, OsIcon } from '@ocelot-social/ui'
import AvatarImage from './AvatarImage'

const localVue = global.localVue

const profile = {
  name: 'Matt Rider',
  avatar: { url: 'a.jpg', w320: 'a-320.jpg', w640: 'a-640.jpg', w1024: 'a-1024.jpg' },
}

describe('AvatarImage', () => {
  const Wrapper = (propsData = {}) => mount(AvatarImage, { propsData, localVue })

  it('renders an icon and no image without a profile', () => {
    const wrapper = Wrapper()
    expect(wrapper.findComponent(OsIcon).exists()).toBe(true)
    expect(wrapper.find('img').exists()).toBe(false)
  })

  it('renders the initials of a profile without an image', () => {
    const wrapper = Wrapper({ profile: { name: 'Matt Rider' } })
    expect(wrapper.find('.os-avatar__initials').text()).toBe('MR')
    expect(wrapper.find('img').exists()).toBe(false)
  })

  it('is an image named after the profile, under the class the app knows it by', () => {
    const wrapper = Wrapper({ profile })
    expect(wrapper.classes()).toContain('avatar-image')
    expect(wrapper.attributes('role')).toBe('img')
    expect(wrapper.attributes('aria-label')).toBe('Matt Rider')
  })

  it.each([
    ['small', 'sm'],
    ['medium', 'lg'],
    ['large', 'xl'],
    [undefined, 'md'],
  ])('renders the size %s as %s', (size, expected) => {
    expect(Wrapper({ size }).findComponent(OsAvatar).props('size')).toBe(expected)
  })

  it('has the name as title, unless told otherwise', () => {
    expect(Wrapper({ profile }).attributes('title')).toBe('Matt Rider')
    expect(Wrapper({ profile, showProfileNameTitle: false }).attributes('title')).toBeUndefined()
  })

  it('has no title without an image', () => {
    expect(Wrapper({ profile: { name: 'Matt Rider' } }).attributes('title')).toBeUndefined()
  })

  // OsAvatar's own tests run with Vue 3 only, so its behaviour in Vue 2 is checked here.
  describe('image, in Vue 2', () => {
    it('renders with its sizes, deferred unless told otherwise', () => {
      const image = Wrapper({ profile }).find('img')
      expect(image.attributes('src')).toBe('a.jpg')
      expect(image.attributes('srcset')).toBe('a-320.jpg 320w, a-640.jpg 640w, a-1024.jpg 1024w')
      expect(image.attributes('loading')).toBe('lazy')
      expect(Wrapper({ profile, loading: 'eager' }).find('img').attributes('loading')).toBe('eager')
    })

    it('shows once it has loaded', async () => {
      const wrapper = Wrapper({ profile })
      expect(wrapper.find('img').classes()).toContain('opacity-0')
      await wrapper.find('img').trigger('load')
      expect(wrapper.find('img').classes()).toContain('opacity-100')
    })

    it('does not show the previous image while that of a new profile loads', async () => {
      const wrapper = Wrapper({ profile })
      const previous = wrapper.find('img').element
      await wrapper.find('img').trigger('load')
      await wrapper.setProps({
        profile: { ...profile, avatar: { ...profile.avatar, url: 'b.jpg' } },
      })
      expect(wrapper.find('img').element).not.toBe(previous)
      expect(wrapper.find('img').classes()).toContain('opacity-0')
    })

    it('falls back to the initials when it cannot be loaded, and tries a new one', async () => {
      const wrapper = Wrapper({ profile })
      await wrapper.find('img').trigger('error')
      expect(wrapper.find('img').exists()).toBe(false)
      expect(wrapper.find('.os-avatar__initials').text()).toBe('MR')
      await wrapper.setProps({ profile: { name: 'Else', avatar: { url: 'b.jpg' } } })
      expect(wrapper.find('img').exists()).toBe(true)
    })
  })
})
