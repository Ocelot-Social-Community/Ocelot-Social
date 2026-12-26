/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { PubSub } from 'graphql-subscriptions'
import { beforeAll, afterAll, describe, it, expect } from 'vitest'

import { ROOM_UPDATED } from '@constants/subscriptions'
import Factory, { cleanDatabase } from '@db/factories'
import CreateGroupRoom from '@graphql/queries/messaging/CreateGroupRoom.gql'
import CreateMessage from '@graphql/queries/messaging/CreateMessage.gql'
import Room from '@graphql/queries/messaging/Room.gql'
import UnreadRooms from '@graphql/queries/messaging/UnreadRooms.gql'
import { createApolloTestSetup } from '@root/test/helpers'

import roomsResolvers, { roomUpdatedFilter } from './rooms'

import type { ApolloTestSetup } from '@root/test/helpers'
import type { Context } from '@src/context'
import type { RoleDefinition } from '@src/role'

let chattingUser, otherChattingUser, notChattingUser
let authenticatedUser: Context['user']
// Per-test role override, for the one case where the network side reaches into a group.
let rolesOverride: RoleDefinition[] | undefined
const context = () => ({ authenticatedUser, roles: rolesOverride })
let mutate: ApolloTestSetup['mutate']
let query: ApolloTestSetup['query']
let database: ApolloTestSetup['database']
let server: ApolloTestSetup['server']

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

