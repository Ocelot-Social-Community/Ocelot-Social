/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-return */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-argument */
/* eslint-disable @typescript-eslint/prefer-nullish-coalescing */
import { randomBytes } from 'node:crypto'

import { withFilter } from 'graphql-subscriptions'
import { AccessToken, TwirpError } from 'livekit-server-sdk'

import { VIDEO_CALL_PARTICIPANT_COUNT_CHANGED } from '@constants/subscriptions'
import { Errors } from '@graphql/errorRegistry'
import { AppError } from '@graphql/errors'
import { isActiveMembership, visibilityOf } from '@graphql/resolvers/helpers/groupAccessCypher'
import { joinCallSession } from '@src/livekit/callSession'
import { hidingFailures } from '@src/livekit/hideFailures'
import { readModeration } from '@src/livekit/moderation'
import { settleAndPublishModeration } from '@src/livekit/moderationService'
import {
  groupIdFromRoomName,
  liveKitConfigOf,
  peopleIn,
  roomNameForGroup,
  roomServiceFor,
  userIdOf,
} from '@src/livekit/rooms'
import { noteCountTold } from '@src/livekit/toldRooms'
import { withTimeout } from '@src/livekit/utils'
import logger from '@src/logger'

import type { Context } from '@src/context'
import type { LiveKitConfig } from '@src/livekit/rooms'
import type { Driver } from 'neo4j-driver'

// Where the poller and the webhook have always found them.
export { groupIdFromRoomName, roomNameForGroup } from '@src/livekit/rooms'

// Returns the group's type if the user has an active (non-pending) membership; throws
// VIDEO_CALL_GROUP_MEMBERSHIP_NOT_FOUND otherwise. Only the SUBSCRIPTION filter still asks
// this: the queries and mutations are covered by the shield, which decides them on the
// group rights (group.videoCall.join / group.videoCall.create) instead of on role names.
const getGroupMembershipType = async (
  driver: Driver,
  groupId: string,
  currentUserId: string,
): Promise<string> => {
  const session = driver.session()
  try {
    const result = await session.readTransaction(async (tx) =>
      tx.run(
        `
          MATCH (u:User { id: $userId })-[m:MEMBER_OF]->(g:Group { id: $groupId })
          WHERE ${isActiveMembership('m')}
          RETURN ${visibilityOf('g')} AS visibility
        `,
        { userId: currentUserId, groupId },
      ),
    )
    if (result.records.length === 0) {
      throw new AppError(Errors.VIDEO_CALL_GROUP_MEMBERSHIP_NOT_FOUND)
    }
    return result.records[0].get('visibility') as string
  } finally {
    await session.close()
  }
}

// Cache positive membership results for a short window so the subscription
// filter doesn't fire a Neo4j read for every published event × subscriber —
// otherwise the poll-driven traffic grows O(N²) with the participant count.
// Memberships rarely change mid-call, so a 30s TTL is a safe trade-off.
const MEMBERSHIP_CACHE_TTL_MS = 30_000
const membershipCache = new Map<string, number>()

export const assertGroupMembershipCached = async (
  driver: Driver,
  groupId: string,
  userId: string,
): Promise<boolean> => {
  const key = `${userId}|${groupId}`
  const now = Date.now()
  const expiresAt = membershipCache.get(key)
  if (expiresAt !== undefined) {
    if (expiresAt > now) {
      return true
    }
    membershipCache.delete(key)
  }
  try {
    await getGroupMembershipType(driver, groupId, userId)
    membershipCache.set(key, now + MEMBERSHIP_CACHE_TTL_MS)
    return true
    // eslint-disable-next-line no-catch-all/no-catch-all
  } catch {
    return false
  }
}

