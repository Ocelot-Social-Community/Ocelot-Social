/* eslint-disable @typescript-eslint/no-unsafe-return */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/require-await */
/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-shadow */
/* eslint-disable @typescript-eslint/restrict-template-expressions */
import { beforeAll, afterAll, beforeEach, afterEach, describe, it, expect } from 'vitest'

import { categories } from '@constants/categories'
import { listenForPrincipalChanges, principalEpoch } from '@context/principalEpoch'
import pubsubContext from '@context/pubsub'
import Factory, { cleanDatabase } from '@db/factories'
import resetTrophyBadgesSelected from '@graphql/queries/badges/resetTrophyBadgesSelected.gql'
import setTrophyBadgeSelected from '@graphql/queries/badges/setTrophyBadgeSelected.gql'
import saveCategorySettings from '@graphql/queries/saveCategorySettings.gql'
import DeleteUser from '@graphql/queries/users/DeleteUser.gql'
import updateOnlineStatus from '@graphql/queries/users/updateOnlineStatus.gql'
import UpdateUser from '@graphql/queries/users/UpdateUser.gql'
import userQuery from '@graphql/queries/users/User.gql'
import UserEmailNotificationSettings from '@graphql/queries/users/UserEmailNotificationSettings.gql'
import UserFollowedBy from '@graphql/queries/users/UserFollowedBy.gql'
import UserFollowing from '@graphql/queries/users/UserFollowing.gql'
import { createApolloTestSetup } from '@root/test/helpers'
import { principalChangesDelivered } from '@root/test/principalChanges'

import type { ApolloTestSetup } from '@root/test/helpers'
import type { Context } from '@src/context'
// import CONFIG from '@src/config'

const categoryIds = ['cat9']
let user
let admin

let variables

const pubsub = pubsubContext()

let authenticatedUser: Context['user']
const context = () => ({ authenticatedUser, pubsub })
let mutate: ApolloTestSetup['mutate']
let query: ApolloTestSetup['query']
let database: ApolloTestSetup['database']
let server: ApolloTestSetup['server']

// Counts what DeleteUser publishes, as index.ts does in production: a deleted user's open
// subscriptions must read them again (and find nobody).
let principalListener: number

beforeAll(async () => {
  await cleanDatabase()
  principalListener = await listenForPrincipalChanges(pubsub)
  const apolloSetup = await createApolloTestSetup({ context })
  mutate = apolloSetup.mutate
  query = apolloSetup.query
  database = apolloSetup.database
  server = apolloSetup.server
})

afterAll(async () => {
  pubsub.unsubscribe(principalListener)
  await cleanDatabase()
  void server.stop()
  void database.driver.close()
  database.neode.close()
})

beforeEach(async () => {
  authenticatedUser = null
})

afterEach(async () => {
  await cleanDatabase()
})

describe('User', () => {
  describe('query by email address', () => {
    beforeEach(async () => {
      const user = await Factory.build('user', {
        id: 'user',
        role: 'user',
      })
      authenticatedUser = await user.toJson()
      variables = {
        email: 'any-email-address@example.org',
      }
      await Factory.build('user', { name: 'Johnny' }, { email: 'any-email-address@example.org' })
    })

    it('is forbidden', async () => {
      await expect(query({ query: userQuery, variables })).resolves.toMatchObject({
        errors: [{ message: 'Not Authorized!' }],
      })
    })

    describe('as admin', () => {
      beforeEach(async () => {
        const admin = await Factory.build(
          'user',
          {
            role: 'admin',
          },
          {
            email: 'admin@example.org',
            password: '1234',
          },
        )
        authenticatedUser = await admin.toJson()
      })

      it('is permitted', async () => {
        await expect(query({ query: userQuery, variables })).resolves.toMatchObject({
          data: { User: [{ name: 'Johnny' }] },
          errors: undefined,
        })
      })

      it('non-existing email address, issue #2294', async () => {
        // see: https://github.com/Human-Connection/Human-Connection/issues/2294
        await expect(
          query({
            query: userQuery,
            variables: {
              email: 'this-email-does-not-exist@example.org',
            },
          }),
        ).resolves.toMatchObject({
          data: { User: [] },
          errors: undefined,
        })
      })
    })
  })

  describe('admin user search (roleName / search)', () => {
    const searchQuery = `
      query AdminUserSearch(
        $roleName: String, $search: String, $first: Int, $offset: Int,
        $orderBy: [_UserOrdering], $filter: _UserFilter, $locationName: String
      ) {
        User(
          roleName: $roleName, search: $search, first: $first, offset: $offset,
          orderBy: $orderBy, filter: $filter, locationName: $locationName
        ) { id name }
      }`

    let normalUser

    beforeEach(async () => {
      await Factory.build(
        'user',
        { id: 'mod-anna', name: 'Anna', role: 'moderator' },
        { email: 'anna@example.org', password: '1234' },
      )
      await Factory.build(
        'user',
        { id: 'mod-bob', name: 'Bob', role: 'moderator' },
        { email: 'bob@example.org', password: '1234' },
      )
      normalUser = await Factory.build(
        'user',
        { id: 'plain-carol', name: 'Carol', role: 'user' },
        { email: 'carol@example.org', password: '1234' },
      )
      const admin = await Factory.build(
        'user',
        { id: 'admin', name: 'Admin', role: 'admin' },
        { email: 'admin@example.org', password: '1234' },
      )
      authenticatedUser = await admin.toJson()
    })

    it('requires a user-administration capability (a plain user is forbidden)', async () => {
      authenticatedUser = await normalUser.toJson()

      await expect(
        query({ query: searchQuery, variables: { roleName: 'moderator' } }),
      ).resolves.toMatchObject({
        errors: [{ message: 'You are not allowed to search the user administration.' }],
      })
    })

    it('is reachable by a moderation user-admin capability (default moderator holds badge.manage)', async () => {
      const moderator = await Factory.build(
        'user',
        { id: 'mod-search', name: 'ModSearch', role: 'moderator' },
        { email: 'modsearch@example.org', password: '1234' },
      )
      authenticatedUser = await moderator.toJson()
      const { data, errors } = await query({
        query: searchQuery,
        variables: { search: 'Anna' },
      })

      expect(errors).toBeUndefined()
      expect(data.User.map((u) => u.name)).toEqual(['Anna'])
    })

    it('filters users by their single role', async () => {
      const { data, errors } = await query({
        query: searchQuery,
        variables: { roleName: 'moderator' },
      })

      expect(errors).toBeUndefined()
      expect(data.User.map((u) => u.name).sort()).toEqual(['Anna', 'Bob'])
    })

    it('matches a free-text term against the email address (partial)', async () => {
      const { data, errors } = await query({
        query: searchQuery,
        variables: { search: 'bob@example' },
      })

      expect(errors).toBeUndefined()
      expect(data.User.map((u) => u.name)).toEqual(['Bob'])
    })

    it('matches a FULL email address via free-text search (substring, not exact-only)', async () => {
      const { data, errors } = await query({
        query: searchQuery,
        variables: { search: 'bob@example.org' },
      })

      expect(errors).toBeUndefined()
      expect(data.User.map((u) => u.name)).toEqual(['Bob'])
    })

    it('honours orderBy (ascending and descending)', async () => {
      const asc = await query({
        query: searchQuery,
        variables: { roleName: 'moderator', orderBy: ['name_asc'] },
      })

      expect(asc.data.User.map((u) => u.name)).toEqual(['Anna', 'Bob'])

      const desc = await query({
        query: searchQuery,
        variables: { roleName: 'moderator', orderBy: ['name_desc'] },
      })

      expect(desc.data.User.map((u) => u.name)).toEqual(['Bob', 'Anna'])
    })

    // `about_asc` IS part of _UserOrdering, so it has to work. The resolver used to keep its
    // own hand-written whitelist which happened to omit about, locale and locationName —
    // the schema offered them, the resolver rejected them, and this test cemented that.
    // The allowed set is now read from the enum itself (helpers/ordering.ts).
    it('honours an orderBy the schema advertises', async () => {
      const { errors } = await query({
        query: searchQuery,
        variables: { roleName: 'moderator', orderBy: ['about_asc'] },
      })

      expect(errors).toBeUndefined()
    })

    it('rejects an orderBy the schema does not define', async () => {
      const { errors } = await query({
        query: searchQuery,
        variables: { roleName: 'moderator', orderBy: ['nonsense_asc'] },
      })

      // Enum validation now catches this before the resolver runs, which is the better place.
      expect(errors?.[0].message).toContain('nonsense_asc')
    })

    it('rejects combining roleName/search with an incompatible filter (locationName)', async () => {
      const { errors } = await query({
        query: searchQuery,
        variables: { roleName: 'moderator', locationName: 'Hamburg' },
      })

      expect(errors?.[0].message).toContain('cannot be combined with')
    })

    it('rejects combining roleName/search with a structured filter', async () => {
      const { errors } = await query({
        query: searchQuery,
        variables: { search: 'ann', filter: { id_in: ['mod-anna'] } },
      })

      expect(errors?.[0].message).toContain('cannot be combined with')
    })

    it('rejects id and id_in together', async () => {
      // `id` is documented as a one-element `id_in`. This used to keep id_in and drop `id`
      // without a word — the same rule now applies here and in helpers/nodeQuery.ts.
      const { errors } = await query({
        query: searchQuery,
        variables: { filter: { id: 'mod-anna', id_in: ['mod-bob'] } },
      })

      expect(errors?.[0].message).toContain('use either `id` or `id_in`, not both')
    })

    it.each([
      ['id', { id: 'mod-anna' }],
      ['id_in', { id_in: ['mod-anna'] }],
    ])('still accepts %s on its own', async (_name, filter) => {
      const { data, errors } = await query({ query: searchQuery, variables: { filter } })

      expect(errors).toBeUndefined()
      expect(data?.User).toEqual([expect.objectContaining({ id: 'mod-anna' })])
    })
  })
})

