/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */

import { setTimeout as delay } from 'node:timers/promises'

import { parse } from 'graphql'
import { PubSub } from 'graphql-subscriptions'
import { beforeAll, beforeEach, afterAll, describe, it, expect } from 'vitest'

import { VIDEO_CALL_PARTICIPANT_COUNT_CHANGED } from '@constants/subscriptions'

import type { ApolloTestSetup } from '@root/test/helpers'
import type { Context } from '@src/context'
import type { RoleDefinition } from '@src/role'

let listParticipantsMock = vi.fn<(...args: unknown[]) => Promise<unknown>>()
let listRoomsMock = vi.fn<(...args: unknown[]) => Promise<unknown>>()

vi.mock('livekit-server-sdk', () => {
  class MockTwirpError extends Error {
    status: number
    code?: string
    constructor(name: string, message: string, status: number, code?: string) {
      super(message)
      this.name = name
      this.status = status
      this.code = code
    }
  }
  return {
    AccessToken: vi
      .fn<(apiKey: string, apiSecret: string, opts: unknown) => unknown>()
      .mockImplementation(function (apiKey: string, _apiSecret: string, opts) {
        const grants: Record<string, unknown> = {}
        return {
          addGrant: (g: Record<string, unknown>) => Object.assign(grants, g),
          // eslint-disable-next-line @typescript-eslint/promise-function-async
          toJwt: () =>
            Promise.resolve(
              `mocked-jwt.${apiKey}.${(opts as { identity: string }).identity}.${(grants as { room?: string }).room ?? ''}`,
            ),
        }
      }),
    // `function`, not an arrow: the resolver calls `new RoomServiceClient(...)` and vitest
    // constructs the implementation with Reflect.construct, which arrows do not support.
    RoomServiceClient: vi.fn().mockImplementation(function () {
      return {
        listParticipants: async (roomName: string) => listParticipantsMock(roomName),
        listRooms: async (names?: string[]) => listRoomsMock(names),
      }
    }),
    TwirpError: MockTwirpError,
    WebhookReceiver: vi.fn(),
  }
})

// Imported below the mock registrations — a carry-over from Jest's ESM mode, where the
// registration did not hoist. `vi.mock` does hoist, so a static import would bind the mock too.
const { AccessToken, RoomServiceClient, TwirpError } = await import('livekit-server-sdk')
const { default: Factory, cleanDatabase } = await import('@db/factories')
const { default: JoinGroupVideoCall } =
  await import('@graphql/queries/videoCalls/JoinGroupVideoCall.gql')
const { default: JoinGroup } = await import('@graphql/queries/groups/JoinGroup.gql')
const { default: JoinGroupVideoCallChat } =
  await import('@graphql/queries/videoCalls/JoinGroupVideoCallChat.gql')
const { default: VideoCallConfig } = await import('@graphql/queries/videoCalls/VideoCallConfig.gql')
const { default: VideoCallParticipantCount } =
  await import('@graphql/queries/videoCalls/VideoCallParticipantCount.gql')
const { createApolloTestSetup } = await import('@root/test/helpers')
const {
  default: videoCallResolvers,
  assertGroupMembershipCached,
  getLiveCall,
  getLiveParticipantCount,
  groupIdFromRoomName,
  roomNameForGroup,
} = await import('./videoCalls')

const ENABLED_LIVEKIT = {
  LIVEKIT_URL: 'wss://livekit.example.test',
  LIVEKIT_API_KEY: 'test-key',
  LIVEKIT_API_SECRET: 'test-secret',
  LIVEKIT_ENABLED: true,
}

// Group has a Joi `min: 100` constraint on `description`; faker.lorem.paragraphs
// can fall under that under unlucky seeds, which surfaces as ERROR_VALIDATION.
// Pass an explicit, comfortably-over-100-chars description for every Group we
// build so the spec is deterministic regardless of faker output.
const DESCRIPTION_OVERRIDE = {
  description:
    'A descriptive paragraph for video-call test groups that is comfortably longer than the 100 character minimum required by the Group model schema.',
}

let authenticatedUser: Context['user']
let livekitConfig: Record<string, unknown> = {}
// Per-test role override: tweaks the viewer's effective permissions to test the per-door
// open gate (videoCall.create_open / _restricted).
let rolesOverride: RoleDefinition[] | undefined
// videoConference's effective value (the single switch the resolvers now read) folds
// the LiveKit env via requiresEnv, so feed the same LiveKit vars as the policy env:
// ENABLED_LIVEKIT → videoConference available + on; {} → unavailable → off.
const context = () => ({
  authenticatedUser,
  config: livekitConfig,
  env: livekitConfig as Record<string, string | undefined>,
  roles: rolesOverride,
})
let mutate: ApolloTestSetup['mutate']
let query: ApolloTestSetup['query']
let database: ApolloTestSetup['database']
let server: ApolloTestSetup['server']
let memberJson: Context['user']
let outsiderJson: Context['user']

beforeAll(async () => {
  await cleanDatabase()
  const apolloSetup = await createApolloTestSetup({ context })
  mutate = apolloSetup.mutate
  query = apolloSetup.query
  database = apolloSetup.database
  server = apolloSetup.server
})

beforeEach(async () => {
  await cleanDatabase()
  listParticipantsMock = vi.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue([])
  listRoomsMock = vi.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue([])
  livekitConfig = {}
  authenticatedUser = null
  rolesOverride = undefined
  const [member, outsider] = await Promise.all([
    Factory.build('user', { id: 'member-1', name: 'Member' }),
    Factory.build('user', { id: 'outsider-1', name: 'Outsider' }),
  ])
  ;[memberJson, outsiderJson] = await Promise.all([member.toJson(), outsider.toJson()])
})

