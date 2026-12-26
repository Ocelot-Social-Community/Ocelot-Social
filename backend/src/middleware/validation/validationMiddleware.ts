/* eslint-disable @typescript-eslint/require-await */

/* eslint-disable @typescript-eslint/no-unsafe-return */
/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import { SLUG_REGEXP } from '@db/schema/entities/patterns'
import { Errors } from '@graphql/errorRegistry'
import { AppError } from '@graphql/errors'
import { branding } from '@src/branding'

import type { IMiddlewareResolver } from 'graphql-middleware/types'

const COMMENT_MIN_LENGTH = 1
const validateCreateComment: IMiddlewareResolver = async (resolve, root, args, context, info) => {
  const content = args.content.replace(/<(?:.|\n)*?>/gm, '').trim()
  const { postId } = args

  if (!args.content || content.length < COMMENT_MIN_LENGTH) {
    throw new AppError(Errors.COMMENT_SAVE_CONTENT_TOO_SHORT, { min: COMMENT_MIN_LENGTH })
  }
  const session = context.driver.session()
  try {
    const postQueryRes = await session.readTransaction((transaction) => {
      return transaction.run(
        `
          MATCH (post:Post {id: $postId})
          RETURN post
        `,
        { postId },
      )
    })
    const [post] = postQueryRes.records.map((record) => {
      return record.get('post')
    })

    if (!post) {
      throw new AppError(Errors.POST_DOES_NOT_EXIST)
    } else {
      return resolve(root, args, context, info)
    }
  } finally {
    await session.close()
  }
}

const validateUpdateComment: IMiddlewareResolver = async (resolve, root, args, context, info) => {
  const content = args.content.replace(/<(?:.|\n)*?>/gm, '').trim()
  if (!args.content || content.length < COMMENT_MIN_LENGTH) {
    throw new AppError(Errors.COMMENT_SAVE_CONTENT_TOO_SHORT, { min: COMMENT_MIN_LENGTH })
  }

  return resolve(root, args, context, info)
}

// Same limits as the contribution form in the webapp (ContributionForm.vue), both read from
// branding.post. `title` is non-null on CreatePost and UpdatePost, so it is always a string here.
// The trimmed title is what is checked AND what is passed on: stored untrimmed, a title padded with
// spaces would pass the check and still be saved longer than the brand's maximum.
const validatePostTitle: IMiddlewareResolver = async (resolve, root, args, context, info) => {
  const { titleLengthMin: min, titleLengthMax: max } = branding.post
  const title = args.title.trim()
  if (title.length < min || title.length > max) {
    throw new AppError(Errors.POST_SAVE_TITLE_LENGTH_INVALID, { min, max })
  }
  return resolve(root, { ...args, title }, context, info)
}

const validateReport: IMiddlewareResolver = async (resolve, root, args, context, info) => {
  const { resourceId } = args
  const { user, driver } = context
  if (resourceId === user.id) {
    throw new AppError(Errors.REPORT_TARGET_IS_OWN)
  }
  // Nor their own posts and comments. The webapp hides "Report" on them, the API refuses them too.
  const session = driver.session()
  try {
    const result = await session.readTransaction((transaction) =>
      transaction.run(
        `
          OPTIONAL MATCH (:User {id: $userId})-[:WROTE]->(resource {id: $resourceId})
          WHERE resource:Post OR resource:Comment
          RETURN resource IS NOT NULL AS isOwn
        `,
        { userId: user.id, resourceId },
      ),
    )
    if (result.records[0]?.get('isOwn')) {
      throw new AppError(Errors.REPORT_TARGET_IS_OWN)
    }
  } finally {
    await session.close()
  }
  return resolve(root, args, context, info)
}

const validateReview: IMiddlewareResolver = async (resolve, root, args, context, info) => {
  const { resourceId } = args
  let existingReportedResource
  const { user, driver } = context
  if (resourceId === user.id) {
    throw new AppError(Errors.REVIEW_TARGET_IS_OWN)
  }
  const session = driver.session()
  try {
    const txResult = await session.readTransaction(async (transaction) => {
      const validateReviewTransactionResponse = await transaction.run(
        `
          MATCH (resource {id: $resourceId})
          WHERE resource:User OR resource:Post OR resource:Comment
          OPTIONAL MATCH (:User)-[filed:FILED]->(:Report {closed: false})-[:BELONGS_TO]->(resource)
          OPTIONAL MATCH (resource)<-[:WROTE]-(author:User)
          RETURN [l IN labels(resource) WHERE l IN ['Post', 'Comment', 'User']][0] AS label, author, filed
        `,
        {
          resourceId,
          submitterId: user.id,
        },
      )
      return validateReviewTransactionResponse.records.map((record) => ({
        label: record.get('label'),
        author: record.get('author'),
        filed: record.get('filed'),
      }))
    })
    existingReportedResource = txResult
    if (!existingReportedResource?.length) {
      throw new AppError(Errors.REVIEW_TARGET_DOES_NOT_EXIST)
    }
    existingReportedResource = existingReportedResource[0]
    if (!existingReportedResource.filed) {
      throw new AppError(Errors.REVIEW_TARGET_NOT_REPORTED, {
        label: existingReportedResource.label,
      })
    }
    const authorId =
      existingReportedResource.label !== 'User' && existingReportedResource.author
        ? existingReportedResource.author.properties.id
        : null
    if (authorId && authorId === user.id) {
      throw new AppError(Errors.REVIEW_TARGET_IS_OWN)
    }
  } finally {
    await session.close()
  }

  return resolve(root, args, context, info)
}