// What the other participants are shown of a user: the avatar for their tile, the slug for the
// link to their profile in the call's list of participants.
const getUserCallProfile = async (
  driver: Driver,
  userId: string,
): Promise<{ avatarUrl: string | null; slug: string }> => {
  const session = driver.session()
  try {
    const result = await session.readTransaction(async (tx) =>
      tx.run(
        `
          MATCH (u:User { id: $userId })
          OPTIONAL MATCH (u)-[:AVATAR_IMAGE]->(img:Image)
          RETURN img.url AS url, u.slug AS slug
          LIMIT 1
        `,
        { userId },
      ),
    )
    // Always a row: the user is the one asking.
    const record = result.records[0]
    return {
      avatarUrl: (record.get('url') as string | null) || null,
      slug: record.get('slug') as string,
    }
  } finally {
    await session.close()
  }
}

const LIVEKIT_API_TIMEOUT_MS = 4000

// A join token only has to get its holder INTO the room: once connected, the LiveKit
// server keeps pushing fresh tokens to the client, which uses them for reconnects. So the
// lifetime is not the call's length but how long a token kept aside stays a valid ticket —
// and with it the decisions taken when it was issued (membership, and whether the user may
// open a call nobody is in yet). Ten minutes leave room for a reconnect before the first
// refresh arrives; two hours used to let a copied token outlive both decisions.
const JOIN_TOKEN_TTL = '10m'

export interface RoomParticipants {
  /** LiveKit connections, i.e. tabs and devices. */
  count: number
  /** The people among them: a user on several tabs or devices once (see peopleIn). */
  people: number
  /**
   * The user behind each connection, in the order they joined — a user twice for two
   * connections, like the count: it may be two people sharing an account.
   */
  userIds: string[]
}

export const getRoomParticipants = async (
  config: LiveKitConfig,
  roomName: string,
): Promise<RoomParticipants> => {
  const client = roomServiceFor(config)
  try {
    const participants = await withTimeout(
      client.listParticipants(roomName),
      LIVEKIT_API_TIMEOUT_MS,
      'listParticipants',
    )
    const ordered = [...participants].sort(
      (a, b) => Number(a.joinedAt ?? 0) - Number(b.joinedAt ?? 0),
    )
    const userIds = ordered.map(userIdOf).filter((id): id is string => !!id)
    return { count: participants.length, people: peopleIn(participants), userIds }
  } catch (err) {
    // Only "room not found" is a legitimate zero — the room hasn't been
    // created yet because no participant has joined. Every other error
    // (network, credentials, throttling, timeout) is a real failure that
    // would silently masquerade as "empty room" if swallowed.
    if (err instanceof TwirpError && (err.status === 404 || err.code === 'not_found')) {
      return { count: 0, people: 0, userIds: [] }
    }
    logger.warn(`listParticipants failed for ${roomName}:`, err)
    throw err
  }
}

/**
 * The call currently running in that room, as the media server knows it: the id it gave the
 * room (which tells this call from the next one in a room of the same name) and who is in it.
 * Null if there is no such room, which is to say no call.
 *
 * Who is in it comes from getRoomParticipants, so a connection is a user by the same rule
 * everywhere (userIdOf). Asked afresh, never through the shared requests the dock uses: this
 * answer decides who may enter the call's conference chat.
 */
export const getLiveCall = async (
  config: LiveKitConfig,
  roomName: string,
): Promise<{ sid: string; userIds: Set<string> } | null> => {
  try {
    const [rooms, { userIds }] = await Promise.all([
      withTimeout(
        roomServiceFor(config).listRooms([roomName]),
        LIVEKIT_API_TIMEOUT_MS,
        'listRooms',
      ),
      getRoomParticipants(config, roomName),
    ])
    const room = rooms.find((candidate) => candidate.name === roomName)
    if (!room?.sid) {
      return null
    }
    return { sid: room.sid, userIds: new Set(userIds) }
  } catch (err) {
    // As in getRoomParticipants: only "room not found" means there is no call. Anything else
    // is a failure and must not pass for "nobody there".
    if (err instanceof TwirpError && (err.status === 404 || err.code === 'not_found')) {
      return null
    }
    logger.warn(`Looking up the call in ${roomName} failed:`, err)
    throw err
  }
}

