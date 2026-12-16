// Moderating a running video call. Who moderates is kept on the call's session
// (livekit/moderation.ts); these resolvers decide who may do what, carry it out on the media
// server, and tell those it concerns.
//
// Two kinds of acts, told apart on purpose:
// - LIGHT: muting, switching off a camera, ending a screen share, giving the floor. The person
//   can undo it at once, and sees who did it. Any moderator may do it to anybody — also to
//   another moderator or somebody above them in the group, who may have stepped away from a
//   call that can hear their phone.
// - HEAVY: removing from the call, taking the moderation away. These follow the group's ranks
//   (groupRole/authority.ts): nobody removes somebody who outranks them, a moderator is removed
//   or loses the moderation only to somebody who outranks them, and the group's owner is never
//   removed.
import { Errors } from '@graphql/errorRegistry'
import { AppError } from '@graphql/errors'
import { dominatesInGroup } from '@src/groupRole/authority'
import { OWNER_ROLE } from '@src/groupRole/types'
import { hidingFailures } from '@src/livekit/hideFailures'
import {
  SOURCES,
  identitiesOf,
  markRemoved,
  moderates,
  muteTracks,
  notify,
  presentUsers,
  readModeration,
  removeConnections,
  setEveryoneModerates,
  setModerator,
  setSpeaker,
  successorOf,
} from '@src/livekit/moderation'
import { connectionsOf, settleAndPublishModeration } from '@src/livekit/moderationService'
import { liveKitConfigOf, roomNameForGroup, roomServiceFor } from '@src/livekit/rooms'

import type { Context } from '@src/context'
import type { GroupAuthorization } from '@src/groupRole/requestScope'
import type { ModerationNoticeType, ModerationState } from '@src/livekit/moderation'

type Action = 'MUTE_MICROPHONE' | 'DISABLE_CAMERA' | 'STOP_SCREEN_SHARE' | 'REMOVE'

const LIGHT = new Map<
  Action,
  { sources: (typeof SOURCES)[keyof typeof SOURCES]; notice: ModerationNoticeType }
>([
  ['MUTE_MICROPHONE', { sources: SOURCES.microphone, notice: 'microphoneMuted' }],
  ['DISABLE_CAMERA', { sources: SOURCES.camera, notice: 'cameraOff' }],
  ['STOP_SCREEN_SHARE', { sources: SOURCES.screenShare, notice: 'screenShareStopped' }],
])

// Who is asking. The shield lets nobody unauthenticated through to these resolvers.
const userOf = (context: Context) => context.user as NonNullable<Context['user']>

// The running call as the caller sees it. Only somebody in it may act on it: the media server
// says who that is, and the session must be open — it is what the moderation lives on.
const callFor = async (context: Context, groupId: string) => {
  const me = userOf(context)
  const config = liveKitConfigOf(context.config)
  /* v8 ignore next 3 -- unreachable: the videoConference policy requires the LiveKit config */
  if (!config) {
    throw new AppError(Errors.VIDEO_CALL_MODERATION_NOT_IN_CALL)
  }
  const client = roomServiceFor(config)
  const roomName = roomNameForGroup(groupId)
  const [connections, rooms] = await Promise.all([
    connectionsOf(config, groupId),
    client.listRooms([roomName]),
  ])
  const present = presentUsers(connections)
  const state = present.includes(me.id) ? await readModeration(context.driver, groupId) : null
  // The session is the moderation of the room running now only if it is that room's: one left
  // over from an earlier room of the same name, its chat not yet replaced, moderates nothing of
  // this call. Its moderation comes with its own session, once somebody joins its chat.
  const sid = rooms.find((room) => room.name === roomName)?.sid
  // Removed, but still connected for a moment (or a device whose disconnecting failed): out of
  // the call all the same.
  if (!state || state.livekitSid !== sid || state.removedIds.includes(me.id)) {
    throw new AppError(Errors.VIDEO_CALL_MODERATION_NOT_IN_CALL)
  }
  return {
    client,
    roomName,
    connections,
    present,
    state,
  }
}

const requireModerator = (state: ModerationState, userId: string) => {
  if (!moderates(state, userId)) {
    throw new AppError(Errors.VIDEO_CALL_MODERATION_NOT_MODERATOR)
  }
}

const requirePresent = (present: string[], userId: string) => {
  if (!present.includes(userId)) {
    throw new AppError(Errors.VIDEO_CALL_MODERATION_PARTICIPANT_NOT_IN_CALL)
  }
}

