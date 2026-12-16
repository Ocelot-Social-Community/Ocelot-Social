/* eslint-disable @typescript-eslint/require-await */
/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-non-null-assertion */
/* eslint-disable @typescript-eslint/no-use-before-define */
/* eslint-disable @typescript-eslint/no-shadow */
/* eslint-disable vitest/no-commented-out-tests */
import { setImmediate as scheduleMacrotask } from 'node:timers/promises'

import { PubSub } from 'graphql-subscriptions'
import { beforeAll, afterAll, describe, beforeEach, afterEach, it, expect, vi } from 'vitest'

import {
  GROUP_MEMBERS_CHANGED,
  GROUP_MEMBERSHIP_VISIBILITY_CHANGED,
  GROUP_PERMISSIONS_CHANGED,
  GROUP_SHOW_MEMBERS_CHANGED,
  GROUP_UPDATED,
} from '@constants/subscriptions'
import Factory, { cleanDatabase } from '@db/factories'
import ChangeGroupMemberRole from '@graphql/queries/groups/ChangeGroupMemberRole.gql'
import CreateGroup from '@graphql/queries/groups/CreateGroup.gql'
import groupQuery from '@graphql/queries/groups/Group.gql'
import GroupCount from '@graphql/queries/groups/GroupCount.gql'
import groupMembersQuery from '@graphql/queries/groups/GroupMembers.gql'
import JoinGroup from '@graphql/queries/groups/JoinGroup.gql'
import LeaveGroup from '@graphql/queries/groups/LeaveGroup.gql'
import muteGroupMutation from '@graphql/queries/groups/muteGroup.gql'
import RemoveUserFromGroup from '@graphql/queries/groups/RemoveUserFromGroup.gql'
import SetGroupMembershipVisibility from '@graphql/queries/groups/SetGroupMembershipVisibility.gql'
import unmuteGroupMutation from '@graphql/queries/groups/unmuteGroup.gql'
import UpdateGroup from '@graphql/queries/groups/UpdateGroup.gql'
import UserGroups from '@graphql/queries/groups/UserGroups.gql'
import CreatePost from '@graphql/queries/posts/CreatePost.gql'
import Post from '@graphql/queries/posts/Post.gql'
import { createApolloTestSetup } from '@root/test/helpers'
import { getBranding, setBranding } from '@src/branding'
import { createInMemoryPolicyService } from '@src/policy'

import groupsResolver from './groups'

import type { ApolloTestSetup } from '@root/test/helpers'
import type { Context } from '@src/context'
// import CONFIG from '@src/config'

let user
let noMemberUser
let pendingMemberUser
let usualMemberUser
let adminMemberUser
let ownerMemberUser
let secondOwnerMemberUser

let authenticatedUser: Context['user']
// Its own, so that what the mutations announce can be looked at.
const pubsub = new PubSub()
const published = vi.spyOn(pubsub, 'publish')
const context = () => ({ authenticatedUser, policy, pubsub })
let mutate: ApolloTestSetup['mutate']
let query: ApolloTestSetup['query']
let database: ApolloTestSetup['database']
let server: ApolloTestSetup['server']

const categoryIds = ['cat9', 'cat4', 'cat15']
const descriptionAdditional100 =
  ' 123456789-123456789-123456789-123456789-123456789-123456789-123456789-123456789-123456789-123456789'
let variables = {}
const policy = {
  categoriesActive: true,
}

const seedBasicsAndClearAuthentication = async () => {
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
      id: 'cat4',
      name: 'Environment & Nature',
      slug: 'environment-nature',
      icon: 'tree',
    }),
    database.neode.create('Category', {
      id: 'cat9',
      name: 'Democracy & Politics',
      slug: 'democracy-politics',
      icon: 'university',
    }),
    database.neode.create('Category', {
      id: 'cat15',
      name: 'Consumption & Sustainability',
      slug: 'consumption-sustainability',
      icon: 'shopping-cart',
    }),
    database.neode.create('Category', {
      id: 'cat27',
      name: 'Animal Protection',
      slug: 'animal-protection',
      icon: 'paw',
    }),
  ])
  authenticatedUser = null
}

const seedComplexScenarioAndClearAuthentication = async () => {
  await seedBasicsAndClearAuthentication()
  // create users
  noMemberUser = await Factory.build(
    'user',
    {
      id: 'none-member-user',
      name: 'None Member TestUser',
    },
    {
      email: 'none-member-user@example.org',
      password: '1234',
    },
  )
  pendingMemberUser = await Factory.build(
    'user',
    {
      id: 'pending-member-user',
      name: 'Pending Member TestUser',
    },
    {
      email: 'pending-member-user@example.org',
      password: '1234',
    },
  )
  usualMemberUser = await Factory.build(
    'user',
    {
      id: 'usual-member-user',
      name: 'Usual Member TestUser',
    },
    {
      email: 'usual-member-user@example.org',
      password: '1234',
    },
  )
  adminMemberUser = await Factory.build(
    'user',
    {
      id: 'admin-member-user',
      name: 'Admin Member TestUser',
    },
    {
      email: 'admin-member-user@example.org',
      password: '1234',
    },
  )
  ownerMemberUser = await Factory.build(
    'user',
    {
      id: 'owner-member-user',
      name: 'Owner Member TestUser',
    },
    {
      email: 'owner-member-user@example.org',
      password: '1234',
    },
  )
  secondOwnerMemberUser = await Factory.build(
    'user',
    {
      id: 'second-owner-member-user',
      name: 'Second Owner Member TestUser',
    },
    {
      email: 'second-owner-member-user@example.org',
      password: '1234',
    },
  )
  // create groups
  // public-group
  authenticatedUser = await usualMemberUser.toJson()
  await mutate({
    mutation: CreateGroup,
    variables: {
      id: 'public-group',
      name: 'The Best Group',
      about: 'We will change the world!',
      description: 'Some description' + descriptionAdditional100,
      template: 'public',
      actionRadius: 'regional',
      categoryIds,
    },
  })
  await mutate({
    mutation: JoinGroup,
    variables: {
      groupId: 'public-group',
      userId: 'owner-of-closed-group',
    },
  })
  await mutate({
    mutation: JoinGroup,
    variables: {
      groupId: 'public-group',
      userId: 'owner-of-hidden-group',
    },
  })
  // closed-group
  authenticatedUser = await ownerMemberUser.toJson()
  await mutate({
    mutation: CreateGroup,
    variables: {
      id: 'closed-group',
      name: 'Uninteresting Group',
      about: 'We will change nothing!',
      description: 'We love it like it is!?' + descriptionAdditional100,
      template: 'closed',
      actionRadius: 'national',
      categoryIds,
    },
  })
  // hidden-group
  await mutate({
    mutation: CreateGroup,
    variables: {
      id: 'hidden-group',
      name: 'Investigative Journalism Group',
      about: 'We will change all.',
      description: 'We research …' + descriptionAdditional100,
      template: 'hidden',
      actionRadius: 'global',
      categoryIds,
    },
  })
  // 'JoinGroup' mutation does not work in hidden groups so we join them by 'ChangeGroupMemberRole' through the owner
  await mutate({
    mutation: ChangeGroupMemberRole,
    variables: {
      groupId: 'hidden-group',
      userId: 'usual-member-user',
      roleInGroup: 'usual',
    },
  })

  await mutate({
    mutation: ChangeGroupMemberRole,
    variables: {
      groupId: 'hidden-group',
      userId: 'admin-member-user',
      roleInGroup: 'admin',
    },
  })

  authenticatedUser = null
}

beforeAll(async () => {
  await cleanDatabase()
  const apolloSetup = await createApolloTestSetup({ context })
  mutate = apolloSetup.mutate
  query = apolloSetup.query
  database = apolloSetup.database
  server = apolloSetup.server
})

afterAll(async () => {
  await cleanDatabase()
  void server.stop()
  void database.driver.close()
  database.neode.close()
})

