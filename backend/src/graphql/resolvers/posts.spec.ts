/* eslint-disable @typescript-eslint/no-unsafe-argument */
/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-use-before-define */
/* eslint-disable vitest/no-commented-out-tests */
import { parse } from 'graphql'
import { beforeAll, afterAll, beforeEach, afterEach, describe, it, expect, vi } from 'vitest'

import Factory, { assignRoleEdge, cleanDatabase } from '@db/factories'
import AddPostEmotions from '@graphql/queries/emotions/AddPostEmotions.gql'
import PostsEmotionsByCurrentUser from '@graphql/queries/emotions/PostsEmotionsByCurrentUser.gql'
import PostsEmotionsCountByEmotion from '@graphql/queries/emotions/PostsEmotionsCountByEmotion.gql'
import RemovePostEmotions from '@graphql/queries/emotions/RemovePostEmotions.gql'
import CreateGroup from '@graphql/queries/groups/CreateGroup.gql'
import CreatePost from '@graphql/queries/posts/CreatePost.gql'
import DeletePost from '@graphql/queries/posts/DeletePost.gql'
import pinPost from '@graphql/queries/posts/pinPost.gql'
import Post from '@graphql/queries/posts/Post.gql'
import postsPinnedCountsQuery from '@graphql/queries/posts/postsPinnedCounts.gql'
import pushPost from '@graphql/queries/posts/pushPost.gql'
import unpinPost from '@graphql/queries/posts/unpinPost.gql'
import unpushPost from '@graphql/queries/posts/unpushPost.gql'
import UpdatePost from '@graphql/queries/posts/UpdatePost.gql'
import { createApolloTestSetup } from '@root/test/helpers'

import type { ApolloTestSetup } from '@root/test/helpers'
import type { Context } from '@src/context'
import type { NetworkPolicy } from '@src/policy'

let user

let authenticatedUser: Context['user']
const context = () => ({ authenticatedUser, policy })
let mutate: ApolloTestSetup['mutate']
let query: ApolloTestSetup['query']
let database: ApolloTestSetup['database']
let server: ApolloTestSetup['server']

const defaultPolicy = {
  categoriesActive: true,
}
let policy: Partial<NetworkPolicy>

beforeAll(async () => {
  await cleanDatabase()
  const apolloSetup = await createApolloTestSetup({ context })
  mutate = apolloSetup.mutate
  query = apolloSetup.query
  database = apolloSetup.database
  server = apolloSetup.server
})

afterAll(() => {
  void server.stop()
  void database.driver.close()
  database.neode.close()
})

const categoryIds = ['cat9', 'cat4', 'cat15']
let variables

// CreatePost.gql does not pass an image, so the create mutation's image branch has no
// document to travel through. This variant supplies one, which keeps that branch tested
// through the real schema (input coercion, transaction, rollback) rather than by calling
// the resolver by hand.
const CreatePostWithImage = parse(`
  mutation CreatePostWithImage(
    $title: String!
    $content: String!
    $image: ImageInput
    $categoryIds: [ID]
  ) {
    CreatePost(title: $title, content: $content, image: $image, categoryIds: $categoryIds) {
      id
    }
  }
`)

beforeEach(async () => {
  policy = { ...defaultPolicy }
  variables = {}
  user = await Factory.build(
    'user',
    {
      id: 'current-user',
      name: 'TestUser',
    },
    {
      email: 'test@example.org',
      password: '1234',
    },
  )
  await Promise.all([
    database.neode.create('Category', {
      id: 'cat9',
      name: 'Democracy & Politics',
      icon: 'university',
    }),
    database.neode.create('Category', {
      id: 'cat4',
      name: 'Environment & Nature',
      icon: 'tree',
    }),
    database.neode.create('Category', {
      id: 'cat15',
      name: 'Consumption & Sustainability',
      icon: 'shopping-cart',
    }),
    database.neode.create('Category', {
      id: 'cat27',
      name: 'Animal Protection',
      icon: 'paw',
    }),
  ])
  authenticatedUser = null
})

afterEach(async () => {
  await cleanDatabase()
})

describe('Post', () => {
  describe('can be filtered', () => {
    let followedUser, happyPost, cryPost

    beforeEach(async () => {
      ;[followedUser] = await Promise.all([
        Factory.build(
          'user',
          {
            id: 'followed-by-me',
            name: 'Followed User',
          },
          {
            email: 'followed@example.org',
            password: '1234',
          },
        ),
      ])
      ;[happyPost, cryPost] = await Promise.all([
        Factory.build('post', { id: 'happy-post' }, { categoryIds: ['cat4'] }),
        Factory.build('post', { id: 'cry-post' }, { categoryIds: ['cat15'] }),
        Factory.build(
          'post',
          {
            id: 'post-by-followed-user',
          },
          {
            categoryIds: ['cat9'],
            author: followedUser,
          },
        ),
      ])
    })

    describe('no filter', () => {
      it('returns all posts', async () => {
        variables = { filter: {} }

        await expect(query({ query: Post, variables })).resolves.toMatchObject({
          data: {
            Post: expect.arrayContaining([
              expect.objectContaining({ id: 'happy-post' }),
              expect.objectContaining({ id: 'cry-post' }),
              expect.objectContaining({ id: 'post-by-followed-user' }),
            ]),
          },
        })
      })
    })

    /* it('by categories', async () => {
      const postQueryFilteredByCategories = gql`
        query Post($filter: _PostFilter) {
          Post(filter: $filter) {
            id
            categories {
              id
            }
          }
        }
      `
      const expected = {
        data: {
          Post: [
            {
              id: 'post-by-followed-user',
              categories: [{ id: 'cat9' }],
            },
          ],
        },
      }
      variables = { ...variables, filter: { categories_some: { id_in: ['cat9'] } } }
      await expect(
        query({ query: postQueryFilteredByCategories, variables }),
      ).resolves.toMatchObject(expected)
    }) */

    describe('by emotions', () => {
      it('filters by single emotion', async () => {
        const expected = {
          data: {
            Post: [
              {
                id: 'happy-post',
                emotions: [{ emotion: 'happy' }],
              },
            ],
          },
        }
        await user.relateTo(happyPost, 'emoted', { emotion: 'happy' })
        variables = { ...variables, filter: { emotions_some: { emotion_in: ['happy'] } } }

        await expect(query({ query: Post, variables })).resolves.toMatchObject(expected)
      })

      // The projection is `RETURN collect(...)`, an aggregation without a grouping key, so
      // it yields one row with [] even when nothing matched — which is why the field comes
      // back as an empty list rather than null. Pinned down here because a later rewrite
      // (e.g. to OPTIONAL MATCH with a different shape) could flip it to null unnoticed,
      // and clients iterate over this field.
      it('returns an empty list, not null, for a post without emotions', async () => {
        await expect(query({ query: Post, variables })).resolves.toMatchObject({
          data: {
            Post: expect.arrayContaining([
              expect.objectContaining({ id: 'happy-post', emotions: [] }),
            ]),
          },
          errors: undefined,
        })
      })

      it('filters by multiple emotions', async () => {
        await user.relateTo(happyPost, 'emoted', { emotion: 'happy' })
        await user.relateTo(cryPost, 'emoted', { emotion: 'cry' })
        variables = { ...variables, filter: { emotions_some: { emotion_in: ['happy', 'cry'] } } }

        await expect(query({ query: Post, variables })).resolves.toMatchObject({
          data: {
            Post: expect.arrayContaining([
              expect.objectContaining({
                id: 'happy-post',
                emotions: [expect.objectContaining({ emotion: 'happy' })],
              }),
              expect.objectContaining({
                id: 'cry-post',
                emotions: [expect.objectContaining({ emotion: 'cry' })],
              }),
            ]),
          },
          errors: undefined,
        })
      })
    })

    it('by followed-by', async () => {
      await user.relateTo(followedUser, 'following')
      variables = { filter: { author: { followedBy_some: { id: 'current-user' } } } }

      await expect(query({ query: Post, variables })).resolves.toMatchObject({
        data: {
          Post: [
            {
              id: 'post-by-followed-user',
              author: { name: 'Followed User' },
            },
          ],
        },
        errors: undefined,
      })
    })
  })

  describe('event date filtering (filterEventDates)', () => {
    // Mirrors what the newsfeed and the map both send to "hide past events":
    // eventStart_gte: now. filterEventDates() rewrites this into an OR that
    // also keeps still-running events (started but not yet ended), and
    // — for events saved without an eventEnd at all — events that started
    // earlier the same day.
    // Pinned to midday on the test day (rather than the real current time) so
    // the smallest offsets below (e.g. hours(-1)) can't drift across a local
    // midnight boundary and break the "still today" assertions.
    const now = new Date()
    now.setHours(12, 0, 0, 0)
    const hours = (h) => new Date(now.getTime() + h * 60 * 60 * 1000).toISOString()

    beforeEach(async () => {
      authenticatedUser = await user.toJson()
      const createEvent = async (id: string, eventInput: Record<string, unknown>) => {
        await mutate({
          mutation: CreatePost,
          variables: {
            id,
            title: `event ${id}`,
            content: 'Some content',
            categoryIds,
            postType: 'Event',
            eventInput: { eventVenue: 'Brandenburger Tor', ...eventInput },
          },
        })
      }
      // Future event: hasn't started yet.
      await createEvent('future-event', { eventStart: hours(24), eventEnd: hours(48) })
      // Ongoing event: started an hour ago, ends in an hour.
      await createEvent('ongoing-event', { eventStart: hours(-1), eventEnd: hours(1) })
      // Fully ended two days ago.
      await createEvent('ended-event', { eventStart: hours(-48), eventEnd: hours(-24) })
      // Fully ended an hour ago, but still "today" — should get the same
      // rest-of-day grace period as an event with no eventEnd at all.
      await createEvent('ended-today-event', { eventStart: hours(-3), eventEnd: hours(-1) })
      // No eventEnd, started an hour ago — still "today".
      await createEvent('no-end-today-event', { eventStart: hours(-1) })
      // No eventEnd, started 30 hours ago — its start day has fully elapsed.
      await createEvent('no-end-old-event', { eventStart: hours(-30) })
      authenticatedUser = null
    })

    it('includes future, ongoing, and dateless-but-still-today events, excluding ended ones', async () => {
      variables = {
        filter: { postType_in: ['Event'], eventStart_gte: now.toISOString() },
      }
      const { data } = await query({ query: Post, variables })
      const ids = data?.Post.map((post: { id: string }) => post.id)

      expect(ids).toEqual(
        expect.arrayContaining([
          'future-event',
          'ongoing-event',
          'ended-today-event',
          'no-end-today-event',
        ]),
      )
      expect(ids).not.toContain('ended-event')
      expect(ids).not.toContain('no-end-old-event')
    })

    it('throws a UserInputError instead of crashing on an invalid eventStart_gte value', async () => {
      variables = {
        filter: { postType_in: ['Event'], eventStart_gte: 'not-a-date' },
      }

      await expect(query({ query: Post, variables })).resolves.toMatchObject({
        errors: [{ message: 'eventStart_gte is invalid' }],
      })
    })

    it('combines a client-provided OR filter with the date filter via AND, instead of replacing it', async () => {
      variables = {
        filter: {
          eventStart_gte: now.toISOString(),
          OR: [{ id: 'ended-event' }, { id: 'future-event' }],
        },
      }
      const { data } = await query({ query: Post, variables })
      const ids = data?.Post.map((post: { id: string }) => post.id)

      // Only 'future-event' satisfies both sides: it's named in the client's
      // OR *and* passes the date filter. 'ended-event' is named in the OR
      // but excluded by the date filter. Any other non-past event (e.g.
      // 'ongoing-event', never mentioned in the client's OR) showing up here
      // would mean that OR got silently replaced instead of ANDed with the
      // date filter.
      expect(ids).toEqual(['future-event'])
    })

    it('includes every event, without a date filter', async () => {
      variables = { filter: { postType_in: ['Event'] } }
      const { data } = await query({ query: Post, variables })
      const ids = data?.Post.map((post: { id: string }) => post.id)

      expect(ids).toEqual(
        expect.arrayContaining([
          'future-event',
          'ongoing-event',
          'ended-event',
          'ended-today-event',
          'no-end-today-event',
          'no-end-old-event',
        ]),
      )
    })
  })
})

