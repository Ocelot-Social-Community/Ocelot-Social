import { mount } from '@vue/test-utils'
import SearchGroup from './SearchGroup.vue'

const localVue = global.localVue
localVue.filter('truncate', (text) => text)

const avatar = {
  url: 'http://localhost:8000/avatar.jpg',
  w320: 'http://localhost:8000/avatar-w320.jpg',
  w640: 'http://localhost:8000/avatar-w640.jpg',
  w1024: 'http://localhost:8000/avatar-w1024.jpg',
}

describe('SearchGroup.vue', () => {
  const Wrapper = (option) => {
    return mount(SearchGroup, {
      localVue,
      propsData: { option: { id: 'g1', groupName: 'Yoga Practice', slug: 'yoga', ...option } },
    })
  }

  it('renders the group name', () => {
    expect(Wrapper().find('.search-group > .label').text()).toBe('Yoga Practice')
  })

  it('shows the group avatar, named by the group', () => {
    const img = Wrapper({ avatar }).find('.search-group > .avatar-image img')
    expect(img.attributes('src')).toBe('http://localhost:8000/avatar.jpg')
    expect(img.attributes('alt')).toBe('Yoga Practice')
  })

  // `groupName` is an alias in the search fragment — the initials must still come from it.
  it('falls back to the initials of the group name without an avatar', () => {
    const avatarImage = Wrapper().find('.search-group > .avatar-image')
    expect(avatarImage.find('img').exists()).toBe(false)
    expect(avatarImage.find('.initials').text()).toBe('YP')
  })

  it('renders a group whose name has no word characters', () => {
    const wrapper = Wrapper({ groupName: '---' })
    expect(wrapper.find('.search-group > .label').text()).toBe('---')
    expect(wrapper.find('.search-group > .avatar-image .initials').text()).toBe('')
  })
})