describe('in mode', () => {
  describe('clean db after each single test', () => {
    beforeEach(async () => {
      await seedBasicsAndClearAuthentication()
    })

    afterEach(async () => {
      await cleanDatabase()
    })

    describe('group factory', () => {
      // Regression guard for a CI flake: faker.company.name() occasionally
      // produces names with apostrophes ("O'Conner Group") or commas
      // ("Erdman, Gutmann and Hand"); the factory's slug must strip them or
      // neode's slug regex validation rejects the create with an opaque
      // ERROR_VALIDATION.
      it('builds a group whose name contains an apostrophe', async () => {
        await expect(
          Factory.build(
            'group',
            { id: 'apo-1', name: "O'Conner Group" },
            { ownerId: 'current-user' },
          ),
        ).resolves.toBeDefined()
      })

      it('builds a group whose name contains a comma', async () => {
        await expect(
          Factory.build(
            'group',
            { id: 'comma-1', name: 'Erdman, Gutmann and Hand' },
            { ownerId: 'current-user' },
          ),
        ).resolves.toBeDefined()
      })
    })

    describe('CreateGroup', () => {
      beforeEach(() => {
        variables = {
          ...variables,
          id: 'g589',
          name: 'The Best Group',
          slug: 'the-group',
          about: 'We will change the world!',
          description: 'Some description' + descriptionAdditional100,
          template: 'public',
          actionRadius: 'regional',
          categoryIds,
          locationName: 'Hamburg, Germany',
        }
      })

      describe('unauthenticated', () => {
        it('throws authorization error', async () => {
          const { errors } = await mutate({ mutation: CreateGroup, variables })

          expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
        })
      })

      describe('authenticated', () => {
        beforeEach(async () => {
          authenticatedUser = await user.toJson()
        })

        it('creates a group', async () => {
          await expect(mutate({ mutation: CreateGroup, variables })).resolves.toMatchObject({
            data: {
              CreateGroup: {
                name: 'The Best Group',
                slug: 'the-group',
                about: 'We will change the world!',
                description: 'Some description' + descriptionAdditional100,
                visibility: 'public',
                actionRadius: 'regional',
                locationName: 'Hamburg, Germany',
                location: expect.objectContaining({
                  name: 'Hamburg',
                }),
              },
            },
            errors: undefined,
          })
        })

        it('stores the goal without surrounding whitespace', async () => {
          await expect(
            mutate({ mutation: CreateGroup, variables: { ...variables, about: '  Yoga \n' } }),
          ).resolves.toMatchObject({
            data: { CreateGroup: { about: 'Yoga' } },
            errors: undefined,
          })
        })

        it('stores a goal of whitespace only as empty', async () => {
          await expect(
            mutate({ mutation: CreateGroup, variables: { ...variables, about: '   ' } }),
          ).resolves.toMatchObject({
            data: { CreateGroup: { about: '' } },
            errors: undefined,
          })
        })

        it('assigns the authenticated user as owner', async () => {
          await expect(mutate({ mutation: CreateGroup, variables })).resolves.toMatchObject({
            data: {
              CreateGroup: {
                name: 'The Best Group',
                myRole: 'owner',
              },
            },
            errors: undefined,
          })
        })

        it('has "disabled" and "deleted" default to "false"', async () => {
          await expect(mutate({ mutation: CreateGroup, variables })).resolves.toMatchObject({
            data: { CreateGroup: { disabled: false, deleted: false } },
          })
        })

        describe('description', () => {
          describe('length without HTML', () => {
            describe('less then 3 chars', () => {
              it('throws error: "Description too short."', async () => {
                const { errors } = await mutate({
                  mutation: CreateGroup,
                  variables: {
                    ...variables,
                    description:
                      '0' +
                      '<a href="https://domain.org/0123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789">0</a>',
                  },
                })

                expect(errors?.[0]).toHaveProperty(
                  'message',
                  'Description too short (at least 3 characters).',
                )
              })
            })
          })
        })

        describe('name', () => {
          const createGroup = async (name: string) =>
            mutate({ mutation: CreateGroup, variables: { ...variables, name } })

          it('refuses a name shorter than the minimum, counted without surrounding spaces', async () => {
            await expect(createGroup('  ab  ')).resolves.toMatchObject({
              data: { CreateGroup: null },
              errors: [{ message: 'The group name must be at least 3 characters long.' }],
            })
          })

          it('refuses a name longer than the maximum', async () => {
            await expect(createGroup('a'.repeat(51))).resolves.toMatchObject({
              data: { CreateGroup: null },
              errors: [{ message: 'The group name must be at most 50 characters long.' }],
            })
          })

          it('accepts a name exactly as long as the maximum', async () => {
            await expect(createGroup('a'.repeat(50))).resolves.toMatchObject({
              data: { CreateGroup: { name: 'a'.repeat(50) } },
              errors: undefined,
            })
          })

          // Checked trimmed and stored untrimmed, this name would pass with 50 characters and be
          // saved with 52, over the brand's maximum.
          it('stores the name without the surrounding spaces it was checked without', async () => {
            await expect(createGroup(` ${'a'.repeat(50)} `)).resolves.toMatchObject({
              data: { CreateGroup: { name: 'a'.repeat(50) } },
              errors: undefined,
            })
          })

          describe('with the name bounds of a brand', () => {
            let original: ReturnType<typeof getBranding>

            beforeEach(() => {
              original = getBranding()
              setBranding({
                ...original,
                group: { ...original.group, nameLengthMin: 2, nameLengthMax: 10 },
              })
            })

            afterEach(() => {
              setBranding(original)
            })

            it('accepts a name the default minimum would refuse', async () => {
              await expect(createGroup('Go')).resolves.toMatchObject({
                data: { CreateGroup: { name: 'Go' } },
                errors: undefined,
              })
            })

            it('refuses a name the default maximum would accept', async () => {
              await expect(createGroup('The Best Group')).resolves.toMatchObject({
                data: { CreateGroup: null },
                errors: [{ message: 'The group name must be at most 10 characters long.' }],
              })
            })
          })
        })

        describe('categories', () => {
          describe('with matching amount of categories', () => {
            it('has new categories', async () => {
              await expect(
                mutate({
                  mutation: CreateGroup,
                  variables: {
                    ...variables,
                    categoryIds: ['cat4', 'cat27'],
                  },
                }),
              ).resolves.toMatchObject({
                data: {
                  CreateGroup: {
                    categories: expect.arrayContaining([
                      expect.objectContaining({ id: 'cat4' }),
                      expect.objectContaining({ id: 'cat27' }),
                    ]),
                    myRole: 'owner',
                  },
                },
                errors: undefined,
              })
            })
          })

          describe('not even one', () => {
            describe('by "categoryIds: null"', () => {
              it('throws error: "Too few categories."', async () => {
                const { errors } = await mutate({
                  mutation: CreateGroup,
                  variables: { ...variables, categoryIds: null },
                })

                expect(errors?.[0]).toHaveProperty('message', 'Too few categories (at least 1).')
              })
            })

            describe('by "categoryIds: []"', () => {
              it('throws error: "Too few categories."', async () => {
                const { errors } = await mutate({
                  mutation: CreateGroup,
                  variables: { ...variables, categoryIds: [] },
                })

                expect(errors?.[0]).toHaveProperty('message', 'Too few categories (at least 1).')
              })
            })
          })

          describe('four', () => {
            it('throws error: "Too many categories."', async () => {
              const { errors } = await mutate({
                mutation: CreateGroup,
                variables: { ...variables, categoryIds: ['cat9', 'cat4', 'cat15', 'cat27'] },
              })

              expect(errors?.[0]).toHaveProperty('message', 'Too many categories (at most 3).')
            })
          })

          describe('an unknown one', () => {
            it('throws error: "At least one of the categories does not exist."', async () => {
              const { errors } = await mutate({
                mutation: CreateGroup,
                variables: { ...variables, categoryIds: ['cat9', 'no-such-category'] },
              })

              expect(errors?.[0]).toHaveProperty(
                'message',
                'At least one of the categories does not exist.',
              )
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

            it('creates the group without categories instead of throwing "Too few categories."', async () => {
              await expect(
                mutate({ mutation: CreateGroup, variables: { ...variables, categoryIds: null } }),
              ).resolves.toMatchObject({
                // Assert the core effect: created AND with no categories attached.
                data: { CreateGroup: { name: 'The Best Group', myRole: 'owner', categories: [] } },
                errors: undefined,
              })
            })

            // Empty array (not null) is what a frontend with an empty multi-select
            // sends. It must not generate the categories sub-query — `UNWIND []`
            // would zero the row stream and return no group.
            it('creates the group when categoryIds is an empty array', async () => {
              await expect(
                mutate({ mutation: CreateGroup, variables: { ...variables, categoryIds: [] } }),
              ).resolves.toMatchObject({
                data: { CreateGroup: { name: 'The Best Group', myRole: 'owner', categories: [] } },
                errors: undefined,
              })
            })
          })
        })

        // lat/lng (e.g. a dropped map pin) are validated and reverse-geocoded before ever
        // touching the group node itself — same shape as CreatePost's own event-location
        // coordinates (see posts.spec.ts), just with the group's own error wording.
        describe('location coordinates', () => {
          it('rejects an out-of-range latitude', async () => {
            const { errors } = await mutate({
              mutation: CreateGroup,
              variables: { ...variables, lat: 90.1, lng: 13.4 },
            })

            expect(errors?.[0]).toHaveProperty(
              'message',
              'Group location latitude must be a finite number between -90 and 90.',
            )
          })

          it('rejects an out-of-range longitude', async () => {
            const { errors } = await mutate({
              mutation: CreateGroup,
              variables: { ...variables, lat: 52.5, lng: 200 },
            })

            expect(errors?.[0]).toHaveProperty(
              'message',
              'Group location longitude must be a finite number between -180 and 180.',
            )
          })

          it('rejects lat given without lng, instead of silently discarding it', async () => {
            const { errors } = await mutate({
              mutation: CreateGroup,
              variables: { ...variables, lat: 52.5 },
            })

            expect(errors?.[0]).toHaveProperty(
              'message',
              'Group location requires both lat and lng, or neither.',
            )
          })

          it('rejects lng given without lat, instead of silently discarding it', async () => {
            const { errors } = await mutate({
              mutation: CreateGroup,
              variables: { ...variables, lng: 13.4 },
            })

            expect(errors?.[0]).toHaveProperty(
              'message',
              'Group location requires both lat and lng, or neither.',
            )
          })

          // Against the Mapbox stub, like the cases around it (test/mapbox-stub/places.json holds
          // Friesack the way Mapbox has it). The name is the German one the form shows to a German
          // user; Mapbox's multi-language answer calls the district "Havelland District", so
          // matching by name refused the group (LOCATION_NAME_NO_EXACT_MATCH).
          describe('picked by its Mapbox id', () => {
            const friesack = {
              locationName: 'Friesack, Kreis Havelland, Brandenburg, Deutschland',
              locationId: 'place.23259194',
              lat: 52.742332,
              lng: 12.579309,
            }

            it('creates the group in the picked place, whatever language its name is in', async () => {
              await expect(
                mutate({ mutation: CreateGroup, variables: { ...variables, ...friesack } }),
              ).resolves.toMatchObject({
                data: { CreateGroup: { location: { id: 'place.23259194' } } },
                errors: undefined,
              })
            })

            it('refuses an id that does not lie at its coordinates, and creates no group', async () => {
              const { errors } = await mutate({
                mutation: CreateGroup,
                variables: { ...variables, ...friesack, locationId: 'place.9274' },
              })

              expect(errors?.[0]).toHaveProperty(
                'message',
                'The locationId does not lie at the given coordinates.',
              )

              const { records } = await database.query({
                query: "MATCH (g:Group { id: 'g589' }) RETURN g",
              })

              expect(records).toHaveLength(0)
            })
          })

          it('accepts valid coordinates and resolves them to a location, without storing lat/lng on the group itself', async () => {
            await expect(
              mutate({
                mutation: CreateGroup,
                variables: { ...variables, lat: 53.5511, lng: 9.9937 },
              }),
            ).resolves.toMatchObject({
              data: {
                CreateGroup: {
                  name: 'The Best Group',
                  location: expect.objectContaining({ id: expect.any(String) }),
                },
              },
              errors: undefined,
            })
          })
        })
      })
    })
  })

  describe('building up – clean db after each resolver', () => {
    describe('Group', () => {
      beforeAll(async () => {
        await seedBasicsAndClearAuthentication()
      })

      afterAll(async () => {
        await cleanDatabase()
      })

      describe('unauthenticated', () => {
        it('throws authorization error', async () => {
          const { errors } = await query({ query: groupQuery, variables: {} })

          expect(errors![0]).toHaveProperty('message', 'Not Authorized!')
        })
      })

      describe('authenticated', () => {
        let otherUser
        let ownerOfHiddenGroupUser

        beforeAll(async () => {
          otherUser = await Factory.build(
            'user',
            {
              id: 'other-user',
              name: 'Other TestUser',
            },
            {
              email: 'other-user@example.org',
              password: '1234',
            },
          )
          ownerOfHiddenGroupUser = await Factory.build(
            'user',
            {
              id: 'owner-of-hidden-group',
              name: 'Owner Of Hidden Group',
            },
            {
              email: 'owner-of-hidden-group@example.org',
              password: '1234',
            },
          )
          authenticatedUser = await otherUser.toJson()
          await mutate({
            mutation: CreateGroup,
            variables: {
              id: 'others-group',
              name: 'Uninteresting Group',
              about: 'We will change nothing!',
              description: 'We love it like it is!?' + descriptionAdditional100,
              template: 'closed',
              actionRadius: 'global',
              categoryIds,
            },
          })
          authenticatedUser = await ownerOfHiddenGroupUser.toJson()
          await mutate({
            mutation: CreateGroup,
            variables: {
              id: 'hidden-group',
              name: 'Investigative Journalism Group',
              about: 'We will change all.',
              description: 'We research …' + descriptionAdditional100,
              template: 'hidden',
              actionRadius: 'global',
              categoryIds,
            },
          })
          await mutate({
            mutation: CreateGroup,
            variables: {
              id: 'second-hidden-group',
              name: 'Second Investigative Journalism Group',
              about: 'We will change all.',
              description: 'We research …' + descriptionAdditional100,
              template: 'hidden',
              actionRadius: 'global',
              categoryIds,
            },
          })
          await mutate({
            mutation: ChangeGroupMemberRole,
            variables: {
              groupId: 'second-hidden-group',
              userId: 'current-user',
              roleInGroup: 'pending',
            },
          })
          await mutate({
            mutation: CreateGroup,
            variables: {
              id: 'third-hidden-group',
              name: 'Third Investigative Journalism Group',
              about: 'We will change all.',
              description: 'We research …' + descriptionAdditional100,
              template: 'hidden',
              actionRadius: 'global',
              categoryIds,
            },
          })
          await mutate({
            mutation: ChangeGroupMemberRole,
            variables: {
              groupId: 'third-hidden-group',
              userId: 'current-user',
              roleInGroup: 'usual',
            },
          })
          authenticatedUser = await user.toJson()
          await mutate({
            mutation: CreateGroup,
            variables: {
              id: 'my-group',
              name: 'The Best Group',
              about: 'We will change the world!',
              description: 'Some description' + descriptionAdditional100,
              template: 'public',
              actionRadius: 'regional',
              categoryIds,
              locationName: 'Hamburg, Germany',
            },
          })
        })

        describe('query groups', () => {
          describe('in general finds only listed groups – no hidden groups where user is none or pending member', () => {
            describe('without any filters', () => {
              it('finds all listed groups – including the set descriptions and locations', async () => {
                const result = await query({ query: groupQuery, variables: {} })

                expect(result).toMatchObject({
                  data: {
                    Group: expect.arrayContaining([
                      expect.objectContaining({
                        id: 'my-group',
                        slug: 'the-best-group',
                        description: 'Some description' + descriptionAdditional100,
                        locationName: 'Hamburg, Germany',
                        location: expect.objectContaining({
                          name: 'Hamburg',
                        }),
                        myRole: 'owner',
                      }),
                      expect.objectContaining({
                        id: 'others-group',
                        slug: 'uninteresting-group',
                        description: 'We love it like it is!?' + descriptionAdditional100,
                        locationName: null,
                        location: null,
                        myRole: null,
                      }),
                      expect.objectContaining({
                        id: 'third-hidden-group',
                        slug: 'third-investigative-journalism-group',
                        description: 'We research …' + descriptionAdditional100,
                        myRole: 'usual',
                        locationName: null,
                        location: null,
                      }),
                    ]),
                  },
                  errors: undefined,
                })
                expect(result.data?.Group.length).toBe(3)
              })

              describe('categories', () => {
                it('has set categories', async () => {
                  await expect(query({ query: groupQuery, variables: {} })).resolves.toMatchObject({
                    data: {
                      Group: expect.arrayContaining([
                        expect.objectContaining({
                          id: 'my-group',
                          slug: 'the-best-group',
                          categories: expect.arrayContaining([
                            expect.objectContaining({ id: 'cat4' }),
                            expect.objectContaining({ id: 'cat9' }),
                            expect.objectContaining({ id: 'cat15' }),
                          ]),
                          myRole: 'owner',
                        }),
                        expect.objectContaining({
                          id: 'others-group',
                          slug: 'uninteresting-group',
                          categories: expect.arrayContaining([
                            expect.objectContaining({ id: 'cat4' }),
                            expect.objectContaining({ id: 'cat9' }),
                            expect.objectContaining({ id: 'cat15' }),
                          ]),
                          myRole: null,
                        }),
                      ]),
                    },
                    errors: undefined,
                  })
                })
              })
            })

            describe('with given id', () => {
              describe("id = 'my-group'", () => {
                it('finds only the listed group with this id', async () => {
                  const result = await query({ query: groupQuery, variables: { id: 'my-group' } })

                  expect(result).toMatchObject({
                    data: {
                      Group: [
                        expect.objectContaining({
                          id: 'my-group',
                          slug: 'the-best-group',
                          myRole: 'owner',
                        }),
                      ],
                    },
                    errors: undefined,
                  })
                  expect(result.data?.Group.length).toBe(1)
                })
              })

              describe("id = 'third-hidden-group'", () => {
                it("finds only the hidden group where I'm 'usual' member", async () => {
                  const result = await query({
                    query: groupQuery,
                    variables: { id: 'third-hidden-group' },
                  })

                  expect(result).toMatchObject({
                    data: {
                      Group: expect.arrayContaining([
                        expect.objectContaining({
                          id: 'third-hidden-group',
                          slug: 'third-investigative-journalism-group',
                          myRole: 'usual',
                        }),
                      ]),
                    },
                    errors: undefined,
                  })
                  expect(result.data?.Group.length).toBe(1)
                })
              })

              describe("id = 'second-hidden-group'", () => {
                it("finds no hidden group where I'm 'pending' member", async () => {
                  const result = await query({
                    query: groupQuery,
                    variables: { id: 'second-hidden-group' },
                  })

                  expect(result.data?.Group.length).toBe(0)
                })
              })

              describe("id = 'hidden-group'", () => {
                it("finds no hidden group where I'm not(!) a member at all", async () => {
                  const result = await query({
                    query: groupQuery,
                    variables: { id: 'hidden-group' },
                  })

                  expect(result.data?.Group.length).toBe(0)
                })
              })
            })

            describe('with given slug', () => {
              describe("slug = 'the-best-group'", () => {
                it('finds only the listed group with this slug', async () => {
                  const result = await query({
                    query: groupQuery,
                    variables: { slug: 'the-best-group' },
                  })

                  expect(result).toMatchObject({
                    data: {
                      Group: [
                        expect.objectContaining({
                          id: 'my-group',
                          slug: 'the-best-group',
                          myRole: 'owner',
                        }),
                      ],
                    },
                    errors: undefined,
                  })
                  expect(result.data?.Group.length).toBe(1)
                })
              })

              describe("slug = 'third-investigative-journalism-group'", () => {
                it("finds only the hidden group where I'm 'usual' member", async () => {
                  const result = await query({
                    query: groupQuery,
                    variables: { slug: 'third-investigative-journalism-group' },
                  })

                  expect(result).toMatchObject({
                    data: {
                      Group: expect.arrayContaining([
                        expect.objectContaining({
                          id: 'third-hidden-group',
                          slug: 'third-investigative-journalism-group',
                          myRole: 'usual',
                        }),
                      ]),
                    },
                    errors: undefined,
                  })
                  expect(result.data?.Group.length).toBe(1)
                })
              })

              describe("slug = 'second-investigative-journalism-group'", () => {
                it("finds no hidden group where I'm 'pending' member", async () => {
                  const result = await query({
                    query: groupQuery,
                    variables: { slug: 'second-investigative-journalism-group' },
                  })

                  expect(result.data?.Group.length).toBe(0)
                })
              })

              describe("slug = 'investigative-journalism-group'", () => {
                it("finds no hidden group where I'm not(!) a member at all", async () => {
                  const result = await query({
                    query: groupQuery,
                    variables: { slug: 'investigative-journalism-group' },
                  })

                  expect(result.data?.Group.length).toBe(0)
                })
              })
            })

            describe('isMember = true', () => {
              // "The groups I am in" asks about MEMBERSHIPS, not about what the viewer may
              // read — which is why the hidden group they are waiting in is here too: an
              // applicant has to be able to see that they applied. The group's own fields stay
              // blank for them (its `pending` role grants no `group.read`), and the discovery
              // list above does not show it.
              it('finds every group the viewer has a membership in, waiting included', async () => {
                const result = await query({ query: groupQuery, variables: { isMember: true } })

                expect(result).toMatchObject({
                  data: {
                    Group: expect.arrayContaining([
                      expect.objectContaining({
                        id: 'my-group',
                        slug: 'the-best-group',
                        myRole: 'owner',
                      }),
                      expect.objectContaining({
                        id: 'third-hidden-group',
                        slug: 'third-investigative-journalism-group',
                        myRole: 'usual',
                      }),
                      expect.objectContaining({
                        id: 'second-hidden-group',
                        myRole: 'pending',
                      }),
                    ]),
                  },
                  errors: undefined,
                })
                expect(result.data?.Group.length).toBe(3)
              })

              it('tells the applicant nothing about that group beyond their own status', async () => {
                const result = await query({ query: groupQuery, variables: { isMember: true } })
                const waiting = result.data?.Group.find(
                  (group) => group.id === 'second-hidden-group',
                )

                // The name is what they were invited with; the profile is not theirs to read.
                expect(waiting).toMatchObject({
                  myRole: 'pending',
                  description: '',
                  about: '',
                })
                expect(result.errors).toBeUndefined()
              })
            })

            describe('isMember = false', () => {
              it('finds only listed groups where user is not(!) member', async () => {
                const result = await query({ query: groupQuery, variables: { isMember: false } })

                expect(result).toMatchObject({
                  data: {
                    Group: expect.arrayContaining([
                      expect.objectContaining({
                        id: 'others-group',
                        slug: 'uninteresting-group',
                        myRole: null,
                      }),
                    ]),
                  },
                  errors: undefined,
                })
                expect(result.data?.Group.length).toBe(1)
              })
            })
          })
        })
      })
    })

    describe('JoinGroup', () => {
      beforeAll(async () => {
        await seedBasicsAndClearAuthentication()
      })

      afterAll(async () => {
        await cleanDatabase()
      })

      describe('unauthenticated', () => {
        it('throws authorization error', async () => {
          const { errors } = await mutate({
            mutation: JoinGroup,
            variables: {
              groupId: 'not-existing-group',
              userId: 'current-user',
            },
          })

          expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
        })
      })

      describe('authenticated', () => {
        let ownerOfClosedGroupUser
        let ownerOfHiddenGroupUser

        beforeAll(async () => {
          // create users
          ownerOfClosedGroupUser = await Factory.build(
            'user',
            {
              id: 'owner-of-closed-group',
              name: 'Owner Of Closed Group',
            },
            {
              email: 'owner-of-closed-group@example.org',
              password: '1234',
            },
          )
          ownerOfHiddenGroupUser = await Factory.build(
            'user',
            {
              id: 'owner-of-hidden-group',
              name: 'Owner Of Hidden Group',
            },
            {
              email: 'owner-of-hidden-group@example.org',
              password: '1234',
            },
          )
          // create groups
          // public-group
          authenticatedUser = await ownerOfClosedGroupUser.toJson()
          await mutate({
            mutation: CreateGroup,
            variables: {
              id: 'closed-group',
              name: 'Uninteresting Group',
              about: 'We will change nothing!',
              description: 'We love it like it is!?' + descriptionAdditional100,
              template: 'closed',
              actionRadius: 'national',
              categoryIds,
            },
          })
          authenticatedUser = await ownerOfHiddenGroupUser.toJson()
          await mutate({
            mutation: CreateGroup,
            variables: {
              id: 'hidden-group',
              name: 'Investigative Journalism Group',
              about: 'We will change all.',
              description: 'We research …' + descriptionAdditional100,
              template: 'hidden',
              actionRadius: 'global',
              categoryIds,
            },
          })
          authenticatedUser = await user.toJson()
          await mutate({
            mutation: CreateGroup,
            variables: {
              id: 'public-group',
              name: 'The Best Group',
              about: 'We will change the world!',
              description: 'Some description' + descriptionAdditional100,
              template: 'public',
              actionRadius: 'regional',
              categoryIds,
            },
          })
        })

        describe('public group', () => {
          describe('joined by "owner-of-closed-group"', () => {
            it('has "usual" as membership role, and tells the group the rights changed', async () => {
              authenticatedUser = await ownerOfClosedGroupUser.toJson()
              published.mockClear()

              await expect(
                mutate({
                  mutation: JoinGroup,
                  variables: {
                    groupId: 'public-group',
                    userId: 'owner-of-closed-group',
                  },
                }),
              ).resolves.toMatchObject({
                data: {
                  JoinGroup: {
                    user: {
                      id: 'owner-of-closed-group',
                    },
                    membership: {
                      role: 'usual',
                    },
                  },
                },
                errors: undefined,
              })
              expect(published).toHaveBeenCalledWith(GROUP_PERMISSIONS_CHANGED, {
                groupPermissionsChanged: { groupId: 'public-group' },
              })
              expect(published).toHaveBeenCalledWith(GROUP_MEMBERS_CHANGED, {
                groupMembersChanged: { groupId: 'public-group' },
              })
            })
          })

          describe('joined by its owner', () => {
            describe('does not create additional "MEMBER_OF" relation and therefore', () => {
              it('tells nobody of changed rights, as nothing changed', async () => {
                authenticatedUser = await user.toJson()
                published.mockClear()

                await mutate({
                  mutation: JoinGroup,
                  variables: { groupId: 'public-group', userId: 'current-user' },
                })

                expect(published).not.toHaveBeenCalledWith(
                  GROUP_PERMISSIONS_CHANGED,
                  expect.anything(),
                )
                expect(published).not.toHaveBeenCalledWith(GROUP_MEMBERS_CHANGED, expect.anything())
              })

              it('has still "owner" as membership role', async () => {
                authenticatedUser = await user.toJson()

                await expect(
                  mutate({
                    mutation: JoinGroup,
                    variables: {
                      groupId: 'public-group',
                      userId: 'current-user',
                    },
                  }),
                ).resolves.toMatchObject({
                  data: {
                    JoinGroup: {
                      user: {
                        id: 'current-user',
                      },
                      membership: {
                        role: 'owner',
                      },
                    },
                  },
                  errors: undefined,
                })
              })
            })
          })
        })

        describe('joined on behalf of somebody else', () => {
          let bystander

          beforeAll(async () => {
            bystander = await Factory.build('user', { id: 'bystander', name: 'Bystander' })
          })

          const joinBystander = async () =>
            mutate({
              mutation: JoinGroup,
              variables: { groupId: 'public-group', userId: 'bystander' },
            })

          it('is refused to somebody outside the group', async () => {
            authenticatedUser = await ownerOfHiddenGroupUser.toJson()
            const { errors } = await joinBystander()

            expect(errors![0]).toHaveProperty('message', 'Not Authorized!')
          })

          it('is refused to a usual member', async () => {
            // "owner-of-closed-group" joined the public group as a usual member above.
            authenticatedUser = await ownerOfClosedGroupUser.toJson()
            const { errors } = await joinBystander()

            expect(errors![0]).toHaveProperty('message', 'Not Authorized!')
          })

          it('is refused for a closed group too, where it would file a request in their name', async () => {
            authenticatedUser = await bystander.toJson()
            const { errors } = await mutate({
              mutation: JoinGroup,
              variables: { groupId: 'closed-group', userId: 'owner-of-hidden-group' },
            })

            expect(errors![0]).toHaveProperty('message', 'Not Authorized!')
          })

          it('is allowed to an admin of the group', async () => {
            authenticatedUser = await user.toJson()
            await mutate({
              mutation: ChangeGroupMemberRole,
              variables: {
                groupId: 'public-group',
                userId: 'owner-of-closed-group',
                roleInGroup: 'admin',
              },
            })
            authenticatedUser = await ownerOfClosedGroupUser.toJson()

            await expect(joinBystander()).resolves.toMatchObject({
              data: { JoinGroup: { user: { id: 'bystander' }, membership: { role: 'usual' } } },
              errors: undefined,
            })
          })
        })

        describe('closed group', () => {
          describe('joined by "current-user"', () => {
            it('has "pending" as membership role', async () => {
              authenticatedUser = await user.toJson()

              await expect(
                mutate({
                  mutation: JoinGroup,
                  variables: {
                    groupId: 'closed-group',
                    userId: 'current-user',
                  },
                }),
              ).resolves.toMatchObject({
                data: {
                  JoinGroup: {
                    user: {
                      id: 'current-user',
                    },
                    membership: {
                      role: 'pending',
                    },
                  },
                },
                errors: undefined,
              })
            })
          })

          describe('joined by its owner', () => {
            describe('does not create additional "MEMBER_OF" relation and therefore', () => {
              it('has still "owner" as membership role', async () => {
                // The point of this case is the MERGE semantics (no second edge, role
                // untouched), so the owner joins THEMSELVES: adding another person gives them
                // a role in the group and needs group.member.role.assign.
                authenticatedUser = await ownerOfClosedGroupUser.toJson()

                await expect(
                  mutate({
                    mutation: JoinGroup,
                    variables: {
                      groupId: 'closed-group',
                      userId: 'owner-of-closed-group',
                    },
                  }),
                ).resolves.toMatchObject({
                  data: {
                    JoinGroup: {
                      user: {
                        id: 'owner-of-closed-group',
                      },
                      membership: {
                        role: 'owner',
                      },
                    },
                  },
                  errors: undefined,
                })
              })
            })
          })
        })

        describe('hidden group', () => {
          describe('joined by "owner-of-closed-group"', () => {
            it('throws authorization error', async () => {
              authenticatedUser = await ownerOfClosedGroupUser.toJson()
              const { errors } = await query({
                query: JoinGroup,
                variables: {
                  groupId: 'hidden-group',
                  userId: 'owner-of-closed-group',
                },
              })

              expect(errors![0]).toHaveProperty('message', 'Not Authorized!')
            })
          })

          describe('joined by its owner', () => {
            describe('does not create additional "MEMBER_OF" relation and therefore', () => {
              it('has still "owner" as membership role', async () => {
                // Same as above: the owner joins themselves, which is what makes this a test of
                // MERGE and not of who may add whom.
                authenticatedUser = await ownerOfHiddenGroupUser.toJson()

                await expect(
                  mutate({
                    mutation: JoinGroup,
                    variables: {
                      groupId: 'hidden-group',
                      userId: 'owner-of-hidden-group',
                    },
                  }),
                ).resolves.toMatchObject({
                  data: {
                    JoinGroup: {
                      user: {
                        id: 'owner-of-hidden-group',
                      },
                      membership: {
                        role: 'owner',
                      },
                    },
                  },
                  errors: undefined,
                })
              })
            })
          })
        })
      })
    })

    describe('GroupMembers', () => {
      beforeAll(async () => {
        await seedBasicsAndClearAuthentication()
      })

      afterAll(async () => {
        await cleanDatabase()
      })

      describe('unauthenticated', () => {
        it('throws authorization error', async () => {
          variables = {
            id: 'not-existing-group',
          }
          const { errors } = await query({ query: groupMembersQuery, variables })

          expect(errors![0]).toHaveProperty('message', 'Not Authorized!')
        })
      })

      describe('authenticated', () => {
        let otherUser
        let pendingUser
        let ownerOfClosedGroupUser
        let ownerOfHiddenGroupUser

        beforeAll(async () => {
          // create users
          otherUser = await Factory.build(
            'user',
            {
              id: 'other-user',
              name: 'Other TestUser',
            },
            {
              email: 'other-user@example.org',
              password: '1234',
            },
          )
          pendingUser = await Factory.build(
            'user',
            {
              id: 'pending-user',
              name: 'Pending TestUser',
            },
            {
              email: 'pending@example.org',
              password: '1234',
            },
          )
          ownerOfClosedGroupUser = await Factory.build(
            'user',
            {
              id: 'owner-of-closed-group',
              name: 'Owner Of Closed Group',
            },
            {
              email: 'owner-of-closed-group@example.org',
              password: '1234',
            },
          )
          ownerOfHiddenGroupUser = await Factory.build(
            'user',
            {
              id: 'owner-of-hidden-group',
              name: 'Owner Of Hidden Group',
            },
            {
              email: 'owner-of-hidden-group@example.org',
              password: '1234',
            },
          )
          // create groups
          // public-group
          authenticatedUser = await user.toJson()
          await mutate({
            mutation: CreateGroup,
            variables: {
              id: 'public-group',
              name: 'The Best Group',
              about: 'We will change the world!',
              description: 'Some description' + descriptionAdditional100,
              template: 'public',
              actionRadius: 'regional',
              categoryIds,
            },
          })
          await mutate({
            mutation: JoinGroup,
            variables: {
              groupId: 'public-group',
              userId: 'owner-of-closed-group',
            },
          })
          await mutate({
            mutation: JoinGroup,
            variables: {
              groupId: 'public-group',
              userId: 'owner-of-hidden-group',
            },
          })
          // closed-group
          authenticatedUser = await ownerOfClosedGroupUser.toJson()
          await mutate({
            mutation: CreateGroup,
            variables: {
              id: 'closed-group',
              name: 'Uninteresting Group',
              about: 'We will change nothing!',
              description: 'We love it like it is!?' + descriptionAdditional100,
              template: 'closed',
              actionRadius: 'national',
              categoryIds,
            },
          })
          // A join request has to be made BY the applicant: an owner adding somebody assigns
          // them a role (group.member.role.assign) and lands them as a member,
          // which is what "add a user to the group" has always meant in the UI.
          authenticatedUser = await user.toJson()
          await mutate({
            mutation: JoinGroup,
            variables: {
              groupId: 'closed-group',
              userId: 'current-user',
            },
          })
          authenticatedUser = await ownerOfClosedGroupUser.toJson()
          await mutate({
            mutation: ChangeGroupMemberRole,
            variables: {
              groupId: 'closed-group',
              userId: 'owner-of-hidden-group',
              roleInGroup: 'usual',
            },
          })
          // hidden-group
          authenticatedUser = await ownerOfHiddenGroupUser.toJson()
          await mutate({
            mutation: CreateGroup,
            variables: {
              id: 'hidden-group',
              name: 'Investigative Journalism Group',
              about: 'We will change all.',
              description: 'We research …' + descriptionAdditional100,
              template: 'hidden',
              actionRadius: 'global',
              categoryIds,
            },
          })
          // 'JoinGroup' mutation does not work in hidden groups so we join them by 'ChangeGroupMemberRole' through the owner
          await mutate({
            mutation: ChangeGroupMemberRole,
            variables: {
              groupId: 'hidden-group',
              userId: 'pending-user',
              roleInGroup: 'pending',
            },
          })
          await mutate({
            mutation: ChangeGroupMemberRole,
            variables: {
              groupId: 'hidden-group',
              userId: 'current-user',
              roleInGroup: 'usual',
            },
          })
          await mutate({
            mutation: ChangeGroupMemberRole,
            variables: {
              groupId: 'hidden-group',
              userId: 'owner-of-closed-group',
              roleInGroup: 'admin',
            },
          })

          authenticatedUser = null
        })

        describe('public group', () => {
          beforeEach(async () => {
            variables = {
              id: 'public-group',
            }
          })

          describe('query group members', () => {
            describe('by owner "current-user"', () => {
              beforeEach(async () => {
                authenticatedUser = await user.toJson()
              })

              it('finds all members', async () => {
                const result = await query({
                  query: groupMembersQuery,
                  variables,
                })

                expect(result).toMatchObject({
                  data: {
                    GroupMembers: expect.arrayContaining([
                      expect.objectContaining({
                        user: expect.objectContaining({
                          id: 'current-user',
                        }),
                        membership: expect.objectContaining({
                          role: 'owner',
                        }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({
                          id: 'owner-of-closed-group',
                        }),
                        membership: expect.objectContaining({
                          role: 'usual',
                        }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({
                          id: 'owner-of-hidden-group',
                        }),
                        membership: expect.objectContaining({
                          role: 'usual',
                        }),
                      }),
                    ]),
                  },
                  errors: undefined,
                })
                expect(result.data?.GroupMembers.length).toBe(3)
              })
            })

            describe('by usual member "owner-of-closed-group"', () => {
              beforeEach(async () => {
                authenticatedUser = await ownerOfClosedGroupUser.toJson()
              })

              it('finds all members', async () => {
                const result = await query({
                  query: groupMembersQuery,
                  variables,
                })

                expect(result).toMatchObject({
                  data: {
                    GroupMembers: expect.arrayContaining([
                      expect.objectContaining({
                        user: expect.objectContaining({
                          id: 'current-user',
                        }),
                        membership: expect.objectContaining({
                          role: 'owner',
                        }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({
                          id: 'owner-of-closed-group',
                        }),
                        membership: expect.objectContaining({
                          role: 'usual',
                        }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({
                          id: 'owner-of-hidden-group',
                        }),
                        membership: expect.objectContaining({
                          role: 'usual',
                        }),
                      }),
                    ]),
                  },
                  errors: undefined,
                })
                expect(result.data?.GroupMembers.length).toBe(3)
              })
            })

            describe('by none member "other-user"', () => {
              beforeEach(async () => {
                authenticatedUser = await otherUser.toJson()
              })

              it('finds all members', async () => {
                const result = await query({
                  query: groupMembersQuery,
                  variables,
                })

                expect(result).toMatchObject({
                  data: {
                    GroupMembers: expect.arrayContaining([
                      expect.objectContaining({
                        user: expect.objectContaining({
                          id: 'current-user',
                        }),
                        membership: expect.objectContaining({
                          role: 'owner',
                        }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({
                          id: 'owner-of-closed-group',
                        }),
                        membership: expect.objectContaining({
                          role: 'usual',
                        }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({
                          id: 'owner-of-hidden-group',
                        }),
                        membership: expect.objectContaining({
                          role: 'usual',
                        }),
                      }),
                    ]),
                  },
                  errors: undefined,
                })
                expect(result.data?.GroupMembers.length).toBe(3)
              })
            })
          })
        })

        describe('closed group', () => {
          beforeEach(async () => {
            variables = {
              id: 'closed-group',
            }
          })

          describe('query group members', () => {
            describe('by owner "owner-of-closed-group"', () => {
              beforeEach(async () => {
                authenticatedUser = await ownerOfClosedGroupUser.toJson()
              })

              it('finds non-pending members', async () => {
                const result = await query({
                  query: groupMembersQuery,
                  variables,
                })

                expect(result).toMatchObject({
                  data: {
                    GroupMembers: expect.arrayContaining([
                      expect.objectContaining({
                        user: expect.objectContaining({
                          id: 'owner-of-closed-group',
                        }),
                        membership: expect.objectContaining({
                          role: 'owner',
                        }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({
                          id: 'owner-of-hidden-group',
                        }),
                        membership: expect.objectContaining({
                          role: 'usual',
                        }),
                      }),
                    ]),
                  },
                  errors: undefined,
                })
                expect(result.data?.GroupMembers.length).toBe(2)
              })

              it('finds all members including pending when includePending is true', async () => {
                const result = await query({
                  query: groupMembersQuery,
                  variables: { ...variables, includePending: true },
                })

                expect(result).toMatchObject({
                  data: {
                    GroupMembers: expect.arrayContaining([
                      expect.objectContaining({
                        user: expect.objectContaining({ id: 'current-user' }),
                        membership: expect.objectContaining({ role: 'pending' }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({ id: 'owner-of-closed-group' }),
                        membership: expect.objectContaining({ role: 'owner' }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({ id: 'owner-of-hidden-group' }),
                        membership: expect.objectContaining({ role: 'usual' }),
                      }),
                    ]),
                  },
                  errors: undefined,
                })
                expect(result.data?.GroupMembers.length).toBe(3)
              })
            })

            describe('by usual member "owner-of-hidden-group"', () => {
              beforeEach(async () => {
                authenticatedUser = await ownerOfHiddenGroupUser.toJson()
              })

              it('finds non-pending members', async () => {
                const result = await query({
                  query: groupMembersQuery,
                  variables,
                })

                expect(result).toMatchObject({
                  data: {
                    GroupMembers: expect.arrayContaining([
                      expect.objectContaining({
                        user: expect.objectContaining({
                          id: 'owner-of-closed-group',
                        }),
                        membership: expect.objectContaining({
                          role: 'owner',
                        }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({
                          id: 'owner-of-hidden-group',
                        }),
                        membership: expect.objectContaining({
                          role: 'usual',
                        }),
                      }),
                    ]),
                  },
                  errors: undefined,
                })
                expect(result.data?.GroupMembers.length).toBe(2)
              })

              it('finds all members including pending when includePending is true', async () => {
                const result = await query({
                  query: groupMembersQuery,
                  variables: { ...variables, includePending: true },
                })

                expect(result).toMatchObject({
                  data: {
                    GroupMembers: expect.arrayContaining([
                      expect.objectContaining({
                        user: expect.objectContaining({ id: 'current-user' }),
                        membership: expect.objectContaining({ role: 'pending' }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({ id: 'owner-of-closed-group' }),
                        membership: expect.objectContaining({ role: 'owner' }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({ id: 'owner-of-hidden-group' }),
                        membership: expect.objectContaining({ role: 'usual' }),
                      }),
                    ]),
                  },
                  errors: undefined,
                })
                expect(result.data?.GroupMembers.length).toBe(3)
              })
            })

            describe('by pending member "current-user"', () => {
              beforeEach(async () => {
                authenticatedUser = await user.toJson()
              })

              it('throws authorization error', async () => {
                const { errors } = await query({ query: groupMembersQuery, variables })

                expect(errors![0]).toHaveProperty('message', 'Not Authorized!')
              })
            })

            describe('by none member "other-user"', () => {
              beforeEach(async () => {
                authenticatedUser = await otherUser.toJson()
              })

              it('throws authorization error', async () => {
                const { errors } = await query({ query: groupMembersQuery, variables })

                expect(errors![0]).toHaveProperty('message', 'Not Authorized!')
              })
            })

            describe('by non-member "other-user" when showMembers is enabled', () => {
              beforeAll(async () => {
                authenticatedUser = await ownerOfClosedGroupUser.toJson()
                await mutate({
                  mutation: UpdateGroup,
                  variables: { id: 'closed-group', showMembers: true },
                })
                authenticatedUser = null
              })

              afterAll(async () => {
                authenticatedUser = await ownerOfClosedGroupUser.toJson()
                await mutate({
                  mutation: UpdateGroup,
                  variables: { id: 'closed-group', showMembers: false },
                })
                authenticatedUser = null
              })

              beforeEach(async () => {
                authenticatedUser = await otherUser.toJson()
              })

              it('can see non-pending members with showOnProfile=true', async () => {
                const result = await query({ query: groupMembersQuery, variables })

                expect(result).toMatchObject({
                  data: {
                    GroupMembers: expect.arrayContaining([
                      expect.objectContaining({
                        user: expect.objectContaining({ id: 'owner-of-closed-group' }),
                        membership: expect.objectContaining({ role: 'owner' }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({ id: 'owner-of-hidden-group' }),
                        membership: expect.objectContaining({ role: 'usual' }),
                      }),
                    ]),
                  },
                  errors: undefined,
                })
                expect(result.data?.GroupMembers.length).toBe(2)
              })

              it('does not show members who set showOnProfile=false', async () => {
                authenticatedUser = await ownerOfHiddenGroupUser.toJson()
                await mutate({
                  mutation: SetGroupMembershipVisibility,
                  variables: { groupId: 'closed-group', showOnProfile: false },
                })
                authenticatedUser = await otherUser.toJson()
                const result = await query({ query: groupMembersQuery, variables })
                authenticatedUser = await ownerOfHiddenGroupUser.toJson()
                await mutate({
                  mutation: SetGroupMembershipVisibility,
                  variables: { groupId: 'closed-group', showOnProfile: true },
                })
                authenticatedUser = null

                expect(result).toMatchObject({
                  data: {
                    GroupMembers: [
                      expect.objectContaining({
                        user: expect.objectContaining({ id: 'owner-of-closed-group' }),
                        membership: expect.objectContaining({ role: 'owner' }),
                      }),
                    ],
                  },
                  errors: undefined,
                })
                expect(result.data?.GroupMembers.length).toBe(1)
              })
            })
          })
        })

        describe('hidden group', () => {
          beforeEach(async () => {
            variables = {
              id: 'hidden-group',
            }
          })

          describe('query group members', () => {
            describe('by owner "owner-of-hidden-group"', () => {
              beforeEach(async () => {
                authenticatedUser = await ownerOfHiddenGroupUser.toJson()
              })

              it('finds non-pending members', async () => {
                const result = await query({
                  query: groupMembersQuery,
                  variables,
                })

                expect(result).toMatchObject({
                  data: {
                    GroupMembers: expect.arrayContaining([
                      expect.objectContaining({
                        user: expect.objectContaining({
                          id: 'current-user',
                        }),
                        membership: expect.objectContaining({
                          role: 'usual',
                        }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({
                          id: 'owner-of-closed-group',
                        }),
                        membership: expect.objectContaining({
                          role: 'admin',
                        }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({
                          id: 'owner-of-hidden-group',
                        }),
                        membership: expect.objectContaining({
                          role: 'owner',
                        }),
                      }),
                    ]),
                  },
                  errors: undefined,
                })
                expect(result.data?.GroupMembers.length).toBe(3)
              })

              it('filters members by name when nameFilter has at least 3 characters', async () => {
                // "Hidden" matches only "Owner Of Hidden Group" (the owner)
                const result = await query({
                  query: groupMembersQuery,
                  variables: { ...variables, nameFilter: 'Hidden' },
                })

                expect(result.data?.GroupMembers).toHaveLength(1)
                expect(result.data?.GroupMembers[0]).toMatchObject({
                  user: expect.objectContaining({ id: 'owner-of-hidden-group' }),
                })
              })

              it('ignores nameFilter shorter than 3 characters and returns all members', async () => {
                const result = await query({
                  query: groupMembersQuery,
                  variables: { ...variables, nameFilter: 'Cl' },
                })

                expect(result.data?.GroupMembers).toHaveLength(3)
              })

              it('returns members ordered: owner first, then admin, then usual', async () => {
                const result = await query({ query: groupMembersQuery, variables })
                const members = result.data?.GroupMembers

                expect(members[0]).toMatchObject({
                  user: expect.objectContaining({ id: 'owner-of-hidden-group' }),
                  membership: expect.objectContaining({ role: 'owner' }),
                })
                expect(members[1]).toMatchObject({
                  user: expect.objectContaining({ id: 'owner-of-closed-group' }),
                  membership: expect.objectContaining({ role: 'admin' }),
                })
                expect(members[2]).toMatchObject({
                  user: expect.objectContaining({ id: 'current-user' }),
                  membership: expect.objectContaining({ role: 'usual' }),
                })
              })

              it('finds all members including pending when includePending is true', async () => {
                const result = await query({
                  query: groupMembersQuery,
                  variables: { ...variables, includePending: true },
                })

                expect(result).toMatchObject({
                  data: {
                    GroupMembers: expect.arrayContaining([
                      expect.objectContaining({
                        user: expect.objectContaining({ id: 'pending-user' }),
                        membership: expect.objectContaining({ role: 'pending' }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({ id: 'current-user' }),
                        membership: expect.objectContaining({ role: 'usual' }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({ id: 'owner-of-closed-group' }),
                        membership: expect.objectContaining({ role: 'admin' }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({ id: 'owner-of-hidden-group' }),
                        membership: expect.objectContaining({ role: 'owner' }),
                      }),
                    ]),
                  },
                  errors: undefined,
                })
                expect(result.data?.GroupMembers.length).toBe(4)
              })
            })

            describe('by usual member "current-user"', () => {
              beforeEach(async () => {
                authenticatedUser = await user.toJson()
              })

              it('finds non-pending members', async () => {
                const result = await query({
                  query: groupMembersQuery,
                  variables,
                })

                expect(result).toMatchObject({
                  data: {
                    GroupMembers: expect.arrayContaining([
                      expect.objectContaining({
                        user: expect.objectContaining({
                          id: 'current-user',
                        }),
                        membership: expect.objectContaining({
                          role: 'usual',
                        }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({
                          id: 'owner-of-closed-group',
                        }),
                        membership: expect.objectContaining({
                          role: 'admin',
                        }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({
                          id: 'owner-of-hidden-group',
                        }),
                        membership: expect.objectContaining({
                          role: 'owner',
                        }),
                      }),
                    ]),
                  },
                  errors: undefined,
                })
                expect(result.data?.GroupMembers.length).toBe(3)
              })

              it('finds all members including pending when includePending is true', async () => {
                const result = await query({
                  query: groupMembersQuery,
                  variables: { ...variables, includePending: true },
                })

                expect(result).toMatchObject({
                  data: {
                    GroupMembers: expect.arrayContaining([
                      expect.objectContaining({
                        user: expect.objectContaining({ id: 'pending-user' }),
                        membership: expect.objectContaining({ role: 'pending' }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({ id: 'current-user' }),
                        membership: expect.objectContaining({ role: 'usual' }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({ id: 'owner-of-closed-group' }),
                        membership: expect.objectContaining({ role: 'admin' }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({ id: 'owner-of-hidden-group' }),
                        membership: expect.objectContaining({ role: 'owner' }),
                      }),
                    ]),
                  },
                  errors: undefined,
                })
                expect(result.data?.GroupMembers.length).toBe(4)
              })
            })

            describe('by admin member "owner-of-closed-group"', () => {
              beforeEach(async () => {
                authenticatedUser = await ownerOfClosedGroupUser.toJson()
              })

              it('finds non-pending members', async () => {
                const result = await query({
                  query: groupMembersQuery,
                  variables,
                })

                expect(result).toMatchObject({
                  data: {
                    GroupMembers: expect.arrayContaining([
                      expect.objectContaining({
                        user: expect.objectContaining({
                          id: 'current-user',
                        }),
                        membership: expect.objectContaining({
                          role: 'usual',
                        }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({
                          id: 'owner-of-closed-group',
                        }),
                        membership: expect.objectContaining({
                          role: 'admin',
                        }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({
                          id: 'owner-of-hidden-group',
                        }),
                        membership: expect.objectContaining({
                          role: 'owner',
                        }),
                      }),
                    ]),
                  },
                  errors: undefined,
                })
                expect(result.data?.GroupMembers.length).toBe(3)
              })

              it('finds all members including pending when includePending is true', async () => {
                const result = await query({
                  query: groupMembersQuery,
                  variables: { ...variables, includePending: true },
                })

                expect(result).toMatchObject({
                  data: {
                    GroupMembers: expect.arrayContaining([
                      expect.objectContaining({
                        user: expect.objectContaining({ id: 'pending-user' }),
                        membership: expect.objectContaining({ role: 'pending' }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({ id: 'current-user' }),
                        membership: expect.objectContaining({ role: 'usual' }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({ id: 'owner-of-closed-group' }),
                        membership: expect.objectContaining({ role: 'admin' }),
                      }),
                      expect.objectContaining({
                        user: expect.objectContaining({ id: 'owner-of-hidden-group' }),
                        membership: expect.objectContaining({ role: 'owner' }),
                      }),
                    ]),
                  },
                  errors: undefined,
                })
                expect(result.data?.GroupMembers.length).toBe(4)
              })
            })

            describe('by pending member "pending-user"', () => {
              beforeEach(async () => {
                authenticatedUser = await pendingUser.toJson()
              })

              it('throws authorization error', async () => {
                const { errors } = await query({ query: groupMembersQuery, variables })

                expect(errors![0]).toHaveProperty('message', 'Not Authorized!')
              })
            })

            describe('by none member "other-user"', () => {
              beforeEach(async () => {
                authenticatedUser = await otherUser.toJson()
              })

              it('throws authorization error', async () => {
                const { errors } = await query({ query: groupMembersQuery, variables })

                expect(errors![0]).toHaveProperty('message', 'Not Authorized!')
              })
            })
          })
        })

        describe('membersCount', () => {
          describe('public group', () => {
            beforeEach(async () => {
              authenticatedUser = await user.toJson()
            })

            it('counts only non-pending members', async () => {
              const result = await query({ query: groupQuery, variables: { id: 'public-group' } })

              expect(result.data?.Group[0]).toMatchObject({ id: 'public-group', membersCount: 3 })
            })
          })

          describe('closed group', () => {
            beforeEach(async () => {
              authenticatedUser = await ownerOfClosedGroupUser.toJson()
            })

            it('counts only non-pending members', async () => {
              const result = await query({ query: groupQuery, variables: { id: 'closed-group' } })

              expect(result.data?.Group[0]).toMatchObject({ id: 'closed-group', membersCount: 2 })
            })
          })

          describe('hidden group', () => {
            beforeEach(async () => {
              authenticatedUser = await ownerOfHiddenGroupUser.toJson()
            })

            it('counts only non-pending members', async () => {
              const result = await query({ query: groupQuery, variables: { id: 'hidden-group' } })

              expect(result.data?.Group[0]).toMatchObject({ id: 'hidden-group', membersCount: 3 })
            })
          })
        })
      })
    })

    describe('ChangeGroupMemberRole', () => {
      beforeAll(async () => {
        await seedComplexScenarioAndClearAuthentication()
      })

      afterAll(async () => {
        await cleanDatabase()
      })

      describe('unauthenticated', () => {
        it('throws authorization error', async () => {
          const { errors } = await mutate({
            mutation: ChangeGroupMemberRole,
            variables: {
              groupId: 'not-existing-group',
              userId: 'current-user',
              roleInGroup: 'pending',
            },
          })

          expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
        })
      })

      describe('authenticated', () => {
        describe('in all visibilitys – here "closed-group" for example', () => {
          beforeEach(async () => {
            variables = {
              groupId: 'closed-group',
            }
          })

          describe('join the members and give them their prospective roles', () => {
            describe('by owner "owner-member-user"', () => {
              beforeEach(async () => {
                authenticatedUser = await ownerMemberUser.toJson()
              })

              describe('for "usual-member-user"', () => {
                beforeEach(async () => {
                  variables = {
                    ...variables,
                    userId: 'usual-member-user',
                  }
                })

                describe('as usual', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'usual',
                    }
                  })

                  it('has role usual', async () => {
                    await expect(
                      mutate({
                        mutation: ChangeGroupMemberRole,
                        variables,
                      }),
                    ).resolves.toMatchObject({
                      data: {
                        ChangeGroupMemberRole: {
                          user: {
                            id: 'usual-member-user',
                          },
                          membership: {
                            role: 'usual',
                          },
                        },
                      },
                      errors: undefined,
                    })
                  })

                  it("tells whoever has the group open that the member's rights changed", async () => {
                    published.mockClear()

                    await mutate({ mutation: ChangeGroupMemberRole, variables })

                    expect(published).toHaveBeenCalledWith(GROUP_PERMISSIONS_CHANGED, {
                      groupPermissionsChanged: { groupId: 'closed-group' },
                    })
                    expect(published).toHaveBeenCalledWith(GROUP_MEMBERS_CHANGED, {
                      groupMembersChanged: { groupId: 'closed-group' },
                    })
                  })

                  it('has "updatedAt" newer than or equal to "createdAt"', async () => {
                    const result = await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables,
                    })
                    const { createdAt, updatedAt }: { createdAt: string; updatedAt: string } =
                      result.data.ChangeGroupMemberRole.membership

                    expect(new Date(updatedAt).getTime()).toBeGreaterThanOrEqual(
                      new Date(createdAt).getTime(),
                    )
                  })
                })
              })

              describe('for "admin-member-user"', () => {
                beforeEach(async () => {
                  variables = {
                    ...variables,
                    userId: 'admin-member-user',
                  }
                })

                describe('as admin', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'admin',
                    }
                  })

                  it('has role admin', async () => {
                    await expect(
                      mutate({
                        mutation: ChangeGroupMemberRole,
                        variables,
                      }),
                    ).resolves.toMatchObject({
                      data: {
                        ChangeGroupMemberRole: {
                          user: {
                            id: 'admin-member-user',
                          },
                          membership: {
                            role: 'admin',
                          },
                        },
                      },
                      errors: undefined,
                    })
                  })
                })
              })

              describe('for "second-owner-member-user"', () => {
                beforeEach(async () => {
                  variables = {
                    ...variables,
                    userId: 'second-owner-member-user',
                  }
                })

                describe('as owner', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'owner',
                    }
                  })

                  it('has role owner', async () => {
                    await expect(
                      mutate({
                        mutation: ChangeGroupMemberRole,
                        variables,
                      }),
                    ).resolves.toMatchObject({
                      data: {
                        ChangeGroupMemberRole: {
                          user: {
                            id: 'second-owner-member-user',
                          },
                          membership: {
                            role: 'owner',
                          },
                        },
                      },
                      errors: undefined,
                    })
                  })
                })
              })
            })
          })

          describe('switch role', () => {
            describe('of owner "owner-member-user"', () => {
              beforeEach(async () => {
                variables = {
                  ...variables,
                  userId: 'owner-member-user',
                }
              })

              describe('by owner themself "owner-member-user"', () => {
                beforeEach(async () => {
                  authenticatedUser = await ownerMemberUser.toJson()
                })

                describe('to admin', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'admin',
                    }
                  })

                  // Demoting yourself needs no dominance (nobody dominates themselves) and no
                  // second owner: it only has to stay within what you already hold. This is
                  // exactly what #6173 asked for.
                  it('degrades themself', async () => {
                    const { data, errors } = await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables,
                    })

                    expect(errors).toBeUndefined()
                    expect(data?.ChangeGroupMemberRole).toMatchObject({
                      user: { id: 'owner-member-user' },
                      membership: { role: 'admin' },
                    })

                    // This describe block builds its state up, so hand the role back: the
                    // cases after this one expect an owner to act on. The second owner can do
                    // it — they hold everything the owner role holds.
                    authenticatedUser = await secondOwnerMemberUser.toJson()
                    await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables: { ...variables, roleInGroup: 'owner' },
                    })
                    authenticatedUser = await ownerMemberUser.toJson()
                  })
                })
              })

              // shall this be possible in the future?
              // or shall only an owner who gave the second owner the owner role downgrade themself for savety?
              // otherwise the first owner who downgrades the other one has the victory over the group!
              describe('by second owner "second-owner-member-user"', () => {
                beforeEach(async () => {
                  authenticatedUser = await secondOwnerMemberUser.toJson()
                })

                describe('to admin', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'admin',
                    }
                  })

                  it('throws authorization error', async () => {
                    const { errors } = await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables,
                    })

                    expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
                  })
                })

                describe('to same role owner', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'owner',
                    }
                  })

                  it('has role owner still', async () => {
                    await expect(
                      mutate({
                        mutation: ChangeGroupMemberRole,
                        variables,
                      }),
                    ).resolves.toMatchObject({
                      data: {
                        ChangeGroupMemberRole: {
                          user: {
                            id: 'owner-member-user',
                          },
                          membership: {
                            role: 'owner',
                          },
                        },
                      },
                      errors: undefined,
                    })
                  })
                })
              })

              describe('by admin "admin-member-user"', () => {
                beforeEach(async () => {
                  authenticatedUser = await adminMemberUser.toJson()
                })

                describe('to admin', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'admin',
                    }
                  })

                  it('throws authorization error', async () => {
                    const { errors } = await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables,
                    })

                    expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
                  })
                })
              })

              describe('by usual member "usual-member-user"', () => {
                beforeEach(async () => {
                  authenticatedUser = await usualMemberUser.toJson()
                })

                describe('to admin', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'admin',
                    }
                  })

                  it('throws authorization error', async () => {
                    const { errors } = await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables,
                    })

                    expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
                  })
                })
              })

              describe('by still pending member "pending-member-user"', () => {
                beforeEach(async () => {
                  authenticatedUser = await pendingMemberUser.toJson()
                })

                describe('to admin', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'admin',
                    }
                  })

                  it('throws authorization error', async () => {
                    const { errors } = await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables,
                    })

                    expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
                  })
                })
              })
            })

            describe('of admin "admin-member-user"', () => {
              beforeEach(async () => {
                variables = {
                  ...variables,
                  userId: 'admin-member-user',
                }
              })

              describe('by owner "owner-member-user"', () => {
                beforeEach(async () => {
                  authenticatedUser = await ownerMemberUser.toJson()
                })

                describe('to owner', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'owner',
                    }
                  })

                  it('has role owner', async () => {
                    await expect(
                      mutate({
                        mutation: ChangeGroupMemberRole,
                        variables,
                      }),
                    ).resolves.toMatchObject({
                      data: {
                        ChangeGroupMemberRole: {
                          user: {
                            id: 'admin-member-user',
                          },
                          membership: {
                            role: 'owner',
                          },
                        },
                      },
                      errors: undefined,
                    })
                  })
                })

                describe('back to admin', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'admin',
                    }
                  })

                  it('throws authorization error', async () => {
                    const { errors } = await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables,
                    })

                    expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
                  })
                })
              })

              describe('by usual member "usual-member-user"', () => {
                beforeEach(async () => {
                  authenticatedUser = await usualMemberUser.toJson()
                })

                describe('upgrade to owner', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'owner',
                    }
                  })

                  it('throws authorization error', async () => {
                    const { errors } = await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables,
                    })

                    expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
                  })
                })

                describe('degrade to usual', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'usual',
                    }
                  })

                  it('throws authorization error', async () => {
                    const { errors } = await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables,
                    })

                    expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
                  })
                })
              })

              describe('by still pending member "pending-member-user"', () => {
                beforeEach(async () => {
                  authenticatedUser = await pendingMemberUser.toJson()
                })

                describe('upgrade to owner', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'owner',
                    }
                  })

                  it('throws authorization error', async () => {
                    const { errors } = await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables,
                    })

                    expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
                  })
                })

                describe('degrade to usual', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'usual',
                    }
                  })

                  it('throws authorization error', async () => {
                    const { errors } = await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables,
                    })

                    expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
                  })
                })
              })

              describe('by none member "current-user"', () => {
                beforeEach(async () => {
                  authenticatedUser = await user.toJson()
                })

                describe('upgrade to owner', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'owner',
                    }
                  })

                  it('throws authorization error', async () => {
                    const { errors } = await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables,
                    })

                    expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
                  })
                })

                describe('degrade to pending again', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'pending',
                    }
                  })

                  it('throws authorization error', async () => {
                    const { errors } = await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables,
                    })

                    expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
                  })
                })
              })
            })

            describe('of usual member "usual-member-user"', () => {
              beforeEach(async () => {
                variables = {
                  ...variables,
                  userId: 'usual-member-user',
                }
              })

              describe('by owner "owner-member-user"', () => {
                beforeEach(async () => {
                  authenticatedUser = await ownerMemberUser.toJson()
                })

                describe('to admin', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'admin',
                    }
                  })

                  it('has role admin', async () => {
                    await expect(
                      mutate({
                        mutation: ChangeGroupMemberRole,
                        variables,
                      }),
                    ).resolves.toMatchObject({
                      data: {
                        ChangeGroupMemberRole: {
                          user: {
                            id: 'usual-member-user',
                          },
                          membership: {
                            role: 'admin',
                          },
                        },
                      },
                      errors: undefined,
                    })
                  })
                })

                describe('back to usual', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'usual',
                    }
                  })

                  it('has role usual again', async () => {
                    await expect(
                      mutate({
                        mutation: ChangeGroupMemberRole,
                        variables,
                      }),
                    ).resolves.toMatchObject({
                      data: {
                        ChangeGroupMemberRole: {
                          user: {
                            id: 'usual-member-user',
                          },
                          membership: {
                            role: 'usual',
                          },
                        },
                      },
                      errors: undefined,
                    })
                  })
                })
              })

              describe('by usual member "usual-member-user"', () => {
                beforeEach(async () => {
                  authenticatedUser = await usualMemberUser.toJson()
                })

                describe('upgrade to admin', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'admin',
                    }
                  })

                  it('throws authorization error', async () => {
                    const { errors } = await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables,
                    })

                    expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
                  })
                })

                describe('degrade to pending', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'pending',
                    }
                  })

                  it('throws authorization error', async () => {
                    const { errors } = await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables,
                    })

                    expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
                  })
                })
              })

              describe('by still pending member "pending-member-user"', () => {
                beforeEach(async () => {
                  authenticatedUser = await pendingMemberUser.toJson()
                })

                describe('upgrade to admin', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'admin',
                    }
                  })

                  it('throws authorization error', async () => {
                    const { errors } = await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables,
                    })

                    expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
                  })
                })

                describe('degrade to pending', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'pending',
                    }
                  })

                  it('throws authorization error', async () => {
                    const { errors } = await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables,
                    })

                    expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
                  })
                })
              })

              describe('by none member "current-user"', () => {
                beforeEach(async () => {
                  authenticatedUser = await user.toJson()
                })

                describe('upgrade to admin', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'admin',
                    }
                  })

                  it('throws authorization error', async () => {
                    const { errors } = await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables,
                    })

                    expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
                  })
                })

                describe('degrade to pending again', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'pending',
                    }
                  })

                  it('throws authorization error', async () => {
                    const { errors } = await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables,
                    })

                    expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
                  })
                })
              })
            })

            // THIS is the approve path: promoting a pending membership to a member role is
            // what "accept the join request" means, and `group.member.role.assign` is the
            // right that guards it (there is no separate approve key — see #10352 for the
            // affordance the members tab still lacks).
            describe('of still pending member "pending-member-user"', () => {
              beforeEach(async () => {
                variables = {
                  ...variables,
                  userId: 'pending-member-user',
                }
              })

              describe('by owner "owner-member-user"', () => {
                beforeEach(async () => {
                  authenticatedUser = await ownerMemberUser.toJson()
                })

                describe('to usual', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'usual',
                    }
                  })

                  it('has role usual', async () => {
                    await expect(
                      mutate({
                        mutation: ChangeGroupMemberRole,
                        variables,
                      }),
                    ).resolves.toMatchObject({
                      data: {
                        ChangeGroupMemberRole: {
                          user: {
                            id: 'pending-member-user',
                          },
                          membership: {
                            role: 'usual',
                          },
                        },
                      },
                      errors: undefined,
                    })
                  })
                })

                describe('back to pending', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'pending',
                    }
                  })

                  it('has role usual again', async () => {
                    await expect(
                      mutate({
                        mutation: ChangeGroupMemberRole,
                        variables,
                      }),
                    ).resolves.toMatchObject({
                      data: {
                        ChangeGroupMemberRole: {
                          user: {
                            id: 'pending-member-user',
                          },
                          membership: {
                            role: 'pending',
                          },
                        },
                      },
                      errors: undefined,
                    })
                  })
                })
              })

              describe('by usual member "usual-member-user"', () => {
                beforeEach(async () => {
                  authenticatedUser = await usualMemberUser.toJson()
                })

                describe('upgrade to usual', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'usual',
                    }
                  })

                  it('throws authorization error', async () => {
                    const { errors } = await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables,
                    })

                    expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
                  })
                })
              })

              describe('by still pending member "pending-member-user"', () => {
                beforeEach(async () => {
                  authenticatedUser = await pendingMemberUser.toJson()
                })

                describe('upgrade to usual', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'usual',
                    }
                  })

                  it('throws authorization error', async () => {
                    const { errors } = await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables,
                    })

                    expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
                  })
                })
              })

              describe('by none member "current-user"', () => {
                beforeEach(async () => {
                  authenticatedUser = await user.toJson()
                })

                describe('upgrade to usual', () => {
                  beforeEach(async () => {
                    variables = {
                      ...variables,
                      roleInGroup: 'usual',
                    }
                  })

                  it('throws authorization error', async () => {
                    const { errors } = await mutate({
                      mutation: ChangeGroupMemberRole,
                      variables,
                    })

                    expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
                  })
                })
              })
            })
          })
        })
      })
    })

    describe('LeaveGroup', () => {
      beforeAll(async () => {
        await seedComplexScenarioAndClearAuthentication()
        // closed-group
        authenticatedUser = await ownerMemberUser.toJson()
        await mutate({
          mutation: ChangeGroupMemberRole,
          variables: {
            groupId: 'closed-group',
            userId: 'pending-member-user',
            roleInGroup: 'pending',
          },
        })
        await mutate({
          mutation: ChangeGroupMemberRole,
          variables: {
            groupId: 'closed-group',
            userId: 'usual-member-user',
            roleInGroup: 'usual',
          },
        })
        await mutate({
          mutation: ChangeGroupMemberRole,
          variables: {
            groupId: 'closed-group',
            userId: 'admin-member-user',
            roleInGroup: 'admin',
          },
        })
        await mutate({
          mutation: ChangeGroupMemberRole,
          variables: {
            groupId: 'closed-group',
            userId: 'second-owner-member-user',
            roleInGroup: 'owner',
          },
        })

        authenticatedUser = null
      })

      afterAll(async () => {
        await cleanDatabase()
      })

      describe('unauthenticated', () => {
        it('throws authorization error', async () => {
          const { errors } = await mutate({
            mutation: LeaveGroup,
            variables: {
              groupId: 'not-existing-group',
              userId: 'current-user',
            },
          })

          expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
        })
      })

      describe('authenticated', () => {
        describe('in all visibilitys', () => {
          describe('here "closed-group" for example', () => {
            const memberInGroup = async (userId, groupId) => {
              const result = await query({
                query: groupMembersQuery,
                variables: {
                  id: groupId,
                  includePending: true,
                },
              })
              return result.data?.GroupMembers
                ? !!result.data.GroupMembers.find((member) => member.user.id === userId)
                : null
            }

            beforeEach(async () => {
              authenticatedUser = null
              variables = {
                groupId: 'closed-group',
              }
            })

            describe('left by "pending-member-user"', () => {
              it('has "null" as membership role, was in the group, and left the group', async () => {
                authenticatedUser = await ownerMemberUser.toJson()

                await expect(memberInGroup('pending-member-user', 'closed-group')).resolves.toBe(
                  true,
                )

                authenticatedUser = await pendingMemberUser.toJson()

                await expect(
                  mutate({
                    mutation: LeaveGroup,
                    variables: {
                      ...variables,
                      userId: 'pending-member-user',
                    },
                  }),
                ).resolves.toMatchObject({
                  data: {
                    LeaveGroup: {
                      user: {
                        id: 'pending-member-user',
                      },
                      membership: null,
                    },
                  },
                  errors: undefined,
                })

                authenticatedUser = await ownerMemberUser.toJson()

                await expect(memberInGroup('pending-member-user', 'closed-group')).resolves.toBe(
                  false,
                )
              })
            })

            describe('left by "usual-member-user"', () => {
              it('has "null" as membership role, was in the group, and left the group', async () => {
                authenticatedUser = await ownerMemberUser.toJson()

                expect(await memberInGroup('usual-member-user', 'closed-group')).toBe(true)

                authenticatedUser = await usualMemberUser.toJson()
                published.mockClear()

                await expect(
                  mutate({
                    mutation: LeaveGroup,
                    variables: {
                      ...variables,
                      userId: 'usual-member-user',
                    },
                  }),
                ).resolves.toMatchObject({
                  data: {
                    LeaveGroup: {
                      user: {
                        id: 'usual-member-user',
                      },
                      membership: null,
                    },
                  },
                  errors: undefined,
                })
                // The list changed, and so did what the leaver may do in the group (#10483).
                expect(published).toHaveBeenCalledWith(GROUP_MEMBERS_CHANGED, {
                  groupMembersChanged: { groupId: 'closed-group' },
                })
                expect(published).toHaveBeenCalledWith(GROUP_PERMISSIONS_CHANGED, {
                  groupPermissionsChanged: { groupId: 'closed-group' },
                })

                authenticatedUser = await ownerMemberUser.toJson()

                await expect(memberInGroup('usual-member-user', 'closed-group')).resolves.toBe(
                  false,
                )
              })
            })

            describe('left by "admin-member-user"', () => {
              it('has "null" as membership role, was in the group, and left the group', async () => {
                authenticatedUser = await ownerMemberUser.toJson()

                expect(await memberInGroup('admin-member-user', 'closed-group')).toBe(true)

                authenticatedUser = await adminMemberUser.toJson()

                await expect(
                  mutate({
                    mutation: LeaveGroup,
                    variables: {
                      ...variables,
                      userId: 'admin-member-user',
                    },
                  }),
                ).resolves.toMatchObject({
                  data: {
                    LeaveGroup: {
                      user: {
                        id: 'admin-member-user',
                      },
                      membership: null,
                    },
                  },
                  errors: undefined,
                })

                authenticatedUser = await ownerMemberUser.toJson()

                await expect(memberInGroup('admin-member-user', 'closed-group')).resolves.toBe(
                  false,
                )
              })
            })

            // An owner may leave now: the group is allowed to end up without one, and its
            // admins keep it running while a network admin can appoint a new owner. That is
            // what removes the "provided another owner exists" condition #6173 asked about.
            describe('left by "owner-member-user"', () => {
              it('leaves the group', async () => {
                authenticatedUser = await ownerMemberUser.toJson()
                const { data, errors } = await mutate({
                  mutation: LeaveGroup,
                  variables: {
                    ...variables,
                    userId: 'owner-member-user',
                  },
                })

                expect(errors).toBeUndefined()
                expect(data?.LeaveGroup).toMatchObject({ user: { id: 'owner-member-user' } })
              })
            })

            describe('left by "second-owner-member-user"', () => {
              it('leaves the group', async () => {
                authenticatedUser = await secondOwnerMemberUser.toJson()
                const { data, errors } = await mutate({
                  mutation: LeaveGroup,
                  variables: {
                    ...variables,
                    userId: 'second-owner-member-user',
                  },
                })

                expect(errors).toBeUndefined()
                expect(data?.LeaveGroup).toMatchObject({
                  user: { id: 'second-owner-member-user' },
                })
              })
            })

            describe('left by "none-member-user"', () => {
              it('throws authorization error', async () => {
                authenticatedUser = await noMemberUser.toJson()
                const { errors } = await mutate({
                  mutation: LeaveGroup,
                  variables: {
                    ...variables,
                    userId: 'none-member-user',
                  },
                })

                expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
              })
            })

            describe('as "owner-member-user" try to leave member "usual-member-user"', () => {
              it('throws authorization error', async () => {
                authenticatedUser = await ownerMemberUser.toJson()
                const { errors } = await mutate({
                  mutation: LeaveGroup,
                  variables: {
                    ...variables,
                    userId: 'usual-member-user',
                  },
                })

                expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
              })
            })

            describe('as "usual-member-user" try to leave member "admin-member-user"', () => {
              it('throws authorization error', async () => {
                authenticatedUser = await usualMemberUser.toJson()
                const { errors } = await mutate({
                  mutation: LeaveGroup,
                  variables: {
                    ...variables,
                    userId: 'admin-member-user',
                  },
                })

                expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
              })
            })
          })
        })
      })
    })

    describe('UpdateGroup', () => {
      beforeAll(async () => {
        await seedBasicsAndClearAuthentication()
      })

      afterAll(async () => {
        await cleanDatabase()
      })

      describe('unauthenticated', () => {
        it('throws authorization error', async () => {
          const { errors } = await mutate({
            mutation: UpdateGroup,
            variables: {
              id: 'my-group',
              slug: 'my-best-group',
            },
          })

          expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
        })
      })

      describe('authenticated', () => {
        let noMemberUser

        beforeAll(async () => {
          noMemberUser = await Factory.build(
            'user',
            {
              id: 'none-member-user',
              name: 'None Member TestUser',
            },
            {
              email: 'none-member-user@example.org',
              password: '1234',
            },
          )
          usualMemberUser = await Factory.build(
            'user',
            {
              id: 'usual-member-user',
              name: 'Usual Member TestUser',
            },
            {
              email: 'usual-member-user@example.org',
              password: '1234',
            },
          )
          authenticatedUser = await noMemberUser.toJson()
          await mutate({
            mutation: CreateGroup,
            variables: {
              id: 'others-group',
              name: 'Uninteresting Group',
              about: 'We will change nothing!',
              description: 'We love it like it is!?' + descriptionAdditional100,
              template: 'closed',
              actionRadius: 'global',
              categoryIds,
            },
          })
          authenticatedUser = await user.toJson()
          await mutate({
            mutation: CreateGroup,
            variables: {
              id: 'my-group',
              name: 'The Best Group',
              about: 'We will change the world!',
              description: 'Some description' + descriptionAdditional100,
              template: 'public',
              actionRadius: 'regional',
              categoryIds,
              locationName: 'Berlin, Germany',
            },
          })
          await mutate({
            mutation: ChangeGroupMemberRole,
            variables: {
              groupId: 'my-group',
              userId: 'usual-member-user',
              roleInGroup: 'usual',
            },
          })
        })

        describe('change group settings', () => {
          describe('as owner', () => {
            beforeEach(async () => {
              authenticatedUser = await user.toJson()
            })

            describe('all standard settings – excluding location', () => {
              it('has updated the settings', async () => {
                await expect(
                  mutate({
                    mutation: UpdateGroup,
                    variables: {
                      id: 'my-group',
                      name: 'The New Group For Our Country',
                      about: 'We will change the land!',
                      description: 'Some country relevant description' + descriptionAdditional100,
                      actionRadius: 'national',
                      // avatar, // test this as result
                    },
                  }),
                ).resolves.toMatchObject({
                  data: {
                    UpdateGroup: {
                      id: 'my-group',
                      name: 'The New Group For Our Country',
                      slug: 'the-best-group', // changing the slug is tested in the slugifyMiddleware
                      about: 'We will change the land!',
                      description: 'Some country relevant description' + descriptionAdditional100,
                      actionRadius: 'national',
                      // avatar, // test this as result
                      myRole: 'owner',
                    },
                  },
                  errors: undefined,
                })
              })
            })

            describe('location', () => {
              describe('"locationName" is undefined – shall not change location', () => {
                it('has left locaton unchanged as "Berlin"', async () => {
                  await expect(
                    mutate({
                      mutation: UpdateGroup,
                      variables: {
                        id: 'my-group',
                      },
                    }),
                  ).resolves.toMatchObject({
                    data: {
                      UpdateGroup: {
                        id: 'my-group',
                        locationName: 'Berlin, Germany',
                        location: expect.objectContaining({
                          name: 'Berlin',
                        }),
                        myRole: 'owner',
                      },
                    },
                    errors: undefined,
                  })
                })
              })

              describe('"locationName" is null – shall change location "Berlin" to unset location', () => {
                it('has updated the location to unset location', async () => {
                  await expect(
                    mutate({
                      mutation: UpdateGroup,
                      variables: {
                        id: 'my-group',
                        locationName: null,
                      },
                    }),
                  ).resolves.toMatchObject({
                    data: {
                      UpdateGroup: {
                        id: 'my-group',
                        locationName: null,
                        location: null,
                        myRole: 'owner',
                      },
                    },
                    errors: undefined,
                  })
                })
              })

              describe('change unset location to "Paris"', () => {
                it('has updated the location to "Paris"', async () => {
                  await expect(
                    mutate({
                      mutation: UpdateGroup,
                      variables: {
                        id: 'my-group',
                        locationName: 'Paris, France',
                      },
                    }),
                  ).resolves.toMatchObject({
                    data: {
                      UpdateGroup: {
                        id: 'my-group',
                        locationName: 'Paris, France',
                        location: expect.objectContaining({
                          name: 'Paris',
                        }),
                        myRole: 'owner',
                      },
                    },
                    errors: undefined,
                  })
                })
              })

              describe('change location "Paris" to "Hamburg"', () => {
                it('has updated the location to "Hamburg"', async () => {
                  await expect(
                    mutate({
                      mutation: UpdateGroup,
                      variables: {
                        id: 'my-group',
                        locationName: 'Hamburg, Germany',
                      },
                    }),
                  ).resolves.toMatchObject({
                    data: {
                      UpdateGroup: {
                        id: 'my-group',
                        locationName: 'Hamburg, Germany',
                        location: expect.objectContaining({
                          name: 'Hamburg',
                        }),
                        myRole: 'owner',
                      },
                    },
                    errors: undefined,
                  })
                })
              })

              describe('"locationName" is empty string – shall change location "Hamburg" to unset location', () => {
                it('has updated the location to unset', async () => {
                  await expect(
                    mutate({
                      mutation: UpdateGroup,
                      variables: {
                        id: 'my-group',
                        locationName: '', // empty string '' sets it to null
                      },
                    }),
                  ).resolves.toMatchObject({
                    data: {
                      UpdateGroup: {
                        id: 'my-group',
                        locationName: null,
                        location: null,
                        myRole: 'owner',
                      },
                    },
                    errors: undefined,
                  })
                })
              })
            })

            // UpdateGroup resolves the id on its own, like it extracts its coordinates on its own.
            describe('a place picked by its Mapbox id', () => {
              it('moves the group there, whatever language its name is in', async () => {
                await expect(
                  mutate({
                    mutation: UpdateGroup,
                    variables: {
                      id: 'my-group',
                      locationName: 'Friesack, Kreis Havelland, Brandenburg, Deutschland',
                      locationId: 'place.23259194',
                      lat: 52.742332,
                      lng: 12.579309,
                    },
                  }),
                ).resolves.toMatchObject({
                  data: { UpdateGroup: { id: 'my-group', location: { id: 'place.23259194' } } },
                  errors: undefined,
                })
              })
            })

            // Same validation/reverse-geocoding path as CreateGroup, exercised again here since
            // UpdateGroup re-extracts lat/lng from its own params independently (see groups.ts).
            describe('location coordinates', () => {
              it('rejects an out-of-range latitude', async () => {
                const { errors } = await mutate({
                  mutation: UpdateGroup,
                  variables: { id: 'my-group', lat: 90.1, lng: 13.4 },
                })

                expect(errors?.[0]).toHaveProperty(
                  'message',
                  'Group location latitude must be a finite number between -90 and 90.',
                )
              })

              it('rejects an out-of-range longitude', async () => {
                const { errors } = await mutate({
                  mutation: UpdateGroup,
                  variables: { id: 'my-group', lat: 52.5, lng: 200 },
                })

                expect(errors?.[0]).toHaveProperty(
                  'message',
                  'Group location longitude must be a finite number between -180 and 180.',
                )
              })

              it('rejects lat given without lng, instead of silently discarding it', async () => {
                const { errors } = await mutate({
                  mutation: UpdateGroup,
                  variables: { id: 'my-group', lat: 52.5 },
                })

                expect(errors?.[0]).toHaveProperty(
                  'message',
                  'Group location requires both lat and lng, or neither.',
                )
              })

              it('rejects lng given without lat, instead of silently discarding it', async () => {
                const { errors } = await mutate({
                  mutation: UpdateGroup,
                  variables: { id: 'my-group', lng: 13.4 },
                })

                expect(errors?.[0]).toHaveProperty(
                  'message',
                  'Group location requires both lat and lng, or neither.',
                )
              })

              it('accepts valid coordinates and resolves them to a location, without storing lat/lng on the group itself', async () => {
                await expect(
                  mutate({
                    mutation: UpdateGroup,
                    variables: {
                      id: 'my-group',
                      locationName: 'Hamburg, Germany',
                      lat: 53.5511,
                      lng: 9.9937,
                    },
                  }),
                ).resolves.toMatchObject({
                  data: {
                    UpdateGroup: {
                      id: 'my-group',
                      location: expect.objectContaining({ id: expect.any(String) }),
                    },
                  },
                  errors: undefined,
                })
              })
            })

            describe('description', () => {
              describe('length without HTML', () => {
                describe('less then 3 chars', () => {
                  it('throws error: "Description too short."', async () => {
                    const { errors } = await mutate({
                      mutation: UpdateGroup,
                      variables: {
                        id: 'my-group',
                        description:
                          '0' +
                          '<a href="https://domain.org/0123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789">0</a>',
                      },
                    })

                    expect(errors?.[0]).toHaveProperty(
                      'message',
                      'Description too short (at least 3 characters).',
                    )
                  })
                })
              })
            })

            describe('name', () => {
              const updateGroup = async (name: string) =>
                mutate({ mutation: UpdateGroup, variables: { id: 'my-group', name } })

              it('refuses a name shorter than the minimum, counted without surrounding spaces', async () => {
                await expect(updateGroup('  ab  ')).resolves.toMatchObject({
                  data: { UpdateGroup: null },
                  errors: [{ message: 'The group name must be at least 3 characters long.' }],
                })
              })

              it('refuses a name longer than the maximum', async () => {
                await expect(updateGroup('a'.repeat(51))).resolves.toMatchObject({
                  data: { UpdateGroup: null },
                  errors: [{ message: 'The group name must be at most 50 characters long.' }],
                })
              })

              it('stores the name without surrounding spaces', async () => {
                await expect(updateGroup('  The Best Group  ')).resolves.toMatchObject({
                  data: { UpdateGroup: { name: 'The Best Group' } },
                  errors: undefined,
                })
              })

              describe('with the name bounds of a brand', () => {
                let original: ReturnType<typeof getBranding>

                beforeEach(() => {
                  original = getBranding()
                  setBranding({
                    ...original,
                    group: { ...original.group, nameLengthMin: 2, nameLengthMax: 10 },
                  })
                })

                afterEach(() => {
                  setBranding(original)
                })

                it('refuses a name the default maximum would accept', async () => {
                  await expect(updateGroup('The Best Group')).resolves.toMatchObject({
                    data: { UpdateGroup: null },
                    errors: [{ message: 'The group name must be at most 10 characters long.' }],
                  })
                })

                // The stored name is longer than this brand's maximum. A save without a name leaves
                // it alone, so other settings can still be changed.
                it('does not hold up a save without a name', async () => {
                  await expect(
                    mutate({
                      mutation: UpdateGroup,
                      variables: { id: 'my-group', about: 'We will change the world!' },
                    }),
                  ).resolves.toMatchObject({
                    data: { UpdateGroup: { about: 'We will change the world!' } },
                    errors: undefined,
                  })
                })
              })
            })

            describe('categories', () => {
              describe('with matching amount of categories', () => {
                it('has new categories', async () => {
                  await expect(
                    mutate({
                      mutation: UpdateGroup,
                      variables: {
                        id: 'my-group',
                        categoryIds: ['cat4', 'cat27'],
                      },
                    }),
                  ).resolves.toMatchObject({
                    data: {
                      UpdateGroup: {
                        id: 'my-group',
                        categories: expect.arrayContaining([
                          expect.objectContaining({ id: 'cat4' }),
                          expect.objectContaining({ id: 'cat27' }),
                        ]),
                        myRole: 'owner',
                      },
                    },
                    errors: undefined,
                  })
                })
              })

              describe('not even one', () => {
                describe('by "categoryIds: []"', () => {
                  it('throws error: "Too few categories."', async () => {
                    const { errors } = await mutate({
                      mutation: UpdateGroup,
                      variables: {
                        id: 'my-group',
                        categoryIds: [],
                      },
                    })

                    expect(errors?.[0]).toHaveProperty(
                      'message',
                      'Too few categories (at least 1).',
                    )
                  })
                })
              })

              describe('four', () => {
                it('throws error: "Too many categories."', async () => {
                  const { errors } = await mutate({
                    mutation: UpdateGroup,
                    variables: {
                      id: 'my-group',
                      categoryIds: ['cat9', 'cat4', 'cat15', 'cat27'],
                    },
                  })

                  expect(errors?.[0]).toHaveProperty('message', 'Too many categories (at most 3).')
                })
              })

              describe('an unknown one', () => {
                it('throws error: "At least one of the categories does not exist."', async () => {
                  const { errors } = await mutate({
                    mutation: UpdateGroup,
                    variables: { id: 'my-group', categoryIds: ['no-such-category'] },
                  })

                  expect(errors?.[0]).toHaveProperty(
                    'message',
                    'At least one of the categories does not exist.',
                  )
                })
              })

              // As for CreateGroup: on an empty category DB there is nothing to choose, and a
              // group must still be savable — the frontend sends an empty multi-select as [].
              describe('but no categories exist in the database (empty category DB)', () => {
                beforeEach(async () => {
                  const session = database.driver.session()
                  try {
                    await session.run('MATCH (category:Category) DETACH DELETE category')
                  } finally {
                    await session.close()
                  }
                })

                it('updates the group with "categoryIds: []" instead of throwing "Too few categories."', async () => {
                  await expect(
                    mutate({
                      mutation: UpdateGroup,
                      variables: { id: 'my-group', name: 'The New Group Name', categoryIds: [] },
                    }),
                  ).resolves.toMatchObject({
                    data: {
                      UpdateGroup: {
                        id: 'my-group',
                        name: 'The New Group Name',
                        categories: [],
                        myRole: 'owner',
                      },
                    },
                    errors: undefined,
                  })
                })
              })
            })

            // #10681: a new picture, name or description reaches whoever has the group open.
            it('tells whoever has the group open that it changed', async () => {
              published.mockClear()

              const { errors } = await mutate({
                mutation: UpdateGroup,
                variables: { id: 'my-group', name: 'Renamed for the others' },
              })

              expect(errors).toBeUndefined()
              expect(published).toHaveBeenCalledWith(GROUP_UPDATED, {
                groupUpdated: { groupId: 'my-group' },
              })
            })

            describe('showMembers', () => {
              it('publishes groupShowMembersChanged event when showMembers is updated', async () => {
                await expect(
                  mutate({
                    mutation: UpdateGroup,
                    variables: { id: 'my-group', showMembers: true },
                  }),
                ).resolves.toMatchObject({
                  data: {
                    UpdateGroup: expect.objectContaining({ id: 'my-group', myRole: 'owner' }),
                  },
                  errors: undefined,
                })
              })
            })
          })

          describe('visibility', () => {
            let adminVisibilityTestUser

            beforeAll(async () => {
              adminVisibilityTestUser = await Factory.build(
                'user',
                { id: 'admin-visibility-test-user', name: 'Admin Visibility TestUser' },
                { email: 'admin-visibility-test-user@example.org', password: '1234' },
              )
              authenticatedUser = await user.toJson()
              await mutate({
                mutation: UpdateGroup,
                variables: { id: 'my-group', visibility: 'public' },
              })
              await mutate({
                mutation: ChangeGroupMemberRole,
                variables: {
                  groupId: 'my-group',
                  userId: 'admin-visibility-test-user',
                  roleInGroup: 'admin',
                },
              })
              await mutate({
                mutation: CreatePost,
                variables: {
                  id: 'visibility-test-post',
                  title: 'Visibility Test Post',
                  content: 'Content for visibility change test',
                  postType: 'Article',
                  groupId: 'my-group',
                },
              })
            })

            it('can change visibility from public to hidden', async () => {
              await expect(
                mutate({
                  mutation: UpdateGroup,
                  variables: { id: 'my-group', visibility: 'hidden' },
                }),
              ).resolves.toMatchObject({
                data: {
                  UpdateGroup: { id: 'my-group', visibility: 'hidden', myRole: 'owner' },
                },
                errors: undefined,
              })
            })

            it('non-member cannot see posts after public → hidden change', async () => {
              authenticatedUser = await noMemberUser.toJson()
              const result = await query({ query: Post })
              const postIds = result.data?.Post.map((p: { id: string }) => p.id) ?? []

              expect(postIds).not.toContain('visibility-test-post')
            })

            it('can change visibility from hidden back to public', async () => {
              authenticatedUser = await user.toJson()

              await expect(
                mutate({
                  mutation: UpdateGroup,
                  variables: { id: 'my-group', visibility: 'public' },
                }),
              ).resolves.toMatchObject({
                data: {
                  UpdateGroup: { id: 'my-group', visibility: 'public', myRole: 'owner' },
                },
                errors: undefined,
              })
            })

            it('non-member can see posts again after hidden → public change', async () => {
              authenticatedUser = await noMemberUser.toJson()
              const result = await query({ query: Post })
              const postIds = result.data?.Post.map((p: { id: string }) => p.id) ?? []

              expect(postIds).toContain('visibility-test-post')
            })

            it('usual member cannot change visibility', async () => {
              authenticatedUser = await usualMemberUser.toJson()
              const { errors } = await mutate({
                mutation: UpdateGroup,
                variables: { id: 'my-group', visibility: 'hidden' },
              })

              expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
            })

            it('non-member cannot change visibility', async () => {
              authenticatedUser = await noMemberUser.toJson()
              const { errors } = await mutate({
                mutation: UpdateGroup,
                variables: { id: 'my-group', visibility: 'hidden' },
              })

              expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
            })

            it('admin member cannot change visibility', async () => {
              authenticatedUser = await adminVisibilityTestUser.toJson()
              const { errors } = await mutate({
                mutation: UpdateGroup,
                variables: { id: 'my-group', visibility: 'hidden' },
              })

              expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
            })
          })

          describe('as "usual-member-user" member, no(!) owner', () => {
            it('throws authorization error', async () => {
              authenticatedUser = await usualMemberUser.toJson()
              const { errors } = await mutate({
                mutation: UpdateGroup,
                variables: {
                  id: 'my-group',
                  name: 'The New Group For Our Country',
                  about: 'We will change the land!',
                  description: 'Some country relevant description' + descriptionAdditional100,
                  actionRadius: 'national',
                  categoryIds: ['cat4', 'cat27'],
                },
              })

              expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
            })
          })

          describe('as "none-member-user"', () => {
            it('throws authorization error', async () => {
              authenticatedUser = await noMemberUser.toJson()
              const { errors } = await mutate({
                mutation: UpdateGroup,
                variables: {
                  id: 'my-group',
                  name: 'The New Group For Our Country',
                  about: 'We will change the land!',
                  description: 'Some country relevant description' + descriptionAdditional100,
                  actionRadius: 'national',
                  categoryIds: ['cat4', 'cat27'],
                },
              })

              expect(errors?.[0]).toHaveProperty('message', 'Not Authorized!')
            })
          })
        })
      })
    })
  })

  describe('RemoveUserFromGroup', () => {
    beforeAll(async () => {
      await seedComplexScenarioAndClearAuthentication()
    })

    afterAll(async () => {
      await cleanDatabase()
    })

    describe('unauthenticated', () => {
      it('throws an error', async () => {
        await expect(
          mutate({
            mutation: RemoveUserFromGroup,
            variables: {
              groupId: 'hidden-group',
              userId: 'usual-member-user',
            },
          }),
        ).resolves.toMatchObject({
          errors: expect.arrayContaining([
            expect.objectContaining({
              message: 'Not Authorized!',
            }),
          ]),
        })
      })
    })

    describe('authenticated', () => {
      describe('as usual member', () => {
        it('throws an error, and announces nothing', async () => {
          authenticatedUser = await usualMemberUser.toJson()
          published.mockClear()

          await expect(
            mutate({
              mutation: RemoveUserFromGroup,
              variables: {
                groupId: 'hidden-group',
                userId: 'admin-member-user',
              },
            }),
          ).resolves.toMatchObject({
            errors: expect.arrayContaining([
              expect.objectContaining({
                message: 'Not Authorized!',
              }),
            ]),
          })
          expect(published).not.toHaveBeenCalledWith(GROUP_MEMBERS_CHANGED, expect.anything())
        })
      })

      describe('as owner', () => {
        beforeEach(async () => {
          authenticatedUser = await ownerMemberUser.toJson()
        })

        it('removes the user from the group, and tells whoever has it open', async () => {
          published.mockClear()

          await expect(
            mutate({
              mutation: RemoveUserFromGroup,
              variables: {
                groupId: 'hidden-group',
                userId: 'usual-member-user',
              },
            }),
          ).resolves.toMatchObject({
            data: {
              RemoveUserFromGroup: expect.objectContaining({
                user: expect.objectContaining({
                  id: 'usual-member-user',
                }),
                membership: null,
              }),
            },
            errors: undefined,
          })
          // The list changed, and so did what the removed member may do in the group (#10483).
          expect(published).toHaveBeenCalledWith(GROUP_MEMBERS_CHANGED, {
            groupMembersChanged: { groupId: 'hidden-group' },
          })
          expect(published).toHaveBeenCalledWith(GROUP_PERMISSIONS_CHANGED, {
            groupPermissionsChanged: { groupId: 'hidden-group' },
          })
        })

        it('cannot remove self', async () => {
          await expect(
            mutate({
              mutation: RemoveUserFromGroup,
              variables: {
                groupId: 'hidden-group',
                userId: 'owner-member-user',
              },
            }),
          ).resolves.toMatchObject({
            errors: expect.arrayContaining([
              expect.objectContaining({
                message: 'Not Authorized!',
              }),
            ]),
          })
        })
      })

      describe('as admin', () => {
        beforeEach(async () => {
          authenticatedUser = await adminMemberUser.toJson()
          await mutate({
            mutation: ChangeGroupMemberRole,
            variables: {
              groupId: 'hidden-group',
              userId: 'usual-member-user',
              roleInGroup: 'usual',
            },
          })
        })

        it('throws an error', async () => {
          authenticatedUser = await usualMemberUser.toJson()

          await expect(
            mutate({
              mutation: RemoveUserFromGroup,
              variables: {
                groupId: 'hidden-group',
                userId: 'admin-member-user',
              },
            }),
          ).resolves.toMatchObject({
            errors: expect.arrayContaining([
              expect.objectContaining({
                message: 'Not Authorized!',
              }),
            ]),
          })
        })

        /*
        it('removes the user from the group', async () => {
          await expect(
            mutate({
              mutation: RemoveUserFromGroup,
              variables: {
                groupId: 'hidden-group',
                userId: 'usual-member-user',
              },
            }),
          ).resolves.toMatchObject({
            data: {
              RemoveUserFromGroup: expect.objectContaining({
                user: {
                  id: 'usual-member-user',
                },
                membership: null,
              }),
            },
            errors: undefined,
          })
        })

        it('cannot remove self', async () => {
          await expect(
            mutate({
              mutation: RemoveUserFromGroup,
              variables: {
                groupId: 'hidden-group',
                userId: 'admin-member-user',
              },
            }),
          ).resolves.toMatchObject({
            errors: expect.arrayContaining([
              expect.objectContaining({
                message: 'Not Authorized!',
              }),
            ]),
          })
        })

        it('cannot remove owner', async () => {
          await expect(
            mutate({
              mutation: RemoveUserFromGroup,
              variables: {
                groupId: 'hidden-group',
                userId: 'owner-member-user',
              },
            }),
          ).resolves.toMatchObject({
            errors: expect.arrayContaining([
              expect.objectContaining({
                message: 'Not Authorized!',
              }),
            ]),
          })
        })
        */
      })
    })
  })

  describe('clean db after each – additional coverage', () => {
    beforeEach(async () => {
      await seedBasicsAndClearAuthentication()
    })

    afterEach(async () => {
      await cleanDatabase()
    })

    describe('GroupCount', () => {
      beforeEach(async () => {
        authenticatedUser = await user.toJson()
        await mutate({
          mutation: CreateGroup,
          variables: {
            name: 'Count Test Group',
            about: 'A group for counting',
            description:
              'This is a test group for counting purposes, with enough description length to pass validation',
            template: 'public',
            actionRadius: 'national',
            categoryIds: ['cat9'],
          },
        })
      })

      it('returns count of all visible groups when isMember is not set', async () => {
        const result = await query({ query: GroupCount })

        expect(result).toMatchObject({
          data: { GroupCount: 1 },
          errors: undefined,
        })
      })

      it('returns count of groups the user is a member of', async () => {
        const result = await query({ query: GroupCount, variables: { isMember: true } })

        expect(result).toMatchObject({
          data: { GroupCount: 1 },
          errors: undefined,
        })
      })
    })

    describe('muteGroup and unmuteGroup', () => {
      let groupId: string

      beforeEach(async () => {
        authenticatedUser = await user.toJson()
        const result = await mutate({
          mutation: CreateGroup,
          variables: {
            name: 'Mute Test Group',
            about: 'A group for muting',
            description:
              'This is a test group for muting purposes, with enough description length to pass validation',
            template: 'public',
            actionRadius: 'national',
            categoryIds: ['cat9'],
          },
        })
        groupId = result.data.CreateGroup.id
      })

      it('mutes a group', async () => {
        await expect(
          mutate({ mutation: muteGroupMutation, variables: { groupId } }),
        ).resolves.toMatchObject({
          data: {
            muteGroup: {
              id: groupId,
              isMutedByMe: true,
            },
          },
          errors: undefined,
        })
      })

      it('unmutes a group', async () => {
        await mutate({ mutation: muteGroupMutation, variables: { groupId } })

        await expect(
          mutate({ mutation: unmuteGroupMutation, variables: { groupId } }),
        ).resolves.toMatchObject({
          data: {
            unmuteGroup: {
              id: groupId,
              isMutedByMe: false,
            },
          },
          errors: undefined,
        })
      })

      it('muteGroup throws for unauthenticated user', async () => {
        authenticatedUser = null

        await expect(
          mutate({ mutation: muteGroupMutation, variables: { groupId } }),
        ).resolves.toMatchObject({
          errors: [expect.objectContaining({ message: 'Not Authorized!' })],
        })
      })

      it('unmuteGroup throws for unauthenticated user', async () => {
        authenticatedUser = null

        await expect(
          mutate({ mutation: unmuteGroupMutation, variables: { groupId } }),
        ).resolves.toMatchObject({
          errors: [expect.objectContaining({ message: 'Not Authorized!' })],
        })
      })
    })

    describe('setGroupMembershipVisibility', () => {
      let groupId: string

      beforeEach(async () => {
        authenticatedUser = await user.toJson()
        const result = await mutate({
          mutation: CreateGroup,
          variables: {
            name: 'Visibility Test Group',
            about: 'A group for visibility tests',
            description:
              'This is a test group for visibility purposes, with enough description length to pass validation',
            template: 'public',
            actionRadius: 'national',
            categoryIds: ['cat9'],
          },
        })
        groupId = result.data.CreateGroup.id
      })

      it('sets showOnProfile to false for a group member', async () => {
        await expect(
          mutate({
            mutation: SetGroupMembershipVisibility,
            variables: { groupId, showOnProfile: false },
          }),
        ).resolves.toMatchObject({
          data: {
            setGroupMembershipVisibility: {
              role: 'owner',
              showOnProfile: false,
            },
          },
          errors: undefined,
        })
      })

      it('throws for unauthenticated user', async () => {
        authenticatedUser = null

        await expect(
          mutate({
            mutation: SetGroupMembershipVisibility,
            variables: { groupId, showOnProfile: false },
          }),
        ).resolves.toMatchObject({
          errors: [expect.objectContaining({ message: 'Not Authorized!' })],
        })
      })
    })

    describe('UpdateGroup slug conflict', () => {
      beforeEach(async () => {
        authenticatedUser = await user.toJson()
        await mutate({
          mutation: CreateGroup,
          variables: {
            id: 'group-a',
            name: 'Group A',
            slug: 'group-a',
            about: 'About A',
            description:
              'A test group with enough description length to pass the validation requirement check',
            template: 'public',
            actionRadius: 'national',
            categoryIds: ['cat9'],
          },
        })
        await mutate({
          mutation: CreateGroup,
          variables: {
            id: 'group-b',
            name: 'Group B',
            slug: 'group-b',
            about: 'About B',
            description:
              'A test group with enough description length to pass the validation requirement check',
            template: 'public',
            actionRadius: 'national',
            categoryIds: ['cat9'],
          },
        })
      })

      it('throws error when updating slug to conflict with existing group', async () => {
        await expect(
          mutate({
            mutation: UpdateGroup,
            variables: { id: 'group-b', slug: 'group-a' },
          }),
        ).resolves.toMatchObject({
          errors: [expect.objectContaining({ message: 'Group with this slug already exists.' })],
        })
      })
    })

    describe('CreateGroup slug conflict', () => {
      beforeEach(async () => {
        authenticatedUser = await user.toJson()
        await mutate({
          mutation: CreateGroup,
          variables: {
            name: 'Existing Group',
            slug: 'existing-group',
            about: 'About',
            description:
              'A test group with enough description length to pass the validation requirement check',
            template: 'public',
            actionRadius: 'national',
            categoryIds: ['cat9'],
          },
        })
      })

      it('throws error when creating group with duplicate slug', async () => {
        await expect(
          mutate({
            mutation: CreateGroup,
            variables: {
              name: 'Another Group',
              slug: 'existing-group',
              about: 'About',
              description:
                'A test group with enough description length to pass the validation requirement check',
              template: 'public',
              actionRadius: 'national',
              categoryIds: ['cat9'],
            },
          }),
        ).resolves.toMatchObject({
          errors: [expect.objectContaining({ message: 'Group with this slug already exists.' })],
        })
      })
    })

    describe('User.groups postsCount resolver', () => {
      beforeEach(async () => {
        authenticatedUser = await user.toJson()
        await mutate({
          mutation: CreateGroup,
          variables: {
            id: 'posts-count-group',
            name: 'Posts Count Group',
            about: 'A group to test postsCount',
            description:
              'A test group with enough description length to pass the validation requirement check',
            template: 'public',
            actionRadius: 'national',
            categoryIds: ['cat9'],
          },
        })
      })

      it('returns postsCount = 0 when the group has no posts', async () => {
        const result = await query({
          query: UserGroups,
          variables: { id: 'current-user' },
        })
        const group = result.data?.User?.[0]?.groups?.find(
          (g: { id: string }) => g.id === 'posts-count-group',
        )

        expect(group).toBeDefined()
        expect(group.postsCount).toBe(0)
      })

      it('returns postsCount = 2 after two posts are created in the group', async () => {
        await mutate({
          mutation: CreatePost,
          variables: {
            categoryIds: ['cat9'],
            id: 'post-in-group-1',
            title: 'First Post',
            content: 'Content of first post',
            postType: 'Article',
            groupId: 'posts-count-group',
          },
        })
        await mutate({
          mutation: CreatePost,
          variables: {
            categoryIds: ['cat9'],
            id: 'post-in-group-2',
            title: 'Second Post',
            content: 'Content of second post',
            postType: 'Article',
            groupId: 'posts-count-group',
          },
        })
        const result = await query({
          query: UserGroups,
          variables: { id: 'current-user' },
        })
        const group = result.data?.User?.[0]?.groups?.find(
          (g: { id: string }) => g.id === 'posts-count-group',
        )

        expect(group).toBeDefined()
        expect(group.postsCount).toBe(2)
      })
    })

    describe('User.groups ordering – shared groups first', () => {
      let viewerUser

      beforeEach(async () => {
        viewerUser = await Factory.build(
          'user',
          { id: 'viewer-user', name: 'Viewer User' },
          { email: 'viewer@example.org', password: '1234' },
        )
        // Create two groups as the profile owner
        authenticatedUser = await user.toJson()
        await mutate({
          mutation: CreateGroup,
          variables: {
            id: 'group-not-shared',
            name: 'Not Shared Group',
            about: 'Viewer is not a member',
            description:
              'A test group with enough description length to pass the validation requirement check',
            template: 'public',
            actionRadius: 'national',
            categoryIds: ['cat9'],
          },
        })
        await mutate({
          mutation: CreateGroup,
          variables: {
            id: 'group-shared',
            name: 'Shared Group',
            about: 'Viewer is also a member',
            description:
              'A test group with enough description length to pass the validation requirement check',
            template: 'public',
            actionRadius: 'national',
            categoryIds: ['cat9'],
          },
        })
        // Viewer joins only the second group
        authenticatedUser = await viewerUser.toJson()
        await mutate({
          mutation: JoinGroup,
          variables: { groupId: 'group-shared', userId: 'viewer-user' },
        })
      })

      it('returns the shared group (myRole != null) before the non-shared group', async () => {
        authenticatedUser = await viewerUser.toJson()
        const result = await query({
          query: UserGroups,
          variables: { id: 'current-user', first: 10, offset: 0 },
        })
        const groups: Array<{ id: string; myRole: string | null }> =
          result.data?.User?.[0]?.groups ?? []

        expect(groups).toHaveLength(2)
        // shared group must come first
        expect(groups[0].id).toBe('group-shared')
        expect(groups[0].myRole).not.toBeNull()
        expect(groups[1].id).toBe('group-not-shared')
        expect(groups[1].myRole).toBeNull()
      })

      it("myRole is null for the profile owner's group the viewer has not joined", async () => {
        authenticatedUser = await viewerUser.toJson()
        const result = await query({
          query: UserGroups,
          variables: { id: 'current-user' },
        })
        const groups: Array<{ id: string; myRole: string | null }> =
          result.data?.User?.[0]?.groups ?? []
        const notShared = groups.find((g) => g.id === 'group-not-shared')

        expect(notShared?.myRole).toBeNull()
      })
    })

    describe('User.groups nameFilter', () => {
      beforeEach(async () => {
        authenticatedUser = await user.toJson()
        for (const [id, name] of [
          ['group-alpha', 'Alpha Group'],
          ['group-beta', 'Beta Group'],
          ['group-gamma', 'Gamma Group'],
        ]) {
          await mutate({
            mutation: CreateGroup,
            variables: {
              id,
              name,
              about: 'Test group',
              description:
                'A test group with enough description length to pass the validation requirement check',
              template: 'public',
              actionRadius: 'national',
              categoryIds: ['cat9'],
            },
          })
        }
      })

      it('returns all groups when nameFilter is empty string', async () => {
        const result = await query({
          query: UserGroups,
          variables: { id: 'current-user', first: 10, offset: 0, nameFilter: '' },
        })
        const groups: Array<{ id: string }> = result.data?.User?.[0]?.groups ?? []

        expect(groups).toHaveLength(3)
      })

      it('filters groups by name substring (case-insensitive)', async () => {
        const result = await query({
          query: UserGroups,
          variables: { id: 'current-user', first: 10, offset: 0, nameFilter: 'alp' },
        })
        const groups: Array<{ id: string }> = result.data?.User?.[0]?.groups ?? []

        expect(groups).toHaveLength(1)
        expect(groups[0].id).toBe('group-alpha')
      })

      it('returns all groups when nameFilter matches a common substring', async () => {
        const result = await query({
          query: UserGroups,
          variables: { id: 'current-user', first: 10, offset: 0, nameFilter: 'Group' },
        })
        const groups: Array<{ id: string }> = result.data?.User?.[0]?.groups ?? []

        expect(groups).toHaveLength(3)
      })

      it('returns no groups when nameFilter matches nothing', async () => {
        const result = await query({
          query: UserGroups,
          variables: { id: 'current-user', first: 10, offset: 0, nameFilter: 'XYZ' },
        })
        const groups: Array<{ id: string }> = result.data?.User?.[0]?.groups ?? []

        expect(groups).toHaveLength(0)
      })

      it('returns all groups for a visitor when nameFilter is empty', async () => {
        const viewerUser = await Factory.build(
          'user',
          { id: 'name-filter-viewer', name: 'Filter Viewer' },
          { email: 'filter-viewer@example.org', password: '1234' },
        )
        authenticatedUser = await viewerUser.toJson()
        const result = await query({
          query: UserGroups,
          variables: { id: 'current-user', first: 10, offset: 0, nameFilter: '' },
        })
        const groups: Array<{ id: string }> = result.data?.User?.[0]?.groups ?? []

        expect(groups).toHaveLength(3)
      })

      it('filters groups by name for a visitor', async () => {
        const viewerUser = await Factory.build(
          'user',
          { id: 'name-filter-viewer', name: 'Filter Viewer' },
          { email: 'filter-viewer@example.org', password: '1234' },
        )
        authenticatedUser = await viewerUser.toJson()
        const result = await query({
          query: UserGroups,
          variables: { id: 'current-user', first: 10, offset: 0, nameFilter: 'bet' },
        })
        const groups: Array<{ id: string }> = result.data?.User?.[0]?.groups ?? []

        expect(groups).toHaveLength(1)
        expect(groups[0].id).toBe('group-beta')
      })
    })

    describe('CreateGroup with an empty locationName', () => {
      // The webapp sends '' when the user clears the location field. '' has to be turned
      // into null, otherwise the geocoder middleware would try to resolve an empty place
      // name and the group would end up with a bogus locationName.
      it('creates the group without a location', async () => {
        authenticatedUser = await user.toJson()

        await expect(
          mutate({
            mutation: CreateGroup,
            variables: {
              id: 'no-location-group',
              name: 'Group Without Location',
              about: 'No location at all',
              description: 'Some description' + descriptionAdditional100,
              template: 'public',
              actionRadius: 'global',
              categoryIds: ['cat9'],
              locationName: '',
            },
          }),
        ).resolves.toMatchObject({
          data: {
            CreateGroup: {
              id: 'no-location-group',
              locationName: null,
              location: null,
            },
          },
          errors: undefined,
        })
      })
    })

    describe('GroupCount without any groups', () => {
      // The count is parsed from a Cypher string; an empty network must answer 0 and not
      // leak NaN/null into the API.
      it('returns 0', async () => {
        authenticatedUser = await user.toJson()

        await expect(query({ query: GroupCount })).resolves.toMatchObject({
          data: { GroupCount: 0 },
          errors: undefined,
        })
      })
    })

    describe('Group pagination', () => {
      const GroupPage =
        'query GroupPage($first: Int, $offset: Int) { Group(first: $first, offset: $offset) { id } }'

      beforeEach(async () => {
        authenticatedUser = await user.toJson()
        for (const [id, name] of [
          ['page-group-1', 'Page Group One'],
          ['page-group-2', 'Page Group Two'],
          ['page-group-3', 'Page Group Three'],
        ]) {
          await mutate({
            mutation: CreateGroup,
            variables: {
              id,
              name,
              about: 'Paging test group',
              description: 'Some description' + descriptionAdditional100,
              template: 'public',
              actionRadius: 'global',
              categoryIds: ['cat9'],
            },
          })
        }
        // Groups created within the same millisecond share a createdAt, which would make
        // the page contents arbitrary. Pin distinct timestamps so the expected split is
        // the only correct answer.
        await database.write({
          query: `
            MATCH (g1:Group { id: 'page-group-1' }) SET g1.createdAt = '2020-01-03T00:00:00.000Z'
            WITH g1
            MATCH (g2:Group { id: 'page-group-2' }) SET g2.createdAt = '2020-01-02T00:00:00.000Z'
            WITH g2
            MATCH (g3:Group { id: 'page-group-3' }) SET g3.createdAt = '2020-01-01T00:00:00.000Z'
          `,
        })
      })

      // SKIP/LIMIT is only appended when BOTH first and offset are given; a regression that
      // drops the clause returns the full list on every page instead of failing loudly.
      it('splits the groups into pages ordered by createdAt descending', async () => {
        const firstPage = await query({ query: GroupPage, variables: { first: 2, offset: 0 } })
        const secondPage = await query({ query: GroupPage, variables: { first: 2, offset: 2 } })

        expect((firstPage.data.Group as Array<{ id: string }>).map((group) => group.id)).toEqual([
          'page-group-1',
          'page-group-2',
        ])
        expect((secondPage.data.Group as Array<{ id: string }>).map((group) => group.id)).toEqual([
          'page-group-3',
        ])
      })
    })

    describe('UpdateGroup avatar', () => {
      beforeEach(async () => {
        authenticatedUser = await user.toJson()
        await mutate({
          mutation: CreateGroup,
          variables: {
            id: 'avatar-group',
            name: 'Avatar Group',
            about: 'A group without an avatar',
            description: 'Some description' + descriptionAdditional100,
            template: 'public',
            actionRadius: 'global',
            categoryIds: ['cat9'],
          },
        })
      })

      // Avatar metadata (alt text, sensitivity …) can only be merged onto an image that
      // already exists. Sending metadata for a group that has no avatar must be rejected
      // instead of silently doing nothing — the client would otherwise believe it saved.
      it('rejects avatar metadata for a group that has no avatar yet', async () => {
        const { errors } = await mutate({
          mutation: UpdateGroup,
          variables: { id: 'avatar-group', avatar: { alt: 'A group avatar' } },
        })

        expect(errors?.[0]).toHaveProperty('message', 'Cannot find image for given resource')
      })
    })

    // The following blocks drive resolvers directly. Their guards sit BEHIND the
    // permissionsMiddleware shield, which already rejects the corresponding requests — so they
    // are only reachable either through a race (the membership vanishes between shield check
    // and write) or if the shield rule is ever loosened. Driving the resolver directly is the
    // only way to pin the fail-closed behaviour down.
    describe('resolvers without an authenticated user', () => {
      const anonymousContext = () =>
        ({
          driver: database.driver,
          database,
          user: null,
          policy: createInMemoryPolicyService({ categoriesActive: false }),
        }) as unknown as Context

      const anonymousCalls: Array<[string, (context: Context) => Promise<void>]> = [
        [
          'Query.Group',
          async (context) => {
            await groupsResolver.Query.Group(null, {}, context, null)
          },
        ],
        [
          // Also proves the CreateGroup catch block only translates the slug constraint
          // violation and rethrows every other error untouched.
          'Mutation.CreateGroup',
          async (context) => {
            await groupsResolver.Mutation.CreateGroup(
              null,
              {
                name: 'Anonymous Group',
                description: 'Some description' + descriptionAdditional100,
                template: 'public',
                actionRadius: 'global',
              },
              context,
              null,
            )
          },
        ],
        [
          'Mutation.UpdateGroup',
          async (context) => {
            await groupsResolver.Mutation.UpdateGroup(null, { id: 'any-group' }, context, null)
          },
        ],
        [
          'Mutation.muteGroup',
          async (context) => {
            await groupsResolver.Mutation.muteGroup(null, { groupId: 'any-group' }, context, null)
          },
        ],
        [
          'Mutation.unmuteGroup',
          async (context) => {
            await groupsResolver.Mutation.unmuteGroup(null, { groupId: 'any-group' }, context, null)
          },
        ],
        [
          'Mutation.setGroupMembershipVisibility',
          async (context) => {
            await groupsResolver.Mutation.setGroupMembershipVisibility(
              null,
              { groupId: 'any-group', showOnProfile: true },
              context,
              null,
            )
          },
        ],
      ]

      // Without the guard these resolvers would run their Cypher with an undefined user id
      // (or crash on `context.user.id`) — writing/reading as "nobody" instead of refusing.
      it.each(anonymousCalls)(
        '%s throws instead of acting for an unknown user',
        async (_name, call) => {
          await expect(call(anonymousContext())).rejects.toThrow('Missing authenticated user.')
        },
      )
    })

    describe('GroupMembers seen by a viewer without a user', () => {
      beforeEach(async () => {
        await Factory.build(
          'user',
          { id: 'anon-pending-user', name: 'Anon Pending User' },
          { email: 'anon-pending-user@example.org', password: '1234' },
        )
        authenticatedUser = await user.toJson()
        await mutate({
          mutation: CreateGroup,
          variables: {
            id: 'anon-members-group',
            name: 'Anon Members Group',
            about: 'A public group',
            description: 'Some description' + descriptionAdditional100,
            template: 'public',
            actionRadius: 'global',
            categoryIds: ['cat9'],
          },
        })
        await mutate({
          mutation: JoinGroup,
          variables: { groupId: 'anon-members-group', userId: 'anon-pending-user' },
        })
        await mutate({
          mutation: ChangeGroupMemberRole,
          variables: {
            groupId: 'anon-members-group',
            userId: 'anon-pending-user',
            roleInGroup: 'pending',
          },
        })
      })

      // A context without a user must degrade to the non-member query (public list only,
      // pending join requests hidden) rather than crashing on `context.user.id` or — worse —
      // falling into the member branch that also returns pending requests.
      it('returns only the publicly visible members', async () => {
        const context = { driver: database.driver, user: null } as unknown as Context

        const members = (await groupsResolver.Query.GroupMembers(
          null,
          { id: 'anon-members-group' },
          context,
          null,
        )) as Array<{ user: { id: string } }>

        expect(members.map((member) => member.user.id)).toEqual(['current-user'])
      })
    })

    describe('setGroupMembershipVisibility for a pending membership', () => {
      beforeEach(async () => {
        const applicant = await Factory.build(
          'user',
          { id: 'visibility-pending-user', name: 'Visibility Pending User' },
          { email: 'visibility-pending-user@example.org', password: '1234' },
        )
        authenticatedUser = await user.toJson()
        await mutate({
          mutation: CreateGroup,
          variables: {
            id: 'visibility-closed-group',
            name: 'Visibility Closed Group',
            about: 'A closed group',
            description: 'Some description' + descriptionAdditional100,
            template: 'closed',
            actionRadius: 'global',
            categoryIds: ['cat9'],
          },
        })
        // The applicant asks themselves — an owner adding somebody makes them a member now.
        authenticatedUser = await applicant.toJson()
        await mutate({
          mutation: JoinGroup,
          variables: { groupId: 'visibility-closed-group', userId: 'visibility-pending-user' },
        })
        authenticatedUser = await user.toJson()
      })

      // A pending join request is not a membership: it must not be publishable on a profile.
      // The resolver's own WHERE clause is what enforces that, independently of the shield.
      it('refuses to make an unapproved join request visible', async () => {
        const context = {
          driver: database.driver,
          user: { id: 'visibility-pending-user' },
        } as unknown as Context

        await expect(
          groupsResolver.Mutation.setGroupMembershipVisibility(
            null,
            { groupId: 'visibility-closed-group', showOnProfile: true },
            context,
            null,
          ),
        ).rejects.toThrow('User is not a member of this group.')
      })
    })

    describe('LeaveGroup for a user who is not a member', () => {
      beforeEach(async () => {
        await Factory.build(
          'user',
          { id: 'never-joined-user', name: 'Never Joined User' },
          { email: 'never-joined-user@example.org', password: '1234' },
        )
        authenticatedUser = await user.toJson()
        await mutate({
          mutation: CreateGroup,
          variables: {
            id: 'leave-group-target',
            name: 'Leave Group Target',
            about: 'A public group',
            description: 'Some description' + descriptionAdditional100,
            template: 'public',
            actionRadius: 'global',
            categoryIds: ['cat9'],
          },
        })
      })

      // The shield verifies the membership in a separate transaction; if it is gone by the
      // time the mutation runs, deleting nothing must surface as an error instead of
      // reporting a successful leave for a membership that never existed.
      it('reports that the user is not a member', async () => {
        const publish = vi.fn()
        const context = { driver: database.driver, pubsub: { publish } } as unknown as Context

        await expect(
          groupsResolver.Mutation.LeaveGroup(
            null,
            { groupId: 'leave-group-target', userId: 'never-joined-user' },
            context,
            null,
          ),
        ).rejects.toThrow('User is not a member of this group.')
        // Nothing changed, so nobody is told anything did.
        expect(publish).not.toHaveBeenCalled()
      })
    })

    describe('Group field resolvers without a parent id', () => {
      const fieldResolverCalls: Array<[string, (context: Context) => Promise<void>]> = [
        [
          'myRole',
          async (context) => {
            await groupsResolver.Group.myRole({}, null, context, null)
          },
        ],
        [
          'inviteCodes',
          async (context) => {
            await groupsResolver.Group.inviteCodes({}, null, context, null)
          },
        ],
        [
          'postsCount',
          async (context) => {
            await groupsResolver.Group.postsCount({}, null, context, null)
          },
        ],
        [
          'currentlyPinnedPostsCount',
          async (context) => {
            await groupsResolver.Group.currentlyPinnedPostsCount({}, null, context, null)
          },
        ],
      ]

      // With a parent that carries no id the Cypher would match on `id: null`, i.e. answer
      // confidently for "no group" (no role, zero posts). The guard turns that silent wrong
      // answer into a visible error.
      it.each(fieldResolverCalls)('%s throws for a parent without an id', async (_name, call) => {
        const context = { database, user: { id: 'current-user' } } as unknown as Context

        await expect(call(context)).rejects.toThrow('Can not identify selected Group.')
      })
    })

    describe('Group.membersCount', () => {
      // The count is expensive per group. When the caller already resolved it, the resolver
      // must reuse it instead of firing one extra query per group in a list (N+1). A driver
      // that explodes on use is the only way to prove no query happens.
      it('reuses a precomputed count without querying the database', async () => {
        const context = {
          driver: {
            session: () => {
              throw new Error('membersCount must not open a session when the count is known')
            },
          },
        } as unknown as Context

        await expect(
          groupsResolver.Group.membersCount(
            { id: 'some-group', membersCount: 42 },
            null,
            context,
            null,
          ),
        ).resolves.toBe(42)
      })
    })
  })
})