describe('CreatePost', () => {
  beforeEach(() => {
    variables = {
      ...variables,
      id: 'p3589',
      title: 'I am a title',
      content: 'Some content',
      categoryIds,
    }
  })

  describe('unauthenticated', () => {
    it('throws authorization error', async () => {
      const { errors } = await mutate({ mutation: CreatePost, variables })

      expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
    })
  })

  describe('authenticated', () => {
    beforeEach(async () => {
      authenticatedUser = await user.toJson()
    })

    it('creates a post', async () => {
      const expected = {
        data: { CreatePost: { title: 'I am a title', content: 'Some content' } },
        errors: undefined,
      }

      await expect(mutate({ mutation: CreatePost, variables })).resolves.toMatchObject(expected)
    })

    it('assigns the authenticated user as author', async () => {
      const expected = {
        data: {
          CreatePost: {
            title: 'I am a title',
            author: {
              name: 'TestUser',
            },
          },
        },
        errors: undefined,
      }

      await expect(mutate({ mutation: CreatePost, variables })).resolves.toMatchObject(expected)
    })

    it('`disabled` and `deleted` default to `false`', async () => {
      const expected = { data: { CreatePost: { disabled: false, deleted: false } } }

      await expect(mutate({ mutation: CreatePost, variables })).resolves.toMatchObject(expected)
    })

    it('has label "Article" as default', async () => {
      await expect(mutate({ mutation: CreatePost, variables })).resolves.toMatchObject({
        data: { CreatePost: { postType: ['Article'] } },
      })
    })

    describe('with image metadata but no uploaded file', () => {
      it('reports the missing file and rolls the post back', async () => {
        // The image is merged INSIDE the create transaction. mergeImage refuses metadata for
        // an image that does not exist yet, and because that throw happens inside the
        // transaction the post has to go with it: a post left behind by a failed create is
        // invisible to its author (no response ever carried its id) but shows up in the feed.
        const { errors } = await mutate({
          mutation: CreatePostWithImage,
          variables: {
            categoryIds: ['cat9'],
            title: 'I am a title',
            content: 'Some content',
            image: { alt: 'metadata without a file' },
          },
        })

        expect(errors?.[0]).toHaveProperty('message', 'Cannot find image for given resource')

        await expect(query({ query: Post, variables: {} })).resolves.toMatchObject({
          data: { Post: [] },
        })
      })

      it('does not mistake the failure for a duplicate slug', async () => {
        // The catch around the create translates exactly ONE driver error code into a user
        // error ("slug already exists"). Anything else must keep its own message — telling an
        // author their title is taken when the real problem is a missing file sends them
        // renaming a post that would never have been saved either way.
        const { errors } = await mutate({
          mutation: CreatePostWithImage,
          variables: {
            categoryIds: ['cat9'],
            title: 'I am a title',
            content: 'Some content',
            image: { alt: 'metadata without a file' },
          },
        })

        expect(errors?.[0].message).not.toMatch(/slug already exists/)
      })
    })

    describe('with invalid post type', () => {
      it('throws an error', async () => {
        await expect(
          mutate({
            mutation: CreatePost,
            variables: { ...variables, postType: 'not-valid' },
          }),
        ).resolves.toMatchObject({
          errors: [
            {
              message: expect.stringContaining(
                'Variable "$postType" got invalid value "not-valid"',
              ),
            },
          ],
        })
      })
    })

    describe('with post type "Event"', () => {
      describe('without event start date', () => {
        it('throws an error', async () => {
          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
              },
            }),
          ).resolves.toMatchObject({
            errors: [
              {
                message: "Cannot read properties of undefined (reading 'eventStart')",
              },
            ],
          })
        })
      })

      describe('with invalid event start date', () => {
        it('throws an error', async () => {
          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: 'no date',
                },
              },
            }),
          ).resolves.toMatchObject({
            errors: [
              {
                message: 'Event start date must be a valid date.',
              },
            ],
          })
        })
      })

      describe('with event start in no ISO format', () => {
        it('throws an error', async () => {
          const now = new Date()
          const eventStart = new Date(now.getFullYear(), now.getMonth() - 1).toISOString()

          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: eventStart.split('T')[0],
                },
              },
            }),
          ).resolves.toMatchObject({
            errors: [
              {
                message: 'Event start date must be in ISO format.',
              },
            ],
          })
        })
      })

      describe('with event start date in the past', () => {
        it('is accepted', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() - 1).toISOString(),
                  eventVenue: 'Brandenburger Tor',
                },
              },
            }),
          ).resolves.toMatchObject({
            data: { CreatePost: { postType: ['Event'] } },
            errors: undefined,
          })
        })
      })

      describe('with valid start date and invalid end date', () => {
        it('throws an error', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                  eventEnd: 'not-valid',
                },
              },
            }),
          ).resolves.toMatchObject({
            errors: [
              {
                message: 'Event end date must be a valid date.',
              },
            ],
          })
        })
      })

      describe('with valid start date and not ISO formated end date', () => {
        it('throws an error', async () => {
          const now = new Date()
          const eventEnd = new Date(now.getFullYear(), now.getMonth() + 2).toISOString()

          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                  eventEnd: eventEnd.split('T')[0],
                },
              },
            }),
          ).resolves.toMatchObject({
            errors: [
              {
                message: 'Event end date must be in ISO format.',
              },
            ],
          })
        })
      })

      describe('with valid start date and end date before start date', () => {
        it('throws an error', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() + 2).toISOString(),
                  eventEnd: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                },
              },
            }),
          ).resolves.toMatchObject({
            errors: [
              {
                message: 'The end date must be after the start date.',
              },
            ],
          })
        })
      })

      describe('with valid start date and valid end date', () => {
        it('creates the event', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                  eventEnd: new Date(now.getFullYear(), now.getMonth() + 2).toISOString(),
                  eventVenue: 'Brandenburger Tor',
                },
              },
            }),
          ).resolves.toMatchObject({
            data: {
              CreatePost: {
                postType: ['Event'],
                eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                eventEnd: new Date(now.getFullYear(), now.getMonth() + 2).toISOString(),
                eventIsOnline: false,
              },
            },
            errors: undefined,
          })
        })
      })

      describe('with valid start date and event is online', () => {
        it('creates the event', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                  eventIsOnline: true,
                  eventVenue: 'Brandenburger Tor',
                },
              },
            }),
          ).resolves.toMatchObject({
            data: {
              CreatePost: {
                postType: ['Event'],
                eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                eventIsOnline: true,
              },
            },
            errors: undefined,
          })
        })
      })

      describe('event location name is given but event venue is missing', () => {
        it('throws an error', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                  eventLocationName: 'Berlin',
                },
              },
            }),
          ).resolves.toMatchObject({
            errors: [
              {
                message: 'Event venue must be present.',
              },
            ],
          })
        })
      })

      describe('event venue is missing without an event location', () => {
        it('throws an error', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                },
              },
            }),
          ).resolves.toMatchObject({
            errors: [{ message: 'Event venue must be present.' }],
          })
        })
      })

      describe('event venue is only whitespace', () => {
        it('throws an error', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                  eventVenue: '   ',
                },
              },
            }),
          ).resolves.toMatchObject({
            errors: [{ message: 'Event venue must be present.' }],
          })
        })
      })

      describe.each([
        ['too short', 'ab'],
        ['too long', 'x'.repeat(101)],
      ])('event venue is %s', (_, eventVenue) => {
        it('throws an error with the allowed length', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                  eventVenue,
                },
              },
            }),
          ).resolves.toMatchObject({
            errors: [
              {
                message: 'Event venue must be between 3 and 100 characters long.',
                extensions: {
                  errorCode: 'POST_EVENT_VENUE_LENGTH_INVALID',
                  params: { min: 3, max: 100 },
                },
              },
            ],
          })
        })
      })

      describe('event location name is given but event venue is only whitespace', () => {
        it('throws an error, same as if it were missing entirely', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                  eventLocationName: 'Berlin',
                  eventVenue: '   ',
                },
              },
            }),
          ).resolves.toMatchObject({
            errors: [
              {
                message: 'Event venue must be present.',
              },
            ],
          })
        })
      })

      describe('event venue is shorter than 3 characters after trimming', () => {
        it('throws an error', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                  eventLocationName: 'Berlin',
                  eventVenue: ' a ',
                },
              },
            }),
          ).resolves.toMatchObject({
            errors: [
              {
                message: 'Event venue must be between 3 and 100 characters long.',
              },
            ],
          })
        })
      })

      describe('event venue is longer than 100 characters after trimming', () => {
        it('throws an error', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                  eventLocationName: 'Berlin',
                  eventVenue: `  ${'a'.repeat(101)}  `,
                },
              },
            }),
          ).resolves.toMatchObject({
            errors: [
              {
                message: 'Event venue must be between 3 and 100 characters long.',
              },
            ],
          })
        })
      })

      describe.each([
        ['exactly 3 characters', 'abc'],
        ['exactly 100 characters', 'x'.repeat(100)],
      ])('event venue is %s after trimming', (_, trimmedVenue) => {
        it('creates the event', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                  eventVenue: `  ${trimmedVenue}  `,
                },
              },
            }),
          ).resolves.toMatchObject({
            data: { CreatePost: { postType: ['Event'], eventVenue: trimmedVenue } },
            errors: undefined,
          })
        })
      })

      describe('event venue is padded with whitespace but otherwise valid', () => {
        it('stores it trimmed, not padded', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                  eventLocationName: 'Berlin',
                  eventVenue: '  Brandenburger Tor  ',
                  lat: 52.5,
                  lng: 13.4,
                },
              },
            }),
          ).resolves.toMatchObject({
            data: {
              CreatePost: {
                postType: ['Event'],
                eventVenue: 'Brandenburger Tor',
              },
            },
            errors: undefined,
          })
        })
      })

      describe('event location coordinates are out of range', () => {
        it('rejects an out-of-range latitude before any reverse-geocoding happens', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                  eventLocationName: 'Berlin',
                  eventVenue: 'Brandenburger Tor',
                  lat: 90.1,
                  lng: 13.4,
                },
              },
            }),
          ).resolves.toMatchObject({
            errors: [
              {
                message: 'Event location latitude must be a finite number between -90 and 90.',
              },
            ],
          })
        })

        it('rejects an out-of-range longitude before any reverse-geocoding happens', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                  eventLocationName: 'Berlin',
                  eventVenue: 'Brandenburger Tor',
                  lat: 52.5,
                  lng: 200,
                },
              },
            }),
          ).resolves.toMatchObject({
            errors: [
              {
                message: 'Event location longitude must be a finite number between -180 and 180.',
              },
            ],
          })
        })

        it('rejects lat given without lng, instead of silently discarding it', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                  eventLocationName: 'Berlin',
                  eventVenue: 'Brandenburger Tor',
                  lat: 52.5,
                },
              },
            }),
          ).resolves.toMatchObject({
            errors: [
              {
                message: 'Event location requires both lat and lng, or neither.',
              },
            ],
          })
        })
      })

      describe('valid event input without location', () => {
        it('has label "Event" set', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                  eventVenue: 'Brandenburger Tor',
                },
              },
            }),
          ).resolves.toMatchObject({
            data: {
              CreatePost: {
                postType: ['Event'],
                eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                eventIsOnline: false,
              },
            },
            errors: undefined,
          })
        })
      })

      // #7239: a name without the coordinates it was picked with was typed, not picked. Searched
      // as text, Mapbox's top result was stored — "7112 Duvin" became a road in Ohio.
      describe('event input with a location name that was not picked', () => {
        it('is refused', async () => {
          const now = new Date()

          const { errors } = await mutate({
            mutation: CreatePost,
            variables: {
              ...variables,
              postType: 'Event',
              eventInput: {
                eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                eventLocationName: 'Leipzig',
                eventVenue: 'Connewitzer Kreuz',
              },
            },
          })

          expect(errors?.[0].extensions?.errorCode).toBe('POST_EVENT_LOCATION_NOT_PICKED')
        })
      })

      describe('valid event input with location name and precise coordinates (e.g. a dropped map pin)', () => {
        it('reverse-geocodes the coordinates instead of forward-geocoding the name text, keeping the exact picked point', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: CreatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                  // Deliberately generic: if the coordinates below weren't
                  // honored, forward-geocoding just "Hamburg" would resolve to
                  // Hamburg's city center, not this specific address.
                  eventLocationName: 'Hamburg',
                  eventVenue: 'Rathaus',
                  // A few metres off "Plan 6, 20095 Hamburg"'s own registered
                  // point (53.55144, 9.994072) — reverse-geocoding still
                  // matches that address, but its center differs from this
                  // input, so the assertions below can tell apart "the exact
                  // point picked" (post.lat/lng) from "the matched address's
                  // own point" (eventLocation.lat/lng).
                  lat: 53.5514,
                  lng: 9.994,
                },
              },
            }),
          ).resolves.toMatchObject({
            data: {
              CreatePost: {
                postType: ['Event'],
                eventLocationName: 'Hamburg',
                eventVenue: 'Rathaus',
                // The exact point picked — not the matched address's own
                // registered point (asserted separately below).
                lat: 53.5514,
                lng: 9.994,
                eventLocation: {
                  lat: 53.55144,
                  lng: 9.994072,
                },
              },
            },
            errors: undefined,
          })
        })
      })
    })

    // As for groups: a minimum and a maximum while categories are active, and no minimum on a
    // network whose category DB is empty — there is nothing to choose there.
    describe('number of categories', () => {
      it('throws "Too few categories." without any', async () => {
        const { errors } = await mutate({
          mutation: CreatePost,
          variables: { ...variables, categoryIds: null },
        })

        expect(errors?.[0]).toHaveProperty('message', 'Too few categories (at least 1).')
      })

      it('throws "Too few categories." for an empty list', async () => {
        const { errors } = await mutate({
          mutation: CreatePost,
          variables: { ...variables, categoryIds: [] },
        })

        expect(errors?.[0]).toHaveProperty('message', 'Too few categories (at least 1).')
      })

      it('throws "Too many categories." for four', async () => {
        const { errors } = await mutate({
          mutation: CreatePost,
          variables: { ...variables, categoryIds: ['cat9', 'cat4', 'cat15', 'cat27'] },
        })

        expect(errors?.[0]).toHaveProperty('message', 'Too many categories (at most 3).')
      })

      // An unknown id matched nothing and ended the write query's rows: the post was saved,
      // but without its group — in a hidden group, visible to everyone.
      it('throws "At least one of the categories does not exist." and saves nothing', async () => {
        const { errors } = await mutate({
          mutation: CreatePost,
          variables: { ...variables, categoryIds: ['cat9', 'no-such-category'] },
        })

        expect(errors?.[0]).toHaveProperty(
          'message',
          'At least one of the categories does not exist.',
        )

        const { data } = await query({ query: Post, variables: {} })

        expect(data?.Post.map((post: { id: string }) => post.id)).not.toContain('p3589')
      })

      describe('but no categories exist in the database (empty category DB)', () => {
        beforeEach(async () => {
          const session = database.driver.session()
          try {
            await session.run('MATCH (category:Category) DETACH DELETE category')
          } finally {
            await session.close()
          }
        })

        it('creates the post without categories', async () => {
          await expect(
            mutate({ mutation: CreatePost, variables: { ...variables, categoryIds: [] } }),
          ).resolves.toMatchObject({
            data: { CreatePost: { title: 'I am a title', categories: [] } },
            errors: undefined,
          })
        })
      })
    })

    describe('categories switched off', () => {
      beforeEach(() => {
        policy = { ...policy, categoriesActive: false }
      })

      it('creates the post without categories', async () => {
        await expect(
          mutate({ mutation: CreatePost, variables: { ...variables, categoryIds: [] } }),
        ).resolves.toMatchObject({
          data: { CreatePost: { title: 'I am a title' } },
          errors: undefined,
        })
      })
    })
  })
})