export const getLiveParticipantCount = async (
  config: LiveKitConfig,
  roomName: string,
): Promise<number> => (await getRoomParticipants(config, roomName)).people

// A call change is published to every subscriber at once, and every dock asks LiveKit the same
// question in that moment. Requests still in flight are shared, so N viewers cost one call.
// Nothing is kept once it is answered: a cached answer would be stale exactly when it matters,
// right after the change that made everybody ask.
const inFlight = new Map<string, Promise<unknown>>()
const shared = async <T>(key: string, fetch: () => Promise<T>): Promise<T> => {
  const pending = inFlight.get(key) as Promise<T> | undefined
  if (pending) {
    return pending
  }
  const request = fetch().finally(() => inFlight.delete(key))
  inFlight.set(key, request)
  return request
}

// Read paths only. Whoever DECIDES on the count — joinGroupVideoCall, opening vs. joining —
// asks LiveKit itself and never takes an answer that was fetched for somebody else.
const sharedRoomParticipants = async (config: LiveKitConfig, roomName: string) =>
  shared(`participants:${roomName}`, async () => getRoomParticipants(config, roomName))

// The groups that have a LiveKit room right now. A room lives exactly as long as somebody is in
// it (plus LiveKit's empty timeout), so this is the candidate list; the participants decide.
const listCallGroupIds = async (config: LiveKitConfig): Promise<string[]> =>
  shared('rooms', async () => {
    const rooms = await withTimeout(
      roomServiceFor(config).listRooms(),
      LIVEKIT_API_TIMEOUT_MS,
      'listRooms',
    )
    return rooms.map((room) => groupIdFromRoomName(room.name)).filter((id): id is string => !!id)
  })

type Node = Record<string, unknown> & { id: string }

const GROUPS_BY_ID = 'MATCH (node:Group) WHERE node.id IN $ids RETURN node {.*} AS node'
const USERS_BY_ID = 'MATCH (node:User) WHERE node.id IN $ids RETURN node {.*} AS node'

// Raw nodes by id, in one read. What a viewer sees of them is up to the type resolvers, so the
// same answer serves every viewer — which is what lets the subscription share it.
const readNodes = async (
  context: Context,
  label: 'Group' | 'User',
  ids: string[],
): Promise<Map<string, Node>> => {
  if (ids.length === 0) {
    return new Map()
  }
  const session = context.driver.session()
  try {
    const result = await session.readTransaction(async (tx) =>
      tx.run(label === 'Group' ? GROUPS_BY_ID : USERS_BY_ID, { ids: [...new Set(ids)] }),
    )
    return new Map(
      result.records.map((record) => {
        const node = record.get('node') as Node
        return [node.id, node]
      }),
    )
  } finally {
    await session.close()
  }
}

// A change reaches every subscriber at once, and each would read the same group and the same
// users right then; like the LiveKit requests, reads in flight are shared.
const sharedGroup = async (context: Context, groupId: string) =>
  (await shared(`group:${groupId}`, async () => readNodes(context, 'Group', [groupId]))).get(
    groupId,
  )
const sharedUsers = async (context: Context, userIds: string[]) =>
  shared(`users:${userIds.join(',')}`, async () => readNodes(context, 'User', userIds))

// The users behind the connections, a user twice for two connections.
const usersFor = (userIds: string[], users: Map<string, Node>) =>
  userIds.map((id) => users.get(id)).filter((user): user is Node => !!user)

/** A running call as the resolvers pass it on; `users` is fetched lazily when absent. */
interface ActiveVideoCallSource {
  groupId: string
  participantCount: number
  group: Node
  users?: Node[]
}

