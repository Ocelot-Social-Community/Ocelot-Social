/* eslint-disable @typescript-eslint/no-unsafe-argument */
/* eslint-disable @typescript-eslint/restrict-template-expressions */
/* eslint-disable @typescript-eslint/no-unsafe-return */
/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/prefer-nullish-coalescing */
import { v4 as uuid } from 'uuid'

import { Errors } from '@graphql/errorRegistry'
import { AppError, UserInputError } from '@graphql/errors'
import { branding } from '@src/branding'

import { runBatch } from './helpers/batch'
import { categoriesExist, unknownCategoryIds } from './helpers/categoriesExist'
import cypherFields, { unwrap } from './helpers/cypherField'
import { validateEventParams } from './helpers/events'
import { filterForMutedUsers } from './helpers/filterForMutedUsers'
import { filterInvisiblePosts } from './helpers/filterInvisiblePosts'
import { filterPostsOfMyGroups } from './helpers/filterPostsOfMyGroups'
import {
  nonMemberReadsContent,
  optionalWithholdingGroupMatch,
  postReadableBy,
  readsWithholdingGroupContent,
} from './helpers/groupAccessCypher'
import { orderClause } from './helpers/ordering'
import { pagingClause } from './helpers/paging'
import { postFilterToCypher, postOrderClause } from './helpers/postFilter'
import Resolver from './helpers/Resolver'
import { shoutsVisibleTo } from './helpers/shoutVisibility'
import { viewerScope } from './helpers/viewerGroups'
import { images } from './images/images'
import { attachEventLocation, resolveEventLocation } from './users/location'

import type { Context } from '@src/context'

// Shared projection that builds the same NOTIFIED shape the top-level `notifications`
// query returns. Used by the Post.unreadNotificationByCurrentUser and
// Post.unreadCommentNotificationsByCurrentUser field resolvers. Consumers must bind
// `resource`, `notification` and `user` before embedding this suffix.
const NOTIFICATION_PROJECTION_SUFFIX = `
  OPTIONAL MATCH (relatedUser:User { id: notification.relatedUserId })
  OPTIONAL MATCH (resource)<-[membership:MEMBER_OF]-(user)
  WITH user, notification, resource, membership, relatedUser,
    [(resource)<-[:WROTE]-(author:User) | author {.*}] AS authors,
    [(resource)-[:COMMENTS]->(post:Post)<-[:WROTE]-(author:User)
      | post {.*, author: properties(author),
              postType: [l IN labels(post) WHERE NOT l = 'Post']}
    ] AS posts
  WITH user, notification, relatedUser,
    resource {.*,
      __typename: [l IN labels(resource) WHERE l IN ['Post', 'Comment', 'Group']][0],
      author: authors[0],
      post: posts[0],
      myRole: membership.role
    } AS finalResource
  RETURN notification {.*,
    from: finalResource,
    to: properties(user),
    relatedUser: properties(relatedUser)
  } AS notification
  ORDER BY notification.createdAt DESC
`

const NOTIFIED_FOR_RESOURCE_CYPHER = `
  MATCH (resource)-[notification:NOTIFIED {read: FALSE}]->(user:User {id: $userId})
  WHERE resource.id IN $resourceIds
    AND NOT coalesce(resource.deleted, false)
    AND NOT coalesce(resource.disabled, false)
  ${NOTIFICATION_PROJECTION_SUFFIX}
`

// Both wrappers used to branch on `isEmpty(params.filter)` and build `{ OR: [pinned, {}] }` for
// the empty case. That branch was redundant twice over: spreading an empty (or absent) filter
// produces exactly `{}` anyway, so the two arms were the same value — and by the time either runs,
// filterInvisiblePosts has already put `invisibleTo` into the filter, so it is never empty.

/**
 * Filter operators that must stay OUTSIDE the pinned-post OR.
 *
 * A pinned post is exempt from the filters that express PREFERENCE — muting, event dates — and
 * that is the point of pinning. It is not exempt from the ones that express PERMISSION, and
 * putting the whole filter into one branch of `pinned OR (…)` made it exactly that: the clause
 * `post.pinned = true` satisfied the query on its own.
 *
 * That was reachable. `pinPost` refuses a post in a non-public group, but nothing un-pins one
 * when its group turns non-public LATER — pin a post while the group is public, switch the
 * group to hidden, and the post stayed readable to non-members and to logged-out visitors.
 *
 * Hoisting these two out makes the shape `permission AND (pinned OR preference)` instead of
 * `pinned OR (permission AND preference)`.
 */
const splitPermissionFilters = (filter: Record<string, unknown> | undefined) => {
  // Destructured by name rather than looped over a list of keys: there are two of them, and
  // static keys mean no computed property access to reason about. Carrying them through as
  // `undefined` when absent is safe — postFilterToCypher skips undefined filter values.
  //
  // `{ ...filter }` rather than `filter ?? {}`: spreading undefined yields `{}` too, but
  // without a branch. Both callers always pass an object — filterInvisiblePosts has written
  // `invisibleTo` by then, and maintainGroupPinnedPosts returns early unless `filter.group`
  // exists — so `??` was an unreachable arm that coverage correctly refused to accept, while
  // destructuring `undefined` directly would throw if that ever changed.
  const { invisibleTo, inGroupsOf, ...rest } = { ...filter }
  return { permissions: { invisibleTo, inGroupsOf }, rest }
}

const maintainPinnedPosts = (params) => {
  const { permissions, rest } = splitPermissionFilters(params.filter)
  params.filter = { ...permissions, OR: [{ pinned: true }, rest] }
  return params
}