// Where the caller stands to the target in the group.
// Exported for the spec: the network admin's standing above every member is set by an elevation,
// which is the business of another module's tests.
export const standing = async (context: Context, groupId: string, targetId: string) => {
  // Never null: the shield has let the caller through on a right in this group.
  const actor = (await context.groupAuthorization.forGroup(groupId)) as GroupAuthorization
  const target = await context.groupAuthorization.memberPermissions(groupId, targetId)
  const above = actor.outranksMembers
  return {
    outranks: above || dominatesInGroup(actor.effective, target),
    outranked: !above && dominatesInGroup(target, actor.effective),
    isOwner:
      (await context.groupAuthorization.forGroupMemberRole(groupId, targetId)) === OWNER_ROLE,
    mayModerateGroupCalls: actor.has('group.videoCall.moderate'),
  }
}

type Standing = Awaited<ReturnType<typeof standing>>

type Call = Awaited<ReturnType<typeof callFor>>

// Whether the caller may moderate any call in the group — and so give the moderation back to
// somebody it was taken from.
const mayModerateGroupCalls = async (context: Context, groupId: string) =>
  ((await context.groupAuthorization.forGroup(groupId)) as GroupAuthorization).has(
    'group.videoCall.moderate',
  )

// Gives the caller's moderation to somebody else in the call: the one named, if they are there,
// else whom it would go to anyway (successorOf) — never back to the caller. Whoever had it taken
// away is passed over while anybody else is left; named, they get it only from somebody who may
// give it back to them (as with setVideoCallModerator).
const handOn = async (
  context: Context,
  groupId: string,
  { client, roomName, connections, present, state }: Call,
  toUserId?: string | null,
) => {
  const me = userOf(context)
  const others = present.filter((userId) => userId !== me.id && !state.removedIds.includes(userId))
  const eligible = others.filter((userId) => !state.revokedIds.includes(userId))
  const named =
    !!toUserId &&
    others.includes(toUserId) &&
    (!state.revokedIds.includes(toUserId) || (await mayModerateGroupCalls(context, groupId)))
  const successor = named
    ? toUserId
    : await successorOf(context.driver, groupId, eligible.length > 0 ? eligible : others)
  if (!successor || state.moderatorIds.includes(successor)) {
    return
  }
  // Given back only to whom it was taken from as far as known when deciding: taken away
  // meanwhile, it is not given — then the automatic decides, after the caller has given it up.
  // Named by one who may give it back, it goes back; picked only because nobody else is left,
  // only while the moderation is as it was read (see settleModeration).
  const restore = named
    ? state.revokedIds.includes(successor)
    : eligible.length === 0 && { unchangedSince: state.revision }
  if (
    !(await setModerator(context.driver, state.sessionId, successor, { moderator: true, restore }))
  ) {
    return
  }
  await notify(
    client,
    roomName,
    { type: 'moderator', reason: 'handedOver', by: me.name },
    identitiesOf(connections, [successor]),
  )
}

// Removing: never the owner; a moderator only by somebody above them; anybody else by somebody
// they do not outrank.
const mayRemove = (
  state: ModerationState,
  targetId: string,
  { outranks, outranked, isOwner }: Standing,
) => !isOwner && (moderates(state, targetId) ? outranks : !outranked)

const mayRevoke = (state: ModerationState, targetId: string, { outranks }: Standing) =>
  state.moderatorIds.includes(targetId) && outranks