describe('UpdateUser', () => {
  beforeEach(async () => {
    variables = {
      id: 'u47',
      name: 'John Doughnut',
    }

    user = await Factory.build(
      'user',
      {
        id: 'u47',
        name: 'John Doe',
        termsAndConditionsAgreedVersion: null,
        termsAndConditionsAgreedAt: null,
        allowEmbedIframes: false,
      },
      {
        email: 'user@example.org',
      },
    )
  })

  describe('as another user', () => {
    beforeEach(async () => {
      const someoneElse = await Factory.build(
        'user',
        {
          name: 'James Doe',
        },
        {
          email: 'someone-else@example.org',
        },
      )

      authenticatedUser = await someoneElse.toJson()
    })

    it('is not allowed to change other user accounts', async () => {
      await expect(mutate({ mutation: UpdateUser, variables })).resolves.toMatchObject({
        data: { UpdateUser: null },
        errors: [{ message: 'Not Authorized!' }],
      })
    })
  })

  describe('as the same user', () => {
    beforeEach(async () => {
      authenticatedUser = await user.toJson()
    })

    it('updates the name', async () => {
      const expected = {
        data: {
          UpdateUser: {
            id: 'u47',
            name: 'John Doughnut',
          },
        },
        errors: undefined,
      }

      await expect(mutate({ mutation: UpdateUser, variables })).resolves.toMatchObject(expected)
    })

    describe('given a new agreed version of terms and conditions', () => {
      beforeEach(async () => {
        variables = { ...variables, termsAndConditionsAgreedVersion: '0.0.2' }
      })

      it('update termsAndConditionsAgreedVersion', async () => {
        const expected = {
          data: {
            UpdateUser: expect.objectContaining({
              termsAndConditionsAgreedVersion: '0.0.2',
              termsAndConditionsAgreedAt: expect.any(String),
            }),
          },
          errors: undefined,
        }

        await expect(mutate({ mutation: UpdateUser, variables })).resolves.toMatchObject(expected)
      })
    })

    describe('given any attribute other than termsAndConditionsAgreedVersion', () => {
      beforeEach(async () => {
        variables = { ...variables, name: 'any name' }
      })

      it('update termsAndConditionsAgreedVersion', async () => {
        const expected = {
          data: {
            UpdateUser: expect.objectContaining({
              termsAndConditionsAgreedVersion: null,
              termsAndConditionsAgreedAt: null,
            }),
          },
          errors: undefined,
        }

        await expect(mutate({ mutation: UpdateUser, variables })).resolves.toMatchObject(expected)
      })
    })

    // The avatar is merged INSIDE the same write transaction as the property update, so it is the
    // one input to this mutation that can touch storage. Metadata without an upload is the shape
    // the profile editor sends when only the alt text changed: the existing file has to survive
    // it, and the property update has to land in the same commit.
    it('updates avatar metadata without replacing the stored file', async () => {
      const stored = await database.query({
        query: 'MATCH (:User { id: "u47" })-[:AVATAR_IMAGE]->(image:Image) RETURN image.url AS url',
      })
      const url = stored.records[0].get('url') as string

      const { data, errors } = await mutate({
        mutation: UpdateUser,
        variables: { ...variables, avatar: { alt: 'A new description' } },
      })

      expect(errors).toBeUndefined()
      expect(data.UpdateUser).toMatchObject({
        name: 'John Doughnut',
        avatar: { alt: 'A new description', url },
      })
    })

    it('rejects if version of terms and conditions has wrong format', async () => {
      variables = {
        ...variables,
        termsAndConditionsAgreedVersion: 'invalid version format',
      }
      const { errors } = await mutate({ mutation: UpdateUser, variables })

      expect(errors?.[0]).toHaveProperty('message', 'Invalid version format!')
    })

    describe('supports updating location', () => {
      describe('change location to "Hamburg, New Jersey, United States"', () => {
        it('has updated location to  "Hamburg, New Jersey, United States"', async () => {
          variables = { ...variables, locationName: 'Hamburg, New Jersey, United States' }

          await expect(mutate({ mutation: UpdateUser, variables })).resolves.toMatchObject({
            data: {
              UpdateUser: {
                locationName: 'Hamburg, New Jersey, United States',
                location: expect.objectContaining({
                  name: 'Hamburg',
                }),
              },
            },
            errors: undefined,
          })
        })
      })

      describe('change location to unset location', () => {
        it('has updated location to  unset location', async () => {
          variables = { ...variables, locationName: '' }

          await expect(mutate({ mutation: UpdateUser, variables })).resolves.toMatchObject({
            data: {
              UpdateUser: {
                locationName: null,
                location: null,
              },
            },
            errors: undefined,
          })
        })
      })

      // Same validation/reverse-geocoding path as Group's own — see groups.spec.ts's identical
      // block — UpdateUser now extracts lat/lng from its own params the same way.
      describe('location coordinates', () => {
        it('rejects an out-of-range latitude', async () => {
          const { errors } = await mutate({
            mutation: UpdateUser,
            variables: { ...variables, lat: 90.1, lng: 13.4 },
          })

          expect(errors?.[0]).toHaveProperty(
            'message',
            'User location latitude must be a finite number between -90 and 90.',
          )
        })

        it('rejects an out-of-range longitude', async () => {
          const { errors } = await mutate({
            mutation: UpdateUser,
            variables: { ...variables, lat: 52.5, lng: 200 },
          })

          expect(errors?.[0]).toHaveProperty(
            'message',
            'User location longitude must be a finite number between -180 and 180.',
          )
        })

        it('rejects lat given without lng, instead of silently discarding it', async () => {
          const { errors } = await mutate({
            mutation: UpdateUser,
            variables: { ...variables, lat: 52.5 },
          })

          expect(errors?.[0]).toHaveProperty(
            'message',
            'User location requires both lat and lng, or neither.',
          )
        })

        it('rejects lng given without lat, instead of silently discarding it', async () => {
          const { errors } = await mutate({
            mutation: UpdateUser,
            variables: { ...variables, lng: 13.4 },
          })

          expect(errors?.[0]).toHaveProperty(
            'message',
            'User location requires both lat and lng, or neither.',
          )
        })

        it('accepts valid coordinates and resolves them to a location, without storing lat/lng on the user itself', async () => {
          await expect(
            mutate({
              mutation: UpdateUser,
              variables: {
                ...variables,
                locationName: 'Hamburg, Germany',
                lat: 53.5511,
                lng: 9.9937,
              },
            }),
          ).resolves.toMatchObject({
            data: {
              UpdateUser: {
                id: 'u47',
                location: expect.objectContaining({ id: expect.any(String) }),
              },
            },
            errors: undefined,
          })
        })
      })
    })

    it('publishes group membership visibility event when group visibility fields are updated', async () => {
      variables = { ...variables, showHiddenGroupsOnProfile: true }

      await expect(mutate({ mutation: UpdateUser, variables })).resolves.toMatchObject({
        data: { UpdateUser: expect.objectContaining({ id: 'u47' }) },
        errors: undefined,
      })
    })
  })
})

