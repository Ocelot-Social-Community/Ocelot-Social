import { mount } from '@vue/test-utils'
import CommentForm, { COMMENT_BLOCKER } from './CommentForm'
import { reloadBlockers } from '~/utils/reloadGuard'
import Vue from 'vue'
import MutationObserver from 'mutation-observer'

global.MutationObserver = MutationObserver

const localVue = global.localVue

describe('CommentForm.vue', () => {
  let mocks
  let wrapper
  let propsData
  let cancelMethodSpy
  let closeMethodSpy

  beforeEach(() => {
    mocks = {
      $t: jest.fn((key) => key),
      $i18n: {
        locale: () => 'en',
      },
      $toast: {
        error: jest.fn(),
        success: jest.fn(),
      },
      $filters: {
        removeHtml: (a) => a,
      },
    }
  })

  describe('mount', () => {
    describe('create comment', () => {
      beforeEach(() => {
        mocks = {
          ...mocks,
          $apollo: {
            mutate: jest
              .fn()
              .mockResolvedValueOnce({
                data: {
                  CreateComment: {
                    contentExcerpt: 'this is a comment',
                  },
                },
              })
              .mockRejectedValue({
                message: 'Ouch!',
              }),
          },
        }
        propsData = {
          post: {
            id: 'p001',
          },
        }
        const Wrapper = () => {
          return mount(CommentForm, {
            mocks,
            localVue,
            propsData,
          })
        }
        wrapper = Wrapper()
        cancelMethodSpy = jest.spyOn(wrapper.vm, 'clear')
      })

      it('calls the apollo mutation when form is submitted', async () => {
        wrapper.vm.updateEditorContent('this is a comment')
        await wrapper.find('form').trigger('submit')
        expect(mocks.$apollo.mutate).toHaveBeenCalledTimes(1)
      })

      it('calls `clear` method when the cancel button is clicked', async () => {
        wrapper.vm.updateEditorContent('ok')
        await Vue.nextTick()
        await wrapper.find('[data-test="cancel-button"]').trigger('submit')
        expect(cancelMethodSpy).toHaveBeenCalledTimes(1)
      })

      describe('mutation resolves', () => {
        beforeEach(async () => {
          wrapper.vm.updateEditorContent('this is a comment')
          wrapper.find('form').trigger('submit')
        })

        it('shows a success toaster', async () => {
          await mocks.$apollo.mutate
          expect(mocks.$toast.success).toHaveBeenCalledTimes(1)
        })

        it('clears the editor', () => {
          expect(cancelMethodSpy).toHaveBeenCalledTimes(1)
        })

        describe('mutation fails', () => {
          it('shows the error toaster', async () => {
            await wrapper.find('form').trigger('submit')
            await mocks.$apollo.mutate
            expect(mocks.$toast.error).toHaveBeenCalledTimes(1)
          })
        })
      })
    })

    describe('create comment without comment.create permission', () => {
      let mutateSpy
      let deniedWrapper
      beforeEach(() => {
        mutateSpy = jest.fn()
        deniedWrapper = mount(CommentForm, {
          mocks: { ...mocks, $can: () => false, $apollo: { mutate: mutateSpy } },
          localVue,
          propsData: { post: { id: 'p001' } },
        })
      })

      it('does not mutate and shows a denied-hint toast instead of a silent no-op', async () => {
        deniedWrapper.vm.updateEditorContent('this is a comment')
        await deniedWrapper.find('form').trigger('submit')
        expect(mutateSpy).not.toHaveBeenCalled()
        expect(mocks.$toast.error).toHaveBeenCalledWith('permissions.deniedHint')
      })
    })

    describe('update comment', () => {
      beforeEach(() => {
        mocks = {
          ...mocks,
          $apollo: {
            mutate: jest
              .fn()
              .mockResolvedValueOnce({
                data: {
                  UpdateComment: {
                    contentExcerpt: 'this is a comment',
                  },
                },
              })
              .mockRejectedValue({
                message: 'Ouch!',
              }),
          },
        }
        propsData = {
          update: true,
          comment: {
            id: 'c001',
          },
        }
        const Wrapper = () => {
          return mount(CommentForm, {
            mocks,
            localVue,
            propsData,
          })
        }
        wrapper = Wrapper()
        closeMethodSpy = jest.spyOn(wrapper.vm, 'closeEditWindow')
      })

      describe('form submitted', () => {
        it('calls the apollo mutation', async () => {
          wrapper.vm.updateEditorContent('this is a comment')
          await wrapper.find('form').trigger('submit')
          expect(mocks.$apollo.mutate).toHaveBeenCalledTimes(1)
        })

        it('calls `closeEditWindow` method', async () => {
          wrapper.vm.updateEditorContent('ok')
          await wrapper.find('form').trigger('submit')
          expect(closeMethodSpy).toHaveBeenCalledTimes(1)
        })

        it('emits `finishEditing` event', async () => {
          wrapper.vm.updateEditorContent('ok')
          await wrapper.find('form').trigger('submit')
          expect(wrapper.emitted('finishEditing')).toBeTruthy()
        })
      })

      describe('cancel button is clicked', () => {
        it('calls `closeEditWindow` method', async () => {
          wrapper.vm.updateEditorContent('ok')
          await wrapper.find('[data-test="cancel-button"]').trigger('submit')
          expect(closeMethodSpy).toHaveBeenCalledTimes(1)
        })

        it('emits `finishEditing` event', async () => {
          wrapper.vm.updateEditorContent('ok')
          await wrapper.find('[data-test="cancel-button"]').trigger('submit')
          expect(wrapper.emitted('finishEditing')).toBeTruthy()
        })
      })

      describe('mutation resolves', () => {
        beforeEach(async () => {
          wrapper.vm.updateEditorContent('this is a comment')
          wrapper.find('form').trigger('submit')
        })

        it('shows a success toaster', async () => {
          await mocks.$apollo.mutate
          expect(mocks.$toast.success).toHaveBeenCalledTimes(1)
        })

        it('closes the editor', () => {
          expect(closeMethodSpy).toHaveBeenCalledTimes(1)
        })

        describe('mutation fails', () => {
          it('shows the error toaster', async () => {
            await wrapper.find('form').trigger('submit')
            await mocks.$apollo.mutate
            expect(mocks.$toast.error).toHaveBeenCalledTimes(1)
          })
        })
      })
    })
  })

  // #11146: typed and not sent holds back a reload, has the browser ask before the tab is left and
  // the post page before an in-app navigation — all through the comment's reload blocker.
  describe('unsaved changes', () => {
    let store

    const Wrapper = (props) =>
      mount(CommentForm, {
        mocks: {
          ...mocks,
          $store: store,
          $filters: { removeHtml: (html) => html.replace(/<[^>]*>/g, '') },
          $apollo: {
            mutate: jest
              .fn()
              .mockResolvedValue({ data: { CreateComment: { contentExcerpt: 'a comment' } } }),
          },
        },
        localVue,
        propsData: props,
      })

    beforeEach(() => {
      // A store of its own, as a blocker registers per store.
      store = {}
    })

    // Into the real editor, which reports the text only after its throttle.
    const type = (text) => {
      const { view } = wrapper.vm.$refs.editor.editor
      view.dispatch(view.state.tr.insertText(text))
    }

    describe('a new comment', () => {
      beforeEach(() => {
        wrapper = Wrapper({ post: { id: 'p001' } })
      })

      afterEach(() => {
        wrapper.destroy()
      })

      it('has none while nothing is typed', () => {
        expect(wrapper.vm.hasUnsavedChanges).toBe(false)
        expect(reloadBlockers(store)).toEqual([])
      })

      it('has none with nothing but empty markup', () => {
        wrapper.vm.updateEditorContent('<p> </p>')
        expect(wrapper.vm.hasUnsavedChanges).toBe(false)
      })

      it('has some as soon as something is typed, and blocks as a comment', () => {
        wrapper.vm.updateEditorContent('<p>Hello</p>')
        expect(wrapper.vm.hasUnsavedChanges).toBe(true)
        expect(reloadBlockers(store)).toEqual([COMMENT_BLOCKER])
      })

      it('has some while the editor still holds back what is being typed', () => {
        type('Hel')
        expect(wrapper.vm.form.content).toBe('')
        expect(wrapper.vm.hasUnsavedChanges).toBe(true)
        expect(reloadBlockers(store)).toEqual([COMMENT_BLOCKER])
      })

      it('has none any more at once after Cancel', () => {
        type('Hello')
        wrapper.vm.handleCancel()
        expect(wrapper.vm.hasUnsavedChanges).toBe(false)
        expect(reloadBlockers(store)).toEqual([])
      })

      it('has none any more once the comment is sent', async () => {
        wrapper.vm.updateEditorContent('<p>Hello</p>')
        await wrapper.vm.handleSubmit()
        expect(wrapper.vm.hasUnsavedChanges).toBe(false)
        expect(reloadBlockers(store)).toEqual([])
      })

      it('stops blocking when the form goes', () => {
        wrapper.vm.updateEditorContent('<p>Hello</p>')
        wrapper.destroy()
        expect(reloadBlockers(store)).toEqual([])
      })
    })

    describe('an edited comment', () => {
      beforeEach(() => {
        wrapper = Wrapper({ update: true, comment: { id: 'c001', content: '<p>Saved</p>' } })
      })

      afterEach(() => {
        wrapper.destroy()
      })

      it('has none while it is as saved', () => {
        expect(wrapper.vm.hasUnsavedChanges).toBe(false)
        expect(reloadBlockers(store)).toEqual([])
      })

      it('has some once it differs from what is saved', () => {
        wrapper.vm.updateEditorContent('<p>Saved, then changed</p>')
        expect(wrapper.vm.hasUnsavedChanges).toBe(true)
        expect(reloadBlockers(store)).toEqual([COMMENT_BLOCKER])
      })

      it('has some while the editor still holds back a change being typed', () => {
        type(' more')
        expect(wrapper.vm.form.content).toBe('<p>Saved</p>')
        expect(wrapper.vm.hasUnsavedChanges).toBe(true)
      })

      it('has none any more once it is changed back', () => {
        wrapper.vm.updateEditorContent('<p>Saved, then changed</p>')
        wrapper.vm.updateEditorContent('<p>Saved</p>')
        expect(wrapper.vm.hasUnsavedChanges).toBe(false)
      })
    })
  })
})
