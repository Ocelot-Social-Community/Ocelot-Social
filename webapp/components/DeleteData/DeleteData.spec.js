import { mount } from '@vue/test-utils'
import flushPromises from 'flush-promises'
import DeleteData from './DeleteData.vue'
import Vue from 'vue'
import Vuex from 'vuex'
import { currentUserCountQuery } from '~/graphql/User'

const localVue = global.localVue

describe('DeleteData.vue', () => {
  let mocks
  let wrapper
  let getters
  let actions
  let deleteAccountBtn
  let enableDeletionInput
  let enableContributionDeletionCheckbox
  let enableCommentDeletionCheckbox
  const deleteAccountName = 'Delete MyAccount'

  beforeEach(() => {
    mocks = {
      $t: jest.fn((a) => a),
      $apollo: {
        mutate: jest
          .fn()
          .mockResolvedValueOnce({
            data: {
              DeleteData: {
                id: 'u343',
              },
            },
          })
          .mockRejectedValue({ message: 'Not Authorized!' }),
      },
      $toast: {
        error: jest.fn(),
        success: jest.fn(),
      },
      $router: {
        push: jest.fn(),
      },
    }
    getters = {
      'auth/user': () => {
        return { id: 'u343', name: deleteAccountName }
      },
    }
    actions = { 'auth/logout': jest.fn() }
  })

  describe('mount', () => {
    const data = () => {
      return {
        currentUserCounts: {
          contributionsCount: 4,
          // Three comments on two posts: the checkbox deletes the comments.
          commentedCount: 2,
          commentsCount: 3,
        },
      }
    }
    const Wrapper = () => {
      const store = new Vuex.Store({
        getters,
        actions,
      })
      return mount(DeleteData, { mocks, localVue, store, data })
    }

    beforeEach(() => {
      wrapper = Wrapper()
    })

    afterEach(() => {
      jest.clearAllMocks()
    })

    it('offers to delete the comments the account wrote, not the posts it commented on', () => {
      expect(mocks.$t).toHaveBeenCalledWith(
        'settings.deleteUserAccount.commentsCount',
        { count: 3 },
        3,
      )
    })

    it('checkbox deleteContributions defaults be false', () => {
      expect(wrapper.vm.deleteContributions).toEqual(false)
    })

    it('checkbox deleteComments defaults be false', () => {
      expect(wrapper.vm.deleteComments).toEqual(false)
    })

    it('deleteButton defaults be false', () => {
      expect(wrapper.vm.deleteEnabled).toEqual(false)
    })

    it('does not call the delete user mutation if deleteEnabled is false', async () => {
      deleteAccountBtn = wrapper.find('[data-test="delete-button"]')
      await deleteAccountBtn.trigger('click')
      expect(mocks.$apollo.mutate).not.toHaveBeenCalled()
    })

    describe('calls the delete user mutation', () => {
      beforeEach(() => {
        enableDeletionInput = wrapper.find('.ds-input')
        enableDeletionInput.setValue(deleteAccountName)
        deleteAccountBtn = wrapper.find('[data-test="delete-button"]')
      })

      it('if deleteEnabled is true and only deletes user', async () => {
        await deleteAccountBtn.trigger('click')
        expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
          expect.objectContaining({
            variables: {
              id: 'u343',
              resource: [],
            },
          }),
        )
      })

      it("deletes user's posts and comments if requested by default", async () => {
        enableContributionDeletionCheckbox = wrapper.find(
          '[data-test="contributions-deletion-checkbox"]',
        )
        enableContributionDeletionCheckbox.setChecked(true)
        enableCommentDeletionCheckbox = wrapper.find('[data-test="comments-deletion-checkbox"]')
        enableCommentDeletionCheckbox.setChecked(true)
        await deleteAccountBtn.trigger('click')
        expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
          expect.objectContaining({
            variables: {
              id: 'u343',
              resource: ['Post', 'Comment'],
            },
          }),
        )
      })

      it("deletes a user's posts if requested", async () => {
        enableContributionDeletionCheckbox = wrapper.find(
          '[data-test="contributions-deletion-checkbox"]',
        )
        enableContributionDeletionCheckbox.setChecked(true)
        await deleteAccountBtn.trigger('click')
        expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
          expect.objectContaining({
            variables: {
              id: 'u343',
              resource: ['Post'],
            },
          }),
        )
      })

      it("deletes a user's comments if requested", async () => {
        enableCommentDeletionCheckbox = wrapper.find('[data-test="comments-deletion-checkbox"]')
        enableCommentDeletionCheckbox.setChecked(true)
        await deleteAccountBtn.trigger('click')
        expect(mocks.$apollo.mutate).toHaveBeenCalledWith(
          expect.objectContaining({
            variables: {
              id: 'u343',
              resource: ['Comment'],
            },
          }),
        )
      })

      it('shows a success toaster after successful mutation', async () => {
        await deleteAccountBtn.trigger('click')
        expect(mocks.$toast.success).toHaveBeenCalledTimes(1)
      })

      // Logged out by the logout page, as from the menu: logging out here, with this page and
      // its header still shown, read all their queries again as a guest — a "not allowed" toast
      // each.
      // Without the questions before logging out: the account is gone, nothing is left to keep.
      it('leaves for the logout page instead of logging out on this one', async () => {
        await deleteAccountBtn.trigger('click')
        await flushPromises()
        expect(mocks.$router.push).toHaveBeenCalledWith({
          name: 'logout',
          params: { leaveConfirmed: true },
        })
        expect(actions['auth/logout']).not.toHaveBeenCalled()
      })
    })

    describe('counts', () => {
      it("reads the user's own counts for the labels", () => {
        const { currentUser } = DeleteData.apollo
        expect(currentUser.query()).toBe(currentUserCountQuery())
        const ctx = {}
        currentUser.update.call(ctx, { currentUser: { commentsCount: 7 } })
        expect(ctx.currentUserCounts).toEqual({ commentsCount: 7 })
      })
    })

    describe('error handling', () => {
      it('shows an error toaster when the mutation rejects', async () => {
        mocks.$apollo.mutate = jest.fn().mockRejectedValue({ message: 'Not Authorized!' })
        enableDeletionInput = wrapper.find('.ds-input')
        enableDeletionInput.setValue(deleteAccountName)
        await Vue.nextTick()
        deleteAccountBtn = wrapper.find('[data-test="delete-button"]')
        await deleteAccountBtn.trigger('click')
        await flushPromises()
        expect(mocks.$toast.error).toHaveBeenCalledWith('Not Authorized!')
      })
    })
  })
})