describe('Delete a User as admin', () => {
  beforeEach(async () => {
    variables = { id: ' u343', resource: [] }

    user = await Factory.build('user', {
      name: 'My name should be deleted',
      about: 'along with my about',
      id: 'u343',
    })
  })

  describe('authenticated as Admin', () => {
    beforeEach(async () => {
      admin = await Factory.build(
        'user',
        {
          role: 'admin',
        },
        {
          email: 'admin@example.org',
          password: '1234',
        },
      )
      authenticatedUser = await admin.toJson()
    })

    describe('deleting a user account', () => {
      beforeEach(() => {
        variables = { ...variables, id: 'u343' }
      })

      describe('given posts and comments', () => {
        beforeEach(async () => {
          await Factory.build('category', {
            id: 'cat9',
            name: 'Democracy & Politics',
            icon: 'university',
          })
          await Factory.build(
            'post',
            {
              id: 'p139',
              content: 'Post by user u343',
            },
            {
              author: user,
              categoryIds,
            },
          )
          await Factory.build(
            'comment',
            {
              id: 'c155',
              content: 'Comment by user u343',
            },
            {
              author: user,
            },
          )
          await Factory.build(
            'comment',
            {
              id: 'c156',
              content: "A comment by someone else on user u343's post",
            },
            {
              postId: 'p139',
            },
          )
        })

        it("moves the deleted user's principal epoch", async () => {
          await principalChangesDelivered(pubsub)
          const before = principalEpoch('u343')
          await mutate({ mutation: DeleteUser, variables })
          await principalChangesDelivered(pubsub)

          expect(principalEpoch('u343')).toBe(before + 1)
        })

        it("deletes account, but doesn't delete posts or comments by default", async () => {
          const expectedResponse = {
            data: {
              DeleteUser: {
                id: 'u343',
                name: 'UNAVAILABLE',
                about: 'UNAVAILABLE',
                deleted: true,
                contributions: [
                  {
                    id: 'p139',
                    content: 'Post by user u343',
                    deleted: false,
                    comments: [
                      {
                        id: 'c156',
                        content: "A comment by someone else on user u343's post",
                        deleted: false,
                      },
                    ],
                  },
                ],
                comments: [
                  {
                    id: 'c155',
                    content: 'Comment by user u343',
                    deleted: false,
                  },
                ],
              },
            },
            errors: undefined,
          }

          await expect(mutate({ mutation: DeleteUser, variables })).resolves.toMatchObject(
            expectedResponse,
          )
        })

        describe('deletion of all posts and comments requested', () => {
          beforeEach(() => {
            variables = { ...variables, resource: ['Comment', 'Post'] }
          })

          it("takes the tags off the user's posts and keeps the tags of other posts", async () => {
            await Factory.build('tag', { id: 'Democracy' })
            await Factory.build('tag', { id: 'Liberty' })
            await Factory.build(
              'post',
              { id: 'p140' },
              { author: user, categoryIds, tagIds: ['Democracy', 'Liberty'] },
            )
            await Factory.build('post', { id: 'p141' }, { categoryIds, tagIds: ['Liberty'] })

            await mutate({ mutation: DeleteUser, variables })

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
                ['Liberty', ['p141']],
              ])
            } finally {
              await session.close()
            }
          })

          it('marks posts and comments as deleted', async () => {
            const expectedResponse = {
              data: {
                DeleteUser: {
                  id: 'u343',
                  name: 'UNAVAILABLE',
                  about: 'UNAVAILABLE',
                  deleted: true,
                  contributions: [
                    {
                      id: 'p139',
                      content: 'UNAVAILABLE',
                      deleted: true,
                      comments: [
                        {
                          id: 'c156',
                          content: 'UNAVAILABLE',
                          deleted: true,
                        },
                      ],
                    },
                  ],
                  comments: [
                    {
                      id: 'c155',
                      content: 'UNAVAILABLE',
                      deleted: true,
                    },
                  ],
                },
              },
              errors: undefined,
            }

            await expect(mutate({ mutation: DeleteUser, variables })).resolves.toMatchObject(
              expectedResponse,
            )
          })
        })

        describe('deletion of only comments requested', () => {
          beforeEach(() => {
            variables = { ...variables, resource: ['Comment'] }
          })

          it("keeps the tags of the user's posts", async () => {
            await Factory.build('tag', { id: 'Democracy' })
            await Factory.build(
              'post',
              { id: 'p140' },
              { author: user, categoryIds, tagIds: ['Democracy'] },
            )

            await mutate({ mutation: DeleteUser, variables })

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
              ).toEqual([['Democracy', ['p140']]])
            } finally {
              await session.close()
            }
          })
        })
      })

      describe('connected `EmailAddress` nodes', () => {
        it('will be removed completely', async () => {
          await expect(database.neode.all('EmailAddress')).resolves.toHaveLength(2)

          await mutate({ mutation: DeleteUser, variables })

          await expect(database.neode.all('EmailAddress')).resolves.toHaveLength(1)
        })
      })

      describe('connected `SocialMedia` nodes', () => {
        beforeEach(async () => {
          const socialMedia = await Factory.build('socialMedia')
          await socialMedia.relateTo(user, 'ownedBy')
        })

        it('will be removed completely', async () => {
          await expect(database.neode.all('SocialMedia')).resolves.toHaveLength(1)

          await mutate({ mutation: DeleteUser, variables })

          await expect(database.neode.all('SocialMedia')).resolves.toHaveLength(0)
        })
      })

      describe('connected follow relations', () => {
        beforeEach(async () => {
          const userIFollow = await Factory.build('user', {
            name: 'User I Follow',
            about: 'I follow this user',
            id: 'uifollow',
          })

          const userFollowingMe = await Factory.build('user', {
            name: 'User Following Me',
            about: 'This user follows me',
            id: 'ufollowsme',
          })
          await user.relateTo(userIFollow, 'following')
          await userFollowingMe.relateTo(user, 'following')
        })

        it('will be removed completely', async () => {
          const relation = await database.neode.cypher(
            'MATCH (user:User {id: $id})-[relationship:FOLLOWS]-(:User) RETURN relationship',
            { id: (await user.toJson()).id },
          )
          const relations = relation.records.map((record) => record.get('relationship'))

          expect(relations).toHaveLength(2)

          await mutate({ mutation: DeleteUser, variables })
          const relation2 = await database.neode.cypher(
            'MATCH (user:User {id: $id})-[relationship:FOLLOWS]-(:User) RETURN relationship',
            { id: (await user.toJson()).id },
          )
          const relations2 = relation2.records.map((record) => record.get('relationship'))

          expect(relations2).toHaveLength(0)
        })
      })
    })
  })
})