afterAll(async () => {
  await cleanDatabase()
  void server.stop()
  void database.driver.close()
  database.neode.close()
})

describe('roomNameForGroup / groupIdFromRoomName', () => {
  it('encodes and decodes group ids in the room name', () => {
    expect(roomNameForGroup('abc-123')).toBe('group-abc-123')
    expect(groupIdFromRoomName('group-abc-123')).toBe('abc-123')
    expect(groupIdFromRoomName('something-else')).toBeNull()
    expect(groupIdFromRoomName(null)).toBeNull()
    expect(groupIdFromRoomName(undefined)).toBeNull()
  })
})

describe('videoCallConfig', () => {
  it('reports enabled=false when LiveKit is not configured', async () => {
    livekitConfig = {}
    const { data, errors } = await query({ query: VideoCallConfig })

    expect(errors).toBeUndefined()
    expect(data.videoCallConfig.enabled).toBe(false)
  })

  it('reports enabled=true when LiveKit is configured', async () => {
    livekitConfig = ENABLED_LIVEKIT
    const { data, errors } = await query({ query: VideoCallConfig })

    expect(errors).toBeUndefined()
    expect(data.videoCallConfig.enabled).toBe(true)
  })
})

describe('videoCallParticipantCount', () => {
  it('throws when LiveKit is disabled', async () => {
    authenticatedUser = memberJson
    await Factory.build(
      'group',
      { id: 'pub-1', template: 'public', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
    const { errors } = await query({
      query: VideoCallParticipantCount,
      variables: { groupId: 'pub-1' },
    })

    // The shield denies first now: group.videoCall.* are gated by the videoConference policy,
    // so with the feature off the right is not effective and the request never reaches the
    // resolver's own "disabled" message.
    expect(errors?.[0].message).toMatch(/disabled|not authorized/i)
  })

  it('throws when user is not a member of the group', async () => {
    livekitConfig = ENABLED_LIVEKIT
    authenticatedUser = outsiderJson
    await Factory.build(
      'group',
      { id: 'pub-1', template: 'public', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
    const { errors } = await query({
      query: VideoCallParticipantCount,
      variables: { groupId: 'pub-1' },
    })

    // Membership is a group right now (group.videoCall.join), checked in the shield rather
    // than by the resolver's getGroupMembershipType - so the denial reads as "Not Authorized!".
    expect(errors?.[0].message).toMatch(/not a member|not authorized/i)
  })

  it('returns the count for a member of a non-public (closed) group', async () => {
    // Video calls are available in every visibility now; viewing the count only
    // needs membership (opening is gated separately on the mutation).
    livekitConfig = ENABLED_LIVEKIT
    authenticatedUser = memberJson
    await Factory.build(
      'group',
      { id: 'cl-1', template: 'closed', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
    listParticipantsMock.mockResolvedValueOnce([{}, {}])
    const { data, errors } = await query({
      query: VideoCallParticipantCount,
      variables: { groupId: 'cl-1' },
    })

    expect(errors).toBeUndefined()
    expect(data.videoCallParticipantCount).toBe(2)
  })

  it('returns the participant count for a public group member', async () => {
    livekitConfig = ENABLED_LIVEKIT
    authenticatedUser = memberJson
    await Factory.build(
      'group',
      { id: 'pub-1', template: 'public', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
    listParticipantsMock.mockResolvedValueOnce([{}, {}, {}])
    const { data, errors } = await query({
      query: VideoCallParticipantCount,
      variables: { groupId: 'pub-1' },
    })

    expect(errors).toBeUndefined()
    expect(data.videoCallParticipantCount).toBe(3)
    expect(listParticipantsMock).toHaveBeenCalledWith('group-pub-1')
  })

  it('returns 0 if LiveKit reports the room does not exist', async () => {
    livekitConfig = ENABLED_LIVEKIT
    authenticatedUser = memberJson
    await Factory.build(
      'group',
      { id: 'pub-1', template: 'public', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
    listParticipantsMock.mockRejectedValueOnce(
      new TwirpError('Not Found', 'room not found', 404, 'not_found'),
    )
    const { data, errors } = await query({
      query: VideoCallParticipantCount,
      variables: { groupId: 'pub-1' },
    })

    expect(errors).toBeUndefined()
    expect(data.videoCallParticipantCount).toBe(0)
  })

  it('surfaces non-404 LiveKit errors instead of silently returning 0', async () => {
    livekitConfig = ENABLED_LIVEKIT
    authenticatedUser = memberJson
    await Factory.build(
      'group',
      { id: 'pub-1', template: 'public', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
    listParticipantsMock.mockRejectedValueOnce(
      new TwirpError('Internal', 'upstream boom', 500, 'internal'),
    )
    const { data, errors } = await query({
      query: VideoCallParticipantCount,
      variables: { groupId: 'pub-1' },
    })

    // The error must originate from our LiveKit listParticipants call, not
    // from an unrelated path (auth/feature-flag/visibility): its own code, and
    // the call below. What LiveKit said stays in the server log (#11417).
    expect(errors).toHaveLength(1)
    expect(errors?.[0].extensions?.errorCode).toBe('VIDEO_CALL_UNAVAILABLE')
    expect(JSON.stringify(errors)).not.toContain('upstream boom')
    // No participant count was returned — the field failed instead of
    // silently degrading to 0.
    expect(data?.videoCallParticipantCount).toBeFalsy()
    expect(listParticipantsMock).toHaveBeenCalledWith('group-pub-1')
  })
})

describe('joinGroupVideoCall', () => {
  it('throws when disabled', async () => {
    authenticatedUser = memberJson
    await Factory.build(
      'group',
      { id: 'pub-1', template: 'public', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
    const { errors } = await mutate({
      mutation: JoinGroupVideoCall,
      variables: { groupId: 'pub-1' },
    })

    // The shield denies first now: group.videoCall.* are gated by the videoConference policy,
    // so with the feature off the right is not effective and the request never reaches the
    // resolver's own "disabled" message.
    expect(errors?.[0].message).toMatch(/disabled|not authorized/i)
  })

  it('keeps what LiveKit says when it refuses the backend off the client (#11417)', async () => {
    livekitConfig = ENABLED_LIVEKIT
    authenticatedUser = memberJson
    await Factory.build(
      'group',
      { id: 'pub-1', template: 'public', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
    listParticipantsMock.mockRejectedValueOnce(
      new TwirpError('unauthenticated', 'invalid API key: APIkey', 401),
    )

    const { data, errors } = await mutate({
      mutation: JoinGroupVideoCall,
      variables: { groupId: 'pub-1' },
    })

    expect(data?.joinGroupVideoCall).toBeFalsy()
    expect(errors?.[0].extensions?.errorCode).toBe('VIDEO_CALL_UNAVAILABLE')
    expect(JSON.stringify(errors)).not.toContain('APIkey')
  })

  it('throws for non-members', async () => {
    livekitConfig = ENABLED_LIVEKIT
    authenticatedUser = outsiderJson
    await Factory.build(
      'group',
      { id: 'pub-1', template: 'public', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
    const { errors } = await mutate({
      mutation: JoinGroupVideoCall,
      variables: { groupId: 'pub-1' },
    })

    // Membership is a group right now (group.videoCall.join), checked in the shield rather
    // than by the resolver's getGroupMembershipType - so the denial reads as "Not Authorized!".
    expect(errors?.[0].message).toMatch(/not a member|not authorized/i)
  })

  it('denies OPENING a hidden-group call without videoCall.create_restricted (baseline user)', async () => {
    // No live participants (default mock → []), so this is an OPEN. A hidden group is not one
    // a stranger can walk into, and the baseline user holds only the open-door right.
    livekitConfig = ENABLED_LIVEKIT
    authenticatedUser = memberJson
    await Factory.build(
      'group',
      { id: 'h-1', template: 'hidden', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
    const { errors } = await mutate({
      mutation: JoinGroupVideoCall,
      variables: { groupId: 'h-1' },
    })

    expect(errors?.[0].message).toMatch(/may not start a video call/i)
  })

  it('allows JOINING an existing hidden-group call without the open permission', async () => {
    // A call is already running (participants > 0) → this is a JOIN, which any member
    // may do regardless of which door the group has.
    livekitConfig = ENABLED_LIVEKIT
    authenticatedUser = memberJson
    await Factory.build(
      'group',
      { id: 'h-1', template: 'hidden', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
    listParticipantsMock.mockResolvedValueOnce([{}, {}])
    const { data, errors } = await mutate({
      mutation: JoinGroupVideoCall,
      variables: { groupId: 'h-1' },
    })

    expect(errors).toBeUndefined()
    expect(data.joinGroupVideoCall.roomName).toBe('group-h-1')
    expect(data.joinGroupVideoCall.token).toContain('member-1')
  })

  it('denies OPENING a walk-in group call when the role lacks videoCall.create_open', async () => {
    livekitConfig = ENABLED_LIVEKIT
    authenticatedUser = memberJson
    rolesOverride = [
      { name: 'user', protected: false, permissions: ['post.create', 'comment.create'] },
    ]
    await Factory.build(
      'group',
      { id: 'pub-1', template: 'public', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
    const { errors } = await mutate({
      mutation: JoinGroupVideoCall,
      variables: { groupId: 'pub-1' },
    })

    expect(errors?.[0].message).toMatch(/may not start a video call/i)
  })

  it('allows OPENING a hidden-group call when the role holds videoCall.create_restricted', async () => {
    livekitConfig = ENABLED_LIVEKIT
    authenticatedUser = memberJson
    rolesOverride = [
      { name: 'user', protected: false, permissions: ['videoCall.create_restricted'] },
    ]
    await Factory.build(
      'group',
      { id: 'h-1', template: 'hidden', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
    const { data, errors } = await mutate({
      mutation: JoinGroupVideoCall,
      variables: { groupId: 'h-1' },
    })

    expect(errors).toBeUndefined()
    expect(data.joinGroupVideoCall.roomName).toBe('group-h-1')
  })

  it('denies OPENING a closed-group call when the role lacks videoCall.create_restricted', async () => {
    livekitConfig = ENABLED_LIVEKIT
    authenticatedUser = memberJson
    rolesOverride = [
      { name: 'user', protected: false, permissions: ['post.create', 'comment.create'] },
    ]
    await Factory.build(
      'group',
      { id: 'cl-1', template: 'closed', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
    const { errors } = await mutate({
      mutation: JoinGroupVideoCall,
      variables: { groupId: 'cl-1' },
    })

    expect(errors?.[0].message).toMatch(/may not start a video call/i)
  })

  it('allows OPENING a closed-group call when the role holds videoCall.create_restricted', async () => {
    livekitConfig = ENABLED_LIVEKIT
    authenticatedUser = memberJson
    rolesOverride = [
      { name: 'user', protected: false, permissions: ['videoCall.create_restricted'] },
    ]
    await Factory.build(
      'group',
      { id: 'cl-1', template: 'closed', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
    const { data, errors } = await mutate({
      mutation: JoinGroupVideoCall,
      variables: { groupId: 'cl-1' },
    })

    expect(errors).toBeUndefined()
    expect(data.joinGroupVideoCall.roomName).toBe('group-cl-1')
  })

  it('denies OPENING when the group withheld group.videoCall.create from the role', async () => {
    // The point of the group right: the viewer holds videoCall.create_open network-wide
    // (baseline role) and is an ordinary member here — but this group decided its members
    // may join calls without being able to start one.
    livekitConfig = ENABLED_LIVEKIT
    authenticatedUser = memberJson
    await Factory.build(
      'group',
      { id: 'pub-1', template: 'public', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'outsider-1' },
    )
    await database.write({
      query: `MATCH (u:User { id: 'member-1' }), (g:Group { id: 'pub-1' })
              MERGE (u)-[m:MEMBER_OF]->(g)
              SET m.role = 'usual',
                  m.createdAt = toString(datetime()),
                  m.updatedAt = toString(datetime())`,
      variables: {},
    })
    await database.write({
      query: `MATCH (:Group { id: 'pub-1' })-[:HAS_GROUP_ROLE]->(r:GroupRole { name: 'usual' })
              SET r.permissions = $permissions`,
      variables: {
        permissions: JSON.stringify(['group.read', 'group.content.read', 'group.videoCall.join']),
      },
    })

    const { errors } = await mutate({
      mutation: JoinGroupVideoCall,
      variables: { groupId: 'pub-1' },
    })

    expect(errors?.[0].message).toMatch(/may not start a video call/i)
  })

  it('still lets that role JOIN a call somebody else opened', async () => {
    // Same group, same withheld right — but a call is running, so this is a JOIN and
    // group.videoCall.join is all it takes.
    livekitConfig = ENABLED_LIVEKIT
    authenticatedUser = memberJson
    listParticipantsMock = vi
      .fn<(...args: unknown[]) => Promise<unknown>>()
      .mockResolvedValue([{ identity: 'outsider-1' }])
    await Factory.build(
      'group',
      { id: 'pub-1', template: 'public', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'outsider-1' },
    )
    await database.write({
      query: `MATCH (u:User { id: 'member-1' }), (g:Group { id: 'pub-1' })
              MERGE (u)-[m:MEMBER_OF]->(g)
              SET m.role = 'usual',
                  m.createdAt = toString(datetime()),
                  m.updatedAt = toString(datetime())`,
      variables: {},
    })
    await database.write({
      query: `MATCH (:Group { id: 'pub-1' })-[:HAS_GROUP_ROLE]->(r:GroupRole { name: 'usual' })
              SET r.permissions = $permissions`,
      variables: {
        permissions: JSON.stringify(['group.read', 'group.content.read', 'group.videoCall.join']),
      },
    })

    const { data, errors } = await mutate({
      mutation: JoinGroupVideoCall,
      variables: { groupId: 'pub-1' },
    })

    expect(errors).toBeUndefined()
    expect(data.joinGroupVideoCall.roomName).toBe('group-pub-1')
  })

  it('returns token, url and deterministic room name when OPENING a public-group call (baseline user)', async () => {
    livekitConfig = ENABLED_LIVEKIT
    authenticatedUser = memberJson
    await Factory.build(
      'group',
      { id: 'pub-1', template: 'public', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
    const { data, errors } = await mutate({
      mutation: JoinGroupVideoCall,
      variables: { groupId: 'pub-1' },
    })

    expect(errors).toBeUndefined()
    expect(data.joinGroupVideoCall.url).toBe('wss://livekit.example.test')
    expect(data.joinGroupVideoCall.roomName).toBe('group-pub-1')
    expect(typeof data.joinGroupVideoCall.token).toBe('string')
    expect(data.joinGroupVideoCall.token).toContain('member-1')
    expect(data.joinGroupVideoCall.token).toContain('group-pub-1')
  })

  it('refuses to OPEN a call in a group one cannot walk into, whatever its type says', async () => {
    // What caps opening a call is the DOOR, not the name: this group is listed (`group.read`
    // for non-members) but joining it needs approval, so a stranger cannot be in the call —
    // and the open-door right is the only one the role holds.
    livekitConfig = ENABLED_LIVEKIT
    authenticatedUser = memberJson
    rolesOverride = [{ name: 'user', protected: false, permissions: ['videoCall.create_open'] }]
    await Factory.build(
      'group',
      { id: 'ask-1', template: 'public', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
    await database.write({
      query: `MATCH (g:Group { id: 'ask-1' })-[:HAS_GROUP_ROLE]->(r:GroupRole { name: 'none' })
              SET r.permissions = '["group.read","group.join.request"]',
                  g.nonMemberRead = true,
                  g.nonMemberJoin = false`,
      variables: {},
    })

    const { errors } = await mutate({
      mutation: JoinGroupVideoCall,
      variables: { groupId: 'ask-1' },
    })

    expect(errors?.[0].message).toMatch(/may not start a video call/i)
  })

  it('allows OPENING a closed-group call when that group admits everybody directly', async () => {
    // The other side of the same coin: a group whose content is private but whose door is
    // open is a call a stranger can be in, so the open-door right is the right cap for it.
    livekitConfig = ENABLED_LIVEKIT
    authenticatedUser = memberJson
    rolesOverride = [{ name: 'user', protected: false, permissions: ['videoCall.create_open'] }]
    await Factory.build(
      'group',
      { id: 'walk-1', template: 'closed', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
    await database.write({
      query: `MATCH (g:Group { id: 'walk-1' })-[:HAS_GROUP_ROLE]->(r:GroupRole { name: 'none' })
              SET r.permissions = '["group.read","group.join"]',
                  g.nonMemberRead = true,
                  g.nonMemberJoin = true`,
      variables: {},
    })

    const { data, errors } = await mutate({
      mutation: JoinGroupVideoCall,
      variables: { groupId: 'walk-1' },
    })

    expect(errors).toBeUndefined()
    expect(data.joinGroupVideoCall.roomName).toBe('group-walk-1')
  })

  describe('access token metadata', () => {
    // The token metadata is broadcast to every other participant and is the only
    // source the frontend has for a remote tile's avatar. A wrong/missing payload
    // silently degrades every remote tile to initials.
    const lastAccessTokenOptions = () =>
      vi.mocked(AccessToken).mock.calls.at(-1)?.[2] as { identity: string; metadata: string }

    it('carries the joining user id and avatar url', async () => {
      livekitConfig = ENABLED_LIVEKIT
      authenticatedUser = memberJson
      await Factory.build(
        'group',
        { id: 'meta-1', template: 'public', ...DESCRIPTION_OVERRIDE },
        { ownerId: 'member-1' },
      )

      const { errors } = await mutate({
        mutation: JoinGroupVideoCall,
        variables: { groupId: 'meta-1' },
      })

      expect(errors).toBeUndefined()

      const metadata = JSON.parse(lastAccessTokenOptions().metadata) as {
        userId: string
        avatarUrl: string | null
      }

      expect(metadata.userId).toBe('member-1')
      expect(metadata.avatarUrl).toEqual(expect.stringContaining('http'))
    })

    it('carries a null avatar url for a user without an avatar image', async () => {
      livekitConfig = ENABLED_LIVEKIT
      const bare = await Factory.build('user', { id: 'bare-1', name: 'Bare' }, { avatar: null })
      authenticatedUser = await bare.toJson()
      await Factory.build(
        'group',
        { id: 'meta-2', template: 'public', ...DESCRIPTION_OVERRIDE },
        { ownerId: 'bare-1' },
      )

      const { errors } = await mutate({
        mutation: JoinGroupVideoCall,
        variables: { groupId: 'meta-2' },
      })

      expect(errors).toBeUndefined()
      // `null`, not `undefined` — JSON.stringify would drop an undefined key entirely
      // and the client could not tell "no avatar" from "field missing".
      expect(JSON.parse(lastAccessTokenOptions().metadata)).toEqual({
        userId: 'bare-1',
        avatarUrl: null,
        // For the link to their profile in the call's list of participants.
        slug: (authenticatedUser as { slug: string }).slug,
      })
    })

    it('suffixes the identity so one user can join from several devices', async () => {
      // LiveKit treats `identity` as a room-unique key: two connections sharing one
      // would kick each other out, so the same user joining twice must differ.
      livekitConfig = ENABLED_LIVEKIT
      authenticatedUser = memberJson
      await Factory.build(
        'group',
        { id: 'meta-3', template: 'public', ...DESCRIPTION_OVERRIDE },
        { ownerId: 'member-1' },
      )

      await mutate({ mutation: JoinGroupVideoCall, variables: { groupId: 'meta-3' } })
      const first = lastAccessTokenOptions().identity
      await mutate({ mutation: JoinGroupVideoCall, variables: { groupId: 'meta-3' } })
      const second = lastAccessTokenOptions().identity

      expect(first).toMatch(/^member-1#[0-9a-f]{8}$/)
      expect(second).toMatch(/^member-1#[0-9a-f]{8}$/)
      expect(second).not.toBe(first)
    })

    it('issues a short-lived ticket, not one that outlives the decisions behind it', async () => {
      // The webapp fetches the token while the pre-join dialog is still open. Its own
      // 60 s reuse limit is no security boundary — the expiry is: a token copied aside
      // must not open a call, or let an ex-member in, hours later. In-call reconnects
      // use the fresh tokens LiveKit pushes to connected clients.
      livekitConfig = ENABLED_LIVEKIT
      authenticatedUser = memberJson
      await Factory.build(
        'group',
        { id: 'meta-4', template: 'public', ...DESCRIPTION_OVERRIDE },
        { ownerId: 'member-1' },
      )

      await mutate({ mutation: JoinGroupVideoCall, variables: { groupId: 'meta-4' } })

      expect(vi.mocked(AccessToken).mock.calls.at(-1)?.[2]).toMatchObject({ ttl: '10m' })
    })
  })
})

describe('joinGroupVideoCallChat', () => {
  const chatParticipants = async (roomId: string): Promise<string[]> => {
    const session = database.driver.session()
    try {
      const result = await session.run(
        `
          MATCH (user:User)-[:CHATS_IN]->(:Room { id: $roomId })-[:ROOM_FOR]->(:VideoCallSession)
          RETURN user.id AS id ORDER BY id
        `,
        { roomId },
      )
      return result.records.map((record) => record.get('id') as string)
    } finally {
      await session.close()
    }
  }

  beforeEach(async () => {
    livekitConfig = ENABLED_LIVEKIT
    authenticatedUser = memberJson
    await Factory.build(
      'group',
      { id: 'chat-1', template: 'public', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
  })

  it('returns the conference chat room of the call the user is in', async () => {
    listRoomsMock.mockResolvedValue([{ name: 'group-chat-1', sid: 'RM_1' }])
    listParticipantsMock.mockResolvedValue([{ identity: 'member-1#abcd1234' }])

    const { data, errors } = await mutate({
      mutation: JoinGroupVideoCallChat,
      variables: { groupId: 'chat-1' },
    })

    expect(errors).toBeUndefined()
    await expect(chatParticipants(data.joinGroupVideoCallChat as string)).resolves.toEqual([
      'member-1',
    ])
  })

  it('keeps what LiveKit says when it refuses the backend off the client (#11417)', async () => {
    listRoomsMock.mockRejectedValue(
      new TwirpError('unauthenticated', 'invalid API key: APIkey', 401),
    )

    const { errors } = await mutate({
      mutation: JoinGroupVideoCallChat,
      variables: { groupId: 'chat-1' },
    })

    expect(errors?.[0].extensions?.errorCode).toBe('VIDEO_CALL_UNAVAILABLE')
    expect(JSON.stringify(errors)).not.toContain('APIkey')
  })

  it('returns the same room when asked again for the same call', async () => {
    listRoomsMock.mockResolvedValue([{ name: 'group-chat-1', sid: 'RM_1' }])
    listParticipantsMock.mockResolvedValue([{ identity: 'member-1#abcd1234' }])

    const first = await mutate({
      mutation: JoinGroupVideoCallChat,
      variables: { groupId: 'chat-1' },
    })
    const second = await mutate({
      mutation: JoinGroupVideoCallChat,
      variables: { groupId: 'chat-1' },
    })

    expect(second.data.joinGroupVideoCallChat).toBe(first.data.joinGroupVideoCallChat)
  })

  it('returns another room for the next call of the group', async () => {
    listParticipantsMock.mockResolvedValue([{ identity: 'member-1#abcd1234' }])
    // Asked twice per admission: once before, once under the lock (see joinCallSession).
    listRoomsMock.mockResolvedValue([{ name: 'group-chat-1', sid: 'RM_1' }])
    const first = await mutate({
      mutation: JoinGroupVideoCallChat,
      variables: { groupId: 'chat-1' },
    })
    listRoomsMock.mockResolvedValue([{ name: 'group-chat-1', sid: 'RM_2' }])
    const second = await mutate({
      mutation: JoinGroupVideoCallChat,
      variables: { groupId: 'chat-1' },
    })

    expect(second.data.joinGroupVideoCallChat).not.toBe(first.data.joinGroupVideoCallChat)
  })

  it('opens no chat when the call is over by the time the lock is held', async () => {
    listParticipantsMock.mockResolvedValue([{ identity: 'member-1#abcd1234' }])
    // Running when asked first; gone when asked again under the lock.
    listRoomsMock
      .mockResolvedValueOnce([{ name: 'group-chat-1', sid: 'RM_1' }])
      .mockResolvedValueOnce([])

    const { data, errors } = await mutate({
      mutation: JoinGroupVideoCallChat,
      variables: { groupId: 'chat-1' },
    })

    expect(errors).toBeUndefined()
    expect(data.joinGroupVideoCallChat).toBeNull()
    // Asked who is in it twice, for the admission; not a third time to settle a moderation.
    expect(listParticipantsMock).toHaveBeenCalledTimes(2)

    const session = database.driver.session()
    try {
      const sessions = await session.run('MATCH (call:VideoCallSession) RETURN count(call) AS n')

      expect(Number(sessions.records[0].get('n'))).toBe(0)
    } finally {
      await session.close()
    }
  })

  // The media server keeps a room for a while after the last participant has left. Whoever
  // walks in then was not part of what was written there, and must not be shown it.
  describe('in a room everybody else has left', () => {
    const roomParticipants = parse(`query ($id: ID) { Room(id: $id) { id } }`)

    beforeEach(async () => {
      listRoomsMock.mockResolvedValue([{ name: 'group-chat-1', sid: 'RM_1' }])
      // The second person is a member too: the chat is kept from them by the call they were
      // not in, not by the group.
      authenticatedUser = outsiderJson
      await mutate({
        mutation: JoinGroup,
        variables: { groupId: 'chat-1', userId: 'outsider-1' },
      })
      authenticatedUser = memberJson
    })

    it('gives a member who was not in the call a chat of their own, without the old one', async () => {
      listParticipantsMock.mockResolvedValue([{ identity: 'member-1#abcd1234' }])
      const earlier = await mutate({
        mutation: JoinGroupVideoCallChat,
        variables: { groupId: 'chat-1' },
      })

      // The member has left; somebody else comes into the same, still open room.
      authenticatedUser = outsiderJson
      listParticipantsMock.mockResolvedValue([{ identity: 'outsider-1#abcd1234' }])
      const next = await mutate({
        mutation: JoinGroupVideoCallChat,
        variables: { groupId: 'chat-1' },
      })
      const old = await query({
        query: roomParticipants,
        variables: { id: earlier.data.joinGroupVideoCallChat as string },
      })

      expect(next.errors).toBeUndefined()
      expect(next.data.joinGroupVideoCallChat).not.toBe(earlier.data.joinGroupVideoCallChat)
      expect(old.data.Room).toEqual([])
    })

    it('lets the member who was in the call carry on with the chat', async () => {
      listParticipantsMock.mockResolvedValue([{ identity: 'member-1#abcd1234' }])
      const earlier = await mutate({
        mutation: JoinGroupVideoCallChat,
        variables: { groupId: 'chat-1' },
      })
      // Left and back again, on a new connection.
      listParticipantsMock.mockResolvedValue([{ identity: 'member-1#ffff0000' }])
      const again = await mutate({
        mutation: JoinGroupVideoCallChat,
        variables: { groupId: 'chat-1' },
      })

      expect(again.data.joinGroupVideoCallChat).toBe(earlier.data.joinGroupVideoCallChat)
    })

    it('lets somebody new in on the chat while a participant of it is in the call', async () => {
      listParticipantsMock.mockResolvedValue([{ identity: 'member-1#abcd1234' }])
      const earlier = await mutate({
        mutation: JoinGroupVideoCallChat,
        variables: { groupId: 'chat-1' },
      })

      authenticatedUser = outsiderJson
      listParticipantsMock.mockResolvedValue([
        { identity: 'member-1#abcd1234' },
        { identity: 'outsider-1#abcd1234' },
      ])
      const next = await mutate({
        mutation: JoinGroupVideoCallChat,
        variables: { groupId: 'chat-1' },
      })

      expect(next.data.joinGroupVideoCallChat).toBe(earlier.data.joinGroupVideoCallChat)
    })
  })

  it('refuses a member who is not in the call', async () => {
    listRoomsMock.mockResolvedValue([{ name: 'group-chat-1', sid: 'RM_1' }])
    listParticipantsMock.mockResolvedValue([{ identity: 'somebody-else#abcd1234' }])

    const { data, errors } = await mutate({
      mutation: JoinGroupVideoCallChat,
      variables: { groupId: 'chat-1' },
    })

    expect(errors?.[0].message).toMatch(/join the call first/i)
    expect(data.joinGroupVideoCallChat).toBeNull()
  })

  it('refuses while no call is running', async () => {
    const { errors } = await mutate({
      mutation: JoinGroupVideoCallChat,
      variables: { groupId: 'chat-1' },
    })

    expect(errors?.[0].message).toMatch(/join the call first/i)
  })

  it('refuses whoever may not join the calls of the group', async () => {
    authenticatedUser = outsiderJson
    await Factory.build(
      'group',
      { id: 'chat-hidden', template: 'hidden', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
    listRoomsMock.mockResolvedValue([{ name: 'group-chat-hidden', sid: 'RM_1' }])
    listParticipantsMock.mockResolvedValue([{ identity: 'outsider-1#abcd1234' }])

    const { errors } = await mutate({
      mutation: JoinGroupVideoCallChat,
      variables: { groupId: 'chat-hidden' },
    })

    expect(errors?.[0].message).toBe('Not Authorized!')
  })
})

describe('getLiveCall', () => {
  it('returns the sid of the room and the users in it, each once', async () => {
    listRoomsMock.mockResolvedValue([{ name: 'group-x', sid: 'RM_x' }])
    listParticipantsMock.mockResolvedValue([
      { identity: 'anna#1' },
      { identity: 'anna#2' },
      { identity: 'ben#3' },
    ])

    const call = await getLiveCall(ENABLED_LIVEKIT, 'group-x')

    expect(call?.sid).toBe('RM_x')
    expect([...(call?.userIds ?? [])]).toEqual(['anna', 'ben'])
  })

  it('returns null when the media server lists no such room', async () => {
    await expect(getLiveCall(ENABLED_LIVEKIT, 'group-x')).resolves.toBeNull()
  })

  // getRoomParticipants takes a vanished room for an empty one: the call is listed, but
  // nobody is in it — which lets nobody into its chat, as no call would.
  it('has nobody in a room that is gone by the time its participants are asked for', async () => {
    listRoomsMock.mockResolvedValue([{ name: 'group-x', sid: 'RM_x' }])
    listParticipantsMock.mockRejectedValue(new TwirpError('twirp', 'room not found', 404))

    const call = await getLiveCall(ENABLED_LIVEKIT, 'group-x')

    expect(call?.userIds.size).toBe(0)
  })

  it('takes the "not found" code for a missing room as well, whatever the status', async () => {
    listRoomsMock.mockResolvedValue([{ name: 'group-x', sid: 'RM_x' }])
    listParticipantsMock.mockRejectedValue(
      new TwirpError('twirp', 'room not found', 400, 'not_found'),
    )

    const call = await getLiveCall(ENABLED_LIVEKIT, 'group-x')

    expect(call?.userIds.size).toBe(0)
  })

  it.each([
    ['a 404', new TwirpError('twirp', 'room not found', 404)],
    ['the "not found" code', new TwirpError('twirp', 'room not found', 400, 'not_found')],
  ])('returns null when listing the room answers %s', async (_, error) => {
    listRoomsMock.mockRejectedValue(error)

    await expect(getLiveCall(ENABLED_LIVEKIT, 'group-x')).resolves.toBeNull()
  })

  it("takes a user from the join token's metadata, as everywhere else", async () => {
    listRoomsMock.mockResolvedValue([{ name: 'group-x', sid: 'RM_x' }])
    listParticipantsMock.mockResolvedValue([
      { identity: 'whatever#1', metadata: JSON.stringify({ userId: 'anna' }) },
    ])

    const call = await getLiveCall(ENABLED_LIVEKIT, 'group-x')

    expect([...(call?.userIds ?? [])]).toEqual(['anna'])
  })

  it('rethrows any other failure rather than passing it off as "no call"', async () => {
    listRoomsMock.mockRejectedValue(new Error('upstream down'))

    await expect(getLiveCall(ENABLED_LIVEKIT, 'group-x')).rejects.toThrow('upstream down')
  })
})

describe('getLiveParticipantCount', () => {
  // LIVEKIT_URL is the *client* (WebSocket) url. RoomServiceClient speaks HTTP, so the
  // scheme has to be rewritten before it is handed over — a ws(s):// url makes every
  // server-side LiveKit call fail, which would surface as "the room is always empty".
  it.each([
    ['wss://livekit.example.test', 'https://livekit.example.test'],
    ['ws://livekit.example.test:7880', 'http://livekit.example.test:7880'],
    ['https://livekit.example.test', 'https://livekit.example.test'],
  ])('reaches %s over %s', async (livekitUrl, expectedHttpUrl) => {
    listParticipantsMock.mockResolvedValueOnce([{}, {}])

    const count = await getLiveParticipantCount(
      { LIVEKIT_URL: livekitUrl, LIVEKIT_API_KEY: 'k', LIVEKIT_API_SECRET: 's' },
      'group-url-1',
    )

    expect(count).toBe(2)
    expect(vi.mocked(RoomServiceClient).mock.calls.at(-1)).toEqual([expectedHttpUrl, 'k', 's'])
  })
})

describe('assertGroupMembershipCached', () => {
  it('rejects a non-member and does not cache the rejection', async () => {
    await Factory.build(
      'group',
      { id: 'cache-1', template: 'closed', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )

    await expect(
      assertGroupMembershipCached(database.driver, 'cache-1', 'outsider-1'),
    ).resolves.toBe(false)

    // Joining has to take effect at once: a cached "no" would lock a fresh member out
    // of the participant-count stream for the whole TTL.
    await database.write({
      query: `MATCH (u:User { id: 'outsider-1' }), (g:Group { id: 'cache-1' })
              MERGE (u)-[m:MEMBER_OF]->(g)
              SET m.role = 'usual'`,
      variables: {},
    })

    await expect(
      assertGroupMembershipCached(database.driver, 'cache-1', 'outsider-1'),
    ).resolves.toBe(true)
  })

  it('serves repeat checks from the cache but re-reads once the TTL has passed', async () => {
    await Factory.build(
      'group',
      { id: 'cache-2', template: 'closed', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )

    await expect(assertGroupMembershipCached(database.driver, 'cache-2', 'member-1')).resolves.toBe(
      true,
    )

    await database.write({
      query: `MATCH (:User { id: 'member-1' })-[m:MEMBER_OF]->(:Group { id: 'cache-2' })
              DELETE m`,
      variables: {},
    })

    // Still true inside the window — the cache exists to keep the poll-driven filter
    // from firing one Neo4j read per event × subscriber.
    await expect(assertGroupMembershipCached(database.driver, 'cache-2', 'member-1')).resolves.toBe(
      true,
    )

    // …but the stale positive must not outlive the window, or a removed member would
    // keep receiving the group's participant-count events forever.
    const expiredNow = Date.now() + 31_000
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(expiredNow)
    try {
      await expect(
        assertGroupMembershipCached(database.driver, 'cache-2', 'member-1'),
      ).resolves.toBe(false)
    } finally {
      nowSpy.mockRestore()
    }
  })
})

describe('Subscription.videoCallParticipantCountChanged', () => {
  const subscription = videoCallResolvers.Subscription.videoCallParticipantCountChanged

  // Subscriptions bypass the Apollo request pipeline (and therefore the shield rules),
  // so this filter is the ONLY authorization boundary in front of the event stream.
  const subscriptionSetup = (user: Context['user']) => {
    const pubsub = new PubSub()
    return {
      pubsub,
      context: { pubsub, user, driver: database.driver } as unknown as Context,
    }
  }

  const publish = async (pubsub: PubSub, groupId: string, count: number) =>
    pubsub.publish(VIDEO_CALL_PARTICIPANT_COUNT_CHANGED, { groupId, count })

  // A filtered-out event simply never resolves `next()`, so the negative assertions
  // have to be bounded. The filter's slowest path is a single Neo4j read; anything
  // still missing after this window was dropped by the filter, not merely slow.
  const FILTER_DROP_TIMEOUT_MS = 2000
  const DROPPED = Symbol('dropped')
  interface CountPayload {
    groupId: string
    count: number
  }
  const awaitDelivery = async (next: Promise<IteratorResult<CountPayload>>) =>
    Promise.race([next, delay(FILTER_DROP_TIMEOUT_MS, DROPPED, { ref: false })])
  const payloadOf = (delivered: IteratorResult<CountPayload> | typeof DROPPED) =>
    subscription.resolve((delivered as IteratorYieldResult<CountPayload>).value)

  it('delivers the count to a member of the addressed group', async () => {
    await Factory.build(
      'group',
      { id: 'sub-1', template: 'closed', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
    const { pubsub, context: subscriber } = subscriptionSetup(memberJson)
    const iterator = subscription.subscribe(null, { groupId: 'sub-1' }, subscriber, null)
    const next = iterator.next()

    await publish(pubsub, 'sub-1', 4)

    const delivered = await awaitDelivery(next)

    expect(delivered).not.toBe(DROPPED)
    expect(payloadOf(delivered)).toEqual({ groupId: 'sub-1', count: 4 })
  })

  it('drops an event that belongs to another group', async () => {
    // Every subscriber on the process shares one channel, so without the groupId check
    // a call in group B would be broadcast to everybody watching group A.
    await Promise.all([
      Factory.build(
        'group',
        { id: 'sub-2a', template: 'closed', ...DESCRIPTION_OVERRIDE },
        { ownerId: 'member-1' },
      ),
      Factory.build(
        'group',
        { id: 'sub-2b', template: 'closed', ...DESCRIPTION_OVERRIDE },
        { ownerId: 'member-1' },
      ),
    ])
    const { pubsub, context: subscriber } = subscriptionSetup(memberJson)
    const iterator = subscription.subscribe(null, { groupId: 'sub-2a' }, subscriber, null)
    const next = iterator.next()

    // The filter runs strictly in publish order, so the delivered event being the
    // second one proves the first was dropped rather than queued behind it.
    await publish(pubsub, 'sub-2b', 7)
    await publish(pubsub, 'sub-2a', 9)

    const delivered = await awaitDelivery(next)

    expect(payloadOf(delivered)).toEqual({ groupId: 'sub-2a', count: 9 })
  })

  it('drops every event for an unauthenticated subscriber', async () => {
    await Factory.build(
      'group',
      { id: 'sub-3', template: 'public', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
    const { pubsub, context: subscriber } = subscriptionSetup(null)
    const iterator = subscription.subscribe(null, { groupId: 'sub-3' }, subscriber, null)
    const next = iterator.next()

    await publish(pubsub, 'sub-3', 2)

    expect(await awaitDelivery(next)).toBe(DROPPED)
  })

  it('drops every event for a subscriber who is not a member of the group', async () => {
    // Group ids are guessable, so an outsider could otherwise learn when and how
    // busy a (hidden) group's call is just by subscribing.
    await Factory.build(
      'group',
      { id: 'sub-4', template: 'hidden', ...DESCRIPTION_OVERRIDE },
      { ownerId: 'member-1' },
    )
    const { pubsub, context: subscriber } = subscriptionSetup(outsiderJson)
    const iterator = subscription.subscribe(null, { groupId: 'sub-4' }, subscriber, null)
    const next = iterator.next()

    await publish(pubsub, 'sub-4', 3)

    expect(await awaitDelivery(next)).toBe(DROPPED)
  })
})