describe('UpdatePost', () => {
  let author, newlyCreatedPost

  beforeEach(async () => {
    author = await Factory.build('user', { slug: 'the-author' })
    authenticatedUser = await author.toJson()
    const { data } = await mutate({
      mutation: CreatePost,
      variables: {
        title: 'Old title',
        content: 'Old content',
        categoryIds,
      },
    })
    newlyCreatedPost = data.CreatePost
    variables = {
      id: newlyCreatedPost.id,
      title: 'New title',
      content: 'New content',
    }
  })

  describe('unauthenticated', () => {
    it('throws authorization error', async () => {
      authenticatedUser = null

      await expect(mutate({ mutation: UpdatePost, variables })).resolves.toMatchObject({
        errors: [{ message: 'Not Authorized!' }],
        data: { UpdatePost: null },
      })
    })
  })

  describe('authenticated but not the author', () => {
    beforeEach(async () => {
      authenticatedUser = await user.toJson()
    })

    it('throws authorization error', async () => {
      const { errors } = await mutate({ mutation: UpdatePost, variables })

      expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
    })
  })

  describe('authenticated as author', () => {
    beforeEach(async () => {
      authenticatedUser = await author.toJson()
    })

    it('updates a post', async () => {
      const expected = {
        data: { UpdatePost: { id: newlyCreatedPost.id, content: 'New content' } },
        errors: undefined,
      }

      await expect(mutate({ mutation: UpdatePost, variables })).resolves.toMatchObject(expected)
    })

    it('updates a post, but maintains non-updated attributes', async () => {
      const expected = {
        data: {
          UpdatePost: {
            id: newlyCreatedPost.id,
            content: 'New content',
            createdAt: expect.any(String),
          },
        },
        errors: undefined,
      }

      await expect(mutate({ mutation: UpdatePost, variables })).resolves.toMatchObject(expected)
    })

    it('updates the updatedAt attribute', async () => {
      const {
        data: { UpdatePost: UpdatePostData },
      } = (await mutate({ mutation: UpdatePost, variables })) as any // eslint-disable-line @typescript-eslint/no-explicit-any

      expect(UpdatePostData.updatedAt).toBeTruthy()
      expect(Date.parse(UpdatePostData.updatedAt)).toEqual(expect.any(Number))
      expect(newlyCreatedPost.updatedAt).not.toEqual(UpdatePostData.updatedAt)
    })

    // An explicit `null` image is "remove the picture", and it is a different input from omitting
    // the field: omitted means "leave it alone". Sending the wrong one of the two either keeps a
    // picture the author asked to remove, or drops one they never touched.
    it('removes the hero image when it is explicitly set to null', async () => {
      await database.write({
        query: `MATCH (post:Post { id: $id })
                MERGE (post)-[:HERO_IMAGE]->(:Image { url: '/uploads/hero.jpg' })
                RETURN post { .id }`,
        variables: { id: newlyCreatedPost.id },
      })

      const { errors } = await mutate({
        mutation: UpdatePost,
        variables: { ...variables, image: null },
      })

      expect(errors).toBeUndefined()

      const { records } = await database.query({
        query: `MATCH (post:Post { id: $id })
                RETURN size([(post)-[:HERO_IMAGE]->(:Image) | 1]) AS images`,
        variables: { id: newlyCreatedPost.id },
      })

      expect(records[0].get('images').toNumber()).toBe(0)
    })

    it('reports image metadata sent for a post that has no image', async () => {
      // Same one-code translation as on create: only the uniqueness violation becomes
      // "slug already exists". A missing image must not be reported as a title clash, or the
      // author edits the one thing that was never wrong.
      const { errors } = await mutate({
        mutation: UpdatePost,
        variables: { ...variables, image: { alt: 'metadata without a file' } },
      })

      expect(errors?.[0]).toHaveProperty('message', 'Cannot find image for given resource')
    })

    describe('no new category ids provided for update', () => {
      it('resolves and keeps current categories', async () => {
        const expected = {
          data: {
            UpdatePost: {
              id: newlyCreatedPost.id,
              categories: expect.arrayContaining([{ id: 'cat9' }, { id: 'cat4' }, { id: 'cat15' }]),
            },
          },
          errors: undefined,
        }

        await expect(mutate({ mutation: UpdatePost, variables })).resolves.toMatchObject(expected)
      })
    })

    describe('given category ids', () => {
      beforeEach(() => {
        variables = { ...variables, categoryIds: ['cat27'] }
      })

      it('updates categories of a post', async () => {
        const expected = {
          data: {
            UpdatePost: {
              id: newlyCreatedPost.id,
              categories: expect.arrayContaining([{ id: 'cat27' }]),
            },
          },
          errors: undefined,
        }

        await expect(mutate({ mutation: UpdatePost, variables })).resolves.toMatchObject(expected)
      })
    })

    describe('change post type to event', () => {
      describe('with missing event start date', () => {
        it('throws an error', async () => {
          await expect(
            mutate({
              mutation: UpdatePost,
              variables: { ...variables, postType: 'Event' },
            }),
          ).resolves.toMatchObject({
            errors: [
              {
                message: "Cannot read properties of undefined (reading 'eventStart')",
              },
            ],
          })
        })
      })

      describe('with invalid event start date', () => {
        it('throws an error', async () => {
          await expect(
            mutate({
              mutation: UpdatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: 'no-date',
                },
              },
            }),
          ).resolves.toMatchObject({
            errors: [
              {
                message: 'Event start date must be a valid date.',
              },
            ],
          })
        })
      })

      describe('with event start date in the past', () => {
        it('is accepted', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: UpdatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() - 1).toISOString(),
                  eventVenue: 'Brandenburger Tor',
                },
              },
            }),
          ).resolves.toMatchObject({
            data: { UpdatePost: { postType: ['Event'] } },
            errors: undefined,
          })
        })
      })

      describe('event location name is given but event venue is missing', () => {
        it('throws an error', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: UpdatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                  eventLocationName: 'Berlin',
                },
              },
            }),
          ).resolves.toMatchObject({
            errors: [
              {
                message: 'Event venue must be present.',
              },
            ],
          })
        })
      })

      describe('valid event input without location name', () => {
        it('has label "Event" set', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: UpdatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                  eventVenue: 'Brandenburger Tor',
                },
              },
            }),
          ).resolves.toMatchObject({
            data: {
              UpdatePost: {
                postType: ['Event'],
                eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
              },
            },
            errors: undefined,
          })
        })
      })

      // #7239: a name without the coordinates it was picked with was typed, not picked. Searched
      // as text, Mapbox's top result was stored — "7112 Duvin" became a road in Ohio.
      describe('event input with a location name that was not picked', () => {
        it('is refused', async () => {
          const now = new Date()

          const { errors } = await mutate({
            mutation: UpdatePost,
            variables: {
              ...variables,
              postType: 'Event',
              eventInput: {
                eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                eventLocationName: 'Leipzig',
                eventVenue: 'Connewitzer Kreuz',
              },
            },
          })

          expect(errors?.[0].extensions?.errorCode).toBe('POST_EVENT_LOCATION_NOT_PICKED')
        })
      })

      describe('valid event input with location name and precise coordinates (e.g. a dropped map pin)', () => {
        it('reverse-geocodes the coordinates instead of forward-geocoding the name text, keeping the exact picked point', async () => {
          const now = new Date()

          await expect(
            mutate({
              mutation: UpdatePost,
              variables: {
                ...variables,
                postType: 'Event',
                eventInput: {
                  eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
                  // Deliberately generic: if the coordinates below weren't
                  // honored, forward-geocoding just "Hamburg" would resolve to
                  // Hamburg's city center, not this specific address.
                  eventLocationName: 'Hamburg',
                  eventVenue: 'Rathaus',
                  // A few metres off "Plan 6, 20095 Hamburg"'s own registered
                  // point (53.55144, 9.994072) — reverse-geocoding still
                  // matches that address, but its center differs from this
                  // input, so the assertions below can tell apart "the exact
                  // point picked" (post.lat/lng) from "the matched address's
                  // own point" (eventLocation.lat/lng).
                  lat: 53.5514,
                  lng: 9.994,
                },
              },
            }),
          ).resolves.toMatchObject({
            data: {
              UpdatePost: {
                postType: ['Event'],
                eventLocationName: 'Hamburg',
                eventVenue: 'Rathaus',
                // The exact point picked — not the matched address's own
                // registered point (asserted separately below).
                lat: 53.5514,
                lng: 9.994,
                eventLocation: {
                  lat: 53.55144,
                  lng: 9.994072,
                },
              },
            },
            errors: undefined,
          })
        })
      })
    })

    // #11468: an event saved without a place sent leaves its place alone and needs no Mapbox, so it
    // saves while Mapbox cannot be reached; a changed place still cannot be checked, and says why.
    describe('while Mapbox cannot be reached', () => {
      const names = Object.fromEntries(
        ['en', 'de', 'fr', 'nl', 'it', 'es', 'pt', 'pl', 'ru', 'sq'].map((lang) => [
          `text_${lang}`,
          'Plan 6',
        ]),
      )
      const rathaus = {
        id: 'address.rathaus-stub',
        place_type: ['address'],
        place_name: 'Plan 6, 20095 Hamburg',
        center: [9.994072, 53.55144],
        ...names,
      }
      const eventInput = (overrides = {}) => {
        const now = new Date()
        return {
          eventStart: new Date(now.getFullYear(), now.getMonth() + 1).toISOString(),
          eventVenue: 'Rathaus',
          eventLocationName: 'Hamburg',
          lat: 53.5514,
          lng: 9.994,
          ...overrides,
        }
      }
      let fetchSpy

      beforeEach(async () => {
        fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
          json: async () => Promise.resolve({ features: [rathaus] }),
        } as unknown as Response)
        const { errors } = await mutate({
          mutation: UpdatePost,
          variables: { ...variables, postType: 'Event', eventInput: eventInput() },
        })
        // The place the tests below save again: it has to be there first.
        if (errors) {
          throw new Error(`setup: ${errors[0].message}`)
        }
        fetchSpy.mockReset()
        fetchSpy.mockRejectedValue(new TypeError('fetch failed'))
      })

      afterEach(() => {
        fetchSpy.mockRestore()
      })

      it('saves an event sent without a place, leaving place and pin, without asking Mapbox', async () => {
        await expect(
          mutate({
            mutation: UpdatePost,
            variables: {
              ...variables,
              title: 'Still in Hamburg',
              postType: 'Event',
              eventInput: eventInput({
                eventLocationName: undefined,
                lat: undefined,
                lng: undefined,
              }),
            },
          }),
        ).resolves.toMatchObject({
          data: {
            UpdatePost: {
              title: 'Still in Hamburg',
              eventLocationName: 'Hamburg',
              lat: 53.5514,
              lng: 9.994,
              eventLocation: { lat: 53.55144, lng: 9.994072 },
            },
          },
          errors: undefined,
        })
        expect(fetchSpy).not.toHaveBeenCalled()
      })

      it('removes place and pin when the place is sent as null, without asking Mapbox', async () => {
        await expect(
          mutate({
            mutation: UpdatePost,
            variables: {
              ...variables,
              postType: 'Event',
              eventInput: eventInput({ eventLocationName: null, lat: undefined, lng: undefined }),
            },
          }),
        ).resolves.toMatchObject({
          data: {
            UpdatePost: {
              eventLocationName: null,
              lat: null,
              lng: null,
              eventLocation: null,
            },
          },
          errors: undefined,
        })
        expect(fetchSpy).not.toHaveBeenCalled()
      })

      it('refuses a moved pin with LOCATION_SERVICE_UNREACHABLE', async () => {
        const { errors } = await mutate({
          mutation: UpdatePost,
          variables: {
            ...variables,
            postType: 'Event',
            eventInput: eventInput({ lat: 53.5515 }),
          },
        })

        expect(errors?.[0].extensions?.errorCode).toBe('LOCATION_SERVICE_UNREACHABLE')
      })

      // The place is checked before anything is written. A post saved first kept the new pin
      // although its place was never checked — and the next save took that pin for checked.
      it('leaves the post as it was when the moved pin cannot be checked', async () => {
        const moved = {
          ...variables,
          title: 'Moved',
          postType: 'Event',
          eventInput: eventInput({ lat: 53.5515 }),
        }
        await mutate({ mutation: UpdatePost, variables: moved })

        const [post] = (
          await database.neode.cypher(
            'MATCH (post:Post {id: $id}) RETURN post.title AS title, post.lat AS lat',
            { id: variables.id },
          )
        ).records

        expect(post.get('title')).not.toBe('Moved')
        expect(post.get('lat')).toBe(53.5514)

        const { errors } = await mutate({ mutation: UpdatePost, variables: moved })

        expect(errors?.[0].extensions?.errorCode).toBe('LOCATION_SERVICE_UNREACHABLE')
      })

      // The same for a new event: none is published without its place for a second try to
      // duplicate.
      it('creates no event whose place cannot be checked', async () => {
        const { errors } = await mutate({
          mutation: CreatePost,
          variables: {
            id: 'unplaced-event',
            title: 'Unplaced',
            content: 'Somewhere in Hamburg',
            categoryIds,
            postType: 'Event',
            eventInput: eventInput(),
          },
        })

        expect(errors?.[0].extensions?.errorCode).toBe('LOCATION_SERVICE_UNREACHABLE')

        const { records } = await database.neode.cypher(
          "MATCH (post:Post {id: 'unplaced-event'}) RETURN post",
          {},
        )

        expect(records).toHaveLength(0)
      })
    })

    // As for groups: a minimum and a maximum while categories are active, and no minimum on a
    // network whose category DB is empty — there is nothing to choose there.
    describe('number of categories', () => {
      it('throws "Too few categories." for an empty list', async () => {
        const { errors } = await mutate({
          mutation: UpdatePost,
          variables: { ...variables, categoryIds: [] },
        })

        expect(errors?.[0]).toHaveProperty('message', 'Too few categories (at least 1).')
      })

      it('throws "Too many categories." for four', async () => {
        const { errors } = await mutate({
          mutation: UpdatePost,
          variables: { ...variables, categoryIds: ['cat9', 'cat4', 'cat15', 'cat27'] },
        })

        expect(errors?.[0]).toHaveProperty('message', 'Too many categories (at most 3).')
      })

      // The old categories were removed first, then nothing matched to replace them.
      it('throws "At least one of the categories does not exist." and keeps the categories it has', async () => {
        const { errors } = await mutate({
          mutation: UpdatePost,
          variables: { ...variables, categoryIds: ['no-such-category'] },
        })

        expect(errors?.[0]).toHaveProperty(
          'message',
          'At least one of the categories does not exist.',
        )
        await expect(mutate({ mutation: UpdatePost, variables })).resolves.toMatchObject({
          data: {
            UpdatePost: {
              categories: expect.arrayContaining([{ id: 'cat9' }, { id: 'cat4' }, { id: 'cat15' }]),
            },
          },
        })
      })

      describe('but no categories exist in the database (empty category DB)', () => {
        beforeEach(async () => {
          const session = database.driver.session()
          try {
            await session.run('MATCH (category:Category) DETACH DELETE category')
          } finally {
            await session.close()
          }
        })

        it('updates the post with an empty list', async () => {
          await expect(
            mutate({ mutation: UpdatePost, variables: { ...variables, categoryIds: [] } }),
          ).resolves.toMatchObject({
            data: { UpdatePost: { id: newlyCreatedPost.id, title: 'New title' } },
            errors: undefined,
          })
        })
      })
    })
  })
})