// The legacy switchUserRole mutation has been removed; assigning a user's single
// role is covered by setUserRole in roles.management.spec.ts.

let anotherUser

describe('emailNotificationSettings', () => {
  beforeEach(async () => {
    user = await Factory.build('user', {
      id: 'user',
      role: 'user',
    })
    anotherUser = await Factory.build('user', {
      id: 'anotherUser',
      role: 'anotherUser',
    })
  })

  describe('query the field', () => {
    describe('as another user', () => {
      it('throws an error', async () => {
        authenticatedUser = await anotherUser.toJson()
        const targetUser = await user.toJson()

        await expect(
          query({ query: UserEmailNotificationSettings, variables: { id: targetUser.id } }),
        ).resolves.toMatchObject({
          data: { User: [null] },
          errors: [{ message: 'Not Authorized!' }],
        })
      })
    })

    describe('as self', () => {
      it('returns the emailNotificationSettings', async () => {
        authenticatedUser = await user.toJson()

        await expect(
          query({
            query: UserEmailNotificationSettings,
            variables: { id: authenticatedUser?.id },
          }),
        ).resolves.toMatchObject({
          data: {
            User: [
              {
                emailNotificationSettings: [
                  {
                    type: 'post',
                    settings: [
                      {
                        name: 'commentOnObservedPost',
                        value: true,
                      },
                      {
                        name: 'mention',
                        value: true,
                      },
                      {
                        name: 'followingUsers',
                        value: true,
                      },
                      {
                        name: 'postInGroup',
                        value: true,
                      },
                    ],
                  },
                  {
                    type: 'chat',
                    settings: [
                      {
                        name: 'chatMessage',
                        value: true,
                      },
                    ],
                  },
                  {
                    type: 'group',
                    settings: [
                      {
                        name: 'groupMemberJoined',
                        value: true,
                      },
                      {
                        name: 'groupMemberLeft',
                        value: true,
                      },
                      {
                        name: 'groupMemberRemoved',
                        value: true,
                      },
                      {
                        name: 'groupMemberRoleChanged',
                        value: true,
                      },
                    ],
                  },
                ],
              },
            ],
          },
        })
      })
    })

    // The nine `emailNotifications*` properties are what a FACTORY user carries; an account that
    // went through registration has none of them (see the comment on createUserNode in
    // db/factories.ts — the divergence is deliberate and pinned by writerParity.spec.ts). So the
    // `?? true` fallback in the resolver is not a defensive leftover: it is the path every real,
    // newly registered account takes until it saves its notification settings once. Stripping the
    // properties reproduces exactly that node shape.
    describe('for an account that never stored the settings', () => {
      it('reports every setting as enabled', async () => {
        authenticatedUser = await user.toJson()
        await database.write({
          query: `
            MATCH (user:User { id: $id })
            REMOVE user.emailNotificationsCommentOnObservedPost,
                   user.emailNotificationsMention,
                   user.emailNotificationsFollowingUsers,
                   user.emailNotificationsPostInGroup,
                   user.emailNotificationsChatMessage,
                   user.emailNotificationsGroupMemberJoined,
                   user.emailNotificationsGroupMemberLeft,
                   user.emailNotificationsGroupMemberRemoved,
                   user.emailNotificationsGroupMemberRoleChanged
            RETURN user { .id }`,
          variables: { id: authenticatedUser?.id },
        })

        const { data, errors } = await query({
          query: UserEmailNotificationSettings,
          variables: { id: authenticatedUser?.id },
        })

        expect(errors).toBeUndefined()

        // Flattened: the assertion is about the DEFAULT, and it has to hold for all nine —
        // naming them individually would only repeat the resolver's own structure.
        const values = data.User[0].emailNotificationSettings.flatMap(
          (group) => group.settings as { name: string; value: boolean }[],
        )

        expect(values).toHaveLength(9)
        expect(values.every(({ value }) => value === true)).toBe(true)
      })
    })
  })

  describe('mutate the field', () => {
    const emailNotificationSettings = [{ name: 'mention', value: false }]

    describe('as another user', () => {
      it('throws an error', async () => {
        authenticatedUser = await anotherUser.toJson()
        const targetUser = await user.toJson()

        await expect(
          mutate({
            mutation: UpdateUser,
            variables: { id: targetUser.id, emailNotificationSettings },
          }),
        ).resolves.toMatchObject({
          data: { UpdateUser: null },
          errors: [{ message: 'Not Authorized!' }],
        })
      })
    })

    describe('as self', () => {
      it('updates the emailNotificationSettings', async () => {
        authenticatedUser = await user.toJson()

        await expect(
          mutate({
            mutation: UpdateUser,
            variables: { id: authenticatedUser?.id, emailNotificationSettings },
          }),
        ).resolves.toMatchObject({
          data: {
            UpdateUser: {
              emailNotificationSettings: [
                {
                  type: 'post',
                  settings: [
                    {
                      name: 'commentOnObservedPost',
                      value: true,
                    },
                    {
                      name: 'mention',
                      value: false,
                    },
                    {
                      name: 'followingUsers',
                      value: true,
                    },
                    {
                      name: 'postInGroup',
                      value: true,
                    },
                  ],
                },
                {
                  type: 'chat',
                  settings: [
                    {
                      name: 'chatMessage',
                      value: true,
                    },
                  ],
                },
                {
                  type: 'group',
                  settings: [
                    {
                      name: 'groupMemberJoined',
                      value: true,
                    },
                    {
                      name: 'groupMemberLeft',
                      value: true,
                    },
                    {
                      name: 'groupMemberRemoved',
                      value: true,
                    },
                    {
                      name: 'groupMemberRoleChanged',
                      value: true,
                    },
                  ],
                },
              ],
            },
          },
        })
      })
    })
  })
})