describe('Room', () => {
  let roomId: string

  beforeAll(async () => {
    ;[chattingUser, otherChattingUser, notChattingUser] = await Promise.all([
      Factory.build('user', {
        id: 'chatting-user',
        name: 'Chatting User',
      }),
      Factory.build('user', {
        id: 'other-chatting-user',
        name: 'Other Chatting User',
      }),
      Factory.build('user', {
        id: 'not-chatting-user',
        name: 'Not Chatting User',
      }),
      Factory.build('user', {
        id: 'second-chatting-user',
        name: 'Second Chatting User',
      }),
      Factory.build('user', {
        id: 'third-chatting-user',
        name: 'Third Chatting User',
      }),
    ])
  })

  describe('create room via CreateMessage with userId', () => {
    describe('unauthenticated', () => {
      beforeAll(() => {
        authenticatedUser = null
      })

      it('throws authorization error', async () => {
        await expect(
          mutate({
            mutation: CreateMessage,
            variables: {
              userId: 'some-id',
              content: 'init',
            },
          }),
        ).resolves.toMatchObject({
          errors: [{ message: 'Not Authorized!' }],
        })
      })
    })

    describe('authenticated', () => {
      beforeAll(async () => {
        authenticatedUser = await chattingUser.toJson()
      })

      describe('user id does not exist', () => {
        it('returns null', async () => {
          await expect(
            mutate({
              mutation: CreateMessage,
              variables: {
                userId: 'not-existing-user',
                content: 'init',
              },
            }),
          ).resolves.toMatchObject({
            errors: undefined,
            data: {
              CreateMessage: null,
            },
          })
        })
      })

      describe('user id is self', () => {
        it('throws error', async () => {
          await expect(
            mutate({
              mutation: CreateMessage,
              variables: {
                userId: 'chatting-user',
                content: 'init',
              },
            }),
          ).resolves.toMatchObject({
            errors: [{ message: 'You cannot create a chat with yourself.' }],
          })
        })
      })

      describe('user id exists', () => {
        it('creates a room and returns the message with room id', async () => {
          const result = await mutate({
            mutation: CreateMessage,
            variables: {
              userId: 'other-chatting-user',
              content: 'init',
            },
          })
          roomId = result.data.CreateMessage.room.id

          expect(result).toMatchObject({
            errors: undefined,
            data: {
              CreateMessage: {
                id: expect.any(String),
                content: 'init',
                room: {
                  id: expect.any(String),
                },
              },
            },
          })
        })
      })

      describe('send message to same user id again', () => {
        it('returns the same room id', async () => {
          const result = await mutate({
            mutation: CreateMessage,
            variables: {
              userId: 'other-chatting-user',
              content: 'another message',
            },
          })

          expect(result).toMatchObject({
            errors: undefined,
            data: {
              CreateMessage: {
                room: {
                  id: roomId,
                },
              },
            },
          })
        })
      })
    })
  })

  describe('query room', () => {
    describe('unauthenticated', () => {
      beforeAll(() => {
        authenticatedUser = null
      })

      it('throws authorization error', async () => {
        await expect(query({ query: Room })).resolves.toMatchObject({
          errors: [{ message: 'Not Authorized!' }],
        })
      })
    })

    describe('authenticated', () => {
      describe('as creator of room', () => {
        beforeAll(async () => {
          authenticatedUser = await chattingUser.toJson()
        })

        it('returns the room', async () => {
          const result = await query({ query: Room })

          expect(result).toMatchObject({
            errors: undefined,
            data: {
              Room: [
                {
                  id: expect.any(String),
                  roomId: result.data.Room[0].id,
                  roomName: 'Other Chatting User',
                  users: expect.arrayContaining([
                    {
                      id: 'chatting-user',
                      name: 'Chatting User',
                      avatar: {
                        url: expect.any(String),
                      },
                    },
                    {
                      id: 'other-chatting-user',
                      name: 'Other Chatting User',
                      avatar: {
                        url: expect.any(String),
                      },
                    },
                  ]),
                },
              ],
            },
          })
        })
      })

      describe('as chatter of room', () => {
        beforeAll(async () => {
          authenticatedUser = await otherChattingUser.toJson()
        })

        it('returns the room', async () => {
          const result = await query({ query: Room })

          expect(result).toMatchObject({
            errors: undefined,
            data: {
              Room: [
                {
                  id: expect.any(String),
                  roomId: result.data.Room[0].id,
                  roomName: 'Chatting User',
                  unreadCount: 2,
                  users: expect.arrayContaining([
                    {
                      id: 'chatting-user',
                      name: 'Chatting User',
                      avatar: {
                        url: expect.any(String),
                      },
                    },
                    {
                      id: 'other-chatting-user',
                      name: 'Other Chatting User',
                      avatar: {
                        url: expect.any(String),
                      },
                    },
                  ]),
                },
              ],
            },
          })
        })
      })

      describe('as not chatter of room', () => {
        beforeAll(async () => {
          authenticatedUser = await notChattingUser.toJson()
        })

        it('returns no rooms', async () => {
          await expect(query({ query: Room })).resolves.toMatchObject({
            errors: undefined,
            data: {
              Room: [],
            },
          })
        })
      })
    })
  })

  describe('unread rooms query', () => {
    describe('unauthenticated', () => {
      it('throws authorization error', async () => {
        authenticatedUser = null

        await expect(
          query({
            query: UnreadRooms,
          }),
        ).resolves.toMatchObject({
          errors: [{ message: 'Not Authorized!' }],
        })
      })
    })

    describe('authenticated', () => {
      beforeAll(async () => {
        authenticatedUser = await chattingUser.toJson()
        await mutate({
          mutation: CreateMessage,
          variables: {
            userId: 'not-chatting-user',
            content: 'Message to not chatting user',
          },
        })
        await mutate({
          mutation: CreateMessage,
          variables: {
            roomId,
            content: '1st message to other chatting user',
          },
        })
        await mutate({
          mutation: CreateMessage,
          variables: {
            roomId,
            content: '2nd message to other chatting user',
          },
        })
        authenticatedUser = await otherChattingUser.toJson()
        await mutate({
          mutation: CreateMessage,
          variables: {
            userId: 'not-chatting-user',
            content: 'Other message to not chatting user',
          },
        })
      })

      describe('as chatting user', () => {
        it('has 0 unread rooms', async () => {
          authenticatedUser = await chattingUser.toJson()

          await expect(
            query({
              query: UnreadRooms,
            }),
          ).resolves.toMatchObject({
            data: {
              UnreadRooms: 0,
            },
          })
        })
      })

      describe('as other chatting user', () => {
        it('has 1 unread rooms', async () => {
          authenticatedUser = await otherChattingUser.toJson()

          await expect(
            query({
              query: UnreadRooms,
            }),
          ).resolves.toMatchObject({
            data: {
              UnreadRooms: 1,
            },
          })
        })

        it('when chattingUser is blocked has 0 unread rooms', async () => {
          authenticatedUser = await otherChattingUser.toJson()
          await otherChattingUser.relateTo(chattingUser, 'blocked')

          await expect(
            query({
              query: UnreadRooms,
            }),
          ).resolves.toMatchObject({
            data: {
              UnreadRooms: 0,
            },
          })
        })

        it('when chattingUser is muted has 0 unread rooms', async () => {
          authenticatedUser = await otherChattingUser.toJson()
          await otherChattingUser.relateTo(chattingUser, 'muted')

          await expect(
            query({
              query: UnreadRooms,
            }),
          ).resolves.toMatchObject({
            data: {
              UnreadRooms: 0,
            },
          })
        })
      })

      describe('as not chatting user', () => {
        it('has 2 unread rooms', async () => {
          authenticatedUser = await notChattingUser.toJson()

          await expect(
            query({
              query: UnreadRooms,
            }),
          ).resolves.toMatchObject({
            data: {
              UnreadRooms: 2,
            },
          })
        })
      })
    })
  })

  describe('query several rooms', () => {
    beforeAll(async () => {
      authenticatedUser = await chattingUser.toJson()
      await mutate({
        mutation: CreateMessage,
        variables: {
          userId: 'second-chatting-user',
          content: 'init',
        },
      })
      await mutate({
        mutation: CreateMessage,
        variables: {
          userId: 'third-chatting-user',
          content: 'init',
        },
      })
    })

    it('returns the rooms paginated', async () => {
      await expect(query({ query: Room, variables: { first: 3 } })).resolves.toMatchObject({
        errors: undefined,
        data: {
          Room: expect.arrayContaining([
            expect.objectContaining({
              id: expect.any(String),
              roomId: expect.any(String),
              roomName: 'Third Chatting User',
              lastMessageAt: expect.any(String),
              unreadCount: 0,
              lastMessage: expect.objectContaining({
                content: 'init',
                senderId: 'chatting-user',
              }),
              users: expect.arrayContaining([
                expect.objectContaining({
                  id: 'chatting-user',
                  name: 'Chatting User',
                  avatar: {
                    url: expect.any(String),
                  },
                }),
                expect.objectContaining({
                  id: 'third-chatting-user',
                  name: 'Third Chatting User',
                  avatar: {
                    url: expect.any(String),
                  },
                }),
              ]),
            }),
            expect.objectContaining({
              id: expect.any(String),
              roomId: expect.any(String),
              roomName: 'Second Chatting User',
              lastMessageAt: expect.any(String),
              unreadCount: 0,
              lastMessage: expect.objectContaining({
                content: 'init',
                senderId: 'chatting-user',
              }),
              users: expect.arrayContaining([
                expect.objectContaining({
                  id: 'chatting-user',
                  name: 'Chatting User',
                  avatar: {
                    url: expect.any(String),
                  },
                }),
                expect.objectContaining({
                  id: 'second-chatting-user',
                  name: 'Second Chatting User',
                  avatar: {
                    url: expect.any(String),
                  },
                }),
              ]),
            }),
            expect.objectContaining({
              id: expect.any(String),
              roomId: expect.any(String),
              roomName: 'Other Chatting User',
              lastMessageAt: expect.any(String),
              unreadCount: 0,
              lastMessage: {
                id: expect.any(String),
                content: '2nd message to other chatting user',
                senderId: 'chatting-user',
                username: 'Chatting User',
                avatar: expect.any(String),
                date: expect.any(String),
                saved: true,
                distributed: false,
                seen: false,
              },
              users: expect.arrayContaining([
                expect.objectContaining({
                  id: 'chatting-user',
                  name: 'Chatting User',
                  avatar: {
                    url: expect.any(String),
                  },
                }),
                expect.objectContaining({
                  id: 'other-chatting-user',
                  name: 'Other Chatting User',
                  avatar: {
                    url: expect.any(String),
                  },
                }),
              ]),
            }),
          ]),
        },
      })
      // Note: offset-based pagination removed in favor of cursor-based (before parameter)
    })

    // `before` IS the cursor — the chat list pages by handing back the sortDate of the oldest
    // room it already has. Without the condition every "load more" would re-serve page one, and
    // the client would append the same rooms forever.
    it('pages backwards from a `before` cursor', async () => {
      const firstPage = await query({ query: Room, variables: { first: 1 } })
      const cursor = firstPage.data.Room[0].lastMessageAt as string

      const secondPage = await query({ query: Room, variables: { first: 10, before: cursor } })

      expect(secondPage.errors).toBeUndefined()

      const dates = secondPage.data.Room.map(
        (room: { lastMessageAt: string }) => room.lastMessageAt,
      )

      expect(dates.length).toBeGreaterThan(0)
      // As instants, not as strings: Neo4j drops trailing zeros of the fraction ("…04.12Z" for
      // 120 ms), and since "Z" sorts after any digit that one reads as later than "…04.123Z".
      expect(dates.every((date: string) => Date.parse(date) < Date.parse(cursor))).toBe(true)
    })

    // Neo4j's toString(datetime()) drops trailing zeros of the fraction, so 890 ms is stored as
    // "….89Z" — which as a string sorts AFTER "….895Z". The list and its cursor have to compare
    // the timestamps as points in time, or one message in ten puts its room in the wrong place.
    describe('with a last message timestamp whose fraction ends in zero', () => {
      const earlier = '2099-01-01T00:00:00.89Z'
      const later = '2099-01-01T00:00:00.895Z'
      const setLastMessageAt = `
        MATCH (:User { id: 'chatting-user' })-[:CHATS_IN]->(room:Room)<-[:CHATS_IN]-(:User { id: $userId })
        WITH room, room.lastMessageAt AS previous
        SET room.lastMessageAt = $lastMessageAt
        RETURN previous`
      let previousSecond: string, previousThird: string

      beforeAll(async () => {
        const [second, third] = await Promise.all([
          database.neode.cypher(setLastMessageAt, {
            userId: 'second-chatting-user',
            lastMessageAt: earlier,
          }),
          database.neode.cypher(setLastMessageAt, {
            userId: 'third-chatting-user',
            lastMessageAt: later,
          }),
        ])
        previousSecond = second.records[0].get('previous')
        previousThird = third.records[0].get('previous')
      })

      afterAll(async () => {
        await Promise.all([
          database.neode.cypher(setLastMessageAt, {
            userId: 'second-chatting-user',
            lastMessageAt: previousSecond,
          }),
          database.neode.cypher(setLastMessageAt, {
            userId: 'third-chatting-user',
            lastMessageAt: previousThird,
          }),
        ])
      })

      it('sorts the rooms chronologically', async () => {
        const result = await query({ query: Room, variables: { first: 2 } })

        expect(result.errors).toBeUndefined()
        expect(result.data.Room.map((room: { roomName: string }) => room.roomName)).toEqual([
          'Third Chatting User',
          'Second Chatting User',
        ])
      })

      it('pages backwards chronologically', async () => {
        const result = await query({ query: Room, variables: { first: 1, before: later } })

        expect(result.errors).toBeUndefined()
        expect(result.data.Room.map((room: { roomName: string }) => room.roomName)).toEqual([
          'Second Chatting User',
        ])
      })
    })

    // The chat list's search box. It matches on the room NAME, which for a direct message is the
    // other participant's name — a room the current user does not chat in must not surface
    // through it, so the filter is added to the same authorised match rather than applied after.
    it('filters the room list by a search term, case-insensitively', async () => {
      const searchRooms = `
        query ($search: String) {
          Room(first: 10, search: $search) { roomName }
        }`

      const result = await query({ query: searchRooms, variables: { search: 'second' } })

      expect(result.errors).toBeUndefined()
      expect(result.data.Room.map((room: { roomName: string }) => room.roomName)).toEqual([
        'Second Chatting User',
      ])
    })
  })

  describe('query single room', () => {
    let result: any = null

    beforeAll(async () => {
      authenticatedUser = await chattingUser.toJson()
      result = await query({ query: Room })
    })

    describe('as chatter of room', () => {
      it('returns the room', async () => {
        await expect(
          query({
            query: Room,
            variables: { first: 2, offset: 0, id: result.data.Room[0].id },
          }),
        ).resolves.toMatchObject({
          errors: undefined,
          data: {
            Room: [
              {
                id: expect.any(String),
                roomId: expect.any(String),
                roomName: result.data.Room[0].roomName,
                users: expect.any(Array),
              },
            ],
          },
        })
      })

      describe('as not chatter of room', () => {
        beforeAll(async () => {
          authenticatedUser = await notChattingUser.toJson()
        })

        it('returns no room', async () => {
          authenticatedUser = await notChattingUser.toJson()

          await expect(
            query({
              query: Room,
              variables: { first: 2, offset: 0, id: result.data.Room[0].id },
            }),
          ).resolves.toMatchObject({
            errors: undefined,
            data: {
              Room: [],
            },
          })
        })
      })
    })
  })

  describe('query room by userId', () => {
    beforeAll(async () => {
      authenticatedUser = await chattingUser.toJson()
    })

    it('returns the DM room with the specified user', async () => {
      const result = await query({
        query: Room,
        variables: { userId: 'other-chatting-user' },
      })

      expect(result).toMatchObject({
        errors: undefined,
        data: {
          Room: [
            expect.objectContaining({
              roomName: 'Other Chatting User',
              users: expect.arrayContaining([
                expect.objectContaining({ id: 'chatting-user' }),
                expect.objectContaining({ id: 'other-chatting-user' }),
              ]),
            }),
          ],
        },
      })
    })

    it('returns empty when no DM room exists', async () => {
      const result = await query({
        query: Room,
        variables: { userId: 'non-existent-user' },
      })

      expect(result).toMatchObject({
        errors: undefined,
        data: {
          Room: [],
        },
      })
    })
  })

  describe('query room by groupId', () => {
    let groupRoomId: string

    beforeAll(async () => {
      await Factory.build(
        'group',
        {
          id: 'test-group',
          name: 'Test Group',
        },
        { owner: chattingUser },
      )
      // Add other user as member
      const session = database.driver.session()
      try {
        await session.writeTransaction((txc) =>
          txc.run(
            `MATCH (u:User {id: 'other-chatting-user'}), (g:Group {id: 'test-group'})
             MERGE (u)-[m:MEMBER_OF]->(g) SET m.role = 'usual', m.createdAt = toString(datetime())`,
          ),
        )
      } finally {
        await session.close()
      }
      authenticatedUser = await chattingUser.toJson()
    })

    describe('CreateGroupRoom', () => {
      it('creates a group room', async () => {
        const result = await mutate({
          mutation: CreateGroupRoom,
          variables: { groupId: 'test-group' },
        })

        expect(result).toMatchObject({
          errors: undefined,
          data: {
            CreateGroupRoom: expect.objectContaining({
              roomName: 'Test Group',
              isGroupRoom: true,
              users: expect.arrayContaining([
                expect.objectContaining({ id: 'chatting-user' }),
                expect.objectContaining({ id: 'other-chatting-user' }),
              ]),
            }),
          },
        })

        groupRoomId = result.data.CreateGroupRoom.id
      })

      it('returns existing room on second call', async () => {
        const result = await mutate({
          mutation: CreateGroupRoom,
          variables: { groupId: 'test-group' },
        })

        expect(result.data.CreateGroupRoom.id).toBe(groupRoomId)
      })

      it('fails for non-member', async () => {
        authenticatedUser = await notChattingUser.toJson()
        const result = await mutate({
          mutation: CreateGroupRoom,
          variables: { groupId: 'test-group' },
        })

        expect(result.errors).toBeDefined()

        authenticatedUser = await chattingUser.toJson()
      })

      it('fails for a network administrator who is not a member either', async () => {
        // `group.administer.any_public` folds the whole group catalog in — but only once it has
        // been picked up (groupRole/elevation.ts), and reading is all it gives before that. So
        // the shield refuses here, and even elevated it would get no further: a group room is
        // built FROM the group's members, and somebody who is not one has nothing to build it
        // from. The recovery path promotes existing members (concept E16); it does not make a
        // network admin a chat participant.
        rolesOverride = [
          {
            name: 'user',
            protected: false,
            permissions: ['group.administer.any_public'],
          },
        ]
        authenticatedUser = await notChattingUser.toJson()

        const result = await mutate({
          mutation: CreateGroupRoom,
          variables: { groupId: 'test-group' },
        })

        expect(result.errors?.[0].message).toMatch(/Not Authorized!|Could not create group room/)

        rolesOverride = undefined
        authenticatedUser = await chattingUser.toJson()
      })

      it('opens the first room for an applicant whose role was given the read right', async () => {
        // The shield lets the applicant through (group.chat.read on `pending`); building the
        // room must not refuse them for being no full member yet.
        await Factory.build(
          'group',
          { id: 'applicant-group', name: 'Applicant Group' },
          { owner: chattingUser },
        )
        const session = database.driver.session()
        try {
          await session.writeTransaction((txc) =>
            txc.run(
              `MATCH (u:User {id: 'not-chatting-user'}), (g:Group {id: 'applicant-group'})
               MERGE (u)-[m:MEMBER_OF]->(g) SET m.role = 'pending', m.createdAt = toString(datetime())
               WITH g
               MATCH (g)-[:HAS_GROUP_ROLE]->(role:GroupRole {name: 'pending'})
               SET role.permissions = '["group.read","group.chat.read"]'`,
            ),
          )
        } finally {
          await session.close()
        }
        authenticatedUser = await notChattingUser.toJson()

        const result = await mutate({
          mutation: CreateGroupRoom,
          variables: { groupId: 'applicant-group' },
        })

        expect(result.errors).toBeUndefined()
        expect(result.data.CreateGroupRoom.users).toEqual(
          expect.arrayContaining([expect.objectContaining({ id: 'not-chatting-user' })]),
        )

        authenticatedUser = await chattingUser.toJson()
      })
    })

    describe('query by groupId', () => {
      it('returns the group room', async () => {
        const result = await query({
          query: Room,
          variables: { groupId: 'test-group' },
        })

        expect(result).toMatchObject({
          errors: undefined,
          data: {
            Room: [
              expect.objectContaining({
                id: groupRoomId,
                roomName: 'Test Group',
              }),
            ],
          },
        })
      })

      it('returns empty for non-existent group', async () => {
        const result = await query({
          query: Room,
          variables: { groupId: 'non-existent' },
        })

        expect(result).toMatchObject({
          errors: undefined,
          data: {
            Room: [],
          },
        })
      })
    })
  })
})

