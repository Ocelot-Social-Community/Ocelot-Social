/* eslint-disable @typescript-eslint/require-await */
/* eslint-disable @typescript-eslint/no-unsafe-argument */
/* eslint-disable @typescript-eslint/no-unsafe-return */
/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/prefer-nullish-coalescing */

/* eslint-disable @typescript-eslint/no-use-before-define */
import { withFilter } from 'graphql-subscriptions'
import { v4 as uuid } from 'uuid'

import {
  GROUP_MEMBERSHIP_VISIBILITY_CHANGED,
  GROUP_MEMBERS_CHANGED,
  GROUP_PERMISSIONS_CHANGED,
  GROUP_SHOW_MEMBERS_CHANGED,
  GROUP_UPDATED,
} from '@constants/subscriptions'
import { Errors } from '@graphql/errorRegistry'
import { AppError, UserInputError } from '@graphql/errors'
import { removeHtmlTags } from '@middleware/helpers/cleanHtml'
import { branding } from '@src/branding'
import {
  NONE_ROLE,
  PENDING_ROLE,
  privacyLevelFrom,
  syncGroupChatRoom,
  templateVisibility,
  USUAL_ROLE,
} from '@src/groupRole'
import {
  applyTemplateToNonMemberRoles,
  readGroupRoles,
  seedRolesForNewGroup,
  setNonMemberMemberListAccess,
  withinTransaction,
} from '@src/groupRole/repository'
import { removeUserFromGroupCallRooms } from '@src/livekit/callSession'

import { categoriesExist, unknownCategoryIds } from './helpers/categoriesExist'
import {
  isActiveMembership,
  nonMemberReadsGroup,
  nonMemberReadsMembers,
  visibilityOf,
} from './helpers/groupAccessCypher'
import Resolver from './helpers/Resolver'
import { groupReadScope } from './helpers/viewerGroups'
import { images } from './images/images'
import { NEIGHBORHOOD_REVERSE_GEOCODE_TYPES, resolveLocationInput } from './users/location'

import type { Context } from '@src/context'

// Resolved with these types (see resolveLocationInput) instead of
// an event's precise address/poi/place — a group's location is deliberately
// coarser than an event's exact pin (see NEIGHBORHOOD_REVERSE_GEOCODE_TYPES'
// own doc comment for the full reasoning).
const GROUP_REVERSE_GEOCODE_TYPES = NEIGHBORHOOD_REVERSE_GEOCODE_TYPES

// One generated cypher-field resolver, as the overrides below need to call it.
type GroupFieldResolver = (
  parent: Record<string, unknown>,
  args: unknown,
  context: Context,
  info: unknown,
) => Promise<unknown>

// The generated cypher-field resolvers for Group, captured so the gated overrides below can
// delegate to them instead of reimplementing the traversal. `Resolver()` builds its map
// dynamically and is declared as returning `{}`, so the three fields that get a gate are named
// here — the rest is spread as it comes.
const groupCypherFields = Resolver('Group', {
  hasMany: {
    categories: '-[:CATEGORIZED]->(related:Category)',
    posts: '<-[:IN]-(related:Post)',
  },
  hasOne: {
    avatar: '-[:AVATAR_IMAGE]->(related:Image)',
    location: '-[:IS_IN]->(related:Location)',
  },
  boolean: {
    isMutedByMe:
      'MATCH (this) RETURN EXISTS( (this)<-[:MUTED]-(:User {id: $cypherParams.currentUserId}) )',
  },
}) as Record<string, unknown> & {
  categories: GroupFieldResolver
  location: GroupFieldResolver
  posts: GroupFieldResolver
}

/**
 * May this viewer read the group's profile (`group.read`) / its content (`group.content.read`)?
 *
 * The fields below BLANK rather than refuse. A shield rule would be the shorter way to say it,
 * but it would also be the wrong answer for the one list where a group a viewer may not read
 * legitimately appears: their own. An applicant to a hidden group has to see that they applied,
 * and several of these fields are non-null — a refusal there nulls the whole group out of the
 * list and reports it as an error, where an empty description simply reads as "nothing to see".
 *
 * The optional call is for the unit tests that hand in a partial context; a real request always
 * carries the scope, and without one these fields behave as they did before the rights existed.
 */
/**
 * How findable a group is, from the row the query returned.
 *
 * Not a stored property: the two columns below ARE the visibility (privacyLevelFrom), and a
 * third copy of them could only ever go stale. `showMembers` is deliberately not part of it —
 * a group may keep its member list private without being any harder to find.
 */
const visibilityOfGroup = (group: { nonMemberRead?: unknown; nonMemberContentRead?: unknown }) =>
  privacyLevelFrom({
    nonMemberRead: group.nonMemberRead === true,
    nonMemberContentRead: group.nonMemberContentRead === true,
    showMembers: false,
    nonMemberJoin: false,
  })

const mayReadGroup = async (parent: { id?: string }, context: Context): Promise<boolean> => {
  if (!context.groupAuthorization) {
    return true
  }
  const authorization = await context.groupAuthorization.forGroup(parent.id as string)
  return !!authorization?.has('group.read')
}

const mayReadGroupContent = async (parent: { id?: string }, context: Context): Promise<boolean> => {
  if (!context.groupAuthorization) {
    return true
  }
  const authorization = await context.groupAuthorization.forGroup(parent.id as string)
  return !!authorization?.has('group.content.read')
}

