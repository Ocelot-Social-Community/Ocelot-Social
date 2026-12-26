import '@testing-library/jest-dom'
import blockReloadWhileUnsaved, { UNSAVED_CHANGES } from '~/mixins/blockReloadWhileUnsaved'
import { reloadBlockers } from '~/utils/reloadGuard'
import { mount } from '@vue/test-utils'
import flushPromises from 'flush-promises'
import { defineBranding, setBranding } from '@ocelot-social/branding'
import ContributionForm from './ContributionForm.vue'
import Editor from '~/components/Editor/Editor'
import PostMutations from '~/graphql/PostMutations.js'

import Vuex from 'vuex'

import ImageActions from '~/components/Uploader/ImageActions'
import ImageUploader from '~/components/Uploader/ImageUploader'
import ResponsiveImage from '~/components/ResponsiveImage/ResponsiveImage.vue'
import LocationPickerMap from '~/components/Map/LocationPickerMap'
import LocationSelect from '~/components/Select/LocationSelect'
import MutationObserver from 'mutation-observer'

global.MutationObserver = MutationObserver

const localVue = global.localVue

const stubs = {
  'client-only': true,
  'nuxt-link': true,
  'v-popover': true,
  'date-picker': true,
}

describe('ContributionForm.vue', () => {
  let wrapper, postTitleInput, expectedParams, cancelBtn, mocks, propsData
  const postTitle = 'this is a title for a post'
  const postTitleTooShort = 'xx'
  let postTitleTooLong = ''
  for (let i = 0; i < 101; i++) {
    postTitleTooLong += 'x'
  }
  const postContent = 'this is a post'
  const imageUpload = {
    file: {
      filename: 'avataar.svg',
      previewElement: '',
    },
    url: 'someUrlToImage',
  }
  const image = { sensitive: false, url: '/uploads/1562010976466-avataaars', aspectRatio: 1 }
  beforeEach(() => {
    mocks = {
      $t: jest.fn((t) => t),
      $apollo: {
        mutate: jest.fn().mockResolvedValueOnce({
          data: {
            CreatePost: {
              title: postTitle,
              slug: 'this-is-a-title-for-a-post',
              content: postContent,
              contentExcerpt: postContent,
              postType: ['Article'],
            },
          },
        }),
      },
      $toast: {
        error: jest.fn(),
        success: jest.fn(),
      },
      $i18n: {
        locale: () => 'en',
      },
      $router: {
        back: jest.fn(),
        push: jest.fn(),
      },
    }
    propsData = {}
  })

  describe('mount', () => {
    const getters = {
      'editor/placeholder': () => {
        return 'some cool placeholder'
      },
      'auth/isModerator': () => false,
      'auth/user': () => {
        return {
          id: '4711',
          name: 'You yourself',
          slug: 'you-yourself',
        }
      },
    }
    const store = new Vuex.Store({
      getters,
      actions: {
        'categories/init': jest.fn(),
      },
    })
    const Wrapper = () => {
      return mount(ContributionForm, {
        mocks,
        localVue,
        store,
        propsData,
        stubs,
      })
    }

    beforeEach(() => {
      wrapper = Wrapper()
    })

    describe('accessibility', () => {
      it("associates the editor's contenteditable with the visible content label", async () => {
        // Accessible-name computation resolves aria-labelledby via
        // document.getElementById, so the element must be attached to a
        // real document — attachTo (unlike the plain Wrapper() above). Not
        // destroyed afterwards: tiptap's own EditorContent#beforeDestroy
        // throws when torn down outside a full page unmount, same as every
        // other wrapper in this file (none of which call .destroy() either).
        const attached = mount(ContributionForm, {
          mocks,
          localVue,
          store,
          propsData,
          stubs,
          attachTo: document.body,
        })
        // EditorContent moves the ProseMirror DOM into place inside its own
        // $nextTick (see tiptap's EditorContent.js), one tick after Editor's
        // mounted() creates it — so it isn't there synchronously after mount.
        await attached.vm.$nextTick()
        await attached.vm.$nextTick()
        const label = attached.find('.select-label')
        const editable = attached.find('.ProseMirror')
        expect(editable.attributes('aria-labelledby')).toBe(label.attributes('id'))
        expect(editable.element).toHaveAccessibleName(label.text())
      })
    })

    describe('validation hint display', () => {
      it('shows the title length as "count / min–max"', () => {
        expect(wrapper.find('.os-validation-hint').text()).toContain('0 / 3–100')
      })

      // The validator and the backend both measure the trimmed title, so the hint does too: " x "
      // must not read "3 / 3–100" while it is rejected as too short.
      it('counts the title without its surrounding spaces', async () => {
        await wrapper.find('.ds-input').setValue(' x ')
        expect(wrapper.find('.os-validation-hint').text()).toContain('1 / 3–100')
      })

      describe('with a brand that overrides the title length', () => {
        beforeEach(() => {
          setBranding(defineBranding({ post: { titleLengthMin: 5, titleLengthMax: 20 } }))
          wrapper = Wrapper()
        })

        afterEach(() => {
          setBranding(undefined)
        })

        it('shows the branded limits in the hint', () => {
          expect(wrapper.find('.os-validation-hint').text()).toContain('0 / 5–20')
        })

        it('validates the title against the branded limits', () => {
          const { validator } = wrapper.vm.formSchema.title
          expect(validator(null, 'four')).toHaveLength(1)
          expect(validator(null, 'five!')).toEqual([])
          expect(validator(null, 'x'.repeat(20))).toEqual([])
          expect(validator(null, 'x'.repeat(21))).toHaveLength(1)
        })
      })
    })

    describe('CreatePost', () => {
      describe('invalid form submission', () => {
        beforeEach(async () => {
          postTitleInput = wrapper.find('.ds-input')
          postTitleInput.setValue(postTitle)
          await wrapper.vm.updateEditorContent(postContent)
        })

        it('has no event data block', () => {
          expect(wrapper.find('div.eventData').exists()).toBe(false)
        })

        it('title cannot be empty', async () => {
          postTitleInput.setValue('')
          wrapper.find('form').trigger('submit')
          expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
        })

        it('title cannot be too long', async () => {
          postTitleInput.setValue(postTitleTooLong)
          wrapper.find('form').trigger('submit')
          expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
        })

        it('title cannot be too short', async () => {
          postTitleInput.setValue(postTitleTooShort)
          wrapper.find('form').trigger('submit')
          expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
        })

        it('content cannot be empty', async () => {
          await wrapper.vm.updateEditorContent('')
          await wrapper.find('form').trigger('submit')
          expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
        })

        it('shows error toast when submitting with invalid form', async () => {
          postTitleInput.setValue('')
          wrapper.find('form').trigger('submit')
          await wrapper.vm.$nextTick()
          expect(mocks.$toast.error).toHaveBeenCalledWith('common.validations.formHasErrors')
        })
      })

      describe('valid form submission', () => {
        beforeEach(async () => {
          expectedParams = {
            mutation: PostMutations().CreatePost,
            variables: {
              title: postTitle,
              content: postContent,
              categoryIds: [],
              id: null,
              image: null,
              groupId: null,
              postType: 'Article',
            },
          }
          postTitleInput = wrapper.find('.ds-input')
          postTitleInput.setValue(postTitle)
          await wrapper.vm.updateEditorContent(postContent)
        })

        it('creates a post with valid title and content', async () => {
          await wrapper.find('form').trigger('submit')
          expect(mocks.$apollo.mutate).toHaveBeenCalledWith(expect.objectContaining(expectedParams))
        })

        it('blocks a permission-less create with a denied-hint toast, not a silent no-op', async () => {
          const denied = mount(ContributionForm, {
            mocks: { ...mocks, $can: () => false },
            localVue,
            store,
            propsData,
            stubs,
          })
          denied.find('.ds-input').setValue(postTitle)
          await denied.vm.updateEditorContent(postContent)
          await denied.find('form').trigger('submit')
          expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
          expect(mocks.$toast.error).toHaveBeenCalledWith('permissions.deniedHint')
        })

        it('supports adding a teaser image', async () => {
          expectedParams.variables.image = {
            aspectRatio: null,
            sensitive: false,
            upload: imageUpload,
            type: null,
          }
          const spy = jest
            .spyOn(FileReader.prototype, 'readAsDataURL')
            .mockImplementation(function () {
              this.onload({ target: { result: 'someUrlToImage' } })
            })
          wrapper.findComponent(ImageUploader).vm.$emit('addHeroImage', imageUpload)
          await wrapper.find('form').trigger('submit')
          expect(mocks.$apollo.mutate).toHaveBeenCalledWith(expect.objectContaining(expectedParams))
          expect(spy).toHaveBeenCalledWith(imageUpload)
          spy.mockRestore()
        })

        it('content with only an HTML tag and no visible text is invalid', async () => {
          await wrapper.vm.updateEditorContent(
            '<a href="https://www.youtube.com/watch?v=smoEelV6FUk" target="_blank"></a>',
          )
          await wrapper.find('form').trigger('submit')
          expect(mocks.$apollo.mutate).toHaveBeenCalledTimes(0)
        })

        it('content with a link and visible text is valid', async () => {
          await wrapper.vm.updateEditorContent(
            '<a href="https://www.youtube.com/watch?v=smoEelV6FUk" target="_blank">YouTube</a>',
          )
          await wrapper.find('form').trigger('submit')
          expect(mocks.$apollo.mutate).toHaveBeenCalledTimes(1)
        })

        it("pushes the user to the post's page", async () => {
          wrapper.find('form').trigger('submit')
          await mocks.$apollo.mutate
          expect(mocks.$router.push).toHaveBeenCalledTimes(1)
        })

        it('shows a success toaster', async () => {
          wrapper.find('form').trigger('submit')
          await mocks.$apollo.mutate
          expect(mocks.$toast.success).toHaveBeenCalledTimes(1)
        })
      })

      describe('cancel', () => {
        it('falls back to $router.back() when no cancelTo is given', () => {
          cancelBtn = wrapper.find('[data-test="cancel-button"]')
          cancelBtn.trigger('click')
          expect(mocks.$router.back).toHaveBeenCalledTimes(1)
        })

        // The hosting page (pages/post/create/_type.vue, pages/post/edit/_id.vue)
        // captures where the user actually arrived from and passes it down as
        // cancelTo — $router.back() alone can't do this, since there are
        // multiple places this form is reached from, and switching the
        // article/event type mid-flow is itself a route navigation that
        // $router.back() would just undo instead of leaving the flow.
        it('navigates to cancelTo instead, when given', () => {
          const withCancelTo = mount(ContributionForm, {
            mocks,
            localVue,
            store,
            propsData: { ...propsData, cancelTo: '/groups/g1/some-group' },
            stubs,
          })
          withCancelTo.find('[data-test="cancel-button"]').trigger('click')
          expect(mocks.$router.push).toHaveBeenCalledWith('/groups/g1/some-group')
          expect(mocks.$router.back).not.toHaveBeenCalled()
        })
      })

      describe('handles errors', () => {
        beforeEach(async () => {
          jest.useFakeTimers()
          mocks.$apollo.mutate = jest.fn().mockRejectedValueOnce({
            message: 'Not Authorized!',
          })
          wrapper = Wrapper()
          postTitleInput = wrapper.find('.ds-input')
          postTitleInput.setValue(postTitle)
          await wrapper.vm.updateEditorContent(postContent)
        })

        it('shows an error toaster when apollo mutation rejects', async () => {
          await wrapper.find('form').trigger('submit')
          await mocks.$apollo.mutate
          await expect(mocks.$toast.error).toHaveBeenCalledWith('Not Authorized!')
        })
      })

      describe('contentLength', () => {
        it('returns 0 for HTML without visible text', async () => {
          await wrapper.vm.updateEditorContent(
            '<a href="https://www.youtube.com/watch?v=smoEelV6FUk" target="_blank"></a>',
          )
          expect(wrapper.vm.contentLength).toBe(0)
        })

        it('returns the visible text length, ignoring HTML tags', async () => {
          await wrapper.vm.updateEditorContent(
            '<a href="https://www.youtube.com/watch?v=smoEelV6FUk" target="_blank">YouTube</a>',
          )
          expect(wrapper.vm.contentLength).toBe('YouTube'.length)
        })
      })
    })

    describe('UpdatePost', () => {
      beforeEach(() => {
        propsData = {
          contribution: {
            id: 'p1456',
            slug: 'dies-ist-ein-post',
            title: 'dies ist ein Post',
            content: 'auf Deutsch geschrieben',
            image,
          },
        }
        wrapper = Wrapper()
      })

      it('sets title equal to contribution title', () => {
        expect(wrapper.vm.formData.title).toEqual(propsData.contribution.title)
      })

      it('sets content equal to contribution content', () => {
        expect(wrapper.vm.formData.content).toEqual(propsData.contribution.content)
      })

      // An article sends no event fields, so what its hidden event fields hold was not saved.
      it('does not take the hidden event place of a saved article for the saved place', async () => {
        propsData = {
          postType: 'Article',
          contribution: {
            id: 'p1456',
            slug: 'kindergeburtstag',
            title: 'Kindergeburtstag',
            content: 'auf Deutsch geschrieben',
            image,
          },
        }
        wrapper = Wrapper()
        wrapper.vm.formData.eventLocationName = {
          label: 'Hamburg',
          value: 'Hamburg',
          id: 'place.hh',
          lat: 53.5,
          lng: 10,
        }
        wrapper.vm.formData.eventIsOnline = true
        mocks.$apollo.mutate = jest.fn().mockResolvedValueOnce({
          data: { UpdatePost: { id: 'p1456', slug: 'kindergeburtstag' } },
        })
        await wrapper.find('form').trigger('submit')
        await flushPromises()

        expect(wrapper.vm.savedEventLocationName).toBe('')
        expect(wrapper.vm.savedEventIsOnline).toBe(false)
      })

      it('keeps the changed place of an event flagged after an article was saved', async () => {
        propsData = {
          postType: 'Article',
          contribution: {
            id: 'p1456',
            slug: 'kindergeburtstag',
            title: 'Kindergeburtstag',
            content: 'auf Deutsch geschrieben',
            image,
          },
        }
        wrapper = Wrapper()
        wrapper.vm.locationChangedByUser = true
        mocks.$apollo.mutate = jest.fn().mockResolvedValueOnce({
          data: { UpdatePost: { id: 'p1456', slug: 'kindergeburtstag' } },
        })
        await wrapper.find('form').trigger('submit')
        await flushPromises()

        expect(wrapper.vm.locationChangedByUser).toBe(true)
      })

      describe('editing an event with a saved location', () => {
        beforeEach(() => {
          propsData = {
            postType: 'Event',
            contribution: {
              id: 'p1456',
              slug: 'kindergeburtstag',
              title: 'Kindergeburtstag',
              content: 'auf Deutsch geschrieben',
              image,
              eventStart: new Date().toISOString(),
              eventVenue: 'Brandenburger Tor',
              eventLocationName: 'Berlin, Germany',
              eventLocation: { id: 'place.berlin', lat: 52.52, lng: 13.405 },
            },
          }
          wrapper = Wrapper()
        })

        it('initializes eventLocationName as a selection object carrying the saved coordinates', () => {
          expect(wrapper.vm.formData.eventLocationName).toEqual({
            label: 'Berlin, Germany',
            value: 'Berlin, Germany',
            id: 'place.berlin',
            lat: 52.52,
            lng: 13.405,
          })
        })

        it('passes that same location on to LocationPickerMap, so its pin is shown without re-picking', () => {
          expect(wrapper.findComponent(LocationPickerMap).props('location')).toEqual({
            label: 'Berlin, Germany',
            value: 'Berlin, Germany',
            id: 'place.berlin',
            lat: 52.52,
            lng: 13.405,
          })
        })

        // #11468: the backend checks every place it is sent at Mapbox, and keeps one it is not
        // sent, so an edit that did not touch the place saves without Mapbox.
        it('sends no place while it is untouched, so that it stays as it is', async () => {
          await wrapper.find('form').trigger('submit')
          const { eventInput } = mocks.$apollo.mutate.mock.calls[0][0].variables
          expect(eventInput).not.toHaveProperty('eventLocationName')
          expect(eventInput).not.toHaveProperty('lat')
          expect(eventInput).not.toHaveProperty('lng')
        })

        it('saves an untouched place that has no coordinates, without asking for them', async () => {
          propsData.contribution.eventLocation = null
          wrapper = Wrapper()
          mocks.$apollo.mutate = jest.fn().mockResolvedValueOnce({
            data: { UpdatePost: { id: 'p1456', slug: 'kindergeburtstag' } },
          })
          await wrapper.find('form').trigger('submit')
          await flushPromises()
          expect(mocks.$apollo.mutate).toHaveBeenCalled()
          const { eventInput } = mocks.$apollo.mutate.mock.calls[0][0].variables
          expect(eventInput).not.toHaveProperty('eventLocationName')
          expect(mocks.$router.push).toHaveBeenCalledWith({
            name: 'post-id-slug',
            params: { id: 'p1456', slug: 'kindergeburtstag' },
          })
        })

        it('sends the new place with its coordinates once another one was picked', async () => {
          wrapper.vm.onLocationPickerMapInput({
            label: 'Hamburg, Germany',
            value: 'Hamburg, Germany',
            id: 'place.hamburg',
            lat: 53.55,
            lng: 9.99,
          })
          await wrapper.vm.$nextTick()
          await wrapper.find('form').trigger('submit')
          expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
            expect.objectContaining({
              variables: expect.objectContaining({
                eventInput: expect.objectContaining({
                  eventLocationName: 'Hamburg, Germany',
                  lat: 53.55,
                  lng: 9.99,
                }),
              }),
            }),
          )
        })

        it('sends no place for an event that is online, when it was already', async () => {
          propsData.contribution.eventIsOnline = true
          propsData.contribution.eventLocationName = null
          wrapper = Wrapper()
          await wrapper.find('form').trigger('submit')
          const { eventInput } = mocks.$apollo.mutate.mock.calls[0][0].variables
          expect(eventInput).not.toHaveProperty('eventLocationName')
        })

        it('removes the place when the event becomes an online one', async () => {
          await wrapper.setData({ formData: { ...wrapper.vm.formData, eventIsOnline: true } })
          await wrapper.find('form').trigger('submit')
          expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
            expect.objectContaining({
              variables: expect.objectContaining({
                eventInput: expect.objectContaining({
                  eventLocationName: null,
                  lat: null,
                  lng: null,
                }),
              }),
            }),
          )
        })

        it('keeps a place picked while the save was under way, when the save fails', async () => {
          let reject
          mocks.$apollo.mutate = jest.fn(
            () => new Promise((_, rejectMutation) => (reject = rejectMutation)),
          )
          wrapper.vm.onLocationPickerMapInput({
            label: 'Hamburg, Germany',
            value: 'Hamburg, Germany',
            id: 'place.hamburg',
            lat: 53.55,
            lng: 9.99,
          })
          await wrapper.vm.$nextTick()
          await wrapper.find('form').trigger('submit')
          wrapper.vm.onLocationPickerMapInput({
            label: 'Munich, Germany',
            value: 'Munich, Germany',
            id: 'place.munich',
            lat: 48.1,
            lng: 11.6,
          })
          reject({ graphQLErrors: [{ extensions: { errorCode: 'LOCATION_SERVICE_UNREACHABLE' } }] })
          await flushPromises()

          expect(wrapper.vm.formData.eventLocationName).toMatchObject({ label: 'Munich, Germany' })
          expect(wrapper.vm.locationChangedByUser).toBe(true)
        })

        it('compares with the place that was saved last, not the one the page was opened with', async () => {
          wrapper.vm.onLocationPickerMapInput({
            label: 'Hamburg, Germany',
            value: 'Hamburg, Germany',
            id: 'place.hamburg',
            lat: 53.55,
            lng: 9.99,
          })
          await wrapper.vm.$nextTick()
          mocks.$apollo.mutate = jest.fn().mockResolvedValueOnce({
            data: { UpdatePost: { id: 'p1456', slug: 'kindergeburtstag' } },
          })
          await wrapper.find('form').trigger('submit')
          await flushPromises()

          expect(wrapper.vm.eventPlaceChanged).toBe(false)
        })

        // What the request persisted is the baseline, whatever was edited while it ran.
        it('compares with the online event that was saved, also when it was switched back meanwhile', async () => {
          let resolve
          mocks.$apollo.mutate = jest.fn(() => new Promise((done) => (resolve = done)))
          await wrapper.setData({ formData: { ...wrapper.vm.formData, eventIsOnline: true } })
          await wrapper.find('form').trigger('submit')
          await wrapper.setData({ formData: { ...wrapper.vm.formData, eventIsOnline: false } })
          resolve({ data: { UpdatePost: { id: 'p1456', slug: 'kindergeburtstag' } } })
          await flushPromises()

          expect(wrapper.vm.savedEventIsOnline).toBe(true)
          expect(wrapper.vm.savedEventLocationName).toBe('')
          expect(wrapper.vm.eventPlaceChanged).toBe(true)
        })

        it('puts the saved place back when the map service could not check the new one', async () => {
          mocks.$apollo.mutate = jest.fn().mockRejectedValueOnce({
            graphQLErrors: [{ extensions: { errorCode: 'LOCATION_SERVICE_UNREACHABLE' } }],
          })
          wrapper.vm.onLocationPickerMapInput({
            label: 'Hamburg, Germany',
            value: 'Hamburg, Germany',
            id: 'place.hamburg',
            lat: 53.55,
            lng: 9.99,
          })
          await wrapper.vm.$nextTick()
          await wrapper.find('form').trigger('submit')
          await flushPromises()
          expect(wrapper.vm.formData.eventLocationName).toEqual({
            label: 'Berlin, Germany',
            value: 'Berlin, Germany',
            id: 'place.berlin',
            lat: 52.52,
            lng: 13.405,
          })
          expect(wrapper.vm.locationChangedByUser).toBe(false)
        })
        it('switches "online" back on when the place that switched it off could not be checked', async () => {
          propsData.contribution.eventIsOnline = true
          propsData.contribution.eventLocationName = null
          propsData.contribution.eventLocation = null
          wrapper = Wrapper()
          mocks.$apollo.mutate = jest.fn().mockRejectedValueOnce({
            graphQLErrors: [{ extensions: { errorCode: 'LOCATION_SERVICE_UNREACHABLE' } }],
          })
          await wrapper.setData({ formData: { ...wrapper.vm.formData, eventIsOnline: false } })
          wrapper.vm.onLocationPickerMapInput({
            label: 'Hamburg, Germany',
            value: 'Hamburg, Germany',
            id: 'place.hamburg',
            lat: 53.55,
            lng: 9.99,
          })
          await wrapper.vm.$nextTick()
          await wrapper.find('form').trigger('submit')
          await flushPromises()

          expect(wrapper.vm.formData.eventIsOnline).toBe(true)
          expect(wrapper.vm.formData.eventLocationName).toBeFalsy()
          expect(wrapper.vm.locationChangedByUser).toBe(false)
        })
      })

      describe('editing an event whose post has its own precise lat/lng', () => {
        beforeEach(() => {
          propsData = {
            postType: 'Event',
            contribution: {
              id: 'p1456',
              slug: 'kindergeburtstag',
              title: 'Kindergeburtstag',
              content: 'auf Deutsch geschrieben',
              image,
              eventStart: new Date().toISOString(),
              eventVenue: 'Brandenburger Tor',
              eventLocationName: 'Berlin, Germany',
              lat: 52.5001,
              lng: 13.404,
              // Deliberately different from lat/lng above — proves the
              // post's own precise pin wins, not just that both agree.
              eventLocation: { id: 'place.berlin', lat: 52.52, lng: 13.405 },
            },
          }
          wrapper = Wrapper()
        })

        it("shows the pin at the post's own precise coordinates, not eventLocation's", () => {
          expect(wrapper.findComponent(LocationPickerMap).props('location')).toMatchObject({
            lat: 52.5001,
            lng: 13.404,
          })
        })
      })

      describe('valid update', () => {
        beforeEach(() => {
          mocks.$apollo.mutate = jest.fn().mockResolvedValueOnce({
            data: {
              UpdatePost: {
                title: postTitle,
                slug: 'this-is-a-title-for-a-post',
                content: postContent,
                contentExcerpt: postContent,
              },
            },
          })
          wrapper = Wrapper()
          expectedParams = {
            mutation: PostMutations().UpdatePost,
            variables: {
              title: propsData.contribution.title,
              content: propsData.contribution.content,
              categoryIds: [],
              id: propsData.contribution.id,
              groupId: null,
              image: {
                sensitive: false,
              },
              postType: 'Article',
            },
          }
        })

        it('calls the UpdatePost apollo mutation', async () => {
          expectedParams.variables.content = postContent
          wrapper.vm.updateEditorContent(postContent)
          await wrapper.find('form').trigger('submit')
          expect(mocks.$apollo.mutate).toHaveBeenCalledWith(expect.objectContaining(expectedParams))
        })

        it('supports deleting a teaser image', async () => {
          expectedParams.variables.image = null
          propsData.contribution.image = { url: '/uploads/someimage.png' }
          wrapper = Wrapper()
          wrapper.find('[data-test="delete-button"]').trigger('click')
          await wrapper.find('form').trigger('submit')
          expect(mocks.$apollo.mutate).toHaveBeenCalledWith(expect.objectContaining(expectedParams))
        })

        it('renders an existing (already saved) teaser image via ResponsiveImage, not a plain <img src>', () => {
          propsData.contribution.image = {
            url: '/uploads/someimage.png',
            w320: '/uploads/someimage-320.png',
            w640: '/uploads/someimage-640.png',
            w1024: '/uploads/someimage-1024.png',
          }
          wrapper = Wrapper()
          expect(wrapper.findComponent(ResponsiveImage).exists()).toBe(true)
          // Not "does not exist": ResponsiveImage's own root is an <img>, and
          // Vue passes the class="image" binding straight through onto it —
          // so img.image legitimately matches ResponsiveImage's own element
          // here. What actually guards against a double render is the
          // v-if/v-else-if pair being mutually exclusive, i.e. exactly one
          // img.image in the tree, not the plain-<img> fallback rendering
          // alongside it.
          expect(wrapper.findAll('img.image')).toHaveLength(1)
        })

        it('renders a freshly picked (not yet saved) image as a plain <img>, not ResponsiveImage', async () => {
          const spy = jest
            .spyOn(FileReader.prototype, 'readAsDataURL')
            .mockImplementation(function () {
              this.onload({ target: { result: 'someUrlToImage' } })
            })
          propsData.contribution.image = {
            url: '/uploads/someimage.png',
            w320: '/uploads/someimage-320.png',
            w640: '/uploads/someimage-640.png',
            w1024: '/uploads/someimage-1024.png',
          }
          wrapper = Wrapper()
          wrapper.findComponent(ImageUploader).vm.$emit('addHeroImage', imageUpload)
          await wrapper.vm.$nextTick()
          expect(wrapper.findComponent(ResponsiveImage).exists()).toBe(false)
          expect(wrapper.find('img.image').exists()).toBe(true)
          spy.mockRestore()
        })
      })
    })

    describe('Events', () => {
      beforeEach(() => {
        propsData.postType = 'Event'
        wrapper = Wrapper()
      })

      it('has event data block', () => {
        expect(wrapper.find('div.eventData').exists()).toBe(true)
      })

      it('associates the start, end and address labels with their inputs', () => {
        const [startPicker, endPicker] = wrapper.findAllComponents({ name: 'DatePicker' }).wrappers
        expect(wrapper.find('label[for="event-start-input"]').exists()).toBe(true)
        expect(startPicker.props('inputAttr')).toEqual({ id: 'event-start-input' })
        expect(wrapper.find('label[for="event-end-input"]').exists()).toBe(true)
        expect(endPicker.props('inputAttr')).toEqual({ id: 'event-end-input' })
        expect(wrapper.find('label[for="city"]').exists()).toBe(true)
        expect(wrapper.find('#city').exists()).toBe(true)
      })

      it('shows past-start warning immediately when editing an event with a past start date', () => {
        const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000) // yesterday
        propsData.contribution = { eventStart: pastDate.toISOString() }
        wrapper = Wrapper()
        expect(wrapper.vm.eventStartIsInPast).toBe(true)
      })

      describe('is online event', () => {
        it('has false as default', () => {
          expect(wrapper.vm.formData.eventIsOnline).toBe(false)
        })

        it('has input for event location', () => {
          expect(wrapper.findComponent({ name: 'LocationSelect' }).exists()).toBe(true)
        })

        describe('click is online event', () => {
          beforeEach(() => {
            wrapper.find('input[name="eventIsOnline"]').setChecked(true)
          })

          it('event location input is disabled', () => {
            expect(wrapper.findComponent({ name: 'LocationSelect' }).props('disabled')).toBe(true)
          })

          it('does not show location error immediately after unchecking online', async () => {
            wrapper.find('input[name="eventIsOnline"]').setChecked(false)
            await wrapper.vm.$nextTick()
            expect(wrapper.vm.visibleErrors?.eventLocationName).toBeFalsy()
          })

          it('still requires venue description even when online is checked', async () => {
            await wrapper.find('form').trigger('submit')
            await Promise.resolve()
            expect(wrapper.vm.visibleErrors?.eventVenue).toBeTruthy()
            expect(wrapper.vm.visibleErrors?.eventLocationName).toBeFalsy()
          })
        })

        describe('invalid form', () => {
          beforeEach(() => {
            wrapper.find('input[name="title"]').setValue('Illegaler Kindergeburtstag')
            wrapper.vm.updateEditorContent('Elli hat Geburtstag!')
          })

          it('has submit button enabled before submit attempt', () => {
            expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeUndefined()
          })
        })

        describe('valid form', () => {
          const now = new Date()

          beforeEach(() => {
            wrapper.find('input[name="title"]').setValue('Illegaler Kindergeburtstag')
            wrapper.vm.updateEditorContent('Elli hat Geburtstag!')
            wrapper
              .findComponent({ name: 'DatePicker' })
              .vm.$emit('change', new Date(now.getFullYear(), now.getMonth() + 1).toISOString())
            wrapper.find('input[name="eventVenue"]').setValue('Ellis Kinderzimmer')
            // Picked from the search results: a name with the coordinates it was picked with.
            wrapper.vm.updateFormField('eventLocationName', {
              label: 'Deutschland',
              value: 'Deutschland',
              id: 'country.de',
              lat: 51.165691,
              lng: 10.451526,
            })
          })

          it('has submit button not disabled', () => {
            expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBe(undefined)
          })

          it('is put to online without a place when the map service could not check the place', async () => {
            mocks.$apollo.mutate = jest.fn().mockRejectedValueOnce({
              graphQLErrors: [{ extensions: { errorCode: 'LOCATION_SERVICE_UNREACHABLE' } }],
            })
            await wrapper.find('form').trigger('submit')
            await flushPromises()

            expect(wrapper.vm.formData.eventLocationName).toBeFalsy()
            expect(wrapper.vm.formData.eventIsOnline).toBe(true)
          })

          describe('submit', () => {
            beforeEach(() => {
              wrapper.find('form').trigger('submit')
            })

            it('calls create post', () => {
              expect(mocks.$apollo.mutate).toHaveBeenCalledWith({
                mutation: PostMutations().CreatePost,
                variables: expect.objectContaining({
                  title: 'Illegaler Kindergeburtstag',
                  content: 'Elli hat Geburtstag!',
                  eventInput: {
                    eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                    eventVenue: 'Ellis Kinderzimmer',
                    eventLocationName: 'Deutschland',
                    eventIsOnline: false,
                    eventEnd: null,
                    lat: 51.165691,
                    lng: 10.451526,
                  },
                }),
              })
            })
          })

          // The form's own hint under the location field (LocationSelect renders its own inside).
          const locationHint = () => wrapper.find('[data-test="event-location-hint"]')

          // #7239: typed text was searched by the server, and Mapbox's top result stored — "7112
          // Duvin" became a road in Ohio. The place has to be picked.
          describe.each([
            ['typed text', 'Deutschland'],
            ['a result without coordinates', { value: 'Deutschland, Germany', id: 'place.abc123' }],
          ])('a location that was not picked (%s)', (_what, value) => {
            beforeEach(async () => {
              wrapper.vm.updateFormField('eventLocationName', value)
              await wrapper.find('form').trigger('submit')
              await wrapper.vm.$nextTick()
            })

            it('is not submitted, and says why', () => {
              expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
              expect(locationHint().text()).toBe('common.validations.eventLocationNotPicked')
            })
          })

          // The hint under the location says what is actually wrong, not always the same thing.
          describe('the location hint', () => {
            const submitWith = async (value) => {
              wrapper.vm.updateFormField('eventLocationName', value)
              await wrapper.find('form').trigger('submit')
              await wrapper.vm.$nextTick()
            }

            it('explains when an address is needed for an empty field', async () => {
              await submitWith('')
              expect(locationHint().text()).toBe('post.viewEvent.eventLocationRequired')
            })

            it('gives the length a name has to have', async () => {
              await submitWith({ value: 'ab', lat: 1, lng: 2 })
              expect(locationHint().text()).toBe('common.validations.eventLocationNameLength')
            })

            // LocationSelect explains typed text no place was picked for itself; to the form that
            // field is empty, and a second, contradicting message would sit under it.
            it('leaves typed text no place was picked for to the field', async () => {
              wrapper.findComponent({ name: 'LocationSelect' }).vm.$emit('unpicked', true)
              await submitWith('')
              expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
              expect(locationHint().exists()).toBe(false)
            })
          })

          describe('submit with a map-pin/search-result payload carrying coordinates', () => {
            beforeEach(async () => {
              // Shape LocationPickerMap's onPinChange and LocationSelect's
              // processLocationsResult() both emit once a pin/result is picked.
              wrapper.vm.updateFormField('eventLocationName', {
                label: 'Deutschland, Germany',
                value: 'Deutschland, Germany',
                id: 'place.abc123',
                lat: 51.165691,
                lng: 10.451526,
              })
              await wrapper.find('form').trigger('submit')
              await wrapper.vm.$nextTick()
            })

            it('sends the picked coordinates along with the name, not just the name', () => {
              expect(mocks.$apollo.mutate).toHaveBeenCalledWith({
                mutation: PostMutations().CreatePost,
                variables: expect.objectContaining({
                  eventInput: expect.objectContaining({
                    eventLocationName: 'Deutschland, Germany',
                    lat: 51.165691,
                    lng: 10.451526,
                  }),
                }),
              })
            })
          })
        })
      })
    })

    describe('validation watchers', () => {
      // A previous describe block enables fake timers (line 215) without
      // restoring real ones — isolate this suite to be timer-independent.
      beforeEach(() => {
        jest.useRealTimers()
      })

      it('re-runs validation when postType flips from Article to Event', async () => {
        wrapper = Wrapper()
        wrapper.find('.ds-input').setValue(postTitle)
        await wrapper.vm.updateEditorContent(postContent)
        expect(wrapper.vm.formErrors).toBeNull()

        await wrapper.setProps({ postType: 'Event' })
        await Promise.resolve()

        expect(wrapper.vm.formErrors).not.toBeNull()
        expect(wrapper.vm.formErrors).toEqual(
          expect.objectContaining({
            eventStart: expect.any(String),
            eventVenue: expect.any(String),
          }),
        )
      })

      it('re-runs validation when group prop changes', async () => {
        wrapper = Wrapper()
        const spy = jest.spyOn(wrapper.vm, '$validateForm')
        wrapper.setProps({ group: { id: 'g1', visibility: 'public' } })
        await wrapper.vm.$nextTick()
        expect(spy).toHaveBeenCalled()
      })
    })

    describe('validation visibility', () => {
      beforeEach(() => {
        jest.useRealTimers()
        wrapper = Wrapper()
      })

      it('shows no title error when blurring without having typed', async () => {
        wrapper.find('input[name="title"]').trigger('blur')
        await wrapper.vm.$nextTick()
        expect(wrapper.vm.visibleErrors?.title).toBeFalsy()
      })

      it('shows title error after user types an invalid value and blurs', async () => {
        wrapper.find('.ds-input').setValue('x') // too short — marks field dirty
        await wrapper.vm.$nextTick()
        await Promise.resolve()
        wrapper.find('input[name="title"]').trigger('blur')
        await wrapper.vm.$nextTick()
        expect(wrapper.vm.visibleErrors?.title).toBeTruthy()
      })

      it('makes all errors visible after a failed submit attempt', async () => {
        wrapper.find('form').trigger('submit')
        await wrapper.vm.$nextTick()
        await Promise.resolve()
        expect(wrapper.vm.submitAttempted).toBe(true)
        expect(wrapper.vm.visibleErrors?.title).toBeTruthy()
        expect(wrapper.vm.visibleErrors?.content).toBeTruthy()
      })
    })

    describe('image upload lives on formData', () => {
      it('stores the raw File on formData.imageUpload (not on component data)', () => {
        const spy = jest
          .spyOn(FileReader.prototype, 'readAsDataURL')
          .mockImplementation(function () {
            this.onload({ target: { result: 'someUrlToImage' } })
          })
        wrapper = Wrapper()
        wrapper.findComponent(ImageUploader).vm.$emit('addHeroImage', imageUpload)
        expect(wrapper.vm.formData.imageUpload).toBe(imageUpload)
        expect(wrapper.vm.imageUpload).toBeUndefined()
        spy.mockRestore()
      })

      it('uses formData.imageUpload (not a stale local ref) as the mutation upload', async () => {
        const spy = jest
          .spyOn(FileReader.prototype, 'readAsDataURL')
          .mockImplementation(function () {
            this.onload({ target: { result: 'someUrlToImage' } })
          })
        wrapper = Wrapper()
        wrapper.find('.ds-input').setValue(postTitle)
        await wrapper.vm.updateEditorContent(postContent)
        wrapper.findComponent(ImageUploader).vm.$emit('addHeroImage', imageUpload)
        await wrapper.find('form').trigger('submit')
        expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
          expect.objectContaining({
            variables: expect.objectContaining({
              image: expect.objectContaining({ upload: imageUpload }),
            }),
          }),
        )
        spy.mockRestore()
      })
    })

    describe('image actions beside the card', () => {
      const imageActions = () => wrapper.findComponent(ImageActions)

      it('are not shown without an image', () => {
        expect(imageActions().exists()).toBe(false)
      })

      describe('with an image', () => {
        let uploader

        beforeEach(() => {
          propsData.contribution = { image: { url: '/uploads/someimage.jpg' } }
          wrapper = Wrapper()
          uploader = wrapper.findComponent(ImageUploader)
        })

        it('are shown outside the card', () => {
          expect(imageActions().exists()).toBe(true)
          expect(wrapper.find('.os-card').findComponent(ImageActions).exists()).toBe(false)
        })

        // #11411: the cropper shows the image itself and takes the height it needs; the image
        // below it would only set a height the cropper does not fit in on a phone.
        it('hide the image while it is cropped, and show it again after', async () => {
          const image = () => wrapper.find('.os-card__hero-image > .image')
          expect(image().isVisible()).toBe(true)
          uploader.vm.$emit('actionsChange', { canCrop: true, cropping: true })
          await wrapper.vm.$nextTick()
          expect(image().isVisible()).toBe(false)
          uploader.vm.$emit('actionsChange', { canCrop: true, cropping: false })
          await wrapper.vm.$nextTick()
          expect(image().isVisible()).toBe(true)
        })

        it('offer what the uploader reports', async () => {
          uploader.vm.$emit('actionsChange', { canCrop: true, cropping: true })
          await wrapper.vm.$nextTick()
          expect(imageActions().props()).toEqual({ canCrop: true, cropping: true })
        })

        it.each([
          ['crop', 'initCropper'],
          ['confirm', 'cropImage'],
          ['cancel', 'closeCropper'],
          ['delete', 'deleteImage'],
        ])('hand %s to the uploader', (event, method) => {
          const spy = jest.spyOn(uploader.vm, method).mockImplementation(() => {})
          imageActions().vm.$emit(event)
          expect(spy).toHaveBeenCalled()
        })

        it('open the FAQ on the blur setting in a new tab, so the form is not left', () => {
          const link = wrapper.find('.blur-toggle .link')
          expect(link.attributes('target')).toBe('_blank')
          expect(link.attributes('rel')).toBe('noopener noreferrer')
        })

        it('hold the blur setting of the image', async () => {
          await wrapper.find('#blur-img').setChecked(true)
          expect(wrapper.vm.formData.imageBlurred).toBe(true)
          expect(wrapper.vm.hasUnsavedChanges).toBe(true)
        })
      })
    })

    describe('group hint', () => {
      beforeEach(() => {
        // Mirrors the real translation, which carries markup around the interpolated name
        mocks.$t = jest.fn((key, params) =>
          key === 'contribution.visibleOnlyForMembersOfGroup'
            ? `Only visible to members of the “<b>${params.name}</b>” group.`
            : key,
        )
      })

      it('is not shown for a public group', () => {
        propsData = { group: { id: 'g1', name: 'Public group', visibility: 'public' } }
        wrapper = Wrapper()
        expect(wrapper.find('[data-test="group-hint"]').exists()).toBe(false)
      })

      it('shows the name of a closed group in bold', () => {
        propsData = { group: { id: 'g1', name: 'Garden friends', visibility: 'closed' } }
        wrapper = Wrapper()
        expect(wrapper.find('[data-test="group-hint"] b').text()).toBe('Garden friends')
      })

      it('escapes a group name with markup, so it is never interpreted as HTML', () => {
        const name = '<i class="injected">Tom</i> & Jerry'
        propsData = { group: { id: 'g1', name, visibility: 'hidden' } }
        wrapper = Wrapper()
        expect(mocks.$t).toHaveBeenCalledWith('contribution.visibleOnlyForMembersOfGroup', {
          name: '&lt;i class=&quot;injected&quot;&gt;Tom&lt;/i&gt; &amp; Jerry',
        })
        const hint = wrapper.find('[data-test="group-hint"]')
        expect(hint.find('.injected').exists()).toBe(false)
        expect(hint.find('b').text()).toBe(name)
      })
    })

    describe('groupId sourcing', () => {
      it('submits with formData.groupId even before the group prop has loaded', async () => {
        // Simulates the race where ?groupId=g1 has already seeded the draft
        // but Apollo has not yet resolved the full group object.
        propsData = {
          externalFormData: {
            title: '',
            content: '',
            image: null,
            imageAspectRatio: null,
            imageType: null,
            imageBlurred: false,
            imageUpload: null,
            categoryIds: [],
            eventStart: null,
            eventEnd: null,
            eventLocation: '',
            eventLocationName: '',
            eventVenue: '',
            eventIsOnline: false,
            groupId: 'g1',
          },
          group: null,
        }
        wrapper = Wrapper()
        wrapper.find('.ds-input').setValue(postTitle)
        await wrapper.vm.updateEditorContent(postContent)
        await wrapper.find('form').trigger('submit')
        expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
          expect.objectContaining({
            variables: expect.objectContaining({ groupId: 'g1' }),
          }),
        )
      })
    })

    // Same mechanism as GroupForm.vue's own hasUnsavedChanges — reused here
    // per explicit request, for both the leave-confirmation guard (on the
    // pages hosting this form) and the submit button's greyed-out-but-
    // clickable "nothing to save" state below.
    describe('hasUnsavedChanges', () => {
      it('is false right after mount', () => {
        wrapper = Wrapper()
        expect(wrapper.vm.hasUnsavedChanges).toBe(false)
      })

      // The editor reports its content only after a throttle; text being typed counts at once.
      it('becomes true while the editor still holds back what is being typed', () => {
        wrapper = Wrapper()
        const { view } = wrapper.findComponent(Editor).vm.editor
        view.dispatch(view.state.tr.insertText('Hel'))
        expect(wrapper.vm.dirtyFields.content).toBeUndefined()
        expect(wrapper.vm.hasUnsavedChanges).toBe(true)
      })

      it('becomes true once a field goes through updateFormField (e.g. the title)', () => {
        wrapper = Wrapper()
        wrapper.vm.updateFormField('title', 'A new title')
        expect(wrapper.vm.hasUnsavedChanges).toBe(true)
      })

      it('becomes true once the hero image changes', () => {
        const spy = jest
          .spyOn(FileReader.prototype, 'readAsDataURL')
          .mockImplementation(function () {
            this.onload({ target: { result: 'someUrlToImage' } })
          })
        wrapper = Wrapper()
        wrapper.findComponent(ImageUploader).vm.$emit('addHeroImage', imageUpload)
        expect(wrapper.vm.hasUnsavedChanges).toBe(true)
        spy.mockRestore()
      })

      // eventStart is set directly ($set), not through updateFormField —
      // same reasoning as GroupForm.vue's location field, tracked separately.
      it('becomes true once eventStart is changed', () => {
        propsData = { postType: 'Event' }
        wrapper = Wrapper()
        wrapper.vm.changeEventStart(new Date())
        expect(wrapper.vm.hasUnsavedChanges).toBe(true)
      })

      it('becomes true once the event location is genuinely changed (map)', () => {
        propsData = { postType: 'Event' }
        wrapper = Wrapper()
        wrapper
          .findComponent(LocationPickerMap)
          .vm.$emit('input', { label: 'Berlin', value: 'Berlin', lat: 52.5, lng: 13.4 })
        expect(wrapper.vm.hasUnsavedChanges).toBe(true)
      })

      // The actual bug this guards against (see GroupForm.vue's identical
      // ignoreNextLocationInput): LocationSelect resolves an already-saved
      // plain-string eventLocationName into a normalized object right on
      // mount, purely to display it — not a pick the user made.
      it("stays false through LocationSelect's own mount-time auto-resolve of an already-saved location", () => {
        propsData = {
          postType: 'Event',
          contribution: { id: 'p1', eventLocationName: 'Hamburg' },
        }
        wrapper = Wrapper()
        wrapper
          .findComponent(LocationSelect)
          .vm.$emit('input', { label: 'Hamburg, Germany', value: 'Hamburg, Germany', id: 'x' })
        expect(wrapper.vm.hasUnsavedChanges).toBe(false)
      })

      it('resets to false once the change is actually saved, before navigating away', async () => {
        wrapper = Wrapper()
        wrapper.find('.ds-input').setValue(postTitle)
        await wrapper.vm.updateEditorContent(postContent)
        await wrapper.find('form').trigger('submit')
        await mocks.$apollo.mutate

        expect(wrapper.vm.hasUnsavedChanges).toBe(false)
      })

      it('does not reset when the save fails', async () => {
        mocks.$apollo.mutate = jest.fn().mockRejectedValueOnce({ message: 'boom' })
        wrapper = Wrapper()
        wrapper.find('.ds-input').setValue(postTitle)
        await wrapper.vm.updateEditorContent(postContent)
        await wrapper.find('form').trigger('submit')
        await mocks.$apollo.mutate

        expect(wrapper.vm.hasUnsavedChanges).toBe(true)
      })

      // submit() to its .then() is a real network round-trip, not
      // instantaneous — an edit made while the mutation is still in flight
      // was not part of what got sent, so it must survive the success
      // handler's reset rather than being wiped out just because "title"
      // was already dirty at submit time too.
      it('keeps a field dirty if it is changed again to a different value before the save resolves', async () => {
        wrapper = Wrapper()
        wrapper.find('.ds-input').setValue(postTitle)
        await wrapper.vm.updateEditorContent(postContent)

        await wrapper.find('form').trigger('submit')
        // Simulate the same field being edited again before the mutation resolves.
        wrapper.vm.updateFormField('title', 'Yet another title')
        await mocks.$apollo.mutate

        expect(wrapper.vm.dirtyFields.title).toBe(true)
        expect(wrapper.vm.hasUnsavedChanges).toBe(true)
      })

      // Lets a hosting page mirror this outside the instance — see
      // pages/post/create/_type.vue's own sharedDraftIsDirty doc comment for
      // why (switching the article/event type there remounts this form,
      // wiping its own dirty tracking, even though the actual draft content
      // survives via externalFormData's separate module-level cache).
      it('emits has-unsaved-changes-change whenever hasUnsavedChanges changes', async () => {
        wrapper = Wrapper()
        wrapper.vm.updateFormField('title', 'A new title')
        await wrapper.vm.$nextTick()

        expect(wrapper.emitted('has-unsaved-changes-change')).toEqual([[true]])
      })

      // The actual bug this guards against: $router.push() below fires the
      // leave-confirmation guard synchronously, before the watcher above
      // gets a chance to run on its own next tick — without an explicit,
      // synchronous emit in the success handler itself, a host page
      // mirroring this event (pages/post/create/_type.vue's
      // sharedDraftIsDirty) would still read "dirty" for that very
      // navigation and wrongly show the discard-changes modal right after a
      // successful save.
      it('emits has-unsaved-changes-change(false) before navigating away on save, not just via the async watcher', async () => {
        wrapper = Wrapper()
        wrapper.find('.ds-input').setValue(postTitle)
        await wrapper.vm.updateEditorContent(postContent)

        const emitSpy = jest.spyOn(wrapper.vm, '$emit')
        await wrapper.find('form').trigger('submit')
        await mocks.$apollo.mutate

        const emitCallIndex = emitSpy.mock.calls.findIndex(
          ([event, value]) => event === 'has-unsaved-changes-change' && value === false,
        )
        expect(emitCallIndex).toBeGreaterThanOrEqual(0)
        const emitCallOrder = emitSpy.mock.invocationCallOrder[emitCallIndex]
        const pushCallOrder = mocks.$router.push.mock.invocationCallOrder[0]
        expect(emitCallOrder).toBeLessThan(pushCallOrder)
        emitSpy.mockRestore()
      })
    })

    // Switching the type (via the hosting page's own sidebar menu —
    // pages/post/edit/_id.vue) is itself a change worth reflecting here,
    // same as any other field — postType is passed straight through as a
    // prop, compared against what was actually saved.
    describe('postType changes (switching Article <-> Event while editing)', () => {
      it('is not counted while creating — nothing saved yet to differ from', async () => {
        propsData = { postType: 'Article' }
        wrapper = Wrapper()
        await wrapper.setProps({ postType: 'Event' })
        expect(wrapper.vm.hasUnsavedChanges).toBe(false)
      })

      it('becomes true once the type differs from what was saved', async () => {
        propsData = {
          contribution: { id: 'p1', title: 'A valid title', content: 'y', postType: ['Article'] },
          postType: 'Article',
        }
        wrapper = Wrapper()
        await wrapper.setProps({ postType: 'Event' })
        expect(wrapper.vm.hasUnsavedChanges).toBe(true)
      })

      it('is false again once switched back to the saved type', async () => {
        propsData = {
          contribution: { id: 'p1', title: 'A valid title', content: 'y', postType: ['Article'] },
          postType: 'Article',
        }
        wrapper = Wrapper()
        await wrapper.setProps({ postType: 'Event' })
        await wrapper.setProps({ postType: 'Article' })
        expect(wrapper.vm.hasUnsavedChanges).toBe(false)
      })

      // Same reasoning as the dirtyFields/location/image resets above —
      // otherwise the very navigation a successful save triggers would
      // immediately re-show the discard-changes modal over the type switch
      // alone. Switching Event -> Article here (not the other way around)
      // so the form still validates without also having to fill in
      // event-only fields (eventStart etc.), which Article doesn't need.
      it('resets once the type switch is actually saved', async () => {
        mocks.$apollo.mutate = jest.fn().mockResolvedValueOnce({
          data: { UpdatePost: { title: postTitle, slug: 'slug' } },
        })
        propsData = {
          contribution: { id: 'p1', title: 'A valid title', content: 'y', postType: ['Event'] },
          postType: 'Event',
        }
        wrapper = Wrapper()
        await wrapper.setProps({ postType: 'Article' })
        expect(wrapper.vm.hasUnsavedChanges).toBe(true)

        await wrapper.find('form').trigger('submit')
        await mocks.$apollo.mutate

        expect(wrapper.vm.hasUnsavedChanges).toBe(false)
      })
    })

    describe('submit button greyed-out-but-clickable states', () => {
      // Not an actual :disabled — see submitVisuallyDenied's own doc
      // comment: hasUnsavedChanges only tracks whether something was
      // touched, not whether it truly differs from what's saved, so a
      // tracking gap must never make a real save unreachable.
      it('never greys out the create form for "nothing changed" — there is nothing saved yet to compare against', () => {
        wrapper = Wrapper()
        const submitButton = wrapper.find('button[type="submit"]')
        expect(submitButton.classes()).not.toContain('permission-denied')
        expect(submitButton.attributes('aria-disabled')).toBeUndefined()
      })

      it('still greys out a create form for a genuinely missing permission, and marks it aria-disabled', () => {
        wrapper = mount(ContributionForm, {
          mocks: { ...mocks, $can: () => false },
          localVue,
          store,
          propsData,
          stubs,
        })
        const submitButton = wrapper.find('button[type="submit"]')
        expect(submitButton.classes()).toContain('permission-denied')
        expect(submitButton.attributes('aria-disabled')).toBe('true')
        expect(wrapper.vm.submitDeniedHint).toBe('permissions.deniedHint')
      })

      // Visually greyed via the class, but deliberately NOT aria-disabled —
      // the button genuinely still works here (see submitVisuallyDenied's
      // own doc comment), and telling assistive tech otherwise would be
      // actively wrong, not just cosmetically off.
      it('greys out the submit button while editing with nothing changed yet, without marking it aria-disabled', () => {
        propsData = { contribution: { id: 'p1456', title: 'x', content: 'y' } }
        wrapper = Wrapper()
        const submitButton = wrapper.find('button[type="submit"]')
        expect(submitButton.classes()).toContain('permission-denied')
        expect(submitButton.attributes('aria-disabled')).toBeUndefined()
        expect(wrapper.vm.submitDeniedHint).toBe('common.noChangesHint')
      })

      it('un-greys the submit button while editing once something has actually been changed', async () => {
        propsData = { contribution: { id: 'p1456', title: 'x', content: 'y' } }
        wrapper = Wrapper()
        wrapper.vm.updateFormField('title', 'A new title')
        await wrapper.vm.$nextTick()

        const submitButton = wrapper.find('button[type="submit"]')
        expect(submitButton.classes()).not.toContain('permission-denied')
        expect(submitButton.attributes('aria-disabled')).toBeUndefined()
      })
    })

    // blockReloadWhileUnsaved: unsaved changes hold back a reload and have the browser ask
    // before the tab is left (utils/reloadGuard.js).
    describe('as a blocker of reloads', () => {
      // A store of its own: the forms the other tests leave mounted (and changed) block on the
      // shared one.
      const Wrapper = () =>
        mount(ContributionForm, {
          mocks,
          localVue,
          store: new Vuex.Store({ getters, actions: { 'categories/init': jest.fn() } }),
          propsData,
          stubs,
        })

      // Not wrapper.destroy(): tiptap's own EditorContent#beforeDestroy
      // throws when torn down outside a full page unmount (see this
      // file's other mounts, none of which call .destroy() either) —
      // call the mixin's hook directly instead of a real destroy cascade.
      afterEach(() => {
        blockReloadWhileUnsaved.beforeDestroy.call(wrapper.vm)
      })

      it('does not block while nothing is changed', () => {
        wrapper = Wrapper()
        expect(reloadBlockers(wrapper.vm.$store)).toEqual([])
      })

      it('blocks once something is changed', () => {
        wrapper = Wrapper()
        wrapper.vm.updateFormField('title', 'A new title')
        expect(reloadBlockers(wrapper.vm.$store)).toEqual([UNSAVED_CHANGES])
      })

      // Saving navigates to the post: the reload belongs there, not on the form's page.
      it('holds on after saving, though nothing is unsaved any more', async () => {
        wrapper = Wrapper()
        wrapper.find('.ds-input').setValue(postTitle)
        await wrapper.vm.updateEditorContent(postContent)
        await wrapper.find('form').trigger('submit')
        await mocks.$apollo.mutate

        expect(wrapper.vm.hasUnsavedChanges).toBe(false)
        expect(reloadBlockers(wrapper.vm.$store)).toEqual([UNSAVED_CHANGES])
      })

      it('lets go after saving when the navigation to the post fails', async () => {
        mocks.$router.push.mockReturnValueOnce(Promise.reject(new Error('navigation failed')))
        wrapper = Wrapper()
        wrapper.find('.ds-input').setValue(postTitle)
        await wrapper.vm.updateEditorContent(postContent)
        await wrapper.find('form').trigger('submit')
        await mocks.$apollo.mutate
        await flushPromises()

        expect(reloadBlockers(wrapper.vm.$store)).toEqual([])
      })

      it('stops blocking when the form goes', () => {
        wrapper = Wrapper()
        wrapper.vm.updateFormField('title', 'A new title')
        blockReloadWhileUnsaved.beforeDestroy.call(wrapper.vm)
        expect(reloadBlockers(wrapper.vm.$store)).toEqual([])
      })
    })
  })
})