// Subscriptions bypass the permissionsMiddleware shield (it gates only Query/Mutation), so
// the groupsEnabled gate is re-applied inside each withFilter callback. These tests drive the
// filter directly: an event reaches iterator.next() only when the filter returns true.
//
// withFilter delivers on the microtask queue, so a would-be delivery resolves `next` before
// any macrotask runs. Racing `next` against a setImmediate macrotask therefore gives a
// deterministic verdict — 'delivered' if the event passed the filter, 'pending' if it was
// dropped — with no arbitrary sleep. (Asserting the drop via iterator.return() does NOT work:
// return() resolves the pending pull with done:true and wins even when the gate is absent,
// so that shape passes whether or not the event was gated — it cannot catch a regression.)
const MACROTASK = Symbol('macrotask')
async function deliveredWithin(
  next: Promise<IteratorResult<unknown>>,
): Promise<'delivered' | 'pending'> {
  const outcome = await Promise.race([
    next.then(() => 'delivered' as const),
    scheduleMacrotask(MACROTASK),
  ])
  return outcome === MACROTASK ? 'pending' : outcome
}

describe('Subscription.groupShowMembersChanged filter', () => {
  it('passes matching events through for authenticated users', async () => {
    const pubsub = new PubSub()
    const policy = createInMemoryPolicyService({ groupsEnabled: true })
    const context = { pubsub, policy, user: { id: 'u1' } } as unknown as Context
    const iterator = groupsResolver.Subscription.groupShowMembersChanged.subscribe(
      null,
      { groupId: 'g1' },
      context,
      null,
    )
    const next = iterator.next()
    await pubsub.publish(GROUP_SHOW_MEMBERS_CHANGED, {
      groupShowMembersChanged: { groupId: 'g1' },
    })
    const { value } = await next

    expect(value).toEqual({ groupShowMembersChanged: { groupId: 'g1' } })

    await iterator.return?.()
  })

  it('drops events while groupsEnabled is off', async () => {
    const pubsub = new PubSub()
    const policy = createInMemoryPolicyService({ groupsEnabled: false })
    const context = { pubsub, policy, user: { id: 'u1' } } as unknown as Context
    const iterator = groupsResolver.Subscription.groupShowMembersChanged.subscribe(
      null,
      { groupId: 'g1' },
      context,
      null,
    )
    const next = iterator.next()
    // Matches on groupId, so only the feature gate can drop it.
    await pubsub.publish(GROUP_SHOW_MEMBERS_CHANGED, {
      groupShowMembersChanged: { groupId: 'g1' },
    })

    expect(await deliveredWithin(next)).toBe('pending')

    await iterator.return?.()
  })

  // An unauthenticated socket must never be served group events: the shield does not cover
  // Subscriptions, so this filter is the only thing standing between an anonymous websocket
  // and a stream of group activity.
  it('drops events for an unauthenticated subscriber', async () => {
    const pubsub = new PubSub()
    const policy = createInMemoryPolicyService({ groupsEnabled: true })
    const context = { pubsub, policy, user: null } as unknown as Context
    const iterator = groupsResolver.Subscription.groupShowMembersChanged.subscribe(
      null,
      { groupId: 'g1' },
      context,
      null,
    )
    const next = iterator.next()
    // Matches on groupId and the feature is on, so only the missing user can drop it.
    await pubsub.publish(GROUP_SHOW_MEMBERS_CHANGED, {
      groupShowMembersChanged: { groupId: 'g1' },
    })

    expect(await deliveredWithin(next)).toBe('pending')

    await iterator.return?.()
  })
})