describe('push posts', () => {
  let author

  beforeEach(async () => {
    author = await Factory.build('user', { slug: 'the-author' })
    await Factory.build(
      'post',
      {
        id: 'pFirst',
      },
      {
        author,
        categoryIds,
      },
    )
    await Factory.build(
      'post',
      {
        id: 'pSecond',
      },
      {
        author,
        categoryIds,
      },
    )
    await Factory.build(
      'post',
      {
        id: 'pThird',
      },
      {
        author,
        categoryIds,
      },
    )
  })

  describe('unauthenticated', () => {
    it('throws authorization error', async () => {
      authenticatedUser = null

      await expect(
        mutate({ mutation: pushPost, variables: { id: 'pSecond' } }),
      ).resolves.toMatchObject({
        errors: [{ message: 'Not Authorized!' }],
        data: null,
      })
    })
  })

  describe('ordinary users', () => {
    it('throws authorization error', async () => {
      await expect(
        mutate({ mutation: pushPost, variables: { id: 'pSecond' } }),
      ).resolves.toMatchObject({
        errors: [{ message: 'Not Authorized!' }],
        data: null,
      })
    })
  })

  describe('moderators', () => {
    let moderator

    beforeEach(async () => {
      moderator = await assignRoleEdge(user, 'moderator')
      authenticatedUser = await moderator.toJson()
    })

    it('throws authorization error', async () => {
      await expect(
        mutate({ mutation: pushPost, variables: { id: 'pSecond' } }),
      ).resolves.toMatchObject({
        errors: [{ message: 'Not Authorized!' }],
        data: null,
      })
    })
  })

  describe('admins', () => {
    let admin

    beforeEach(async () => {
      admin = await Factory.build('user', {
        id: 'admin',
        role: 'admin',
      })
      authenticatedUser = await admin.toJson()
    })

    it('pushes the post to the front of the feed', async () => {
      await expect(
        query({ query: Post, variables: { orderBy: ['sortDate_desc'] } }),
      ).resolves.toMatchObject({
        errors: undefined,
        data: {
          Post: [
            {
              id: 'pThird',
            },
            {
              id: 'pSecond',
            },
            {
              id: 'pFirst',
            },
          ],
        },
      })
      await expect(
        mutate({ mutation: pushPost, variables: { id: 'pSecond' } }),
      ).resolves.toMatchObject({
        errors: undefined,
        data: {
          pushPost: {
            id: 'pSecond',
          },
        },
      })
      await expect(
        query({ query: Post, variables: { orderBy: ['sortDate_desc'] } }),
      ).resolves.toMatchObject({
        errors: undefined,
        data: {
          Post: [
            {
              id: 'pSecond',
            },
            {
              id: 'pThird',
            },
            {
              id: 'pFirst',
            },
          ],
        },
      })
    })

    it('reports a post id that matches nothing', async () => {
      // The write MATCHes the post, so a stale id (a post deleted while the moderation list
      // was open) simply updates nothing. Without the row check the mutation would answer
      // with `undefined` for a field the schema declares as a Post — a null the client reads
      // as "pushed, nothing to show".
      const { errors } = await mutate({ mutation: pushPost, variables: { id: 'no-such-post' } })

      expect(errors?.[0]).toHaveProperty('message', 'Could not find post.')
    })
  })
})