describe(roomUpdatedFilter, () => {
  it('returns true when payload userId matches context user', () => {
    expect(roomUpdatedFilter({ userId: 'u1' }, {}, { user: { id: 'u1' } })).toBe(true)
  })

  it('returns false when userId does not match', () => {
    expect(roomUpdatedFilter({ userId: 'u1' }, {}, { user: { id: 'u2' } })).toBe(false)
  })

  it('returns false when context user is null', () => {
    expect(roomUpdatedFilter({ userId: 'u1' }, {}, { user: null })).toBe(false)
  })
})

// The filter above says nothing about whether roomUpdated is attached to it, or to the right
// channel. A subscription wired to the wrong constant never fires (and nothing fails); one wired
// without the filter pushes every user's room updates into every open socket.
describe('Subscription.roomUpdated', () => {
  it('delivers only the room updates addressed to the subscriber', async () => {
    const pubsub = new PubSub()
    const iterator = roomsResolvers.Subscription.roomUpdated.subscribe(
      null,
      {},
      { user: { id: 'u1' }, pubsub },
      null,
    )
    const delivered = iterator.next()

    await pubsub.publish(ROOM_UPDATED, { userId: 'u2', roomUpdated: { id: 'not-mine' } })
    await pubsub.publish(ROOM_UPDATED, { userId: 'u1', roomUpdated: { id: 'mine' } })

    expect((await delivered).value).toMatchObject({ roomUpdated: { id: 'mine' } })

    await iterator.return?.()
  })
})

// Room.roomId is non-null in the schema, and Room nodes do not carry a `roomId` property — so
// every payload that did NOT come from the Room query (a roomUpdated subscription push, above)
// depends on this fallback. Returning undefined for a non-null field takes the whole payload
// down with it.
describe('Room.roomId', () => {
  it.each([
    ['a payload that already carries roomId', { roomId: 'from-payload' }, 'from-payload'],
    ['a Room node, which only has id', { id: 'from-node' }, 'from-node'],
    ['a parent with neither', {}, null],
  ])('resolves %s', (_name, parent, expected) => {
    expect(roomsResolvers.Room.roomId(parent)).toBe(expected)
  })
})