// Whether the viewer may join the call in that group — the very right joining asks for, so a
// call shows up wherever the viewer could walk in, hidden groups included. Asked through the
// context's per-group memo, so a subscriber pays one read per group, not one per event. A
// subscription context reads its viewer again after a while (context/subscription.ts) and
// rebuilds that memo with it, which is what keeps a right lost after subscribing from lasting.
export const mayJoinCall = async (context: Context, groupId: string): Promise<boolean> => {
  if (!context.user) {
    return false
  }
  const authorization = await context.groupAuthorization.forGroup(groupId)
  return !!authorization?.has('group.videoCall.join')
}

// Whether the viewer was removed from the group's call running now, which keeps them out of it
// until it is over: until the media server has closed its room and its session has ended (see
// joinGroupVideoCall). Asked per viewer, also of a count pushed to every subscriber alike.
//
// Only a hint for the button: should it not be readable, it says "not removed" rather than fail.
// A field that cannot be null and fails takes everything around it down — the count, the other
// calls of the dock. Whether they get in is decided on joining anyway.
const removedFromCall = async (context: Context, groupId: string): Promise<boolean> => {
  if (!context.user) {
    return false
  }
  try {
    const moderation = await readModeration(context.driver, groupId)
    return !!moderation?.removedIds.includes(context.user.id)
    // eslint-disable-next-line no-catch-all/no-catch-all
  } catch (err: unknown) {
    logger.warn(`Reading whether a user was removed from the call of ${groupId} failed:`, err)
    return false
  }
}