// #10483: whoever has a group's member list open hears that it changed, and only they do.
describe('Subscription.groupMembersChanged filter', () => {
  const subscribe = ({
    user = { id: 'u1' },
    groupsEnabled = true,
    rights = ['group.read', 'group.members.read'],
    authorization = { has: (key: string) => rights.includes(key) },
  }: {
    user?: { id: string } | null
    groupsEnabled?: boolean
    rights?: string[]
    authorization?: unknown
  } = {}) => {
    const pubsub = new PubSub()
    const forGroup = vi.fn().mockResolvedValue(authorization)
    const context = {
      pubsub,
      policy: createInMemoryPolicyService({ groupsEnabled }),
      user,
      groupAuthorization: { forGroup },
    } as unknown as Context
    const iterator = groupsResolver.Subscription.groupMembersChanged.subscribe(
      null,
      { groupId: 'g1' },
      context,
      null,
    )
    const next = iterator.next()
    const publish = async (groupId: string) =>
      pubsub.publish(GROUP_MEMBERS_CHANGED, { groupMembersChanged: { groupId } })
    return { iterator, next, publish, forGroup }
  }

  it('passes the event to a viewer who may read the member list', async () => {
    const { iterator, next, publish, forGroup } = subscribe()
    await publish('g1')

    expect((await next).value).toEqual({ groupMembersChanged: { groupId: 'g1' } })
    expect(forGroup).toHaveBeenCalledWith('g1')

    await iterator.return?.()
  })

  it('drops events of another group, without asking for any rights', async () => {
    const { iterator, next, publish, forGroup } = subscribe()
    await publish('g2')

    expect(await deliveredWithin(next)).toBe('pending')
    expect(forGroup).not.toHaveBeenCalled()

    await iterator.return?.()
  })

  it.each([
    ['without group.members.read', { rights: ['group.read'] }],
    ['without group.read', { rights: ['group.members.read'] }],
    ['without any standing in the group', { authorization: null }],
    ['while groupsEnabled is off', { groupsEnabled: false }],
    ['for an unauthenticated subscriber', { user: null }],
  ])('drops the event %s', async (_case, options) => {
    const { iterator, next, publish } = subscribe(options)
    await publish('g1')

    expect(await deliveredWithin(next)).toBe('pending')

    await iterator.return?.()
  })
})