describe('save category settings', () => {
  beforeEach(async () => {
    await Promise.all(
      categories.map(({ icon, name }, index) => {
        return Factory.build('category', {
          id: `cat${index + 1}`,
          slug: name,
          name,
          icon,
        })
      }),
    )
  })

  beforeEach(async () => {
    user = await Factory.build('user', {
      id: 'user',
      role: 'user',
    })
    variables = {
      activeCategories: ['cat1', 'cat3', 'cat5'],
    }
  })

  describe('not authenticated', () => {
    beforeEach(async () => {
      authenticatedUser = null
    })

    it('throws an error', async () => {
      await expect(mutate({ mutation: saveCategorySettings, variables })).resolves.toMatchObject({
        data: { saveCategorySettings: null },
        errors: [{ message: 'Not Authorized!' }],
      })
    })
  })

  describe('authenticated', () => {
    beforeEach(async () => {
      authenticatedUser = await user.toJson()
    })

    describe('no categories saved', () => {
      it('returns true for active categories mutation', async () => {
        await expect(mutate({ mutation: saveCategorySettings, variables })).resolves.toEqual(
          expect.objectContaining({
            data: { saveCategorySettings: true },
          }),
        )
      })

      describe('query for user', () => {
        beforeEach(async () => {
          await mutate({ mutation: saveCategorySettings, variables })
        })

        it('returns the active categories when user is queried', async () => {
          await expect(
            query({ query: userQuery, variables: { id: authenticatedUser?.id } }),
          ).resolves.toMatchObject({
            data: {
              User: [
                {
                  activeCategories: expect.arrayContaining(['cat1', 'cat3', 'cat5']),
                },
              ],
            },
          })
        })
      })
    })

    // An EMPTY list is not "deselect everything" — the front end sends it for the default, where
    // every category is active. The resolver expresses that by writing no NOT_INTERESTED_IN edge
    // at all, which only reads correctly if the delete above it still ran: an empty list has to
    // CLEAR a previous narrowing rather than leave it in place.
    describe('an empty selection', () => {
      beforeEach(async () => {
        await mutate({
          mutation: saveCategorySettings,
          variables: { activeCategories: ['cat1', 'cat3', 'cat5'] },
        })
      })

      it('resets the user to all categories being active', async () => {
        await expect(
          mutate({ mutation: saveCategorySettings, variables: { activeCategories: [] } }),
        ).resolves.toMatchObject({ data: { saveCategorySettings: true } })

        const { data } = await query({ query: userQuery, variables: { id: authenticatedUser?.id } })

        expect(data.User[0].activeCategories).toHaveLength(categories.length)
      })
    })

    describe('categories already saved', () => {
      beforeEach(async () => {
        variables = {
          activeCategories: ['cat1', 'cat3', 'cat5'],
        }
        await mutate({ mutation: saveCategorySettings, variables })
        variables = {
          activeCategories: ['cat10', 'cat11', 'cat12', 'cat8', 'cat9'],
        }
      })

      it('returns true', async () => {
        await expect(mutate({ mutation: saveCategorySettings, variables })).resolves.toEqual(
          expect.objectContaining({
            data: { saveCategorySettings: true },
          }),
        )
      })

      describe('query for user', () => {
        beforeEach(async () => {
          await mutate({ mutation: saveCategorySettings, variables })
        })

        it('returns the new active categories when user is queried', async () => {
          await expect(
            query({ query: userQuery, variables: { id: authenticatedUser?.id } }),
          ).resolves.toMatchObject({
            data: {
              User: [
                {
                  activeCategories: expect.arrayContaining([
                    'cat10',
                    'cat11',
                    'cat12',
                    'cat8',
                    'cat9',
                  ]),
                },
              ],
            },
          })
        })
      })
    })
  })
})