const maintainGroupPinnedPosts = (params) => {
  // only show GroupPinnedPosts when Groups is selected
  if (!params.filter?.group) {
    return params
  }
  const { permissions, rest } = splitPermissionFilters(params.filter)
  const pinnedPostFilter = { groupPinned: true, group: rest.group }
  params.filter = { ...permissions, OR: [pinnedPostFilter, rest] }
  return params
}

const filterEventDates = (params) => {
  if (params.filter?.eventStart_gte) {
    const { eventStart_gte: date, ...restFilter } = params.filter
    // An event stays "current" through the rest of the calendar day it ends
    // on, not just up to its exact eventEnd instant — so this compares
    // eventEnd against the *start* of the cutoff's day, not the cutoff
    // itself. Posts saved before eventEnd defaulting existed (see
    // ContributionForm's fallback) may still have no eventEnd at all; those
    // get the same day-level grace period, based on eventStart instead.
    // UTC, not server-local time — the backend has no reliable notion of the
    // requesting user's timezone, and using setHours() would make the day
    // boundary silently depend on whatever timezone the server process
    // happens to run in.
    const startOfStartDate = new Date(date)
    if (Number.isNaN(startOfStartDate.getTime())) {
      throw new UserInputError('eventStart_gte is invalid')
    }
    startOfStartDate.setUTCHours(0, 0, 0, 0)
    // AND, not a spread — restFilter may itself carry a top-level OR/AND (or
    // any other key) from the client; spreading it alongside this OR would
    // silently overwrite a same-named client key (most notably OR) instead
    // of combining with it.
    params.filter = {
      AND: [
        restFilter,
        {
          OR: [
            { eventStart_gte: date },
            { eventEnd_gte: startOfStartDate.toISOString() },
            { eventEnd: null, eventStart_gte: startOfStartDate.toISOString() },
          ],
        },
      ],
    }
  }
  return params
}

/**
 * The groups whose comments the viewer reads, for `optionalWithholdingGroupMatch`.
 *
 * A post can be visible while what was written under it is not: its author keeps the post after
 * leaving the group, but the members' comments stay the group's (#10629). Every elevation counts
 * here: the post was already let through by the visibility rule, which decides what a request
 * may name.
 */
const commentScope = async (
  context: Context,
): Promise<{ contentGroupIds: string[]; elevatedGroupIds: string[] }> => {
  const { contentGroupIds, elevatedGroupIds } = await viewerScope(context)
  return { contentGroupIds, elevatedGroupIds }
}

/**
 * Binds `readsGroup` once per post: whether the viewer reads the group the post sits in (or the
 * post sits in none). The comments below it are then filtered on that value, not on a group
 * lookup of their own — which named only the post, and ran once per comment of every post in a
 * feed.
 */
const bindReadsGroup = (post: string, ...carried: string[]): string => `
  ${optionalWithholdingGroupMatch(post, 'contentGroupIds', 'elevatedGroupIds')}
  WITH ${[...carried, post].join(', ')}, ${readsWithholdingGroupContent} AS readsGroup`

/**
 * A comment under a visible post that the viewer may read: they read the group — the case of
 * nearly every post anyone sees, which leaves the author lookup unasked — or they wrote it: what
 * one writes stays one's own, as the post does.
 */
const commentReadable = (comment: string): string => `(
  readsGroup
  OR EXISTS { MATCH (${comment})<-[:WROTE]-(:User { id: $cypherParams.currentUserId }) }
)`

// Only for comments the reader may read (commentReadable, above). A notification carries its
// comment, so one written while the reader was in the group must not outlive their access to it:
// a post stays visible to its author after they leave, its members' comments do not.
const NOTIFIED_COMMENTS_FOR_POST_CYPHER = `
  MATCH (post:Post {id: $postId})
  ${bindReadsGroup('post')}
  MATCH (post)<-[:COMMENTS]-(resource:Comment)-[notification:NOTIFIED {read: FALSE}]->(user:User {id: $userId})
  WHERE NOT coalesce(resource.deleted, false)
    AND NOT coalesce(resource.disabled, false)
    AND ${commentReadable('resource')}
  ${NOTIFICATION_PROJECTION_SUFFIX}
`

// ORDER BY from `_CommentOrdering`. Oldest first by default — how a thread reads, and what
// the webapp asks for.
const commentOrderClause = (orderBy: unknown): string =>
  orderClause(orderBy, {
    enumName: '_CommentOrdering',
    alias: 'comment',
    fallback: 'comment.createdAt ASC',
  })