export default {
  Query: {
    Group: async (_object, params, context: Context, _resolveInfo) => {
      const { isMember, hasLocation, id, slug, first, offset } = params
      const session = context.driver.session()
      try {
        return await session.readTransaction(async (txc) => {
          if (!context.user) {
            throw new Error('Missing authenticated user.')
          }
          const matchFilters: string[] = []
          if (id !== undefined) {
            matchFilters.push('group.id = $id')
          }
          if (slug !== undefined) {
            matchFilters.push('group.slug = $slug')
          }
          const matchWhere = matchFilters.length ? `WHERE ${matchFilters.join(' AND ')}` : ''

          const locationMatch = hasLocation === true ? 'MATCH (group)-[:IS_IN]->(:Location)' : ''

          // Which groups the viewer may see is `group.read`, from two directions: the group
          // opened its profile to non-members (mirrored onto the node as `nonMemberRead` — see
          // groupRole/nonMemberAccess.ts, the only shape a many-groups filter can use), or the
          // viewer's own role in that group grants it. A node the backfill migration has not reached
          // yet reads as closed to strangers (the coalesce), never as open.
          //
          // `isMember: true` is the exception: that list is "the groups I am in", so a
          // MEMBERSHIP is what qualifies, not a right. An applicant to a hidden group has to
          // be able to see that they applied — the group's own fields stay blank for them,
          // which the field resolvers below take care of.
          const { readableGroupIds, readableVisibilities } = await groupReadScope(context)
          const readableByStranger = nonMemberReadsGroup('group')
          const readableByViewer = 'group.id IN $readableGroupIds'
          // The third direction, and the narrowest: a network right that reaches into groups of
          // this visibility without a membership (groupRole/networkAuthority.ts).
          //
          // It applies ONLY when the request NAMES a group. Holding `group.administer.any_hidden`
          // is the power to open any unlisted group one is pointed at — a report, the admin
          // list, a link — and not a standing subscription to every unlisted group on the
          // network: a moderator's group list would otherwise fill with spaces nobody invited
          // them into, and the groups whose whole point is not being listed would be listed.
          const namesOneGroup = id !== undefined || slug !== undefined
          const readableByNetworkRight = namesOneGroup
            ? `${visibilityOf('group')} IN $readableVisibilities`
            : 'false'

          const transactionResponse = await txc.run(
            `
            MATCH (group:Group)
            ${matchWhere}
            ${locationMatch}
            OPTIONAL MATCH (:User {id: $userId})-[membership:MEMBER_OF]->(group)
            WITH group, membership
            ${(isMember === true && 'WHERE membership IS NOT NULL') || ''}
            ${(isMember === false && `WHERE membership IS NULL AND ${readableByStranger}`) || ''}
            ${
              (isMember === undefined &&
                `WHERE ${readableByViewer} OR ${readableByStranger} OR ${readableByNetworkRight}`) ||
              ''
            }
            RETURN group {.*, myRole: membership.role, showOnProfile: coalesce(membership.showOnProfile, true)}
            ORDER BY group.createdAt DESC
            ${first !== undefined && offset !== undefined ? 'SKIP toInteger($offset) LIMIT toInteger($first)' : ''}
          `,
            {
              userId: context.user.id,
              readableGroupIds,
              readableVisibilities,
              id,
              slug,
              first,
              offset,
            },
          )
          return transactionResponse.records.map((record) => record.get('group'))
        })
      } finally {
        await session.close()
      }
    },
    GroupMembers: async (_object, params, context: Context, _resolveInfo) => {
      const { id: groupId, first = 25, offset = 0, includePending = false, nameFilter } = params
      const viewerId = context.user?.id ?? ''
      const nameFilterClause =
        nameFilter && nameFilter.length >= 3
          ? 'AND toLower(user.name) CONTAINS toLower($nameFilter)'
          : ''
      const session = context.driver.session()
      try {
        return await session.readTransaction(async (txc) => {
          const memberCheckResult = await txc.run(
            `MATCH (:User {id: $viewerId})-[m:MEMBER_OF]->(:Group {id: $groupId})
             WHERE ${isActiveMembership('m')}
             RETURN m.role AS role`,
            { viewerId, groupId },
          )
          const isMember = memberCheckResult.records.length > 0
          // Managing the members takes seeing all of them, applicants included — whether the
          // right comes with a membership or from a network right picked up here (an elevation).
          // Asking the membership alone left a network admin repairing an ownerless group with an
          // empty list, and nobody to hand the group to.
          const authorization = context.groupAuthorization
            ? await context.groupAuthorization.forGroup(groupId)
            : null
          const managesMembers =
            !!authorization &&
            (authorization.has('group.member.role.assign') ||
              authorization.has('group.member.remove'))

          let cypher: string
          const roleOrder = `
            CASE membership.role
              WHEN 'owner' THEN 0
              WHEN 'admin' THEN 1
              WHEN 'usual' THEN 2
              ELSE 3
            END, user.name`
          if (isMember || managesMembers) {
            const pendingFilter = includePending ? '' : `AND ${isActiveMembership('membership')}`
            cypher = `
              MATCH (user:User)-[membership:MEMBER_OF]->(:Group {id: $groupId})
              WHERE true ${pendingFilter} ${nameFilterClause}
              RETURN user {.*}, membership {.*}
              ORDER BY ${roleOrder}
              SKIP toInteger($offset) LIMIT toInteger($first)
            `
          } else {
            // Who may read the list at all is the shield's question (group.members.read), and
            // it answers it from the viewer's rights — a stranger's through the non-member role, a
            // moderator's through their network rights. Asking the stored setting again here
            // answered a different question, and handed a moderator the shield had let in an
            // empty list. The stored setting stays the answer where no authorization is at hand.
            const readsMembersClause = authorization
              ? ''
              : `WHERE ${nonMemberReadsMembers('group')}`
            if (authorization && !authorization.has('group.members.read')) {
              return []
            }
            cypher = `
              MATCH (group:Group {id: $groupId})
              ${readsMembersClause}
              MATCH (user:User)-[membership:MEMBER_OF]->(group)
              WHERE ${isActiveMembership('membership')}
                AND coalesce(membership.showOnProfile, true) = true
                ${nameFilterClause}
              RETURN user {.*}, membership {.*}
              ORDER BY ${roleOrder}
              SKIP toInteger($offset) LIMIT toInteger($first)
            `
          }

          const result = await txc.run(cypher, { groupId, first, offset, nameFilter })
          return result.records.map((record) => ({
            user: record.get('user'),
            membership: record.get('membership'),
          }))
        })
      } finally {
        await session.close()
      }
    },
    GroupCount: async (_object, params, context, _resolveInfo) => {
      const { isMember } = params
      const {
        user: { id: userId },
      } = context
      const { readableGroupIds } = await groupReadScope(context as Context)
      const session = context.driver.session()
      try {
        const result = await session.readTransaction(async (txc) => {
          let cypher
          if (isMember) {
            cypher = `MATCH (user:User)-[membership:MEMBER_OF]->(group:Group)
                      WHERE user.id = $userId
                      AND membership IS NOT NULL
                      RETURN toString(count(group)) AS count`
          } else {
            // The same two directions as the Group query itself — the group's own
            // `nonMemberRead` or the viewer's role — so the count cannot disagree with the
            // list it is counting.
            // No network direction here, and none in the list above either when no group is
            // named: what a network right opens is a group one is pointed at, not the listing.
            cypher = `MATCH (group:Group)
                      WHERE group.id IN $readableGroupIds
                      OR ${nonMemberReadsGroup('group')}
                      RETURN toString(count(group)) AS count`
          }
          const transactionResponse = await txc.run(cypher, { userId, readableGroupIds })
          return transactionResponse.records.map((record) => record.get('count'))[0]
        })
        return parseInt(result, 10) || 0
      } finally {
        await session.close()
      }
    },
  },
  Mutation: {
    CreateGroup: async (_parent, params, context: Context, _resolveInfo) => {
      const { policy } = context
      // Which template to seed from, named outright. It used to arrive as a VISIBILITY and be
      // cast to a template name, which worked only while every template was named after what
      // it derives to — `channel` is a public group, and under the old argument there was no
      // way to ask for one. Stored on the group, because that half is the one nothing
      // computes back; the visibility is read from the rights the seeding writes.
      const template = params.template as string
      delete params.template
      // Not written with the other properties: the role seeding below sets the member list from
      // the template, and a request that asks for it open has to win over that.
      const requestedShowMembers = params.showMembers as boolean | null | undefined
      delete params.showMembers
      const { categoryIds } = params
      delete params.categoryIds
      // Resolved before anything is written: a refused place must not leave the group half-saved.
      const location = await resolveLocationInput(
        params,
        context,
        GROUP_REVERSE_GEOCODE_TYPES,
        'Group',
      )
      // Only require categories when the feature is on AND at least one category
      // exists — otherwise group creation would be impossible on an empty
      // category DB (mirrors the frontend gating in getCategoriesMixin).
      const enforceCategories = policy.get('categoriesActive') && (await categoriesExist(context))
      if (enforceCategories && (!categoryIds || categoryIds.length < branding.category.min)) {
        throw new AppError(Errors.GROUP_SAVE_TOO_FEW_CATEGORIES, { min: branding.category.min })
      }
      if (
        policy.get('categoriesActive') &&
        categoryIds &&
        categoryIds.length > branding.category.max
      ) {
        throw new AppError(Errors.GROUP_SAVE_TOO_MANY_CATEGORIES, { max: branding.category.max })
      }
      if (
        policy.get('categoriesActive') &&
        categoryIds?.length &&
        (await unknownCategoryIds(context, categoryIds)).length
      ) {
        throw new AppError(Errors.GROUP_SAVE_CATEGORY_UNKNOWN)
      }
      if (
        params.description === undefined ||
        params.description === null ||
        removeHtmlTags(params.description).length < branding.group.descriptionMinLength
      ) {
        throw new AppError(Errors.GROUP_SAVE_DESCRIPTION_TOO_SHORT, {
          min: branding.group.descriptionMinLength,
        })
      }
      // Same meaning as on UpdateGroup: the setting of a CLOSED group. Asking for the list of a
      // group outsiders cannot find is refused; everywhere else the template decides.
      const createdVisibility = await templateVisibility(context.database, template)
      if (requestedShowMembers === true && createdVisibility === 'hidden') {
        throw new AppError(Errors.GROUP_SAVE_MEMBER_LIST_UNAVAILABLE)
      }
      params.id = params.id || uuid()
      const session = context.driver.session()
      try {
        const group = await session.writeTransaction(async (transaction) => {
          if (!context.user) {
            throw new Error('Missing authenticated user.')
          }
          // Only emit the categories sub-query for a NON-EMPTY list. With an empty
          // `categoryIds: []` (valid on the no-category graceful path), `UNWIND []`
          // would zero the row stream and the final `RETURN group` would yield
          // nothing — silently breaking group creation.
          const categoriesCypher =
            policy.get('categoriesActive') && categoryIds && categoryIds.length > 0
              ? `
                  WITH group, membership
                  UNWIND $categoryIds AS categoryId
                  MATCH (category:Category {id: categoryId})
                  MERGE (group)-[:CATEGORIZED]->(category)
                `
              : ''
          await transaction.run(
            `
              CREATE (group:Group)
              SET group += $params
              SET group.createdAt = toString(datetime())
              SET group.updatedAt = toString(datetime())
              WITH group
              MATCH (owner:User {id: $userId})
              MERGE (owner)-[:CREATED]->(group)
              MERGE (owner)-[membership:MEMBER_OF]->(group)
              SET
                membership.createdAt = toString(datetime()),
                membership.updatedAt = toString(datetime()),
                membership.role = 'owner'
              ${categoriesCypher}
              RETURN group {.*, myRole: membership.role}
            `,
            { userId: context.user.id, categoryIds, params },
          )
          // The group's own role definitions, copied from the network template for its type.
          // In the same transaction as the group itself: a group without roles is a group
          // nobody can act in, so the two commit together or not at all.
          await seedRolesForNewGroup(transaction, params.id, template, new Date().toISOString())
          // Opened after the seeding, which sets the list from the template, and in the same
          // transaction: a group created with its member list open is never committed closed.
          if (requestedShowMembers === true && createdVisibility === 'closed') {
            await setNonMemberMemberListAccess(
              withinTransaction(transaction),
              params.id,
              true,
              new Date().toISOString(),
            )
          }
          // The answer is read AFTER the roles, not captured from the CREATE above: seeding
          // writes the derived columns and the visibility is computed from them, so the earlier
          // row would answer `hidden` for every group ever created. The node is matched inside
          // the transaction that just created it, so there is exactly one row.
          const seeded = await transaction.run(
            `MATCH (group:Group {id: $groupId}) RETURN group {.*} AS group`,
            { groupId: params.id },
          )
          return seeded.records[0].get('group')
        })
        await location.attach(session, 'Group', params.id)
        return group
      } catch (error) {
        if (error.code === 'Neo.ClientError.Schema.ConstraintValidationFailed') {
          throw new AppError(Errors.GROUP_SAVE_SLUG_ALREADY_TAKEN)
        }
        throw error
      } finally {
        await session.close()
      }
    },
    UpdateGroup: async (_parent, params, context: Context, _resolveInfo) => {
      // Applying a visibility means applying the template of that name, below.
      const requestedTemplate = params.visibility as string | undefined
      delete params.visibility
      // A nullable Boolean may arrive as null, which asks for no change — not for a closed list.
      if (params.showMembers === null) {
        delete params.showMembers
      }
      const { policy } = context
      const { categoryIds } = params
      delete params.categoryIds
      const { id: groupId, avatar: avatarInput } = params
      delete params.avatar
      // Resolved before anything is written: a refused place must not leave the group half-saved.
      const location = await resolveLocationInput(
        params,
        context,
        GROUP_REVERSE_GEOCODE_TYPES,
        'Group',
      )

      if (policy.get('categoriesActive') && categoryIds) {
        // As in CreateGroup: the minimum only holds while there is a category to choose from —
        // on an empty category DB a group could otherwise never be saved again.
        if (categoryIds.length < branding.category.min && (await categoriesExist(context))) {
          throw new AppError(Errors.GROUP_SAVE_TOO_FEW_CATEGORIES, { min: branding.category.min })
        }
        if (categoryIds.length > branding.category.max) {
          throw new AppError(Errors.GROUP_SAVE_TOO_MANY_CATEGORIES, { max: branding.category.max })
        }
        if (categoryIds.length && (await unknownCategoryIds(context, categoryIds)).length) {
          throw new AppError(Errors.GROUP_SAVE_CATEGORY_UNKNOWN)
        }
      }
      if (
        params.description &&
        removeHtmlTags(params.description).length < branding.group.descriptionMinLength
      ) {
        throw new AppError(Errors.GROUP_SAVE_DESCRIPTION_TOO_SHORT, {
          min: branding.group.descriptionMinLength,
        })
      }
      // Opening the member list of a group outsiders cannot find: `group.members.read` without
      // `group.read` on the non-member role, which would hand the members of a hidden group to
      // anybody who knows its id. Judged on the group as it will be — a request may switch the
      // visibility in the same breath — and before anything is written.
      if (params.showMembers === true) {
        const seenAfter = requestedTemplate
          ? (await templateVisibility(context.database, requestedTemplate)) !== 'hidden'
          : ((await readGroupRoles(context.database, groupId))
              .find((role) => role.name === NONE_ROLE)
              ?.permissions.includes('group.read') ?? false)
        if (!seenAfter) {
          throw new AppError(Errors.GROUP_SAVE_MEMBER_LIST_UNAVAILABLE)
        }
      }
      if (!context.user) {
        throw new Error('Missing authenticated user.')
      }
      // Captured here rather than read after the transaction: the narrowing above does not
      // reach into the callback, and `context.user?.id ?? 'system'` would be a second answer
      // to a question the shield has already settled.
      const actor = context.user.id
      const session = context.driver.session()
      // Read inside the transaction below, used after it: switching the type has to be
      // translated into the roles that carry it (see applyTemplateToNonMemberRoles), and that
      // needs to know whether the type actually changed.
      let previousVisibility: string | undefined
      let permissionsChanged = false
      let memberListChanged = false
      try {
        // The row this transaction produces is NOT the answer — the answer is read back below,
        // after the role writes that the visibility is computed from. It is still returned
        // inside, because the avatar merge needs the node.
        await session.writeTransaction(async (transaction) => {
          const previousVisibilityResult = await transaction.run(
            `MATCH (group:Group {id: $groupId}) RETURN ${visibilityOf('group')} AS visibility`,
            { groupId },
          )
          previousVisibility = previousVisibilityResult.records[0]?.get('visibility') as
            string | undefined
          // No type check here: making a group MORE private needs the right to have created
          // it that way, and the shield's canChangeVisibility asks that before this resolver
          // runs — for every privacy-raising transition, not just the one to hidden. A second
          // copy of a weaker rule could only ever disagree with it.
          if (policy.get('categoriesActive') && categoryIds?.length) {
            await transaction.run(
              `
                MATCH (group:Group {id: $groupId})-[previousRelations:CATEGORIZED]->(:Category)
                DELETE previousRelations
              `,
              { groupId },
            )
          }
          let updateGroupCypher = `
            MATCH (group:Group {id: $groupId})
            SET group += $params
            SET group.updatedAt = toString(datetime())
            WITH group
          `
          if (policy.get('categoriesActive') && categoryIds?.length) {
            updateGroupCypher += `
              UNWIND $categoryIds AS categoryId
              MATCH (category:Category {id: categoryId})
              MERGE (group)-[:CATEGORIZED]->(category)
              WITH group
            `
          }
          updateGroupCypher += `
            OPTIONAL MATCH (:User {id: $userId})-[membership:MEMBER_OF]->(group)
            RETURN group {.*, myRole: membership.role}
          `
          const transactionResponse = await transaction.run(updateGroupCypher, {
            groupId,
            userId: actor,
            categoryIds,
            params,
          })
          const [group] = transactionResponse.records.map((record) => record.get('group'))
          // Changing the visibility used to rewrite the stored restrictions here: delete every
          // CANNOT_SEE edge into the group on the way to `public`, and on the way back write
          // one edge per (post × non-member) — a cartesian product in a single write
          // transaction, 500.000 rows for a 100-post group on a 5.000-user instance.
          // `SET group += $params` above is now the whole change; the visibility rule reads
          // the rights at query time, so every post in the group flips with them, atomically.
          if (avatarInput) {
            await images(context.config).mergeImage(group, 'AVATAR_IMAGE', avatarInput, {
              transaction,
            })
          }
          // The rights below are written in THIS transaction: the template, both non-member
          // roles and the columns mirrored from them are several statements, and committed one
          // by one a failure halfway would leave a group whose stored template and rights
          // disagree. The events go out only once all of it is committed (below).
          const db = withinTransaction(transaction)
          const now = new Date().toISOString()
          if (requestedTemplate && requestedTemplate !== previousVisibility) {
            // A template is a preset for what outsiders may do, so applying one writes those
            // rights. Nothing stores the visibility any more — which is why the switch has to
            // land in the `none` and `pending` roles to have any effect at all.
            await applyTemplateToNonMemberRoles(db, groupId, requestedTemplate, actor, now)
            permissionsChanged = true
          }
          // The deprecated argument keeps the meaning it always had: whether a CLOSED group
          // shows its members to outsiders. The current form sends it on every save — `false`
          // included, for a public group whose list it never governed — so outside a closed
          // group it changes nothing. (Opening a hidden group's list was refused above.)
          if (
            typeof params.showMembers === 'boolean' &&
            (requestedTemplate ?? previousVisibility) === 'closed'
          ) {
            // Keep the right and the (deprecated) property in step: the property is what older
            // clients still read, the right is what actually decides.
            await setNonMemberMemberListAccess(db, groupId, params.showMembers === true, now)
            memberListChanged = true
          }
          return group
        })
        if (permissionsChanged) {
          void context.pubsub.publish(GROUP_PERMISSIONS_CHANGED, {
            groupPermissionsChanged: { groupId },
          })
        }
        if (memberListChanged) {
          void context.pubsub.publish(GROUP_SHOW_MEMBERS_CHANGED, {
            groupShowMembersChanged: { groupId },
          })
        }
        await location.attach(session, 'Group', params.id)
        // Read back last: both writes above land in the ROLES, and the visibility is computed
        // from the columns they keep in step — the row captured before them would report the
        // group as it was, which is the one thing a mutation's answer must not do.
        const { records } = await context.database.query({
          query: `MATCH (group:Group {id: $groupId}) RETURN group {.*} AS group`,
          variables: { groupId },
        })
        // Whoever has the group open sees it as it is now: its picture, name, description (#10681).
        void context.pubsub.publish(GROUP_UPDATED, { groupUpdated: { groupId } })
        return records[0].get('group')
      } catch (error) {
        if (error.code === 'Neo.ClientError.Schema.ConstraintValidationFailed') {
          throw new AppError(Errors.GROUP_SAVE_SLUG_ALREADY_TAKEN)
        }
        throw error
      } finally {
        await session.close()
      }
    },
    JoinGroup: async (_parent, params, context: Context, _resolveInfo) => {
      const { groupId, userId } = params
      // Where the membership lands follows the RIGHT, not the visibility: someone who holds
      // group.join enters as a member, someone who only holds group.join.request waits as an
      // applicant. Adding another person gives them a role in the group (the shield required
      // group.member.role.assign for it), so it lands as a member. The template a group runs on
      // still decides all of this — it just does so through the non-member role it seeded.
      const authorization = await context.groupAuthorization.forGroup(groupId)
      const joinsAsMember = context.user?.id !== userId || !!authorization?.has('group.join')
      const role = joinsAsMember ? USUAL_ROLE : PENDING_ROLE
      const session = context.driver.session()
      try {
        const result = await session.writeTransaction(async (transaction) => {
          const joinGroupCypher = `
            MATCH (user:User {id: $userId}), (group:Group {id: $groupId})
            OPTIONAL MATCH (user)-[before:MEMBER_OF]->(group)
            WITH user, group, before.role AS previousRole
            MERGE (user)-[membership:MEMBER_OF]->(group)
            ON CREATE SET
              membership.createdAt = toString(datetime()),
              membership.updatedAt = toString(datetime()),
              membership.role = $role
            // An applicant walking through a door that is now open to everybody: the group
            // grants group.join to non-members, so it grants it to them as well (the floor in
            // groupRole/mandatoryRights.ts), and without this the MERGE would find their edge
            // and leave them waiting for an approval nobody needs.
            //
            // Narrow on purpose: ONLY pending becomes a member. Setting the role on every
            // match would demote an admin the moment somebody adds them to their own group.
            //
            // updatedAt first and unconditionally, because two CASE expressions in one SET would
            // have the second read the role the first just wrote.
            ON MATCH SET
              membership.updatedAt = toString(datetime()),
              membership.role = CASE
                WHEN membership.role = $pendingRole AND $role <> $pendingRole THEN $role
                ELSE membership.role
              END
            RETURN user {.*}, membership {.*}, previousRole
          `
          const transactionResponse = await transaction.run(joinGroupCypher, {
            groupId,
            userId,
            role,
            pendingRole: PENDING_ROLE,
          })
          const records = transactionResponse.records.map((record) => {
            return {
              user: record.get('user'),
              membership: record.get('membership'),
              previousRole: record.get('previousRole') as string | null,
            }
          })
          // Into the group's chat room if the role they landed in may read it.
          if (records[0]?.membership) {
            await syncGroupChatRoom(transaction, groupId, userId)
          }
          return records
        })
        if (!result[0]) {
          throw new UserInputError('Could not find User or Group')
        }
        const { previousRole, ...joined } = result[0]
        // A role that changed — somebody new, or an applicant let in — changes what they may do
        // here: whatever they have open of the group asks anew (as after ChangeGroupMemberRole).
        // Told after the commit, so what is asked for is the new role.
        if (previousRole !== (joined.membership as { role?: string }).role) {
          void context.pubsub.publish(GROUP_PERMISSIONS_CHANGED, {
            groupPermissionsChanged: { groupId },
          })
          announceMembersChanged(context, groupId)
        }
        return joined
      } finally {
        await session.close()
      }
    },
    LeaveGroup: async (_parent, params, context: Context, _resolveInfo) => {
      const { groupId, userId } = params
      const session = context.driver.session()
      try {
        const removed = await removeUserFromGroupWriteTxResultPromise(session, groupId, userId)
        announceMembershipEnded(context, groupId)
        return removed
      } finally {
        await session.close()
      }
    },
    ChangeGroupMemberRole: async (_parent, params, context: Context, _resolveInfo) => {
      const { groupId, userId, roleInGroup } = params
      const session = context.driver.session()
      try {
        const changed = await session.writeTransaction(async (transaction) => {
          // Setting `membership.role` is the whole operation now. It used to be followed by a
          // FOREACH that deleted or created one CANNOT_SEE edge per post in the group — and
          // the two branches disagreed: the demoting one had no author exception, so losing
          // membership through a role change hid your own posts while LeaveGroup did not.
          // Reading the rule from the membership removes the branch and the disagreement.
          const joinGroupCypher = `
            MATCH (member:User {id: $userId})
            MATCH (group:Group {id: $groupId})
            MERGE (member)-[membership:MEMBER_OF]->(group)
            ON CREATE SET
              membership.createdAt = toString(datetime()),
              membership.updatedAt = toString(datetime()),
              membership.role = $roleInGroup
            ON MATCH SET
              membership.updatedAt = toString(datetime()),
              membership.role = $roleInGroup
            RETURN member {.*} as user, membership {.*}
          `

          const transactionResponse = await transaction.run(joinGroupCypher, {
            groupId,
            userId,
            roleInGroup,
          })
          const [member] = transactionResponse.records.map((record) => {
            return { user: record.get('user'), membership: record.get('membership') }
          })
          // The chat room follows the new role's right to read it.
          await syncGroupChatRoom(transaction, groupId, userId)
          return member
        })
        // The member's rights changed with the role: whatever they have open of the group — its
        // page, its chat, a call in it — asks for them anew. Told after the commit, so what is
        // asked for is the new role.
        void context.pubsub.publish(GROUP_PERMISSIONS_CHANGED, {
          groupPermissionsChanged: { groupId },
        })
        announceMembersChanged(context, groupId)
        return changed
      } finally {
        await session.close()
      }
    },
    RemoveUserFromGroup: async (_parent, params, context: Context, _resolveInfo) => {
      const { groupId, userId } = params
      const session = context.driver.session()
      try {
        const removed = await removeUserFromGroupWriteTxResultPromise(session, groupId, userId)
        announceMembershipEnded(context, groupId)
        return removed
      } finally {
        await session.close()
      }
    },
    muteGroup: async (_parent, params, context: Context, _resolveInfo) => {
      if (!context.user) {
        throw new Error('Missing authenticated user.')
      }
      const { groupId } = params
      const userId = context.user.id
      const session = context.driver.session()
      try {
        return await session.writeTransaction(async (transaction) => {
          const transactionResponse = await transaction.run(
            `
              MATCH (group:Group { id: $groupId })
              MATCH (user:User { id: $userId })
              MERGE (user)-[m:MUTED]->(group)
              SET m.createdAt = toString(datetime())
              RETURN group { .* }
            `,
            {
              groupId,
              userId,
            },
          )
          const [group] = transactionResponse.records.map((record) => record.get('group'))
          return group
        })
      } finally {
        await session.close()
      }
    },
    setGroupMembershipVisibility: async (_parent, params, context: Context, _resolveInfo) => {
      if (!context.user) {
        throw new Error('Missing authenticated user.')
      }
      const { groupId, showOnProfile } = params
      const userId = context.user.id
      const session = context.driver.session()
      try {
        return await session.writeTransaction(async (transaction) => {
          const result = await transaction.run(
            `
              MATCH (user:User {id: $userId})-[membership:MEMBER_OF]->(group:Group {id: $groupId})
              WHERE ${isActiveMembership('membership')}
              SET membership.showOnProfile = $showOnProfile
              SET membership.updatedAt = toString(datetime())
              RETURN membership {.*}
            `,
            { userId, groupId, showOnProfile },
          )
          const [membership] = result.records.map((r) => r.get('membership'))
          if (!membership) {
            throw new AppError(Errors.GROUP_MEMBERSHIP_USER_NOT_A_MEMBER)
          }
          void context.pubsub.publish(GROUP_MEMBERSHIP_VISIBILITY_CHANGED, {
            groupMembershipVisibilityChanged: { userId },
          })
          return membership
        })
      } finally {
        await session.close()
      }
    },
    unmuteGroup: async (_parent, params, context: Context, _resolveInfo) => {
      if (!context.user) {
        throw new Error('Missing authenticated user.')
      }
      const { groupId } = params
      const userId = context.user.id
      const session = context.driver.session()
      try {
        return await session.writeTransaction(async (transaction) => {
          const transactionResponse = await transaction.run(
            `
              MATCH (group:Group { id: $groupId })
              MATCH (user:User { id: $userId })
              OPTIONAL MATCH (user)-[m:MUTED]->(group)
              DELETE m
              RETURN group { .* }
            `,
            {
              groupId,
              userId,
            },
          )
          const [group] = transactionResponse.records.map((record) => record.get('group'))
          return group
        })
      } finally {
        await session.close()
      }
    },
  },
  User: {
    groups: async (parent, args, context: Context, _resolveInfo) => {
      // Server-side enforcement of the groups gate: with the feature off, a profile exposes
      // no groups at all (data minimisation), rather than relying on the webapp to hide the
      // list. Mirrors the socialMedia field gate.
      if (!context.policy.getEffective('groupsEnabled')) {
        return []
      }
      const profileUserId = parent.id
      const viewerId = context.user?.id
      const isOwnProfile = profileUserId === viewerId
      const first = args.first ?? 10
      const offset = args.offset ?? 0
      const nameFilter = args.nameFilter ?? ''
      const session = context.driver.session()
      try {
        return await session.readTransaction(async (txc) => {
          let cypher: string
          if (isOwnProfile) {
            cypher = `
              MATCH (profileUser:User {id: $profileUserId})-[membership:MEMBER_OF]->(group:Group)
              WHERE ${isActiveMembership('membership')}
                AND ($nameFilter = '' OR toLower(group.name) CONTAINS toLower($nameFilter))
              RETURN group {.*, myRole: membership.role, showOnProfile: coalesce(membership.showOnProfile, true)}
              ORDER BY ${visibilityOf('group')} ASC, group.createdAt DESC
              SKIP toInteger($offset) LIMIT toInteger($first)
            `
          } else {
            cypher = `
              MATCH (profileUser:User {id: $profileUserId})-[membership:MEMBER_OF]->(group:Group)
              WHERE ${isActiveMembership('membership')}
                AND coalesce(membership.showOnProfile, true) = true
                AND ($nameFilter = '' OR toLower(group.name) CONTAINS toLower($nameFilter))
              OPTIONAL MATCH (viewer:User {id: $viewerId})-[viewerMembership:MEMBER_OF]->(group)
              WITH profileUser, membership, group, viewerMembership
              WHERE (
                (${visibilityOf('group')} = 'public' AND coalesce(profileUser.showPublicGroupsOnProfile, true) = true)
                OR (${visibilityOf('group')} = 'closed' AND coalesce(profileUser.showClosedGroupsOnProfile, true) = true)
                OR (
                  ${visibilityOf('group')} = 'hidden'
                  AND coalesce(profileUser.showHiddenGroupsOnProfile, true) = true
                  AND viewerMembership IS NOT NULL
                  AND ${isActiveMembership('viewerMembership')}
                )
              )
              RETURN group {.*, myRole: viewerMembership.role, showOnProfile: coalesce(membership.showOnProfile, true)}
              ORDER BY
                CASE WHEN viewerMembership IS NOT NULL AND ${isActiveMembership('viewerMembership')} THEN 0 ELSE 1 END ASC,
                group.createdAt DESC
              SKIP toInteger($offset) LIMIT toInteger($first)
            `
          }
          const result = await txc.run(cypher, {
            profileUserId,
            viewerId,
            first,
            offset,
            nameFilter,
          })
          return result.records.map((r) => r.get('group'))
        })
      } finally {
        await session.close()
      }
    },
  },
  Group: {
    myRole: async (parent, _args, context: Context, _resolveInfo) => {
      if (!parent.id) {
        throw new AppError(Errors.GROUP_FIELD_GROUP_ID_MISSING)
      }
      return (
        await context.database.query({
          query: `
        MATCH (:User {id: $user.id})-[membership:MEMBER_OF]->(group:Group {id: $parent.id})
        RETURN membership.role as role
        `,
          variables: {
            user: context.user,
            parent,
          },
        })
      ).records.map((r) => r.get('role'))[0]
    },
    inviteCodes: async (parent, _args, context: Context, _resolveInfo) => {
      if (!parent.id) {
        throw new AppError(Errors.GROUP_FIELD_GROUP_ID_MISSING)
      }
      return (
        await context.database.query({
          query: `
          MATCH (user:User {id: $user.id})-[:GENERATED]->(inviteCodes:InviteCode)-[:INVITES_TO]->(g:Group {id: $parent.id})
          RETURN inviteCodes {.*}
          ORDER BY inviteCodes.createdAt ASC
          `,
          variables: {
            user: context.user,
            parent,
          },
        })
      ).records.map((r) => r.get('inviteCodes'))
    },
    postsCount: async (parent, _args, context: Context, _resolveInfo) => {
      if (!parent.id) {
        throw new AppError(Errors.GROUP_FIELD_GROUP_ID_MISSING)
      }
      // Counting the posts is reading the content (concept E7), the same way counting members
      // is reading the member list. Null rather than an error, so a teaser renders.
      if (!(await mayReadGroupContent(parent, context))) {
        return null
      }
      const result = await context.database.query({
        query: `
          MATCH (post:Post)-[:IN]->(:Group {id: $group.id})
          WHERE NOT post.deleted AND NOT post.disabled
          RETURN toString(count(post)) as count`,
        variables: { group: parent },
      })
      return result.records[0].get('count')
    },
    currentlyPinnedPostsCount: async (parent, _args, context: Context, _resolveInfo) => {
      if (!parent.id) {
        throw new AppError(Errors.GROUP_FIELD_GROUP_ID_MISSING)
      }
      const result = await context.database.query({
        query: `
          MATCH (:User)-[pinned:GROUP_PINNED]->(pinnedPosts:Post)-[:IN]->(:Group {id: $group.id})
          RETURN toString(count(pinnedPosts)) as count`,
        variables: { group: parent },
      })
      return result.records[0].get('count')
    },
    ...groupCypherFields,
    // The three generated fields that are part of the group's PROFILE and its CONTENT rather
    // than of its identity. Each delegates to the generated resolver when the viewer may read,
    // and otherwise answers empty — never refuses, for the reason given at mayReadGroup.
    categories: async (parent, args, context: Context, info) =>
      (await mayReadGroup(parent, context))
        ? groupCypherFields.categories(parent, args, context, info)
        : [],
    location: async (parent, args, context: Context, info) =>
      (await mayReadGroup(parent, context))
        ? groupCypherFields.location(parent, args, context, info)
        : null,
    posts: async (parent, args, context: Context, info) =>
      (await mayReadGroupContent(parent, context))
        ? groupCypherFields.posts(parent, args, context, info)
        : [],
    description: async (parent, _args, context: Context) =>
      (await mayReadGroup(parent, context)) ? parent.description : '',
    locationName: async (parent, _args, context: Context) =>
      (await mayReadGroup(parent, context)) ? parent.locationName : null,
    ownerCount: async (parent, _args, context: Context, _resolveInfo) => {
      // Carried along by the admin list query; counted on demand elsewhere. Behind the same
      // right as the member list: it is a fact about the members.
      if (typeof parent.ownerCount === 'number') {
        return parent.ownerCount
      }
      const authorization = await context.groupAuthorization?.forGroup(parent.id as string)
      if (context.groupAuthorization && !authorization?.has('group.members.read')) {
        return null
      }
      const result = await context.database.query({
        query: `MATCH (:User)-[m:MEMBER_OF]->(:Group {id: $id})
                WHERE m.role = 'owner'
                RETURN toString(count(m)) AS count`,
        variables: { id: parent.id },
      })
      return Number.parseInt((result.records[0]?.get('count') as string) ?? '0', 10)
    },
    membersCount: async (parent, _args, context: Context, _resolveInfo) => {
      // Counting members is part of seeing them (concept E7). Null rather than an error: a
      // viewer who may not count is a normal case on a group teaser, not a fault.
      //
      // The optional call is for the unit tests that hand in a partial context: a real request
      // always carries the scope (getContext builds it), and without one this field behaves as
      // it did before the right existed rather than crashing.
      const authorization = await context.groupAuthorization?.forGroup(parent.id)
      if (context.groupAuthorization && !authorization?.has('group.members.read')) {
        return null
      }
      if (typeof parent.membersCount !== 'undefined') {
        return parent.membersCount
      }
      const session = context.driver.session()
      try {
        return await session.readTransaction(async (txc) => {
          const cypher = `
            MATCH (:Group {id: $id})<-[membership:MEMBER_OF]-(:User)
            WHERE ${isActiveMembership('membership')}
            RETURN COUNT(membership) as count
          `
          const result = await txc.run(cypher, { id: parent.id })
          const [response] = result.records.map((r) => r.get('count').toNumber())
          return response
        })
      } finally {
        await session.close()
      }
    },
    // The visibility, from the columns the group carries — never from a column of its own, so
    // the API and the rights cannot drift (groupRole/privacyLevel.ts, `visibilityOf` in Cypher).
    visibility: (parent) => visibilityOfGroup(parent),
    name: async (parent, _args, context: Context, _resolveInfo) => {
      // An unlisted group keeps its name from a logged-out visitor: an id that leaks somewhere
      // must not leak a name with it. The one exception is an invite code — holding it IS the
      // entitlement, and the registration screen has to be able to say what one is invited to
      // (the marker is set by InviteCode.invitedTo, never by a request).
      if (!context.user && !parent.invitedThroughCode) {
        return visibilityOfGroup(parent) === 'hidden' ? '' : parent.name
      }
      return parent.name
    },
    about: async (parent, _args, context: Context, _resolveInfo) => {
      if (!context.user && !parent.invitedThroughCode) {
        return visibilityOfGroup(parent) === 'hidden' ? '' : parent.about
      }
      // An invited visitor sees the summary for the same reason they see the name; beyond that
      // the profile follows `group.read` like for everybody else.
      if (!context.user) {
        return parent.about
      }
      // Part of the profile, so it follows `group.read`. For everybody who may read the group
      // — which includes every stranger to a public or closed one — this is just `parent.about`
      // as before.
      return (await mayReadGroup(parent, context)) ? parent.about : ''
    },
    showMembers: async (parent, _args, context: Context) => {
      // "Non-members may see the member list" IS the non-member role holding group.members.read;
      // the setting was only ever a second way of saying it. Read from the role so the two can
      // never disagree, with the old property as the fallback for a group whose roles are not
      // seeded yet (a database mid-migration), which the boot repair then fixes.
      // Same tolerance as membersCount above for a partial context in a unit test.
      const roles = context.database
        ? await readGroupRoles(context.database, parent.id as string)
        : []
      const none = roles.find((role) => role.name === NONE_ROLE)
      if (none) {
        return none.permissions.includes('group.members.read')
      }
      return (parent.showMembers as boolean) ?? false
    },
  },
  Subscription: {
    groupMembershipVisibilityChanged: {
      subscribe: withFilter(
        (_parent, _args, context: Context) =>
          context.pubsub.asyncIterator(GROUP_MEMBERSHIP_VISIBILITY_CHANGED),
        (
          payload: { groupMembershipVisibilityChanged: { userId: string } },
          args: { userId: string },
          context: Context,
        ) => {
          if (!context.user) {
            return false
          }
          // Subscriptions bypass the permissionsMiddleware shield (it gates only
          // Query/Mutation), so the groups feature gate must be re-applied here — otherwise
          // group events keep flowing while groupsEnabled is off.
          if (!context.policy.getEffective('groupsEnabled')) {
            return false
          }
          return payload.groupMembershipVisibilityChanged.userId === args.userId
        },
      ),
    },
    groupShowMembersChanged: {
      subscribe: withFilter(
        (_parent, _args, context: Context) =>
          context.pubsub.asyncIterator(GROUP_SHOW_MEMBERS_CHANGED),
        (
          payload: { groupShowMembersChanged: { groupId: string } },
          args: { groupId: string },
          context: Context,
        ) => {
          if (!context.user) {
            return false
          }
          // See groupMembershipVisibilityChanged: the shield does not cover Subscriptions,
          // so re-gate on groupsEnabled here so no group events leak while the feature is off.
          if (!context.policy.getEffective('groupsEnabled')) {
            return false
          }
          return payload.groupShowMembersChanged.groupId === args.groupId
        },
      ),
    },
    groupMembersChanged: {
      subscribe: withFilter(
        (_parent, _args, context: Context) => context.pubsub.asyncIterator(GROUP_MEMBERS_CHANGED),
        async (
          payload: { groupMembersChanged: { groupId: string } },
          args: { groupId: string },
          context: Context,
        ) => {
          if (payload.groupMembersChanged.groupId !== args.groupId) {
            return false
          }
          // See groupShowMembersChanged: the shield does not cover Subscriptions.
          if (!context.user || !context.policy.getEffective('groupsEnabled')) {
            return false
          }
          // Who may hear that the list changed is who may read it: the same two rights the
          // GroupMembers query asks for.
          const authorization = await context.groupAuthorization.forGroup(args.groupId)
          return !!authorization?.has('group.read') && authorization.has('group.members.read')
        },
      ),
    },
    groupUpdated: {
      subscribe: withFilter(
        (_parent, _args, context: Context) => context.pubsub.asyncIterator(GROUP_UPDATED),
        async (
          payload: { groupUpdated: { groupId: string } },
          args: { groupId: string },
          context: Context,
        ) => {
          if (payload.groupUpdated.groupId !== args.groupId) {
            return false
          }
          // See groupShowMembersChanged: the shield does not cover Subscriptions.
          if (!context.user || !context.policy.getEffective('groupsEnabled')) {
            return false
          }
          // Who may hear that the group changed is who may see it.
          const authorization = await context.groupAuthorization.forGroup(args.groupId)
          return !!authorization?.has('group.read')
        },
      ),
    },
  },
}