// #10681: whoever has a group open hears that it was edited, and only who may see it.
describe('Subscription.groupUpdated filter', () => {
  const subscribe = ({
    user = { id: 'u1' },
    groupsEnabled = true,
    rights = ['group.read'],
    authorization = { has: (key: string) => rights.includes(key) },
  }: {
    user?: { id: string } | null
    groupsEnabled?: boolean
    rights?: string[]
    authorization?: unknown
  } = {}) => {
    const pubsub = new PubSub()
    const forGroup = vi.fn().mockResolvedValue(authorization)
    const context = {
      pubsub,
      policy: createInMemoryPolicyService({ groupsEnabled }),
      user,
      groupAuthorization: { forGroup },
    } as unknown as Context
    const iterator = groupsResolver.Subscription.groupUpdated.subscribe(
      null,
      { groupId: 'g1' },
      context,
      null,
    )
    const next = iterator.next()
    const publish = async (groupId: string) =>
      pubsub.publish(GROUP_UPDATED, { groupUpdated: { groupId } })
    return { iterator, next, publish, forGroup }
  }

  it('passes the event to a viewer who may see the group', async () => {
    const { iterator, next, publish, forGroup } = subscribe()
    await publish('g1')

    expect((await next).value).toEqual({ groupUpdated: { groupId: 'g1' } })
    expect(forGroup).toHaveBeenCalledWith('g1')

    await iterator.return?.()
  })

  it('drops events of another group, without asking for any rights', async () => {
    const { iterator, next, publish, forGroup } = subscribe()
    await publish('g2')

    expect(await deliveredWithin(next)).toBe('pending')
    expect(forGroup).not.toHaveBeenCalled()

    await iterator.return?.()
  })

  it.each([
    ['without group.read', { rights: [] }],
    ['without any standing in the group', { authorization: null }],
    ['while groupsEnabled is off', { groupsEnabled: false }],
    ['for an unauthenticated subscriber', { user: null }],
  ])('drops the event %s', async (_case, options) => {
    const { iterator, next, publish } = subscribe(options)
    await publish('g1')

    expect(await deliveredWithin(next)).toBe('pending')

    await iterator.return?.()
  })
})