describe('unpush posts', () => {
  let author
  let admin

  beforeEach(async () => {
    author = await Factory.build('user', { slug: 'the-author' })
    await Factory.build(
      'post',
      {
        id: 'pFirst',
      },
      {
        author,
        categoryIds,
      },
    )
    await Factory.build(
      'post',
      {
        id: 'pSecond',
      },
      {
        author,
        categoryIds,
      },
    )
    await Factory.build(
      'post',
      {
        id: 'pThird',
      },
      {
        author,
        categoryIds,
      },
    )
    admin = await Factory.build('user', {
      id: 'admin',
      role: 'admin',
    })
    authenticatedUser = await admin.toJson()
    await mutate({ mutation: pushPost, variables: { id: 'pSecond' } })
    authenticatedUser = null
  })

  describe('unauthenticated', () => {
    it('throws authorization error', async () => {
      authenticatedUser = null

      await expect(
        mutate({ mutation: unpushPost, variables: { id: 'pSecond' } }),
      ).resolves.toMatchObject({
        errors: [{ message: 'Not Authorized!' }],
        data: null,
      })
    })
  })

  describe('ordinary users', () => {
    it('throws authorization error', async () => {
      authenticatedUser = await user.toJson()

      await expect(
        mutate({ mutation: unpushPost, variables: { id: 'pSecond' } }),
      ).resolves.toMatchObject({
        errors: [{ message: 'Not Authorized!' }],
        data: null,
      })
    })
  })

  describe('moderators', () => {
    let moderator

    beforeEach(async () => {
      moderator = await assignRoleEdge(user, 'moderator')
      authenticatedUser = await moderator.toJson()
    })

    it('throws authorization error', async () => {
      await expect(
        mutate({ mutation: unpushPost, variables: { id: 'pSecond' } }),
      ).resolves.toMatchObject({
        errors: [{ message: 'Not Authorized!' }],
        data: null,
      })
    })
  })

  describe('admins', () => {
    it('cancels the push of the post and puts it in the original order', async () => {
      authenticatedUser = await admin.toJson()

      await expect(
        query({ query: Post, variables: { orderBy: ['sortDate_desc'] } }),
      ).resolves.toMatchObject({
        errors: undefined,
        data: {
          Post: [
            {
              id: 'pSecond',
            },
            {
              id: 'pThird',
            },
            {
              id: 'pFirst',
            },
          ],
        },
      })
      await expect(
        mutate({ mutation: unpushPost, variables: { id: 'pSecond' } }),
      ).resolves.toMatchObject({
        errors: undefined,
        data: {
          unpushPost: {
            id: 'pSecond',
          },
        },
      })
      await expect(
        query({ query: Post, variables: { orderBy: ['sortDate_desc'] } }),
      ).resolves.toMatchObject({
        errors: undefined,
        data: {
          Post: [
            {
              id: 'pThird',
            },
            {
              id: 'pSecond',
            },
            {
              id: 'pFirst',
            },
          ],
        },
      })
    })

    it('reports a post id that matches nothing', async () => {
      authenticatedUser = await admin.toJson()

      const { errors } = await mutate({ mutation: unpushPost, variables: { id: 'no-such-post' } })

      expect(errors?.[0]).toHaveProperty('message', 'Could not find post.')
    })
  })
})