describe('updateOnlineStatus', () => {
  beforeEach(async () => {
    user = await Factory.build('user', {
      id: 'user',
      role: 'user',
    })
    variables = {
      status: 'online',
    }
  })

  describe('not authenticated', () => {
    beforeEach(async () => {
      authenticatedUser = null
    })

    it('throws an error', async () => {
      await expect(mutate({ mutation: updateOnlineStatus, variables })).resolves.toMatchObject({
        data: null,
        errors: [{ message: 'Not Authorized!' }],
      })
    })
  })

  describe('authenticated', () => {
    beforeEach(async () => {
      authenticatedUser = await user.toJson()
    })

    describe('set online', () => {
      it('returns true and saves the user in the database as online', async () => {
        await expect(mutate({ mutation: updateOnlineStatus, variables })).resolves.toEqual(
          expect.objectContaining({
            data: { updateOnlineStatus: true },
          }),
        )

        const cypher = 'MATCH (u:User {id: $id}) RETURN u'
        const result = await database.neode.cypher(cypher, { id: authenticatedUser?.id })
        const dbUser = database.neode.hydrateFirst(result, 'u', database.neode.model('User'))

        await expect(dbUser?.toJson()).resolves.toMatchObject({
          lastOnlineStatus: 'online',
          lastActiveAt: expect.any(String),
        })
        await expect(dbUser?.toJson()).resolves.not.toMatchObject({
          awaySince: expect.any(String),
        })
      })
    })

    describe('set away', () => {
      beforeEach(() => {
        variables = {
          status: 'away',
        }
      })

      it('returns true and saves the user in the database as away', async () => {
        await expect(mutate({ mutation: updateOnlineStatus, variables })).resolves.toEqual(
          expect.objectContaining({
            data: { updateOnlineStatus: true },
          }),
        )

        const cypher = 'MATCH (u:User {id: $id}) RETURN u'
        const result = await database.neode.cypher(cypher, { id: authenticatedUser?.id })
        const dbUser = database.neode.hydrateFirst(result, 'u', database.neode.model('User'))

        await expect(dbUser?.toJson()).resolves.toMatchObject({
          lastOnlineStatus: 'away',
          awaySince: expect.any(String),
        })
      })

      it('stores the timestamp of the first away call', async () => {
        await expect(mutate({ mutation: updateOnlineStatus, variables })).resolves.toEqual(
          expect.objectContaining({
            data: { updateOnlineStatus: true },
          }),
        )

        const cypher = 'MATCH (u:User {id: $id}) RETURN u'
        const result = await database.neode.cypher(cypher, { id: authenticatedUser?.id })
        const dbUser = database.neode.hydrateFirst(result, 'u', database.neode.model('User'))

        await expect(dbUser?.toJson()).resolves.toMatchObject({
          lastOnlineStatus: 'away',
          awaySince: expect.any(String),
        })

        const awaySince = (await dbUser?.toJson())?.awaySince

        await expect(mutate({ mutation: updateOnlineStatus, variables })).resolves.toEqual(
          expect.objectContaining({
            data: { updateOnlineStatus: true },
          }),
        )

        const result2 = await database.neode.cypher(cypher, { id: authenticatedUser?.id })
        const dbUser2 = database.neode.hydrateFirst(result2, 'u', database.neode.model('User'))

        await expect(dbUser2?.toJson()).resolves.toMatchObject({
          lastOnlineStatus: 'away',
          awaySince,
        })
      })
    })
  })
})

