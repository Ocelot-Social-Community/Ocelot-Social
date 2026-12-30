import { mount } from '@vue/test-utils'
import CommentCard from './CommentCard.vue'
import Vuex from 'vuex'

const localVue = global.localVue
localVue.directive('scrollTo', jest.fn())

describe('CommentCard.vue', () => {
  let propsData, mocks, stubs, getters, wrapper, Wrapper

  beforeEach(() => {
    propsData = {
      comment: {
        id: 'comment007',
        author: { id: 'some-user' },
      },
      postId: 'post42',
    }
    mocks = {
      $t: jest.fn((t) => t),
      $toast: {
        success: jest.fn(),
        error: jest.fn(),
      },
      $i18n: {
        locale: () => 'en',
      },
      $filters: {
        truncate: (a) => a,
        removeHtml: (a) => a,
      },
      $route: { hash: '' },
      $scrollTo: jest.fn(),
      $apollo: {
        mutate: jest.fn().mockResolvedValue({
          data: {
            DeleteComment: {
              id: 'it-is-the-deleted-comment',
            },
          },
        }),
      },
      // content.moderate ⇐ the existing isModerator test flag (component uses $can now)
      $can: (permission) =>
        permission === 'content.moderate' ? getters['auth/isModerator']() : false,
    }
    stubs = {
      ContentViewer: { template: '<div>{{ content }}</div>', props: ['content'] },
      'client-only': true,
      'nuxt-link': true,
    }
    getters = {
      'auth/user': () => {
        return {}
      },
      'auth/isModerator': () => false,
    }
  })

  describe('mount', () => {
    beforeEach(() => {
      jest.useFakeTimers()
    })

    Wrapper = () => {
      const store = new Vuex.Store({
        getters,
        actions: {
          'pinnedPosts/fetch': jest.fn(),
        },
      })
      return mount(CommentCard, {
        store,
        propsData,
        mocks,
        localVue,
        stubs,
      })
    }

    describe('given a comment', () => {
      beforeEach(() => {
        propsData.comment = {
          id: '2',
          contentExcerpt: 'Hello I am a comment content',
          content: 'Hello I am comment content',
          author: { id: 'commentAuthorId', slug: 'ogerly' },
        }
      })

      it('renders content', () => {
        wrapper = Wrapper()
        expect(wrapper.text()).toMatch('Hello I am comment content')
      })

      it.each([
        [true, 'true'],
        [false, 'false'],
      ])('announces the shout button as pressed when shouted is %s', (shouted, pressed) => {
        propsData.comment.shoutedByCurrentUser = shouted
        wrapper = Wrapper()
        expect(wrapper.find('.shout-button button').attributes('aria-pressed')).toBe(pressed)
        // The label names the count already
        expect(wrapper.find('.os-action-button__count').attributes('aria-hidden')).toBe('true')
      })

      describe('which is disabled', () => {
        beforeEach(() => {
          propsData.comment.disabled = true
        })

        it('renders no comment data', () => {
          wrapper = Wrapper()
          expect(wrapper.text()).not.toMatch('comment content')
        })

        it('has no "disabled-content" css class', () => {
          wrapper = Wrapper()
          expect(wrapper.classes()).not.toContain('disabled-content')
        })

        it('translates a placeholder', () => {
          wrapper = Wrapper()
          const calls = mocks.$t.mock.calls
          const expected = [['comment.content.unavailable-placeholder']]
          expect(calls).toEqual(expect.arrayContaining(expected))
        })

        describe('for a moderator', () => {
          beforeEach(() => {
            getters['auth/isModerator'] = () => true
          })

          it('renders comment data', () => {
            wrapper = Wrapper()
            expect(wrapper.text()).toMatch('Hello I am comment content')
          })

          it('has a "disabled-content" css class', () => {
            wrapper = Wrapper()
            expect(wrapper.classes()).toContain('disabled-content')
          })
        })
      })

      describe('scrollToAnchor mixin', () => {
        describe('$route.hash !== comment.id', () => {
          beforeEach(() => {
            mocks.$route = {
              hash: '',
            }
          })

          it('skips $scrollTo', () => {
            wrapper = Wrapper()
            jest.runAllTimers()
            expect(mocks.$scrollTo).not.toHaveBeenCalled()
          })
        })

        describe('$route.hash === comment.id', () => {
          beforeEach(() => {
            mocks.$route = {
              hash: '#commentId-2',
            }
          })

          it('calls $scrollTo', () => {
            wrapper = Wrapper()
            jest.runAllTimers()
            expect(mocks.$scrollTo).toHaveBeenCalledWith('#commentId-2')
          })
        })
      })

      describe('test callbacks', () => {
        beforeEach(() => {
          wrapper = Wrapper()
        })

        describe('deletion of Comment from List by invoking "deleteCommentCallback()"', () => {
          beforeEach(async () => {
            await wrapper.vm.deleteCommentCallback()
          })

          it('emits "deleteComment"', () => {
            expect(wrapper.emitted('deleteComment')).toEqual([
              [
                {
                  id: 'it-is-the-deleted-comment',
                },
              ],
            ])
          })

          it('does call mutation', () => {
            expect(mocks.$apollo.mutate).toHaveBeenCalledTimes(1)
          })

          it('mutation is successful', () => {
            expect(mocks.$toast.success).toHaveBeenCalledTimes(1)
          })
        })
      })

      describe('test update comment', () => {
        beforeEach(() => {
          wrapper = Wrapper()
        })

        describe('with a given comment', () => {
          beforeEach(async () => {
            await wrapper.vm.updateComment({
              id: 'it-is-the-updated-comment',
            })
          })

          it('emits "updateComment"', () => {
            expect(wrapper.emitted('updateComment')).toEqual([
              [
                {
                  id: 'it-is-the-updated-comment',
                },
              ],
            ])
          })
        })
      })

      describe('click reply button', () => {
        beforeEach(async () => {
          wrapper = Wrapper()
          await wrapper.find('.reply-button').trigger('click')
        })

        it('emits "reply"', () => {
          expect(wrapper.emitted('reply')).toEqual([
            [
              {
                id: 'commentAuthorId',
                slug: 'ogerly',
              },
            ],
          ])
        })
      })

      describe('which was edited (createdAt !== updatedAt)', () => {
        beforeEach(() => {
          propsData.comment = {
            ...propsData.comment,
            createdAt: '2024-01-01T10:00:00Z',
            updatedAt: '2024-01-01T11:00:00Z',
          }
          stubs['user-avatar'] = { template: '<div><slot name="dateTime" /></div>' }
        })

        it('shows the edited indicator', () => {
          wrapper = Wrapper()
          expect(wrapper.text()).toContain('comment.edited')
        })
      })

      describe('which was not edited (createdAt === updatedAt)', () => {
        beforeEach(() => {
          propsData.comment = {
            ...propsData.comment,
            createdAt: '2024-01-01T10:00:00Z',
            updatedAt: '2024-01-01T10:00:00Z',
          }
          stubs['user-avatar'] = { template: '<div><slot name="dateTime" /></div>' }
        })

        it('does not show the edited indicator', () => {
          wrapper = Wrapper()
          expect(wrapper.text()).not.toContain('comment.edited')
        })
      })
    })
  })
})