// Shared execution for Post and profilePagePosts (stage C2). Both build the same filter
// tree through the wrappers above and then differ only in which pinned-post rule they
// applied, so the query itself is identical.
//
// The wrappers keep producing filter OBJECTS rather than Cypher: filterInvisiblePosts and
// filterForMutedUsers are the access control, they are covered by their own specs, and
// rewriting them at the same time as the query would have made a regression impossible to
// localise. postFilterToCypher translates the tree they build.
const queryPosts = async (params, context: Context) => {
  const { where, params: whereParams } = postFilterToCypher(params)
  // Not a filter. Post.createdAt is required by the entity schema, so this excludes nothing —
  // it exists so the planner will consider the `post_created_at` index, which Neo4j 4.4 does
  // only when a predicate names the property. That index is what supplies the ORDER BY: with
  // it the scan yields rows already in createdAt order, the Sort collapses to a PartialTop
  // over the id tiebreaker alone, and the scan stops at the LIMIT. Measured over 20.000 posts:
  // 220.376 db hits without, 724 with.
  //
  // Harmless on the other paths through here. A lookup filtering on `post.id` still gets the
  // unique index seek (19 db hits either way), and an ordering the index cannot serve just
  // sorts as before.
  //
  // `where` is never actually empty on either path into this helper: filterInvisiblePosts
  // always writes `invisibleTo` into the filter, even for an anonymous viewer.
  /* v8 ignore next -- unreachable: filterInvisiblePosts guarantees at least one condition */
  const filterClause = where ? ` AND (${where})` : ''
  const whereClause = `WHERE post.createdAt IS NOT NULL${filterClause}`
  const paging = pagingClause(params)
  const session = context.driver.session()
  try {
    return await session.readTransaction(async (transaction) => {
      const result = await transaction.run(
        // Project AFTER paging, not before. `RETURN post {.*} AS post ORDER BY post.createdAt`
        // reads as one clause but is two: RETURN rewrites `post` into a map, so the ORDER BY
        // that follows sorts MAPS, and Cypher has to build the full property map of every
        // matching post before it can sort — 238.000 db hits over 14.000 posts to keep 25.
        // Sorting the node references first and projecting the survivors costs 375.
        `
          MATCH (post:Post)
          ${whereClause}
          WITH post
          ORDER BY ${postOrderClause(params.orderBy)}
          ${paging.clause}
          RETURN post { .* } AS post
        `,
        { ...whereParams, ...paging.params },
      )
      return result.records.map((record) => unwrap(record.get('post')))
    })
  } finally {
    await session.close()
  }
}

// An event's place as it is already saved: the same name at the same exact pin that its linked
// Location was checked for — read off the link (attachEventLocation), not off the post, whose
// fields a save that failed after the lookup could have changed without the link. Resolving it again would only ask Mapbox what it answered before — and fail the whole
// save while Mapbox cannot be reached, although the place did not change (#11468).
const eventPlaceUnchanged = async (
  context: Context,
  postId: string,
  {
    locationName,
    coordinates,
  }: { locationName: string | null | undefined; coordinates: { lat: number; lng: number } | null },
) => {
  if (!locationName || !coordinates) {
    return false
  }
  const session = context.driver.session()
  try {
    const { records } = await session.readTransaction((transaction) =>
      transaction.run(
        `
          MATCH (:Post {id: $postId})-[link:IS_IN]->(:Location)
          RETURN link.checkedName AS name, link.checkedLat AS lat, link.checkedLng AS lng
          LIMIT 1
        `,
        { postId },
      ),
    )
    const [saved] = records
    return (
      !!saved &&
      saved.get('name') === locationName &&
      saved.get('lat') === coordinates.lat &&
      saved.get('lng') === coordinates.lng
    )
  } finally {
    await session.close()
  }
}