// The videoConference policy is the single runtime switch, and it is enforced where every
// other right is: the two group rights these resolvers sit behind carry it as their catalog
// gate (`gatedBy: videoConference`), so the shield denies a disabled call before it arrives.
// This file used to re-check it on the way in, which became unreachable — and an unreachable
// guard is a claim nobody can verify. The one exception is activeVideoCalls, see there.
export default {
  VideoCallParticipantCount: {
    removed: async (count: { groupId: string }, _args, context: Context) =>
      removedFromCall(context, count.groupId),
  },
  ActiveVideoCall: {
    removed: async (call: ActiveVideoCallSource, _args, context: Context) =>
      removedFromCall(context, call.groupId),
    participants: async (call: ActiveVideoCallSource, _args, context: Context) => {
      if (call.users) {
        return call.users
      }
      // A call pushed by the subscription knows its count, not who is in it.
      const config = liveKitConfigOf(context.config)
      if (!config) {
        return []
      }
      let userIds: string[]
      try {
        ;({ userIds } = await sharedRoomParticipants(config, roomNameForGroup(call.groupId)))
        // eslint-disable-next-line no-catch-all/no-catch-all
      } catch {
        // Already logged. The count still stands; the faces follow with the next change.
        return []
      }
      return usersFor(userIds, await sharedUsers(context, userIds))
    },
  },
  Subscription: {
    activeVideoCallChanged: {
      // A room can outlive its group: a call in a deleted group has ended for the dock.
      resolve: async (payload: { groupId: string; count: number }, _args, context: Context) => {
        const group = payload.count > 0 ? await sharedGroup(context, payload.groupId) : undefined
        return {
          groupId: payload.groupId,
          call: group ? { groupId: payload.groupId, participantCount: payload.count, group } : null,
        }
      },
      subscribe: withFilter(
        (_root, _args, context: Context) =>
          context.pubsub.asyncIterator(VIDEO_CALL_PARTICIPANT_COUNT_CHANGED),
        async (payload: { groupId: string; count: number }, _variables, context: Context) =>
          mayJoinCall(context, payload.groupId),
      ),
    },
    videoCallParticipantCountChanged: {
      resolve: (payload: { groupId: string; count: number }) => payload,
      subscribe: withFilter(
        (_root, _args, context) =>
          context.pubsub.asyncIterator(VIDEO_CALL_PARTICIPANT_COUNT_CHANGED),
        async (
          payload: { groupId: string; count: number },
          variables: { groupId: string },
          context,
        ) => {
          if (!context.user) {
            return false
          }
          if (payload.groupId !== variables.groupId) {
            return false
          }
          return assertGroupMembershipCached(context.driver, payload.groupId, context.user.id)
        },
      ),
    },
  },
  // A failure of the media server is the server log's, not the client's (hideFailures.ts).
  Query: hidingFailures({
    videoCallConfig: (_root, _args, context) => ({
      enabled: context.policy.getEffective('videoConference'),
    }),
    videoCallParticipantCount: async (_root, params: { groupId: string }, context) => {
      // Who may see the count is `group.videoCall.join`, enforced in the shield. No second
      // membership query here: the right IS the answer, and a group that decided to open
      // (or close) its calls for a role must not be overruled by a role-name check.
      const roomName = roomNameForGroup(params.groupId)
      const count = await getLiveParticipantCount(context.config, roomName)
      // This count may be one the poller never sees; noting it makes the next poll publish the
      // truth for the room, so the client is not left with it for good (see toldRooms.ts).
      noteCountTold(roomName, count)
      return count
    },
    videoCallRemoved: async (_root, params: { groupId: string }, context: Context) =>
      removedFromCall(context, params.groupId),
    activeVideoCalls: async (_root, _args, context: Context) => {
      // The exception to the rule above: a list, not an act, so it sits behind no right the
      // shield could gate — a dock with the feature off is empty, not an error. The rights
      // checks below would also come back empty; the guard saves asking LiveKit for nothing.
      const config = liveKitConfigOf(context.config)
      if (!context.policy.getEffective('videoConference') || !config) {
        return []
      }
      let groupIds: string[]
      try {
        groupIds = await listCallGroupIds(config)
        // eslint-disable-next-line no-catch-all/no-catch-all
      } catch (err: unknown) {
        // The dock is an extra on every page: a media server that cannot be reached, or that
        // refuses the backend (a misconfigured key), leaves it empty for everybody. The reason
        // is for whoever runs the network, in the server log (#11417).
        logger.error('Listing the running video calls failed:', err)
        return []
      }
      const running = await Promise.all(
        groupIds.map(async (groupId) => {
          const authorization = await context.groupAuthorization.forGroup(groupId)
          if (!authorization?.has('group.videoCall.join')) {
            return null
          }
          const roomName = roomNameForGroup(groupId)
          let participants: RoomParticipants
          try {
            participants = await sharedRoomParticipants(config, roomName)
            // eslint-disable-next-line no-catch-all/no-catch-all
          } catch {
            // Already logged. One room LiveKit cannot answer for must not hide all the others.
            return null
          }
          if (participants.count === 0) {
            return null
          }
          // Same as the count query: what is told here must be corrected if it ends unseen.
          noteCountTold(roomName, participants.count)
          return { groupId, participantCount: participants.people, userIds: participants.userIds }
        }),
      )
      const calls = running.filter((call) => !!call)
      // Groups and users of all calls in one read each, not one per call.
      const [groups, users] = await Promise.all([
        readNodes(
          context,
          'Group',
          calls.map(({ groupId }) => groupId),
        ),
        readNodes(
          context,
          'User',
          calls.flatMap(({ userIds }) => userIds),
        ),
      ])
      return calls.flatMap(({ groupId, participantCount, userIds }): ActiveVideoCallSource[] => {
        const group = groups.get(groupId)
        // A room can outlive its group; a deleted group has no call to show.
        return group ? [{ groupId, participantCount, group, users: usersFor(userIds, users) }] : []
      })
    },
  }),
  Mutation: hidingFailures({
    // The conference chat is for those IN the call, and that is asked of the media server
    // rather than taken from the join token: a token is handed out as soon as the device
    // setup opens, to people who may never go in, and it says nothing about which of a
    // group's calls it was used for. So the client asks again once it is connected, and gets
    // the chat of the very room it is in.
    joinGroupVideoCallChat: async (_root, params: { groupId: string }, context) => {
      const roomName = roomNameForGroup(params.groupId)
      const call = await getLiveCall(context.config, roomName)
      if (!call?.userIds.has(context.user.id)) {
        throw new AppError(Errors.VIDEO_CALL_CHAT_NOT_IN_CALL)
      }
      const chatRoomId = await joinCallSession(context.driver, {
        groupId: params.groupId,
        userId: context.user.id,
        livekitRoom: roomName,
        livekitSid: call.sid,
        presentUserIds: [...call.userIds],
        currentSid: async () => (await getLiveCall(context.config, roomName))?.sid ?? null,
      })
      // Not let in (removed, or the call over meanwhile): nothing of the moderation to settle.
      if (!chatRoomId) {
        return null
      }
      // The session is where the moderation lives: whoever opened it moderates, whoever
      // started the call gets it back on returning. Every participant learns of it from the
      // room's metadata.
      await settleAndPublishModeration(context, params.groupId)
      return chatRoomId
    },
    joinGroupVideoCall: async (_root, params: { groupId: string }, context) => {
      const roomName = roomNameForGroup(params.groupId)
      // Two different acts through one mutation. JOINING an existing call (count > 0) needs
      // `group.videoCall.join`, which the shield has already checked. OPENING one (no live
      // participants yet → LiveKit room not created) needs `group.videoCall.create` IN THIS
      // GROUP — so a group may withhold starting calls from a role whose holders could
      // otherwise start one network-wide. The group right is itself capped by the network
      // `videoCall.create_<type>` (catalog: requiresNetworkPermission), which is why asking
      // the group side alone is strictly stronger than the per-type check this replaces.
      // Removed from the running call: not again while it lasts. It lasts, its session with it,
      // until the media server has closed its room — some seconds after the last one left; an
      // empty room still is that call, and whoever came in would be disconnected as one removed
      // (see moderationService.ts). The next call is a new session and lets them in; keeping
      // somebody out for good is leaving the group.
      const moderation = await readModeration(context.driver, params.groupId)
      if (moderation?.removedIds.includes(context.user.id)) {
        throw new AppError(Errors.VIDEO_CALL_REMOVED_FROM_CALL)
      }
      const participantCount = await getLiveParticipantCount(context.config, roomName)
      if (participantCount === 0) {
        const authorization = await context.groupAuthorization.forGroup(params.groupId)
        if (!authorization?.has('group.videoCall.create')) {
          throw new AppError(Errors.VIDEO_CALL_START_NOT_PERMITTED)
        }
      }
      // LiveKit treats `identity` as a unique key in a room; two connections
      // with the same identity kick each other out. Append a random suffix
      // so the same user can be present from multiple tabs / devices.
      const identity = `${String(context.user.id)}#${randomBytes(4).toString('hex')}`
      const { avatarUrl, slug } = await getUserCallProfile(context.driver, context.user.id)
      const at = new AccessToken(
        context.config.LIVEKIT_API_KEY,
        context.config.LIVEKIT_API_SECRET,
        {
          identity,
          name: context.user.name,
          ttl: JOIN_TOKEN_TTL,
          // Token metadata is forwarded to every other participant in the room
          // (as `participant.metadata` on the client). The frontend uses it to
          // render the real avatar instead of just initials for remote tiles.
          metadata: JSON.stringify({
            userId: context.user.id,
            avatarUrl,
            slug,
          }),
        },
      )
      at.addGrant({
        roomJoin: true,
        room: roomName,
        canPublish: true,
        canSubscribe: true,
        canPublishData: true,
      })
      const token = await at.toJwt()
      return {
        token,
        url: context.config.LIVEKIT_URL,
        roomName,
      }
    },
  }),
}