export const validateNotifyUsers = async (label: string, reason: string): Promise<void> => {
  const reasonsAllowed = [
    'mentioned_in_post',
    'mentioned_in_comment',
    'commented_on_post',
    'followed_user_posted',
    'post_in_group',
  ]
  if (!reasonsAllowed.includes(reason)) {
    throw new Error('Notification reason is not allowed!')
  }
  if (
    (label === 'Post' && reason !== 'mentioned_in_post') ||
    (label === 'Comment' && !['mentioned_in_comment', 'commented_on_post'].includes(reason))
  ) {
    throw new Error('Notification does not fit the reason!')
  }
}

// The name and slug bounds are the brand's (branding.user), the same values the webapp checks
// against, and the slug's alphabet is the one the DB schema audits, so a client that skips the
// form cannot store what the form would refuse.
//
// The name is measured trimmed and passed on trimmed: measuring one string and storing another
// would let surrounding spaces carry a name past the maximum into the database.
const withTrimmedName = <T extends { name?: unknown }>(args: T): T =>
  typeof args.name === 'string' ? { ...args, name: args.name.trim() } : args

const validateUserName = (name: unknown): void => {
  if (typeof name !== 'string') {
    return
  }
  const { nameLengthMin: min, nameLengthMax: max } = branding.user
  const { length } = name
  if (length < min) {
    throw new AppError(Errors.USER_PROFILE_NAME_TOO_SHORT, { min })
  }
  if (length > max) {
    throw new AppError(Errors.USER_PROFILE_NAME_TOO_LONG, { max })
  }
}

const validateUserSlug = (slug: unknown): void => {
  if (typeof slug !== 'string') {
    return
  }
  const { slugLengthMin: min, slugLengthMax: max } = branding.user
  if (slug.length < min) {
    throw new AppError(Errors.USER_PROFILE_SLUG_TOO_SHORT, { min })
  }
  if (slug.length > max) {
    throw new AppError(Errors.USER_PROFILE_SLUG_TOO_LONG, { max })
  }
  if (!SLUG_REGEXP.test(slug)) {
    throw new AppError(Errors.USER_PROFILE_SLUG_INVALID_CHARACTERS)
  }
}

const validateSignupVerification: IMiddlewareResolver = async (
  resolve,
  root,
  args,
  context,
  info,
) => {
  const input = withTrimmedName(args)
  validateUserName(input.name)
  // Only a slug the client chose. Without one, sluggifyMiddleware derives it from the name and
  // keeps it inside the same bounds.
  validateUserSlug(input.slug)
  return resolve(root, input, context, info)
}

const validateUpdateUser: IMiddlewareResolver = async (resolve, root, params, context, info) => {
  const input = withTrimmedName(params)
  validateUserName(input.name)
  // Every save that carries a slug, the stored one included. The settings form sends the slug
  // with each profile change, so an account whose slug predates the rules (or a brand that
  // tightened the bounds) fixes it with its next change — the same rule as for the name.
  // Profile URLs resolve by id, so a new slug breaks no link. Saves without a slug (locale,
  // notification settings, avatar …) are not held up by it.
  validateUserSlug(input.slug)
  return resolve(root, input, context, info)
}

// The group name's bounds are the brand's (branding.group), the same values GroupForm.vue checks
// against. Measured trimmed and passed on trimmed, for the same reason as the user name above.
// UpdateGroup checks a name only when it carries one, so saves of other settings are not held up
// by a name that predates the brand's bounds.
const validateGroupName: IMiddlewareResolver = async (resolve, root, args, context, info) => {
  // The goal is stored trimmed too: one made of spaces only is stored empty, so a group without
  // a real goal is never shown with a goal heading.
  const trimmed = withTrimmedName(args)
  const input =
    typeof trimmed.about === 'string' ? { ...trimmed, about: trimmed.about.trim() } : trimmed
  if (typeof input.name === 'string') {
    const { nameLengthMin: min, nameLengthMax: max } = branding.group
    const { length } = input.name
    if (length < min) {
      throw new AppError(Errors.GROUP_SAVE_NAME_TOO_SHORT, { min })
    }
    if (length > max) {
      throw new AppError(Errors.GROUP_SAVE_NAME_TOO_LONG, { max })
    }
  }
  return resolve(root, input, context, info)
}

export default {
  Mutation: {
    CreateComment: validateCreateComment,
    UpdateComment: validateUpdateComment,
    CreatePost: validatePostTitle,
    UpdatePost: validatePostTitle,
    CreateGroup: validateGroupName,
    UpdateGroup: validateGroupName,
    SignupVerification: validateSignupVerification,
    UpdateUser: validateUpdateUser,
    fileReport: validateReport,
    review: validateReview,
  },
}