export default {
  Query: {
    Post: async (_object, params, context: Context, _resolveInfo) => {
      const skipPinnedFilter = !!params.filter?.skipPinnedFilter
      if (params.filter) {
        delete params.filter.skipPinnedFilter
      }
      // One membership lookup feeds both group filters; see viewerGroups.ts.
      const viewer = await viewerScope(context)
      params = filterPostsOfMyGroups(params, viewer)
      params = filterInvisiblePosts(params, viewer)
      params = filterForMutedUsers(params, context)
      params = filterEventDates(params)
      if (!skipPinnedFilter) {
        params = await maintainPinnedPosts(params)
      }
      return queryPosts(params, context)
    },
    profilePagePosts: async (_object, params, context: Context, _resolveInfo) => {
      const viewer = await viewerScope(context)
      params = filterPostsOfMyGroups(params, viewer)
      params = filterInvisiblePosts(params, viewer)
      params = filterForMutedUsers(params, context)
      params = await maintainGroupPinnedPosts(params)
      return queryPosts(params, context)
    },
    PostsEmotionsCountByEmotion: async (_object, params, context, _resolveInfo) => {
      const { postId, data } = params
      const session = context.driver.session()
      const readTxResultPromise = session.readTransaction(async (transaction) => {
        const emotionsCountTransactionResponse = await transaction.run(
          `
            MATCH (post:Post {id: $postId})<-[emoted:EMOTED {emotion: $data.emotion}]-()
            RETURN COUNT(DISTINCT emoted) as emotionsCount
          `,
          { postId, data },
        )
        return emotionsCountTransactionResponse.records.map(
          (record) => record.get('emotionsCount').low,
        )
      })
      try {
        const [emotionsCount] = await readTxResultPromise
        return emotionsCount
      } finally {
        await session.close()
      }
    },
    PostsEmotionsByCurrentUser: async (_object, params, context: Context, _resolveInfo) => {
      const { postId } = params
      const session = context.driver.session()
      const readTxResultPromise = session.readTransaction(async (transaction) => {
        if (!context.user) {
          throw new Error('Missing authenticated user.')
        }
        const emotionsTransactionResponse = await transaction.run(
          `
            MATCH (user:User {id: $userId})-[emoted:EMOTED]->(post:Post {id: $postId})
            RETURN collect(emoted.emotion) as emotion
          `,
          { userId: context.user.id, postId },
        )
        return emotionsTransactionResponse.records.map((record) => record.get('emotion'))
      })
      try {
        const [emotions] = await readTxResultPromise
        return emotions
      } finally {
        await session.close()
      }
    },
    PostsPinnedCounts: async (_object, params, context: Context, _resolveInfo) => {
      // Only the live network-wide pinned count lives here; the limit
      // (maxPinnedPosts) is a network-policy key read via the `policy` query.
      const [postsPinnedCount] = (
        await context.database.query({
          query: 'MATCH (p:Post { pinned: true }) RETURN COUNT (p) AS count',
        })
      ).records.map((r) => Number(r.get('count').toString()))
      return {
        currentlyPinnedPosts: postsPinnedCount,
      }
    },
  },
  Mutation: {
    CreatePost: async (_parent, params, context: Context, _resolveInfo) => {
      const { user } = context
      if (!user) {
        throw new Error('Missing authenticated user.')
      }
      const { policy } = context
      const { categoryIds, groupId } = params
      const { image: imageInput } = params

      const { locationName, coordinates } = validateEventParams(params)
      // As for groups: the minimum only while there is a category to choose from.
      if (
        policy.get('categoriesActive') &&
        (!categoryIds || categoryIds.length < branding.category.min) &&
        (await categoriesExist(context))
      ) {
        throw new AppError(Errors.POST_SAVE_TOO_FEW_CATEGORIES, { min: branding.category.min })
      }
      if (
        policy.get('categoriesActive') &&
        categoryIds &&
        categoryIds.length > branding.category.max
      ) {
        throw new AppError(Errors.POST_SAVE_TOO_MANY_CATEGORIES, { max: branding.category.max })
      }
      if (
        policy.get('categoriesActive') &&
        categoryIds?.length &&
        (await unknownCategoryIds(context, categoryIds)).length
      ) {
        throw new AppError(Errors.POST_SAVE_CATEGORY_UNKNOWN)
      }

      // Looked up before anything is written: a place that cannot be checked leaves no post
      // behind, published without it, that a second try would duplicate.
      const eventLocation = await resolveEventLocation(locationName || null, coordinates, context)

      delete params.categoryIds
      delete params.image
      delete params.groupId
      params.id = params.id || uuid()
      const session = context.driver.session()
      const writeTxResultPromise = session.writeTransaction(async (transaction) => {
        // Just the :IN edge. Posting into a non-public group used to scan the ENTIRE user
        // table here and write one CANNOT_SEE edge per non-member — O(users) writes inside the
        // create transaction, and a race besides: a registration running concurrently could
        // not see this post yet, and this statement could not see that user yet, so neither
        // wrote the edge between them. Visibility is read off the group now, so the :IN edge
        // this line creates IS the restriction.
        const groupCypher = groupId
          ? `WITH post MATCH (group:Group { id: $groupId })
             MERGE (post)-[:IN]->(group)`
          : ''
        const categoriesCypher =
          policy.get('categoriesActive') && categoryIds && categoryIds.length > 0
            ? `WITH post
              UNWIND $categoryIds AS categoryId
              MATCH (category:Category {id: categoryId})
              MERGE (post)-[:CATEGORIZED]->(category)`
            : ''
        const createPostTransactionResponse = await transaction.run(
          `
            CREATE (post:Post)
            SET post += $params
            SET post.createdAt = toString(datetime())
            SET post.updatedAt = toString(datetime())
            SET post.sortDate = toString(datetime())
            SET post.clickedCount = 0
            SET post.viewedTeaserCount = 0
            SET post.createdByApiKey = $apiKeyId
            SET post:${params.postType}
            WITH post
            MATCH (author:User {id: $userId})
            MERGE (post)<-[:WROTE]-(author)
            MERGE (post)<-[obs:OBSERVES]-(author)
            SET obs.active = true
            SET obs.createdAt = toString(datetime())
            SET obs.updatedAt = toString(datetime())
            ${groupCypher}
            ${categoriesCypher}
            RETURN post {.*, postType: [l IN labels(post) WHERE NOT l = 'Post'] }
          `,
          { userId: user.id, categoryIds, groupId, params, apiKeyId: user.apiKeyId || null },
        )
        const [post] = createPostTransactionResponse.records.map((record) => record.get('post'))
        if (imageInput) {
          await images(context.config).mergeImage(post, 'HERO_IMAGE', imageInput, { transaction })
        }
        return post
      })
      try {
        const post = await writeTxResultPromise
        if (locationName) {
          await attachEventLocation(session, 'Post', post.id, eventLocation)
        }
        return post
      } catch (e) {
        if (e.code === 'Neo.ClientError.Schema.ConstraintValidationFailed') {
          throw new AppError(Errors.POST_SAVE_SLUG_ALREADY_TAKEN)
        }
        throw e
      } finally {
        await session.close()
      }
    },
    UpdatePost: async (_parent, params, context: Context, _resolveInfo) => {
      const { policy } = context
      const { categoryIds } = params
      const { image: imageInput } = params

      const validated = validateEventParams(params)
      const { coordinates } = validated
      // An unchanged place is left as it is, not resolved again (eventPlaceUnchanged).
      const locationName = (await eventPlaceUnchanged(context, params.id, validated))
        ? undefined
        : validated.locationName
      // Only when categories are sent: an update without them leaves them as they are.
      if (policy.get('categoriesActive') && categoryIds) {
        if (categoryIds.length < branding.category.min && (await categoriesExist(context))) {
          throw new AppError(Errors.POST_SAVE_TOO_FEW_CATEGORIES, { min: branding.category.min })
        }
        if (categoryIds.length > branding.category.max) {
          throw new AppError(Errors.POST_SAVE_TOO_MANY_CATEGORIES, { max: branding.category.max })
        }
        // Checked before the old categories are removed: they would go, and nothing come.
        if (categoryIds.length && (await unknownCategoryIds(context, categoryIds)).length) {
          throw new AppError(Errors.POST_SAVE_CATEGORY_UNKNOWN)
        }
      }

      // Looked up before anything is written: a place that cannot be checked leaves the post as it
      // was, not changed in all but its place.
      const eventLocation =
        locationName === undefined
          ? undefined
          : await resolveEventLocation(locationName, coordinates, context)

      delete params.categoryIds
      delete params.image
      const session = context.driver.session()
      let updatePostCypher = `
        MATCH (post:Post {id: $params.id})
        SET post += $params
        SET post.updatedAt = toString(datetime())
        WITH post
      `

      if (policy.get('categoriesActive') && categoryIds?.length) {
        const cypherDeletePreviousRelations = `
          MATCH (post:Post { id: $params.id })-[previousRelations:CATEGORIZED]->(category:Category)
          DELETE previousRelations
          RETURN post, category
          `

        await session.writeTransaction((transaction) => {
          return transaction.run(cypherDeletePreviousRelations, { params })
        })

        updatePostCypher += `
          UNWIND $categoryIds AS categoryId
          MATCH (category:Category {id: categoryId})
          MERGE (post)-[:CATEGORIZED]->(category)
          WITH post
        `
      }

      if (params.postType) {
        updatePostCypher += `
          REMOVE post:Article
          REMOVE post:Event
          SET post:${params.postType}
          WITH post
        `
      }

      updatePostCypher += `RETURN post {.*, postType: [l IN labels(post) WHERE NOT l = 'Post']}`
      const updatePostVariables = { categoryIds, params }
      try {
        const writeTxResultPromise = session.writeTransaction(async (transaction) => {
          const updatePostTransactionResponse = await transaction.run(
            updatePostCypher,
            updatePostVariables,
          )
          const [post] = updatePostTransactionResponse.records.map((record) => record.get('post'))
          return post
        })
        const post = await writeTxResultPromise
        await images(context.config).mergeImage(post, 'HERO_IMAGE', imageInput)
        if (eventLocation !== undefined) {
          await attachEventLocation(session, 'Post', post.id, eventLocation)
        }
        return post
      } catch (e) {
        if (e.code === 'Neo.ClientError.Schema.ConstraintValidationFailed') {
          throw new AppError(Errors.POST_SAVE_SLUG_ALREADY_TAKEN)
        }
        throw e
      } finally {
        await session.close()
      }
    },

    DeletePost: async (_object, args, context: Context, _resolveInfo) => {
      const session = context.driver.session()
      const writeTxResultPromise = session.writeTransaction(async (transaction) => {
        const deletePostTransactionResponse = await transaction.run(
          `
            MATCH (post:Post {id: $postId})
            OPTIONAL MATCH (post)<-[:COMMENTS]-(comment:Comment)
            SET post.deleted        = TRUE
            SET post.content        = 'UNAVAILABLE'
            SET post.title          = 'UNAVAILABLE'
            SET comment.deleted     = TRUE
            RETURN post {.*}
          `,
          { postId: args.id },
        )
        const [post] = deletePostTransactionResponse.records.map((record) => record.get('post'))
        await images(context.config).deleteImage(post, 'HERO_IMAGE', { transaction })
        // The content is gone, so the post must not be found by its hashtags anymore.
        await transaction.run(
          `
            MATCH (:Post {id: $postId})-[tagged:TAGGED]->(:Tag)
            DELETE tagged
          `,
          { postId: args.id },
        )
        return post
      })
      try {
        const post = await writeTxResultPromise
        return post
      } finally {
        await session.close()
      }
    },
    AddPostEmotions: async (_object, params, context: Context, _resolveInfo) => {
      const { to, data } = params
      const { user } = context
      const session = context.driver.session()
      const writeTxResultPromise = session.writeTransaction(async (transaction) => {
        const addPostEmotionsTransactionResponse = await transaction.run(
          `
          MATCH (userFrom:User {id: $user.id}), (postTo:Post {id: $to.id})
          MERGE (userFrom)-[emotedRelation:EMOTED {emotion: $data.emotion}]->(postTo)
          RETURN userFrom, postTo, emotedRelation`,
          { user, to, data },
        )
        return addPostEmotionsTransactionResponse.records.map((record) => {
          return {
            from: { ...record.get('userFrom').properties },
            to: { ...record.get('postTo').properties },
            ...record.get('emotedRelation').properties,
          }
        })
      })
      try {
        const [emoted] = await writeTxResultPromise
        return emoted
      } finally {
        await session.close()
      }
    },
    RemovePostEmotions: async (_object, params, context, _resolveInfo) => {
      const { to, data } = params
      const { id: from } = context.user
      const session = context.driver.session()
      const writeTxResultPromise = session.writeTransaction(async (transaction) => {
        const removePostEmotionsTransactionResponse = await transaction.run(
          `
            MATCH (userFrom:User {id: $from})-[emotedRelation:EMOTED {emotion: $data.emotion}]->(postTo:Post {id: $to.id})
            DELETE emotedRelation
            RETURN userFrom, postTo
          `,
          { from, to, data },
        )
        return removePostEmotionsTransactionResponse.records.map((record) => {
          return {
            from: { ...record.get('userFrom').properties },
            to: { ...record.get('postTo').properties },
            emotion: data.emotion,
          }
        })
      })
      try {
        const [emoted] = await writeTxResultPromise
        return emoted
      } finally {
        await session.close()
      }
    },
    pinPost: async (_parent, params, context: Context, _resolveInfo) => {
      if (!context.user) {
        throw new Error('Missing authenticated user.')
      }
      const { policy } = context
      const maxPinnedPosts = policy.get('maxPinnedPosts')
      if (maxPinnedPosts === 0) {
        throw new AppError(Errors.POST_PIN_FEATURE_DISABLED)
      }
      let pinnedPostWithNestedAttributes
      const { driver, user } = context
      const session = driver.session()
      const { id: userId } = user
      // Authorization is enforced by the shield (post.pin permission); this only
      // needs the acting user to attach the PINNED edge.
      const pinPostCypher = `
        MATCH (user:User {id: $userId})
        MATCH (post:Post {id: $params.id})
        WHERE NOT EXISTS((post)-[:IN]->(:Group))
          OR EXISTS {
            MATCH (post)-[:IN]->(g:Group)
            WHERE ${nonMemberReadsContent('g')}
          }
        MERGE (user)-[pinned:PINNED {createdAt: toString(datetime())}]->(post)
        SET post.pinned = true
        RETURN post, pinned.createdAt as pinnedAt`

      if (maxPinnedPosts === 1) {
        let writeTxResultPromise = session.writeTransaction(async (transaction) => {
          const deletePreviousRelationsResponse = await transaction.run(
            `
          MATCH (:User)-[previousRelations:PINNED]->(post:Post)
          REMOVE post.pinned
          DELETE previousRelations
          RETURN post
        `,
          )
          return deletePreviousRelationsResponse.records.map(
            (record) => record.get('post').properties,
          )
        })
        try {
          await writeTxResultPromise

          writeTxResultPromise = session.writeTransaction(async (transaction) => {
            const pinPostTransactionResponse = await transaction.run(pinPostCypher, {
              userId,
              params,
            })
            return pinPostTransactionResponse.records.map((record) => ({
              pinnedPost: record.get('post').properties,
              pinnedAt: record.get('pinnedAt'),
            }))
          })
          const [transactionResult] = await writeTxResultPromise
          if (transactionResult) {
            const { pinnedPost, pinnedAt } = transactionResult
            pinnedPostWithNestedAttributes = {
              ...pinnedPost,
              pinnedAt,
            }
          }
        } finally {
          await session.close()
        }
        return pinnedPostWithNestedAttributes
      } else {
        const [currentPinnedPostCount] = (
          await context.database.query({
            query: `MATCH (:User)-[:PINNED]->(post:Post { pinned: true }) RETURN COUNT(post) AS count`,
          })
        ).records.map((r) => Number(r.get('count').toString()))
        if (currentPinnedPostCount >= maxPinnedPosts) {
          throw new AppError(Errors.POST_PIN_LIMIT_REACHED)
        }
        const [pinPostResult] = (
          await context.database.write({
            query: pinPostCypher,
            variables: { userId, params },
          })
        ).records.map((r) => ({
          ...r.get('post').properties,
          pinnedAt: r.get('pinnedAt'),
        }))
        return pinPostResult
      }
    },
    unpinPost: async (_parent, params, context, _resolveInfo) => {
      let unpinnedPost
      const session = context.driver.session()
      const writeTxResultPromise = session.writeTransaction(async (transaction) => {
        const unpinPostTransactionResponse = await transaction.run(
          `
          MATCH (:User)-[previousRelations:PINNED]->(post:Post {id: $params.id})
          REMOVE post.pinned
          DELETE previousRelations
          RETURN post
        `,
          { params },
        )
        return unpinPostTransactionResponse.records.map((record) => record.get('post').properties)
      })
      try {
        ;[unpinnedPost] = await writeTxResultPromise
      } finally {
        await session.close()
      }
      return unpinnedPost
    },
    pinGroupPost: async (_parent, params, context: Context, _resolveInfo) => {
      if (!context.user) {
        throw new Error('Missing authenticated user.')
      }
      const { policy } = context
      const maxGroupPinnedPosts = policy.get('maxGroupPinnedPosts')

      if (maxGroupPinnedPosts === 0) {
        throw new AppError(Errors.POST_PIN_FEATURE_DISABLED)
      }

      // If maxGroupPinnedPosts === 1 -> Delete old pin
      if (maxGroupPinnedPosts === 1) {
        await context.database.write({
          query: `
          MATCH (post:Post {id: $params.id})-[:IN]->(group:Group)
          MATCH (:User)-[pinned:GROUP_PINNED]->(oldPinnedPost:Post)-[:IN]->(:Group {id: group.id})
          REMOVE oldPinnedPost.groupPinned
          DELETE pinned`,
          variables: { user: context.user, params },
        })
        // If maxGroupPinnedPosts !== 1 -> Check if max is reached
      } else {
        const result = await context.database.query({
          query: `
          MATCH (post:Post {id: $params.id})-[:IN]->(group:Group)
          MATCH (:User)-[pinned:GROUP_PINNED]->(pinnedPosts:Post)-[:IN]->(:Group {id: group.id})
          RETURN toString(count(pinnedPosts)) as count`,
          variables: { user: context.user, params },
        })
        if (Number(result.records[0].get('count')) >= maxGroupPinnedPosts) {
          throw new AppError(Errors.POST_PIN_LIMIT_REACHED)
        }
      }

      // Set new pin
      const result = await context.database.write({
        query: `
          MATCH (user:User {id: $user.id})
          MATCH (post:Post {id: $params.id})-[:IN]->(group:Group)
          MERGE (user)-[pinned:GROUP_PINNED {createdAt: toString(datetime())}]->(post)
          SET post.groupPinned = true
          RETURN post {.*, pinnedAt: pinned.createdAt}`,
        variables: { user: context.user, params },
      })

      // Return post
      return result.records[0].get('post')
    },
    unpinGroupPost: async (_parent, params, context, _resolveInfo) => {
      const result = await context.database.write({
        query: `
          MATCH (post:Post {id: $postId})
          OPTIONAL MATCH (:User)-[pinned:GROUP_PINNED]->(post)
          DELETE pinned
          REMOVE post.groupPinned
          RETURN post {.*}`,
        variables: { postId: params.id },
      })

      // Return post
      return result.records[0].get('post')
    },
    markTeaserAsViewed: async (_parent, params, context, _resolveInfo) => {
      const session = context.driver.session()
      const writeTxResultPromise = session.writeTransaction(async (transaction) => {
        const transactionResponse = await transaction.run(
          `
          MATCH (post:Post { id: $params.id })
          MATCH (user:User { id: $userId })
          MERGE (user)-[relation:VIEWED_TEASER { }]->(post)
          ON CREATE
          SET relation.createdAt = toString(datetime()),
          post.viewedTeaserCount = post.viewedTeaserCount + 1
          RETURN post
        `,
          { userId: context.user.id, params },
        )
        return transactionResponse.records.map((record) => record.get('post').properties)
      })
      try {
        const [post] = await writeTxResultPromise
        post.viewedTeaserCount = post.viewedTeaserCount.low
        return post
      } finally {
        await session.close()
      }
    },
    toggleObservePost: async (_parent, params, context, _resolveInfo) => {
      const session = context.driver.session()
      const writeTxResultPromise = session.writeTransaction(async (transaction) => {
        const transactionResponse = await transaction.run(
          `
          MATCH (post:Post { id: $params.id })
          MATCH (user:User { id: $userId })
          MERGE (user)-[obs:OBSERVES]->(post)
          ON CREATE SET 
            obs.createdAt = toString(datetime()),
            obs.updatedAt = toString(datetime()),
            obs.active = $params.value
          ON MATCH SET
            obs.updatedAt = toString(datetime()),
            obs.active = $params.value
          RETURN post
        `,
          { userId: context.user.id, params },
        )
        return transactionResponse.records.map((record) => record.get('post').properties)
      })
      try {
        const [post] = await writeTxResultPromise
        post.viewedTeaserCount = post.viewedTeaserCount.low
        return post
      } finally {
        await session.close()
      }
    },
    pushPost: async (_parent, params, context: Context, _resolveInfo) => {
      const posts = (
        await context.database.write({
          query: `
        MATCH (post:Post {id: $id})
        SET post.sortDate = toString(datetime())
        RETURN post {.*}`,
          variables: params,
        })
      ).records.map((record) => record.get('post'))

      if (posts.length !== 1) {
        throw new AppError(Errors.POST_DOES_NOT_EXIST)
      }

      return posts[0]
    },
    unpushPost: async (_parent, params, context: Context, _resolveInfo) => {
      const posts = (
        await context.database.write({
          query: `
        MATCH (post:Post {id: $id})
        SET post.sortDate = post.createdAt
        RETURN post {.*}`,
          variables: params,
        })
      ).records.map((record) => record.get('post'))

      if (posts.length !== 1) {
        throw new AppError(Errors.POST_DOES_NOT_EXIST)
      }

      return posts[0]
    },
  },
  Post: {
    // No `_id` here: unlike Room/Message/User it is not selected by the chat frontend, so
    // stage D dropped the field from Post rather than carrying the alias forward.
    ...Resolver('Post', {
      hasMany: {
        tags: '-[:TAGGED]->(related:Tag)',
        categories: '-[:CATEGORIZED]->(related:Category)',
        // Who shouted it, minus those who keep their shouts to themselves. The count below stays
        // whole: a number names nobody.
        shoutedBy: `<-[:SHOUTED]-(related:User) WHERE ${shoutsVisibleTo('related', '$cypherParams.currentUserId')}`,
      },
      hasOne: {
        author: '<-[:WROTE]-(related:User)',
        pinnedBy: '<-[:PINNED]-(related:User)',
        image: '-[:HERO_IMAGE]->(related:Image)',
        group: '-[:IN]->(related:Group)',
        eventLocation: '-[:IS_IN]->(related:Location)',
      },
      count: {
        shoutedCount:
          '<-[:SHOUTED]-(related:User) WHERE NOT related.deleted = true AND NOT related.disabled = true',
        emotionsCount: '<-[related:EMOTED]-(:User)',
        observingUsersCount:
          '<-[obs:OBSERVES]-(related:User) WHERE obs.active = true AND NOT related.deleted = true AND NOT related.disabled = true',
      },
      boolean: {
        shoutedByCurrentUser:
          'MATCH(this)<-[:SHOUTED]-(related:User {id: $cypherParams.currentUserId}) RETURN COUNT(related) >= 1',
        viewedTeaserByCurrentUser:
          'MATCH (this)<-[:VIEWED_TEASER]-(u:User {id: $cypherParams.currentUserId}) RETURN COUNT(u) >= 1',
        isObservedByMe:
          'MATCH (this)<-[obs:OBSERVES]-(related:User {id: $cypherParams.currentUserId}) WHERE obs.active = true RETURN COUNT(related) >= 1',
      },
    }),
    // As long as we rely on the filter capabilities of the neo4jgraphql library,
    // we cannot filter on a relation or their properties.
    // Hence we need to save the value to the group node in the database.
    /* groupPinned: async (parent, _params, context, _resolveInfo) => {
      return (
        (
          await context.database.query({
            query: `
          MATCH (:User)-[pinned:GROUP_PINNED]->(:Post {id: $parent.id})
          RETURN pinned`,
            variables: { parent },
          })
        ).records.length === 1
      )
    }, */
    // `comments` takes an orderBy argument, which the hasMany helper cannot express, so it
    // gets its own batched resolver. The sort runs inside the collect() so each post keeps
    // its own ordering — sorting the flattened batch would be meaningless.
    comments: async (parent, params: { orderBy?: unknown }, context: Context) => {
      if (typeof parent?.comments !== 'undefined') {
        return parent.comments
      }
      if (!parent?.id) {
        return []
      }

      const order = commentOrderClause(params.orderBy)
      return (
        context.loaders
          // The clause is part of the key: a batch sorted createdAt_asc must not answer a
          // request for createdAt_desc.
          .forField(`Post.comments:${order}`, async (ids) => {
            const { byId } = await runBatch({
              context,
              ids,
              cypher: `
                UNWIND $ids AS __id
                MATCH (post:Post { id: __id })
                ${bindReadsGroup('post', '__id')}
                OPTIONAL MATCH (post)<-[:COMMENTS]-(comment:Comment)
                  WHERE ${commentReadable('comment')}
                WITH __id, comment ORDER BY ${order}
                RETURN __id AS __id, collect(comment { .* }) AS __value
              `,
              params: await commentScope(context),
            })
            return ids.map((id) => unwrap(byId.get(id) ?? []))
          })
          .load(parent.id as string)
      )
    },
    // Counted like the list above: in a group the viewer does not read, nothing. Always counted
    // here, never taken from the parent: a count projected elsewhere would bypass this filter.
    commentsCount: async (parent, _params, context: Context) => {
      if (!parent?.id) {
        return 0
      }
      return context.loaders
        .forField('Post.commentsCount', async (ids) => {
          const { byId } = await runBatch({
            context,
            ids,
            cypher: `
              UNWIND $ids AS __id
              MATCH (post:Post { id: __id })
              ${bindReadsGroup('post', '__id')}
              OPTIONAL MATCH (post)<-[:COMMENTS]-(comment:Comment)
                WHERE NOT coalesce(comment.deleted, false) AND NOT coalesce(comment.disabled, false)
                AND ${commentReadable('comment')}
              RETURN __id AS __id, count(comment) AS __value
            `,
            params: await commentScope(context),
          })
          return ids.map((id) => unwrap(byId.get(id) ?? 0))
        })
        .load(parent.id as string)
    },
    ...cypherFields('Post', {
      postType: {
        // The node also has a `postType` STRING property; this field is the label list.
        always: true,
        statement: "RETURN [l IN labels(this) WHERE NOT l = 'Post']",
      },
      // Verbatim from Post.gql — both read relationship data, so neither is a node property.
      pinnedAt:
        'MATCH (this)<-[pinned:PINNED]-(:User) WHERE NOT this.deleted = true AND NOT this.disabled = true RETURN pinned.createdAt',
      eventLocation: 'MATCH (this)-[:IS_IN]->(l:Location) RETURN l',
      // EMOTED is a relationship type: the field carries the relationship's own properties
      // plus its endpoints. Resolver()'s hasMany helper only projects `related { .* }`,
      // which would drop from/to — hence a dedicated statement.
      emotions: `
        MATCH (this)<-[emoted:EMOTED]-(user:User)
        RETURN collect(emoted { .*, from: properties(user), to: properties(this) })
      `,
    }),
    unreadNotificationByCurrentUser: async (parent, _params, context: Context, _resolveInfo) => {
      const currentUserId = context.user?.id
      if (!currentUserId || !parent?.id) {
        return null
      }
      const session = context.driver.session()
      try {
        const result = await session.readTransaction((transaction) =>
          transaction.run(NOTIFIED_FOR_RESOURCE_CYPHER, {
            userId: currentUserId,
            resourceIds: [parent.id],
          }),
        )
        const notifications = result.records.map((record) => record.get('notification'))
        return notifications[0] ?? null
      } finally {
        await session.close()
      }
    },
    unreadCommentNotificationsByCurrentUser: async (
      parent,
      _params,
      context: Context,
      _resolveInfo,
    ) => {
      const currentUserId = context.user?.id
      if (!currentUserId || !parent?.id) {
        return []
      }
      const scope = await commentScope(context)
      const session = context.driver.session()
      try {
        const result = await session.readTransaction((transaction) =>
          transaction.run(NOTIFIED_COMMENTS_FOR_POST_CYPHER, {
            userId: currentUserId,
            postId: parent.id,
            cypherParams: { currentUserId },
            ...scope,
          }),
        )
        return result.records.map((record) => record.get('notification'))
      } finally {
        await session.close()
      }
    },
    relatedContributions: async (parent, _params, context, _resolveInfo) => {
      if (typeof parent.relatedContributions !== 'undefined') {
        return parent.relatedContributions
      }
      const { id } = parent
      const session = context.driver.session()

      const writeTxResultPromise = session.writeTransaction(async (transaction) => {
        // Only what the viewer reads: a tag or a category is shared across groups, so a public
        // post would otherwise recommend the posts of a closed or hidden group to anyone.
        const relatedContributionsTransactionResponse = await transaction.run(
          `
            MATCH (p:Post {id: $id})-[:TAGGED|CATEGORIZED]->(categoryOrTag)<-[:TAGGED|CATEGORIZED]-(post:Post)
            WHERE NOT post.deleted AND NOT post.disabled
              AND ${postReadableBy('post', '$currentUserId')}
            RETURN DISTINCT post
            LIMIT 10
          `,
          { id, currentUserId: context.user?.id ?? null },
        )
        return relatedContributionsTransactionResponse.records.map(
          (record) => record.get('post').properties,
        )
      })
      try {
        const relatedContributions = await writeTxResultPromise
        return relatedContributions
      } finally {
        await session.close()
      }
    },
  },
}
