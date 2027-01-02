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
      propsData: {
        option: {
          __typename: 'Group',
          id: 'g1',
          groupName: 'Yoga Practice',
          slug: 'yoga',
          ...option,
        },
      },
    })
  }

  it('renders the group name', () => {
    expect(Wrapper().find('.search-group > .label').text()).toBe('Yoga Practice')
  })

  it('shows the group avatar, named by the group', () => {
    const avatarImage = Wrapper({ avatar }).find('.search-group > .avatar-image')
    expect(avatarImage.find('img').attributes('src')).toBe('http://localhost:8000/avatar.jpg')
    expect(avatarImage.attributes('aria-label')).toBe('Yoga Practice')
  })

  // `groupName` is an alias in the search fragment — the initials must still come from it.
  it('falls back to the initials of the group name without an avatar', () => {
    const avatarImage = Wrapper().find('.search-group > .avatar-image')
    expect(avatarImage.find('img').exists()).toBe(false)
    expect(avatarImage.find('.os-avatar__initials').text()).toBe('YP')
  })

  it('renders a group whose name has no word characters', () => {
    const wrapper = Wrapper({ groupName: '---' })
    expect(wrapper.find('.search-group > .label').text()).toBe('---')
    expect(wrapper.find('.search-group > .avatar-image .os-avatar__initials').text()).toBe('')
  })

  it('shows the initials of a group name with accents', () => {
    const initials = Wrapper({ groupName: 'Éric team' }).find(
      '.search-group > .avatar-image .os-avatar__initials',
    )
    expect(initials.text()).toBe('ÉT')
  })

  it('shows a group named anonymous by its initial, not as an anonymous user', () => {
    const avatarImage = Wrapper({ groupName: 'anonymous' }).find('.search-group > .avatar-image')
    expect(avatarImage.find('.os-avatar__initials').text()).toBe('A')
    expect(avatarImage.find('.os-icon').exists()).toBe(false)
  })
})