describe('pin posts', () => {
  let author

  beforeEach(async () => {
    author = await Factory.build('user', { slug: 'the-author' })
    await Factory.build(
      'post',
      {
        id: 'p9876',
        title: 'Old title',
        content: 'Old content',
      },
      {
        author,
        categoryIds,
      },
    )
    variables = {
      id: 'p9876',
    }
  })

  describe('unauthenticated', () => {
    it('throws authorization error', async () => {
      authenticatedUser = null

      await expect(mutate({ mutation: pinPost, variables })).resolves.toMatchObject({
        errors: [{ message: 'Not Authorized!' }],
        data: { pinPost: null },
      })
    })
  })

  describe('ordinary users', () => {
    it('throws authorization error', async () => {
      await expect(mutate({ mutation: pinPost, variables })).resolves.toMatchObject({
        errors: [{ message: 'Not Authorized!' }],
        data: { pinPost: null },
      })
    })
  })

  describe('moderators', () => {
    let moderator

    beforeEach(async () => {
      moderator = await assignRoleEdge(user, 'moderator')
      authenticatedUser = await moderator.toJson()
    })

    it('throws authorization error', async () => {
      await expect(mutate({ mutation: pinPost, variables })).resolves.toMatchObject({
        errors: [{ message: 'Not Authorized!' }],
        data: { pinPost: null },
      })
    })
  })

  describe('admins', () => {
    let admin

    beforeEach(async () => {
      admin = await user.update({
        name: 'Admin',
        updatedAt: new Date().toISOString(),
      })
      admin = await assignRoleEdge(admin, 'admin')
      authenticatedUser = await admin.toJson()
    })

    describe('maxPinnedPosts is 0', () => {
      beforeEach(async () => {
        policy = { ...defaultPolicy, maxPinnedPosts: 0 }

        await Factory.build(
          'post',
          {
            id: 'created-and-pinned-by-same-admin',
          },
          {
            author: admin,
          },
        )
        variables = { ...variables, id: 'created-and-pinned-by-same-admin' }
      })

      it('throws with error that pinning posts is not allowed', async () => {
        await expect(mutate({ mutation: pinPost, variables })).resolves.toMatchObject({
          data: { pinPost: null },
          errors: [{ message: 'Pinned posts are not allowed.' }],
        })
      })
    })

    describe('maxPinnedPosts is 1', () => {
      beforeEach(() => {
        policy = { ...defaultPolicy, maxPinnedPosts: 1 }
      })

      describe('are allowed to pin posts', () => {
        beforeEach(async () => {
          await Factory.build(
            'post',
            {
              id: 'created-and-pinned-by-same-admin',
            },
            {
              author: admin,
            },
          )
          variables = { ...variables, id: 'created-and-pinned-by-same-admin' }
        })

        it('responds with the updated Post', async () => {
          const expected = {
            data: {
              pinPost: {
                id: 'created-and-pinned-by-same-admin',
                author: {
                  name: 'Admin',
                },
                pinnedBy: {
                  id: 'current-user',
                  name: 'Admin',
                  roleName: 'admin',
                },
              },
            },
            errors: undefined,
          }

          await expect(mutate({ mutation: pinPost, variables })).resolves.toMatchObject(expected)
        })

        it('sets createdAt date for PINNED', async () => {
          const expected = {
            data: {
              pinPost: {
                id: 'created-and-pinned-by-same-admin',
                pinnedAt: expect.any(String),
              },
            },
            errors: undefined,
          }

          await expect(mutate({ mutation: pinPost, variables })).resolves.toMatchObject(expected)
        })

        it('sets redundant `pinned` property for performant ordering', async () => {
          variables = { ...variables, id: 'created-and-pinned-by-same-admin' }
          const expected = {
            data: { pinPost: { pinned: true } },
            errors: undefined,
          }

          await expect(mutate({ mutation: pinPost, variables })).resolves.toMatchObject(expected)
        })
      })

      describe('post created by another admin', () => {
        let otherAdmin

        beforeEach(async () => {
          otherAdmin = await Factory.build('user', {
            role: 'admin',
            name: 'otherAdmin',
          })
          authenticatedUser = await otherAdmin.toJson()
          await Factory.build(
            'post',
            {
              id: 'created-by-one-admin-pinned-by-different-one',
            },
            {
              author: otherAdmin,
            },
          )
        })

        it('responds with the updated Post', async () => {
          authenticatedUser = await admin.toJson()
          variables = { ...variables, id: 'created-by-one-admin-pinned-by-different-one' }
          const expected = {
            data: {
              pinPost: {
                id: 'created-by-one-admin-pinned-by-different-one',
                author: {
                  name: 'otherAdmin',
                },
                pinnedBy: {
                  id: 'current-user',
                  name: 'Admin',
                  roleName: 'admin',
                },
              },
            },
            errors: undefined,
          }

          await expect(mutate({ mutation: pinPost, variables })).resolves.toMatchObject(expected)
        })
      })

      describe('post created by another user', () => {
        it('responds with the updated Post', async () => {
          const expected = {
            data: {
              pinPost: {
                id: 'p9876',
                author: {
                  slug: 'the-author',
                },
                pinnedBy: {
                  id: 'current-user',
                  name: 'Admin',
                  roleName: 'admin',
                },
              },
            },
            errors: undefined,
          }

          await expect(mutate({ mutation: pinPost, variables })).resolves.toMatchObject(expected)
        })
      })

      describe('pinned post already exists', () => {
        let pinnedPost

        beforeEach(async () => {
          await Factory.build(
            'post',
            {
              id: 'only-pinned-post',
            },
            {
              author: admin,
            },
          )
          await mutate({ mutation: pinPost, variables })
        })

        it('removes previous `pinned` attribute', async () => {
          const cypher = 'MATCH (post:Post) WHERE post.pinned IS NOT NULL RETURN post'
          pinnedPost = await database.neode.cypher(cypher, {})

          expect(pinnedPost.records).toHaveLength(1)

          variables = { ...variables, id: 'only-pinned-post' }
          await mutate({ mutation: pinPost, variables })
          pinnedPost = await database.neode.cypher(cypher, {})

          expect(pinnedPost.records).toHaveLength(1)
        })

        it('removes previous PINNED relationship', async () => {
          variables = { ...variables, id: 'only-pinned-post' }
          await mutate({ mutation: pinPost, variables })
          pinnedPost = await database.neode.cypher(
            `MATCH (:User)-[pinned:PINNED]->(post:Post) RETURN post, pinned`,
            {},
          )

          expect(pinnedPost.records).toHaveLength(1)
        })
      })

      describe('post in public group', () => {
        beforeEach(async () => {
          await mutate({
            mutation: CreateGroup,
            variables: {
              name: 'Public Group',
              id: 'public-group',
              about: 'This is a public group',
              template: 'public',
              actionRadius: 'regional',
              description:
                'This is a public group to test if the posts of this group can be pinned.',
              categoryIds,
            },
          })
          await mutate({
            mutation: CreatePost,
            variables: {
              id: 'public-group-post',
              title: 'Public group post',
              content: 'This is a post in a public group',
              groupId: 'public-group',
              categoryIds,
            },
          })
          variables = { ...variables, id: 'public-group-post' }
        })

        it('can be pinned', async () => {
          await expect(mutate({ mutation: pinPost, variables })).resolves.toMatchObject({
            data: {
              pinPost: {
                id: 'public-group-post',
                author: {
                  slug: 'testuser',
                },
                pinnedBy: {
                  id: 'current-user',
                  name: 'Admin',
                  roleName: 'admin',
                },
              },
            },
            errors: undefined,
          })
        })
      })

      describe('post in closed group', () => {
        beforeEach(async () => {
          await mutate({
            mutation: CreateGroup,
            variables: {
              name: 'Closed Group',
              id: 'closed-group',
              about: 'This is a closed group',
              template: 'closed',
              actionRadius: 'regional',
              description:
                'This is a closed group to test if the posts of this group can be pinned.',
              categoryIds,
            },
          })
          await mutate({
            mutation: CreatePost,
            variables: {
              id: 'closed-group-post',
              title: 'Closed group post',
              content: 'This is a post in a closed group',
              groupId: 'closed-group',
              categoryIds,
            },
          })
          variables = { ...variables, id: 'closed-group-post' }
        })

        it('can not be pinned', async () => {
          await expect(mutate({ mutation: pinPost, variables })).resolves.toMatchObject({
            data: {
              pinPost: null,
            },
            errors: undefined,
          })
        })
      })

      describe('post in hidden group', () => {
        beforeEach(async () => {
          await mutate({
            mutation: CreateGroup,
            variables: {
              name: 'Hidden Group',
              id: 'hidden-group',
              about: 'This is a hidden group',
              template: 'hidden',
              actionRadius: 'regional',
              description:
                'This is a hidden group to test if the posts of this group can be pinned.',
              categoryIds,
            },
          })
          await mutate({
            mutation: CreatePost,
            variables: {
              id: 'hidden-group-post',
              title: 'Hidden group post',
              content: 'This is a post in a hidden group',
              groupId: 'hidden-group',
              categoryIds,
            },
          })
          variables = { ...variables, id: 'hidden-group-post' }
        })

        it('can not be pinned', async () => {
          await expect(mutate({ mutation: pinPost, variables })).resolves.toMatchObject({
            data: {
              pinPost: null,
            },
            errors: undefined,
          })
        })
      })

      describe('PostOrdering', () => {
        beforeEach(async () => {
          await Factory.build('post', {
            id: 'im-a-pinned-post',
            createdAt: '2019-11-22T17:26:29.070Z',
            pinned: true,
          })
          await Factory.build('post', {
            id: 'i-was-created-before-pinned-post',
            // fairly old, so this should be 3rd
            createdAt: '2019-10-22T17:26:29.070Z',
          })
        })

        describe('order by `pinned_asc` and `createdAt_desc`', () => {
          beforeEach(() => {
            // this is the ordering in the frontend
            variables = { orderBy: ['pinned_asc', 'createdAt_desc'] }
          })

          it('pinned post appear first even when created before other posts', async () => {
            await expect(query({ query: Post, variables })).resolves.toMatchObject({
              data: {
                Post: [
                  {
                    id: 'im-a-pinned-post',
                    pinned: true,
                    createdAt: '2019-11-22T17:26:29.070Z',
                    pinnedAt: expect.any(String),
                  },
                  {
                    id: 'p9876',
                    pinned: null,
                    createdAt: expect.any(String),
                    pinnedAt: null,
                  },
                  {
                    id: 'i-was-created-before-pinned-post',
                    pinned: null,
                    createdAt: '2019-10-22T17:26:29.070Z',
                    pinnedAt: null,
                  },
                ],
              },
              errors: undefined,
            })
          })
        })
      })
    })

    describe('maxPinnedPosts = 3', () => {
      beforeEach(async () => {
        policy = { ...defaultPolicy, maxPinnedPosts: 3 }

        await Factory.build(
          'post',
          {
            id: 'first-post',
            createdAt: '2019-10-22T17:26:29.070Z',
          },
          {
            author: admin,
          },
        )
        await Factory.build(
          'post',
          {
            id: 'second-post',
            createdAt: '2018-10-22T17:26:29.070Z',
          },
          {
            author: admin,
          },
        )
        await Factory.build(
          'post',
          {
            id: 'third-post',
            createdAt: '2017-10-22T17:26:29.070Z',
          },
          {
            author: admin,
          },
        )
        await Factory.build(
          'post',
          {
            id: 'another-post',
          },
          {
            author: admin,
          },
        )
      })

      describe('first post', () => {
        let result

        beforeEach(async () => {
          variables = { ...variables, id: 'first-post' }
          result = await mutate({ mutation: pinPost, variables })
        })

        it('pins the first post', () => {
          expect(result).toMatchObject({
            data: {
              pinPost: {
                id: 'first-post',
                pinned: true,
                pinnedAt: expect.any(String),
                pinnedBy: {
                  id: 'current-user',
                },
              },
            },
          })
        })

        it('returns the correct counts', async () => {
          await expect(
            query({
              query: postsPinnedCountsQuery,
            }),
          ).resolves.toMatchObject({
            data: {
              PostsPinnedCounts: {
                currentlyPinnedPosts: 1,
              },
            },
          })
        })

        describe('second post', () => {
          beforeEach(async () => {
            variables = { ...variables, id: 'second-post' }
            result = await mutate({ mutation: pinPost, variables })
          })

          it('pins the second post', () => {
            expect(result).toMatchObject({
              data: {
                pinPost: {
                  id: 'second-post',
                  pinned: true,
                  pinnedAt: expect.any(String),
                  pinnedBy: {
                    id: 'current-user',
                  },
                },
              },
            })
          })

          it('returns the correct counts', async () => {
            await expect(
              query({
                query: postsPinnedCountsQuery,
              }),
            ).resolves.toMatchObject({
              data: {
                PostsPinnedCounts: {
                  currentlyPinnedPosts: 2,
                },
              },
            })
          })

          describe('third post', () => {
            beforeEach(async () => {
              variables = { ...variables, id: 'third-post' }
              result = await mutate({ mutation: pinPost, variables })
            })

            it('pins the second post', () => {
              expect(result).toMatchObject({
                data: {
                  pinPost: {
                    id: 'third-post',
                    pinned: true,
                    pinnedAt: expect.any(String),
                    pinnedBy: {
                      id: 'current-user',
                    },
                  },
                },
              })
            })

            it('returns the correct counts', async () => {
              await expect(
                query({
                  query: postsPinnedCountsQuery,
                }),
              ).resolves.toMatchObject({
                data: {
                  PostsPinnedCounts: {
                    currentlyPinnedPosts: 3,
                  },
                },
              })
            })

            describe('another post', () => {
              beforeEach(async () => {
                variables = { ...variables, id: 'another-post' }
                result = await mutate({ mutation: pinPost, variables })
              })

              it('throws with max pinned posts is reached', () => {
                expect(result).toMatchObject({
                  data: { pinPost: null },
                  errors: [
                    { message: 'Maximum number of pinned posts reached. Unpin a post first.' },
                  ],
                })
              })
            })

            describe('post ordering', () => {
              beforeEach(() => {
                // this is the ordering in the frontend
                variables = { orderBy: ['pinned_asc', 'createdAt_desc'] }
              })

              it('places the pinned posts first, though they are much older', async () => {
                await expect(query({ query: Post, variables })).resolves.toMatchObject({
                  data: {
                    Post: [
                      {
                        id: 'first-post',
                        pinned: true,
                        pinnedAt: expect.any(String),
                        createdAt: '2019-10-22T17:26:29.070Z',
                      },
                      {
                        id: 'second-post',
                        pinned: true,
                        pinnedAt: expect.any(String),
                        createdAt: '2018-10-22T17:26:29.070Z',
                      },
                      {
                        id: 'third-post',
                        pinned: true,
                        pinnedAt: expect.any(String),
                        createdAt: '2017-10-22T17:26:29.070Z',
                      },
                      {
                        id: 'another-post',
                        pinned: null,
                        pinnedAt: null,
                        createdAt: expect.any(String),
                      },
                      {
                        id: 'p9876',
                        pinned: null,
                        pinnedAt: null,
                        createdAt: expect.any(String),
                      },
                    ],
                  },
                  errors: undefined,
                })
              })
            })
          })
        })
      })
    })
  })
})