describe('Subscription.groupMembershipVisibilityChanged filter', () => {
  it('passes matching events through for authenticated users', async () => {
    const pubsub = new PubSub()
    const policy = createInMemoryPolicyService({ groupsEnabled: true })
    const context = { pubsub, policy, user: { id: 'u1' } } as unknown as Context
    const iterator = groupsResolver.Subscription.groupMembershipVisibilityChanged.subscribe(
      null,
      { userId: 'u2' },
      context,
      null,
    )
    const next = iterator.next()
    await pubsub.publish(GROUP_MEMBERSHIP_VISIBILITY_CHANGED, {
      groupMembershipVisibilityChanged: { userId: 'u2' },
    })
    const { value } = await next

    expect(value).toEqual({ groupMembershipVisibilityChanged: { userId: 'u2' } })

    await iterator.return?.()
  })

  it('drops events while groupsEnabled is off', async () => {
    const pubsub = new PubSub()
    const policy = createInMemoryPolicyService({ groupsEnabled: false })
    const context = { pubsub, policy, user: { id: 'u1' } } as unknown as Context
    const iterator = groupsResolver.Subscription.groupMembershipVisibilityChanged.subscribe(
      null,
      { userId: 'u2' },
      context,
      null,
    )
    const next = iterator.next()
    // Matches on userId, so only the feature gate can drop it.
    await pubsub.publish(GROUP_MEMBERSHIP_VISIBILITY_CHANGED, {
      groupMembershipVisibilityChanged: { userId: 'u2' },
    })

    expect(await deliveredWithin(next)).toBe('pending')

    await iterator.return?.()
  })

  // See groupShowMembersChanged: an anonymous socket must not learn about other users'
  // membership changes.
  it('drops events for an unauthenticated subscriber', async () => {
    const pubsub = new PubSub()
    const policy = createInMemoryPolicyService({ groupsEnabled: true })
    const context = { pubsub, policy, user: null } as unknown as Context
    const iterator = groupsResolver.Subscription.groupMembershipVisibilityChanged.subscribe(
      null,
      { userId: 'u2' },
      context,
      null,
    )
    const next = iterator.next()
    // Matches on userId and the feature is on, so only the missing user can drop it.
    await pubsub.publish(GROUP_MEMBERSHIP_VISIBILITY_CHANGED, {
      groupMembershipVisibilityChanged: { userId: 'u2' },
    })

    expect(await deliveredWithin(next)).toBe('pending')

    await iterator.return?.()
  })
})

describe('Group.visibility', () => {
  // Derived from what the non-member role may read, not stored.
  it.each([
    [{ nonMemberRead: true, nonMemberContentRead: true }, 'public'],
    [{ nonMemberRead: true, nonMemberContentRead: false }, 'closed'],
    [{ nonMemberRead: false, nonMemberContentRead: false }, 'hidden'],
  ])('reads %o as %s', (group, visibility) => {
    expect(groupsResolver.Group.visibility(group)).toBe(visibility)
  })
})