export default {
  // A failure of the media server is the server log's, not the client's (hideFailures.ts).
  Query: hidingFailures({
    videoCallModerationRights: async (
      _root,
      { groupId, userId }: { groupId: string; userId: string },
      context: Context,
    ) => {
      const me = userOf(context)
      const { state, present } = await callFor(context, groupId)
      if (userId === me.id || !present.includes(userId) || !moderates(state, me.id)) {
        return { userId, remove: false, revokeModeration: false }
      }
      const position = await standing(context, groupId, userId)
      return {
        userId,
        remove: mayRemove(state, userId, position),
        revokeModeration: mayRevoke(state, userId, position),
      }
    },
    videoCallModerationSuccessor: async (
      _root,
      { groupId }: { groupId: string },
      context: Context,
    ) => {
      const me = userOf(context)
      const { state, present } = await callFor(context, groupId)
      const others = present.filter(
        (userId) => userId !== me.id && !state.removedIds.includes(userId),
      )
      const eligible = others.filter((userId) => !state.revokedIds.includes(userId))
      return successorOf(context.driver, groupId, eligible.length > 0 ? eligible : others)
    },
  }),
  Mutation: hidingFailures({
    moderateVideoCallParticipant: async (
      _root,
      { groupId, userId, action }: { groupId: string; userId: string; action: Action },
      context: Context,
    ) => {
      const me = userOf(context)
      const { client, roomName, connections, present, state } = await callFor(context, groupId)
      requireModerator(state, me.id)
      requirePresent(present, userId)
      const theirs = connections.filter((connection) => connection.userId === userId)
      if (action === 'REMOVE') {
        if (userId === me.id) {
          throw new AppError(Errors.VIDEO_CALL_MODERATION_OUTRANKED)
        }
        const position = await standing(context, groupId, userId)
        if (position.isOwner) {
          throw new AppError(Errors.VIDEO_CALL_MODERATION_OWNER)
        }
        if (!mayRemove(state, userId, position)) {
          throw new AppError(Errors.VIDEO_CALL_MODERATION_OUTRANKED)
        }
        // Told first: once removed, nothing reaches them any more.
        await notify(
          client,
          roomName,
          { type: 'removed', by: me.name },
          identitiesOf(theirs, [userId]),
        )
        await markRemoved(context.driver, state.sessionId, userId)
        await removeConnections(client, roomName, theirs)
      } else {
        // Every action but REMOVE is in the table; the schema's enum allows no other.
        const { sources, notice } = LIGHT.get(action) as NonNullable<ReturnType<typeof LIGHT.get>>
        await muteTracks(client, roomName, theirs, sources)
        // One's own devices are told as well, so that their buttons follow; `self` spares them
        // being told who did it.
        await notify(
          client,
          roomName,
          userId === me.id ? { type: notice, self: true } : { type: notice, by: me.name },
          identitiesOf(theirs, [userId]),
        )
      }
      await settleAndPublishModeration(context, groupId)
      return true
    },
    muteAllInVideoCall: async (
      _root,
      { groupId, exceptUserIds }: { groupId: string; exceptUserIds: string[] },
      context: Context,
    ) => {
      const me = userOf(context)
      const { client, roomName, connections, present, state } = await callFor(context, groupId)
      requireModerator(state, me.id)
      // Those with the floor keep their word: as it is now, not as the moderator saw it when
      // choosing — another moderator may have given or taken it meanwhile. The floor itself is
      // left alone; giving and taking it is setVideoCallFloor's.
      // Whoever moderates is spared as well — oneself included — as it is now, too: made a
      // moderator, or everybody let moderate, while the list was open, a tick still set there
      // mutes nobody who moderates.
      const muted = present.filter(
        (userId) =>
          !exceptUserIds.includes(userId) &&
          !state.speakerIds.includes(userId) &&
          !moderates(state, userId),
      )
      const affected = connections.filter(
        (connection) => connection.userId && muted.includes(connection.userId),
      )
      await muteTracks(client, roomName, affected, SOURCES.microphone)
      await notify(
        client,
        roomName,
        { type: 'microphoneMuted', by: me.name },
        identitiesOf(connections, muted),
      )
      await settleAndPublishModeration(context, groupId)
      return muted.length
    },
    setVideoCallModerator: async (
      _root,
      { groupId, userId, moderator }: { groupId: string; userId: string; moderator: boolean },
      context: Context,
    ) => {
      const me = userOf(context)
      const call = await callFor(context, groupId)
      const { client, roomName, connections, present, state } = call
      if (userId === me.id) {
        // One's own: giving it up is always allowed; taking it is what takeOver is for.
        if (!moderator && state.moderatorIds.includes(userId)) {
          // Handed on to somebody else first: left to the automatic, the one who has been in
          // the call longest would often be the very one giving it up.
          await handOn(context, groupId, call)
          await setModerator(context.driver, state.sessionId, userId, { moderator: false })
          await settleAndPublishModeration(context, groupId)
        }
        return true
      }
      requireModerator(state, me.id)
      requirePresent(present, userId)
      const position = await standing(context, groupId, userId)
      if (moderator) {
        if (state.revokedIds.includes(userId) && !position.mayModerateGroupCalls) {
          throw new AppError(Errors.VIDEO_CALL_MODERATION_OUTRANKED)
        }
        if (!state.moderatorIds.includes(userId)) {
          // Taken away meanwhile — after the state above was read — it is given back only by
          // somebody who may: asked again when writing.
          const appointed = await setModerator(context.driver, state.sessionId, userId, {
            moderator: true,
            restore: position.mayModerateGroupCalls,
          })
          if (!appointed) {
            throw new AppError(Errors.VIDEO_CALL_MODERATION_OUTRANKED)
          }
          await notify(
            client,
            roomName,
            { type: 'moderator', reason: 'appointed', by: me.name },
            identitiesOf(connections, [userId]),
          )
        }
      } else if (state.moderatorIds.includes(userId)) {
        if (!mayRevoke(state, userId, position)) {
          throw new AppError(Errors.VIDEO_CALL_MODERATION_OUTRANKED)
        }
        await setModerator(context.driver, state.sessionId, userId, {
          moderator: false,
          revoked: true,
        })
        await notify(
          client,
          roomName,
          { type: 'moderationRevoked', by: me.name },
          identitiesOf(connections, [userId]),
        )
      }
      await settleAndPublishModeration(context, groupId)
      return true
    },
    setVideoCallEveryoneModerates: async (
      _root,
      { groupId, enabled }: { groupId: string; enabled: boolean },
      context: Context,
    ) => {
      const me = userOf(context)
      const { client, roomName, state } = await callFor(context, groupId)
      if (enabled) {
        requireModerator(state, me.id)
      } else if (!state.moderatorIds.includes(me.id)) {
        // Whoever moderates only because everybody does cannot end that for the others.
        if (!(await mayModerateGroupCalls(context, groupId))) {
          throw new AppError(Errors.VIDEO_CALL_MODERATION_NOT_MODERATOR)
        }
      }
      if (state.everyoneModerates !== enabled) {
        await setEveryoneModerates(context.driver, state.sessionId, enabled)
        await notify(client, roomName, {
          type: enabled ? 'everyoneModerates' : 'everyoneModeratesOff',
          by: me.name,
        })
      }
      await settleAndPublishModeration(context, groupId)
      return true
    },
    takeOverVideoCallModeration: async (
      _root,
      { groupId }: { groupId: string },
      context: Context,
    ) => {
      const me = userOf(context)
      const { client, roomName, connections, state } = await callFor(context, groupId)
      if (!state.moderatorIds.includes(me.id)) {
        // Who may step in may do so also after the moderation was taken from them.
        await setModerator(context.driver, state.sessionId, me.id, {
          moderator: true,
          restore: true,
        })
        await notify(
          client,
          roomName,
          { type: 'moderationTakenOver', by: me.name },
          identitiesOf(connections, state.moderatorIds),
        )
      }
      await settleAndPublishModeration(context, groupId)
      return true
    },
    setVideoCallFloor: async (
      _root,
      { groupId, userId, floor }: { groupId: string; userId: string; floor: boolean },
      context: Context,
    ) => {
      const me = userOf(context)
      const { client, roomName, connections, present, state } = await callFor(context, groupId)
      requireModerator(state, me.id)
      requirePresent(present, userId)
      if (floor !== state.speakerIds.includes(userId)) {
        await setSpeaker(context.driver, state.sessionId, userId, floor)
        if (floor && userId !== me.id) {
          await notify(
            client,
            roomName,
            { type: 'floor', by: me.name },
            identitiesOf(connections, [userId]),
          )
        }
      }
      await settleAndPublishModeration(context, groupId)
      return true
    },
    handOverVideoCallModeration: async (
      _root,
      {
        groupId,
        toUserId,
        everyone,
      }: { groupId: string; toUserId?: string | null; everyone?: boolean | null },
      context: Context,
    ) => {
      const me = userOf(context)
      const { client, roomName, connections, present, state } = await callFor(context, groupId)
      if (!state.moderatorIds.includes(me.id)) {
        // Nothing to hand on; for one who moderates because everybody does, it stays that way.
        return true
      }
      // Still in the call on another device — come meanwhile, maybe, while the question was
      // open: then one does not leave the call, and moderates on there.
      if (connections.filter((connection) => connection.userId === me.id).length > 1) {
        return true
      }
      if (everyone && !state.everyoneModerates) {
        await setEveryoneModerates(context.driver, state.sessionId, true)
        await notify(client, roomName, { type: 'everyoneModerates', by: me.name })
      }
      // Everybody moderating, too, takes a moderator named as such: only one can end it. Picked
      // among the others, as one named by hand: whoever hands on is leaving.
      await handOn(
        context,
        groupId,
        { client, roomName, connections, present, state },
        everyone ? null : toUserId,
      )
      await setModerator(context.driver, state.sessionId, me.id, { moderator: false })
      await settleAndPublishModeration(context, groupId)
      return true
    },
  }),
}