describe('unpin posts', () => {
  let pinnedPost

  beforeEach(async () => {
    pinnedPost = await Factory.build('post', { id: 'post-to-be-unpinned' })
    variables = {
      id: 'post-to-be-unpinned',
    }
  })

  describe('unauthenticated', () => {
    it('throws authorization error', async () => {
      authenticatedUser = null

      await expect(mutate({ mutation: unpinPost, variables })).resolves.toMatchObject({
        errors: [{ message: 'Not Authorized!' }],
        data: { unpinPost: null },
      })
    })
  })

  describe('users cannot unpin posts', () => {
    it('throws authorization error', async () => {
      await expect(mutate({ mutation: unpinPost, variables })).resolves.toMatchObject({
        errors: [{ message: 'Not Authorized!' }],
        data: { unpinPost: null },
      })
    })
  })

  describe('moderators cannot unpin posts', () => {
    let moderator

    beforeEach(async () => {
      moderator = await assignRoleEdge(user, 'moderator')
      authenticatedUser = await moderator.toJson()
    })

    it('throws authorization error', async () => {
      await expect(mutate({ mutation: unpinPost, variables })).resolves.toMatchObject({
        errors: [{ message: 'Not Authorized!' }],
        data: { unpinPost: null },
      })
    })
  })

  describe('admin can unpin posts', () => {
    let admin

    beforeEach(async () => {
      admin = await user.update({
        name: 'Admin',
        updatedAt: new Date().toISOString(),
      })
      admin = await assignRoleEdge(admin, 'admin')
      authenticatedUser = await admin.toJson()
      await admin.relateTo(pinnedPost, 'pinned', { createdAt: new Date().toISOString() })
    })

    it('responds with the unpinned Post', async () => {
      authenticatedUser = await admin.toJson()
      const expected = {
        data: {
          unpinPost: {
            id: 'post-to-be-unpinned',
            pinnedBy: null,
            pinnedAt: null,
          },
        },
        errors: undefined,
      }

      await expect(mutate({ mutation: unpinPost, variables })).resolves.toMatchObject(expected)
    })

    it('unsets `pinned` property', async () => {
      const expected = {
        data: {
          unpinPost: {
            id: 'post-to-be-unpinned',
            pinned: null,
          },
        },
        errors: undefined,
      }

      await expect(mutate({ mutation: unpinPost, variables })).resolves.toMatchObject(expected)
    })
  })
})

