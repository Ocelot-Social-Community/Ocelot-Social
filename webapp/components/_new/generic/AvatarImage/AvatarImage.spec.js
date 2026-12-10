import { mount } from '@vue/test-utils'
import AvatarImage from './AvatarImage'
import { OsIcon } from '@ocelot-social/ui'

const localVue = global.localVue

describe('AvatarImage', () => {
  let propsData, wrapper
  beforeEach(() => {
    propsData = {}
    wrapper = Wrapper()
  })

  const Wrapper = () => {
    return mount(AvatarImage, { propsData, localVue })
  }

  it('renders no image', () => {
    expect(wrapper.find('img').exists()).toBe(false)
  })

  it('renders an icon', () => {
    expect(wrapper.findComponent(OsIcon).exists()).toBe(true)
  })

  describe('given a profile', () => {
    describe('with no image', () => {
      beforeEach(() => {
        propsData = {
          profile: {
            name: 'Matt Rider',
          },
        }
        wrapper = Wrapper()
      })

      describe('no profile name', () => {
        it('renders an icon', () => {
          propsData = { profile: { name: null } }
          wrapper = Wrapper()
          expect(wrapper.findComponent(OsIcon).exists()).toBe(true)
        })
      })

      describe("profile name is 'Anonymous'", () => {
        it('renders an icon', () => {
          propsData = { profile: { name: 'Anonymous' } }
          wrapper = Wrapper()
          expect(wrapper.findComponent(OsIcon).exists()).toBe(true)
        })

        // Only a user stands for an anonymous author; a group may simply be called that.
        it('renders the initials of a group of that name', () => {
          propsData = { profile: { __typename: 'Group', name: 'Anonymous' } }
          wrapper = Wrapper()
          expect(wrapper.findComponent(OsIcon).exists()).toBe(false)
          expect(wrapper.find('.initials').text()).toEqual('A')
        })
      })

      it('displays profile initials', () => {
        expect(wrapper.find('.initials').text()).toEqual('MR')
      })

      it('displays no more than 3 initials', () => {
        propsData = { profile: { name: 'Ana Paula Nunes Marques' } }
        wrapper = Wrapper()
        expect(wrapper.find('.initials').text()).toEqual('APN')
      })

      // A name only has to be long enough, so `---` can be saved; it has no initials to show.
      it('renders no initials for a name without word characters', () => {
        propsData = { profile: { name: '---' } }
        wrapper = Wrapper()
        expect(wrapper.find('.initials').text()).toEqual('')
      })

      it('takes the initials of names in any script', () => {
        propsData = { profile: { name: 'Éric team' } }
        wrapper = Wrapper()
        expect(wrapper.find('.initials').text()).toEqual('ÉT')
        propsData = { profile: { name: '東京東京' } }
        wrapper = Wrapper()
        expect(wrapper.find('.initials').text()).toEqual('東')
        // The vowel signs are combining marks: they belong to the word, they do not split it.
        propsData = { profile: { name: 'राम कुमार' } }
        wrapper = Wrapper()
        expect(wrapper.find('.initials').text()).toEqual('रक')
      })
    })

    describe('with an avatar', () => {
      beforeEach(() => {
        propsData = {
          profile: {
            name: 'Not Anonymous',
            avatar: {
              url: 'http://localhost:8000//avatar.jpg',
              w320: 'http://localhost:8000//avatars/avatar-w320.jpg',
              w640: 'http://localhost:8000//avatars/avatar-w640.jpg',
              w1024: 'http://localhost:8000//avatars/avatar-w1024.jpg',
            },
          },
        }
        wrapper = Wrapper()
      })

      it('puts the original url in `src` attribute', () => {
        expect(wrapper.find('.image').attributes('src')).toBe('http://localhost:8000//avatar.jpg')
      })

      it('puts various sizes of the image in `srcset` attribute', () => {
        expect(wrapper.find('.image').attributes('srcset')).toBe(
          'http://localhost:8000//avatars/avatar-w320.jpg 320w, http://localhost:8000//avatars/avatar-w640.jpg 640w, http://localhost:8000//avatars/avatar-w1024.jpg 1024w',
        )
      })

      it('but because the avatar is so small, it will always ask the browser to render w320 size', () => {
        expect(wrapper.find('.image').attributes('sizes')).toBe('320px')
      })

      it('defers loading unless told otherwise', () => {
        expect(wrapper.find('.image').attributes('loading')).toBe('lazy')
      })

      it('loads eagerly on request', () => {
        propsData = { ...propsData, loading: 'eager' }
        wrapper = Wrapper()
        expect(wrapper.find('.image').attributes('loading')).toBe('eager')
      })

      describe('while the image loads', () => {
        it('keeps the initials legible, since an image that hangs reports no error for minutes', () => {
          expect(wrapper.classes()).toContain('--no-image')
        })

        it('shows the image on its own once it has loaded', async () => {
          await wrapper.find('.image').trigger('load')
          expect(wrapper.classes()).not.toContain('--no-image')
        })

        it('waits again for the image of a different profile', async () => {
          await wrapper.find('.image').trigger('load')
          await wrapper.setProps({
            profile: {
              ...propsData.profile,
              avatar: { ...propsData.profile.avatar, url: 'x.jpg' },
            },
          })
          expect(wrapper.classes()).toContain('--no-image')
        })

        it('does not show the image of the previous profile while the new one loads', async () => {
          // A browser keeps showing an <img>'s old picture until the new src has loaded — for a
          // host that never answers, the previous person's face over the new profile.
          await wrapper.find('.image').trigger('load')
          expect(wrapper.find('.image').classes()).toContain('responsive-image--loaded')

          await wrapper.setProps({
            profile: {
              ...propsData.profile,
              avatar: { ...propsData.profile.avatar, url: 'x.jpg' },
            },
          })

          expect(wrapper.find('.image').classes()).not.toContain('responsive-image--loaded')
        })
      })

      describe('when the image cannot be loaded', () => {
        beforeEach(async () => {
          await wrapper.find('.image').trigger('error')
        })

        it('falls back to the initials', () => {
          expect(wrapper.find('img').exists()).toBe(false)
          expect(wrapper.find('.initials').text()).toEqual('NA')
        })

        it('switches to the no-image styling so the initials stay legible', () => {
          // Hiding just the <img> would leave light initials on the light
          // default background — the avatar then reads as broken.
          expect(wrapper.classes()).toContain('--no-image')
        })

        it('retries for a different profile', async () => {
          await wrapper.setProps({
            profile: {
              name: 'Someone Else',
              avatar: {
                url: 'http://localhost:8000//other.jpg',
                w320: 'http://localhost:8000//other-w320.jpg',
                w640: 'http://localhost:8000//other-w640.jpg',
                w1024: 'http://localhost:8000//other-w1024.jpg',
              },
            },
          })
          expect(wrapper.find('img').exists()).toBe(true)
        })
      })
    })
  })
})