describe('setTrophyBadgeSelected', () => {
  beforeEach(async () => {
    user = await Factory.build('user', {
      id: 'user',
      role: 'user',
    })
    const badgeBear = await Factory.build('badge', {
      id: 'trophy_bear',
      type: 'trophy',
      description: 'You earned a Bear',
      icon: '/img/badges/trophy_blue_bear.svg',
    })
    const badgePanda = await Factory.build('badge', {
      id: 'trophy_panda',
      type: 'trophy',
      description: 'You earned a Panda',
      icon: '/img/badges/trophy_blue_panda.svg',
    })
    await Factory.build('badge', {
      id: 'trophy_rabbit',
      type: 'trophy',
      description: 'You earned a Rabbit',
      icon: '/img/badges/trophy_blue_rabbit.svg',
    })

    await user.relateTo(badgeBear, 'rewarded')
    await user.relateTo(badgePanda, 'rewarded')
  })

  describe('not authenticated', () => {
    beforeEach(async () => {
      authenticatedUser = null
    })

    it('throws an error', async () => {
      await expect(
        mutate({
          mutation: setTrophyBadgeSelected,
          variables: { slot: 0, badgeId: 'trophy_bear' },
        }),
      ).resolves.toMatchObject({
        data: { setTrophyBadgeSelected: null },
        errors: [{ message: 'Not Authorized!' }],
      })
    })
  })

  describe('authenticated', () => {
    beforeEach(async () => {
      authenticatedUser = await user.toJson()
    })

    it('throws Error when slot is out of bound', async () => {
      await expect(
        mutate({
          mutation: setTrophyBadgeSelected,
          variables: { slot: -1, badgeId: 'trophy_bear' },
        }),
      ).resolves.toEqual(
        expect.objectContaining({
          errors: [
            expect.objectContaining({
              message: 'Invalid slot! There is only 9 badge-slots to fill',
            }),
          ],
        }),
      )
      await expect(
        mutate({
          mutation: setTrophyBadgeSelected,
          variables: { slot: 9, badgeId: 'trophy_bear' },
        }),
      ).resolves.toEqual(
        expect.objectContaining({
          errors: [
            expect.objectContaining({
              message: 'Invalid slot! There is only 9 badge-slots to fill',
            }),
          ],
        }),
      )
    })

    it('throws Error when badge was not rewarded to user', async () => {
      await expect(
        mutate({
          mutation: setTrophyBadgeSelected,
          variables: { slot: 0, badgeId: 'trophy_rabbit' },
        }),
      ).resolves.toEqual(
        expect.objectContaining({
          errors: [
            expect.objectContaining({
              message: 'You cannot set badges not rewarded to you.',
            }),
          ],
        }),
      )
    })

    it('throws Error when badge is unknown', async () => {
      await expect(
        mutate({
          mutation: setTrophyBadgeSelected,
          variables: { slot: 0, badgeId: 'trophy_unknown' },
        }),
      ).resolves.toEqual(
        expect.objectContaining({
          errors: [
            expect.objectContaining({
              message: 'You cannot set badges not rewarded to you.',
            }),
          ],
        }),
      )
    })

    it('returns the user with badges set on slots', async () => {
      await expect(
        mutate({
          mutation: setTrophyBadgeSelected,
          variables: { slot: 0, badgeId: 'trophy_bear' },
        }),
      ).resolves.toEqual(
        expect.objectContaining({
          data: {
            setTrophyBadgeSelected: {
              id: expect.any(String),
              badgeTrophiesCount: 2,
              badgeTrophiesSelected: [
                {
                  id: 'trophy_bear',
                  isDefault: false,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
              ],
              badgeTrophiesUnused: [
                {
                  id: 'trophy_panda',
                },
              ],
              badgeTrophiesUnusedCount: 1,
            },
          },
        }),
      )
      await expect(
        mutate({
          mutation: setTrophyBadgeSelected,
          variables: { slot: 5, badgeId: 'trophy_panda' },
        }),
      ).resolves.toEqual(
        expect.objectContaining({
          data: {
            setTrophyBadgeSelected: {
              id: expect.any(String),
              badgeTrophiesCount: 2,
              badgeTrophiesSelected: [
                {
                  id: 'trophy_bear',
                  isDefault: false,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
                {
                  id: 'trophy_panda',
                  isDefault: false,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
              ],
              badgeTrophiesUnused: [],
              badgeTrophiesUnusedCount: 0,
            },
          },
        }),
      )
    })

    describe('set badge to null or default', () => {
      beforeEach(async () => {
        await mutate({
          mutation: setTrophyBadgeSelected,
          variables: { slot: 0, badgeId: 'trophy_bear' },
        })
        await mutate({
          mutation: setTrophyBadgeSelected,
          variables: { slot: 5, badgeId: 'trophy_panda' },
        })
      })

      it('returns the user with no badge set on the selected slot when sending null', async () => {
        await expect(
          mutate({
            mutation: setTrophyBadgeSelected,
            variables: { slot: 5, badgeId: null },
          }),
        ).resolves.toEqual(
          expect.objectContaining({
            data: {
              setTrophyBadgeSelected: {
                id: expect.any(String),
                badgeTrophiesCount: 2,
                badgeTrophiesSelected: [
                  {
                    id: 'trophy_bear',
                    isDefault: false,
                  },
                  {
                    id: 'default_trophy',
                    isDefault: true,
                  },
                  {
                    id: 'default_trophy',
                    isDefault: true,
                  },
                  {
                    id: 'default_trophy',
                    isDefault: true,
                  },
                  {
                    id: 'default_trophy',
                    isDefault: true,
                  },
                  {
                    id: 'default_trophy',
                    isDefault: true,
                  },
                  {
                    id: 'default_trophy',
                    isDefault: true,
                  },
                  {
                    id: 'default_trophy',
                    isDefault: true,
                  },
                  {
                    id: 'default_trophy',
                    isDefault: true,
                  },
                ],
                badgeTrophiesUnused: [
                  {
                    id: 'trophy_panda',
                  },
                ],
                badgeTrophiesUnusedCount: 1,
              },
            },
          }),
        )
      })

      it('returns the user with no badge set on the selected slot when sending default_trophy', async () => {
        await expect(
          mutate({
            mutation: setTrophyBadgeSelected,
            variables: { slot: 5, badgeId: 'default_trophy' },
          }),
        ).resolves.toEqual(
          expect.objectContaining({
            data: {
              setTrophyBadgeSelected: {
                id: expect.any(String),
                badgeTrophiesCount: 2,
                badgeTrophiesSelected: [
                  {
                    id: 'trophy_bear',
                    isDefault: false,
                  },
                  {
                    id: 'default_trophy',
                    isDefault: true,
                  },
                  {
                    id: 'default_trophy',
                    isDefault: true,
                  },
                  {
                    id: 'default_trophy',
                    isDefault: true,
                  },
                  {
                    id: 'default_trophy',
                    isDefault: true,
                  },
                  {
                    id: 'default_trophy',
                    isDefault: true,
                  },
                  {
                    id: 'default_trophy',
                    isDefault: true,
                  },
                  {
                    id: 'default_trophy',
                    isDefault: true,
                  },
                  {
                    id: 'default_trophy',
                    isDefault: true,
                  },
                ],
                badgeTrophiesUnused: [
                  {
                    id: 'trophy_panda',
                  },
                ],
                badgeTrophiesUnusedCount: 1,
              },
            },
          }),
        )
      })
    })
  })
})

describe('resetTrophyBadgesSelected', () => {
  beforeEach(async () => {
    user = await Factory.build('user', {
      id: 'user',
      role: 'user',
    })
    const badgeBear = await Factory.build('badge', {
      id: 'trophy_bear',
      type: 'trophy',
      description: 'You earned a Bear',
      icon: '/img/badges/trophy_blue_bear.svg',
    })
    const badgePanda = await Factory.build('badge', {
      id: 'trophy_panda',
      type: 'trophy',
      description: 'You earned a Panda',
      icon: '/img/badges/trophy_blue_panda.svg',
    })
    await Factory.build('badge', {
      id: 'trophy_rabbit',
      type: 'trophy',
      description: 'You earned a Rabbit',
      icon: '/img/badges/trophy_blue_rabbit.svg',
    })

    await user.relateTo(badgeBear, 'rewarded')
    await user.relateTo(badgePanda, 'rewarded')

    await mutate({
      mutation: setTrophyBadgeSelected,
      variables: { slot: 0, badgeId: 'trophy_bear' },
    })
    await mutate({
      mutation: setTrophyBadgeSelected,
      variables: { slot: 5, badgeId: 'trophy_panda' },
    })
  })

  describe('not authenticated', () => {
    beforeEach(() => {
      authenticatedUser = null
    })

    it('throws an error', async () => {
      await expect(mutate({ mutation: resetTrophyBadgesSelected })).resolves.toMatchObject({
        data: { resetTrophyBadgesSelected: null },
        errors: [{ message: 'Not Authorized!' }],
      })
    })
  })

  describe('authenticated', () => {
    beforeEach(async () => {
      authenticatedUser = await user.toJson()
    })

    it('returns the user with no profile badges badges set', async () => {
      await expect(mutate({ mutation: resetTrophyBadgesSelected })).resolves.toEqual(
        expect.objectContaining({
          data: {
            resetTrophyBadgesSelected: {
              id: expect.any(String),
              badgeTrophiesCount: 2,
              badgeTrophiesSelected: [
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
                {
                  id: 'default_trophy',
                  isDefault: true,
                },
              ],
              badgeTrophiesUnused: expect.arrayContaining([
                {
                  id: 'trophy_panda',
                },
                {
                  id: 'trophy_bear',
                },
              ]),
              badgeTrophiesUnusedCount: 2,
            },
          },
        }),
      )
    })
  })
})

describe('follow connections with nameFilter', () => {
  let viewer
  let userAlice
  let userAlbert
  let userBob

  describe('following', () => {
    beforeEach(async () => {
      viewer = await Factory.build('user', { id: 'viewer', name: 'Viewer' })
      userAlice = await Factory.build('user', { id: 'alice', name: 'Alice Smith' })
      userAlbert = await Factory.build('user', { id: 'albert', name: 'Albert Jones' })
      userBob = await Factory.build('user', { id: 'bob', name: 'Bob Brown' })
      await viewer.relateTo(userAlice, 'following')
      await viewer.relateTo(userAlbert, 'following')
      await viewer.relateTo(userBob, 'following')
      authenticatedUser = await viewer.toJson()
    })

    it('returns all followed users without nameFilter', async () => {
      const result = await query({
        query: UserFollowing,
        variables: { id: 'viewer', first: 25, offset: 0, nameFilter: '' },
      })

      expect(result.errors).toBeUndefined()
      expect(result.data?.User?.[0]?.following).toHaveLength(3)
    })

    it('filters case-insensitively with lowercase input', async () => {
      const result = await query({
        query: UserFollowing,
        variables: { id: 'viewer', first: 25, offset: 0, nameFilter: 'alic' },
      })

      expect(result.errors).toBeUndefined()
      expect(result.data?.User?.[0]?.following).toEqual([{ id: 'alice', name: 'Alice Smith' }])
    })

    it('filters case-insensitively with uppercase input', async () => {
      const result = await query({
        query: UserFollowing,
        variables: { id: 'viewer', first: 25, offset: 0, nameFilter: 'ALI' },
      })

      expect(result.errors).toBeUndefined()
      expect(result.data?.User?.[0]?.following).toEqual([{ id: 'alice', name: 'Alice Smith' }])
    })

    it('returns empty array when nameFilter matches nothing', async () => {
      const result = await query({
        query: UserFollowing,
        variables: { id: 'viewer', first: 25, offset: 0, nameFilter: 'xyz' },
      })

      expect(result.errors).toBeUndefined()
      expect(result.data?.User?.[0]?.following).toHaveLength(0)
    })

    it('respects offset for pagination', async () => {
      const page1 = await query({
        query: UserFollowing,
        variables: { id: 'viewer', first: 2, offset: 0, nameFilter: '' },
      })
      const page2 = await query({
        query: UserFollowing,
        variables: { id: 'viewer', first: 2, offset: 2, nameFilter: '' },
      })

      expect(page1.errors).toBeUndefined()
      expect(page2.errors).toBeUndefined()
      expect(page1.data?.User?.[0]?.following).toHaveLength(2)
      expect(page2.data?.User?.[0]?.following).toHaveLength(1)
    })
  })

  describe('followedBy', () => {
    beforeEach(async () => {
      viewer = await Factory.build('user', { id: 'viewer', name: 'Viewer' })
      userAlice = await Factory.build('user', { id: 'alice', name: 'Alice Smith' })
      userBob = await Factory.build('user', { id: 'bob', name: 'Bob Brown' })
      await userAlice.relateTo(viewer, 'following')
      await userBob.relateTo(viewer, 'following')
      authenticatedUser = await viewer.toJson()
    })

    it('returns all followers without nameFilter', async () => {
      const result = await query({
        query: UserFollowedBy,
        variables: { id: 'viewer', first: 25, offset: 0, nameFilter: '' },
      })

      expect(result.errors).toBeUndefined()
      expect(result.data?.User?.[0]?.followedBy).toHaveLength(2)
    })

    it('filters case-insensitively with lowercase input', async () => {
      const result = await query({
        query: UserFollowedBy,
        variables: { id: 'viewer', first: 25, offset: 0, nameFilter: 'alice' },
      })

      expect(result.errors).toBeUndefined()
      expect(result.data?.User?.[0]?.followedBy).toEqual([{ id: 'alice', name: 'Alice Smith' }])
    })

    it('filters case-insensitively with uppercase input', async () => {
      const result = await query({
        query: UserFollowedBy,
        variables: { id: 'viewer', first: 25, offset: 0, nameFilter: 'BOB' },
      })

      expect(result.errors).toBeUndefined()
      expect(result.data?.User?.[0]?.followedBy).toEqual([{ id: 'bob', name: 'Bob Brown' }])
    })

    it('returns empty array when nameFilter matches nothing', async () => {
      const result = await query({
        query: UserFollowedBy,
        variables: { id: 'viewer', first: 25, offset: 0, nameFilter: 'xyz' },
      })

      expect(result.errors).toBeUndefined()
      expect(result.data?.User?.[0]?.followedBy).toHaveLength(0)
    })
  })
})