describe('DeletePost', () => {
  let author

  beforeEach(async () => {
    author = await Factory.build('user')
    await Factory.build(
      'post',
      {
        id: 'p4711',
        title: 'I will be deleted',
        content: 'To be deleted',
      },
      {
        image: Factory.build('image', {
          url: 'http://localhost/path/to/some/image',
        }),
        author,
        categoryIds,
      },
    )
    variables = { ...variables, id: 'p4711' }
  })

  describe('unauthenticated', () => {
    it('throws authorization error', async () => {
      const { errors } = await mutate({ mutation: DeletePost, variables })

      expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
    })
  })

  describe('authenticated but not the author', () => {
    beforeEach(async () => {
      authenticatedUser = await user.toJson()
    })

    it('throws authorization error', async () => {
      const { errors } = await mutate({ mutation: DeletePost, variables })

      expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
    })
  })

  describe('authenticated as author', () => {
    beforeEach(async () => {
      authenticatedUser = await author.toJson()
    })

    it('marks the post as deleted and blacks out attributes', async () => {
      const expected = {
        data: {
          DeletePost: {
            id: 'p4711',
            deleted: true,
            content: 'UNAVAILABLE',
            image: null,
            comments: [],
          },
        },
      }

      await expect(mutate({ mutation: DeletePost, variables })).resolves.toMatchObject(expected)
    })

    describe('if there are comments on the post', () => {
      beforeEach(async () => {
        await Factory.build(
          'comment',
          {
            content: 'to be deleted comment content',
          },
          {
            postId: 'p4711',
          },
        )
      })

      it('marks the comments as deleted', async () => {
        const expected = {
          data: {
            DeletePost: {
              id: 'p4711',
              deleted: true,
              content: 'UNAVAILABLE',
              image: null,
              comments: [
                {
                  deleted: true,
                  // Should we black out the comment content in the database, too?
                  content: 'UNAVAILABLE',
                },
              ],
            },
          },
        }

        await expect(mutate({ mutation: DeletePost, variables })).resolves.toMatchObject(expected)
      })
    })

    describe('if the post has hashtags', () => {
      beforeEach(async () => {
        await Factory.build('tag', { id: 'Democracy' })
        await Factory.build('tag', { id: 'Liberty' })
        await Factory.build('post', { id: 'p4712' }, { categoryIds, tagIds: ['Liberty'] })
        const session = database.driver.session()
        try {
          await session.writeTransaction((txc) =>
            txc.run(`
              MATCH (post:Post {id: 'p4711'}), (tag:Tag)
              WHERE tag.id IN ['Democracy', 'Liberty']
              MERGE (post)-[:TAGGED]->(tag)
            `),
          )
        } finally {
          await session.close()
        }
      })

      it('takes the tags off the deleted post and keeps the tags of other posts', async () => {
        await mutate({ mutation: DeletePost, variables })

        const session = database.driver.session()
        try {
          const result = await session.readTransaction((txc) =>
            txc.run(`
              MATCH (tag:Tag)
              OPTIONAL MATCH (tag)<-[:TAGGED]-(post:Post)
              RETURN tag.id AS id, collect(post.id) AS posts ORDER BY id
            `),
          )

          expect(
            result.records.map((record) => [
              record.get('id') as string,
              record.get('posts') as string[],
            ]),
          ).toEqual([
            ['Democracy', []],
            ['Liberty', ['p4712']],
          ])
        } finally {
          await session.close()
        }
      })
    })
  })
})

describe('emotions', () => {
  let author, postToEmote

  beforeEach(async () => {
    author = await database.neode.create('User', { id: 'u257' })
    postToEmote = await Factory.build(
      'post',
      {
        id: 'p1376',
      },
      {
        author,
        categoryIds,
      },
    )

    variables = {
      ...variables,
      to: { id: 'p1376' },
      data: { emotion: 'happy' },
    }
  })

  describe('AddPostEmotions', () => {
    let postsEmotionsQueryVariables

    beforeEach(() => {
      postsEmotionsQueryVariables = { id: 'p1376' }
    })

    describe('unauthenticated', () => {
      beforeEach(() => {
        authenticatedUser = null
      })

      it('throws authorization error', async () => {
        const addPostEmotions = await mutate({
          mutation: AddPostEmotions,
          variables,
        })

        expect(addPostEmotions.errors?.[0]).toHaveProperty('message', 'Not Authorized!')
      })
    })

    describe('authenticated and not the author', () => {
      beforeEach(async () => {
        authenticatedUser = await user.toJson()
      })

      it('adds an emotion to the post', async () => {
        const expected = {
          data: {
            AddPostEmotions: {
              from: { id: 'current-user' },
              to: { id: 'p1376' },
              emotion: 'happy',
            },
          },
        }

        await expect(mutate({ mutation: AddPostEmotions, variables })).resolves.toEqual(
          expect.objectContaining(expected),
        )
      })

      it('limits the addition of the same emotion to 1', async () => {
        const expected = {
          data: {
            Post: [
              {
                emotionsCount: 1,
              },
            ],
          },
        }
        await mutate({ mutation: AddPostEmotions, variables })
        await mutate({ mutation: AddPostEmotions, variables })

        await expect(
          query({ query: Post, variables: postsEmotionsQueryVariables }),
        ).resolves.toMatchObject(expected)
      })

      it('allows a user to add more than one emotion', async () => {
        const expected = {
          data: {
            Post: [
              {
                emotions: expect.arrayContaining([
                  { emotion: 'happy', from: { id: 'current-user' } },
                  { emotion: 'surprised', from: { id: 'current-user' } },
                ]),
              },
            ],
          },
        }
        await mutate({ mutation: AddPostEmotions, variables })
        variables = { ...variables, data: { emotion: 'surprised' } }
        await mutate({ mutation: AddPostEmotions, variables })

        await expect(
          query({ query: Post, variables: postsEmotionsQueryVariables }),
        ).resolves.toMatchObject(expected)
      })
    })

    describe('authenticated as author', () => {
      beforeEach(async () => {
        authenticatedUser = await author.toJson()
      })

      it('adds an emotion to the post', async () => {
        const expected = {
          data: {
            AddPostEmotions: {
              from: { id: 'u257' },
              to: { id: 'p1376' },
              emotion: 'happy',
            },
          },
        }

        await expect(mutate({ mutation: AddPostEmotions, variables })).resolves.toEqual(
          expect.objectContaining(expected),
        )
      })
    })
  })

  describe('RemovePostEmotions', () => {
    let removePostEmotionsVariables, postsEmotionsQueryVariables

    beforeEach(async () => {
      await author.relateTo(postToEmote, 'emoted', { emotion: 'happy' })
      await user.relateTo(postToEmote, 'emoted', { emotion: 'cry' })

      postsEmotionsQueryVariables = { id: 'p1376' }
      removePostEmotionsVariables = {
        to: { id: 'p1376' },
        data: { emotion: 'cry' },
      }
    })

    describe('unauthenticated', () => {
      beforeEach(() => {
        authenticatedUser = null
      })

      it('throws authorization error', async () => {
        const removePostEmotions = await mutate({
          mutation: RemovePostEmotions,
          variables: removePostEmotionsVariables,
        })

        expect(removePostEmotions.errors?.[0]).toHaveProperty('message', 'Not Authorized!')
      })
    })

    describe('authenticated', () => {
      describe('but not the emoter', () => {
        beforeEach(async () => {
          authenticatedUser = await author.toJson()
        })

        it('returns null if the emotion could not be found', async () => {
          const removePostEmotions = await mutate({
            mutation: RemovePostEmotions,
            variables: removePostEmotionsVariables,
          })

          expect(removePostEmotions).toEqual(
            expect.objectContaining({ data: { RemovePostEmotions: null } }),
          )
        })
      })

      describe('as the emoter', () => {
        beforeEach(async () => {
          authenticatedUser = await user.toJson()
        })

        it('removes an emotion from a post', async () => {
          const expected = {
            data: {
              RemovePostEmotions: {
                to: { id: 'p1376' },
                from: { id: 'current-user' },
                emotion: 'cry',
              },
            },
          }

          await expect(
            mutate({
              mutation: RemovePostEmotions,
              variables: removePostEmotionsVariables,
            }),
          ).resolves.toEqual(expect.objectContaining(expected))
        })

        it('removes only the requested emotion, not all emotions', async () => {
          const expectedEmotions = [{ emotion: 'happy', from: { id: 'u257' } }]
          const expectedResponse = {
            data: { Post: [{ emotions: expect.arrayContaining(expectedEmotions) }] },
          }
          await mutate({
            mutation: RemovePostEmotions,
            variables: removePostEmotionsVariables,
          })

          await expect(
            query({ query: Post, variables: postsEmotionsQueryVariables }),
          ).resolves.toMatchObject(expectedResponse)
        })
      })
    })
  })

  describe('posts emotions count', () => {
    let PostsEmotionsCountByEmotionVariables
    let PostsEmotionsByCurrentUserVariables

    beforeEach(async () => {
      await user.relateTo(postToEmote, 'emoted', { emotion: 'cry' })

      PostsEmotionsCountByEmotionVariables = {
        postId: 'p1376',
        data: { emotion: 'cry' },
      }
      PostsEmotionsByCurrentUserVariables = { postId: 'p1376' }
    })

    describe('PostsEmotionsCountByEmotion', () => {
      it("returns a post's emotions count", async () => {
        const expectedResponse = { data: { PostsEmotionsCountByEmotion: 1 } }

        await expect(
          query({
            query: PostsEmotionsCountByEmotion,
            variables: PostsEmotionsCountByEmotionVariables,
          }),
        ).resolves.toEqual(expect.objectContaining(expectedResponse))
      })
    })

    describe('PostsEmotionsByCurrentUser', () => {
      describe('authenticated', () => {
        beforeEach(async () => {
          authenticatedUser = await user.toJson()
        })

        it("returns a currentUser's emotions on a post", async () => {
          const expectedResponse = { data: { PostsEmotionsByCurrentUser: ['cry'] } }

          await expect(
            query({
              query: PostsEmotionsByCurrentUser,
              variables: PostsEmotionsByCurrentUserVariables,
            }),
          ).resolves.toEqual(expect.objectContaining(expectedResponse))
        })
      })
    })
  })
})