/** The member list of the group changed: whoever has it open reads it again. */
const announceMembersChanged = (context: Context, groupId: string): void => {
  void context.pubsub.publish(GROUP_MEMBERS_CHANGED, { groupMembersChanged: { groupId } })
}

// Somebody left or was removed: the list changed, and so did what they may do in the group —
// whatever they still have open of it asks for their rights anew, as after a role change.
const announceMembershipEnded = (context: Context, groupId: string): void => {
  void context.pubsub.publish(GROUP_PERMISSIONS_CHANGED, { groupPermissionsChanged: { groupId } })
  announceMembersChanged(context, groupId)
}

export const removeUserFromGroupChatRoom = async (transaction, groupId, userId) => {
  await transaction.run(
    `
    OPTIONAL MATCH (user:User {id: $userId})-[chatsIn:CHATS_IN]->(room:Room)-[:ROOM_FOR]->(group:Group {id: $groupId})
    DELETE chatsIn
    `,
    { groupId, userId },
  )
}

const removeUserFromGroupWriteTxResultPromise = async (session, groupId, userId) => {
  return session.writeTransaction(async (transaction) => {
    // Deleting the membership is the whole operation. The FOREACH that used to follow wrote
    // one CANNOT_SEE edge per post in the group, skipping the ones this user wrote — that
    // `NOT author.id = $userId` was the only place the author exception existed. It is part of
    // the visibility rule itself now, so it applies to every way of losing membership instead
    // of just this one.
    const removeUserFromGroupCypher = `
      MATCH (user:User {id: $userId})-[membership:MEMBER_OF]->(group:Group {id: $groupId})
      DELETE membership
      RETURN user {.*}, NULL as membership
    `

    const transactionResponse = await transaction.run(removeUserFromGroupCypher, {
      groupId,
      userId,
    })
    const [result] = transactionResponse.records.map((record) => {
      return { user: record.get('user'), membership: record.get('membership') }
    })
    if (!result) {
      throw new AppError(Errors.GROUP_MEMBERSHIP_USER_NOT_A_MEMBER)
    }
    // Remove user from group chat room
    await removeUserFromGroupChatRoom(transaction, groupId, userId)
    // ... and from the conference chats of the group's video calls they took part in
    await removeUserFromGroupCallRooms(transaction, groupId, userId)
    return result
  })
}
