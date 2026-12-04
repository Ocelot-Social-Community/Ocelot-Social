/* eslint-disable @typescript-eslint/no-unsafe-argument */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-return */
import { deleteUnusedTags } from '@graphql/resolvers/helpers/unusedTags'

import extractHashtags from './extractHashtags'

// Replaces the tags of the post with the given hashtags. An empty list is a valid update too:
// it means every hashtag was removed from the content, so every tag has to come off the post.
const updateHashtagsOfPost = async (postId, hashtags, context) => {
  const session = context.driver.session()

  try {
    await session.writeTransaction(async (txc) => {
      const previous = await txc.run(
        `
          MATCH (post:Post { id: $postId })
          OPTIONAL MATCH (post)-[previousRelation:TAGGED]->(previousTag:Tag)
          DELETE previousRelation
          RETURN collect(previousTag.id) AS previousTagIds
        `,
        { postId },
      )
      if (hashtags.length) {
        await txc.run(
          `
            MATCH (post:Post { id: $postId })
            UNWIND $hashtags AS tagName
            MERGE (tag:Tag { id: tagName, disabled: false, deleted: false })
            MERGE (post)-[:TAGGED]->(tag)
          `,
          { postId, hashtags },
        )
      }
      // The tags that were taken off may not be used by any other post now.
      const previousTagIds: string[] = previous.records[0]?.get('previousTagIds') ?? []
      await deleteUnusedTags(
        txc,
        previousTagIds.filter((tagId) => !hashtags.includes(tagId)),
      )
    })
  } finally {
    await session.close()
  }
}

const handleContentDataOfPost = async (resolve, root, args, context, resolveInfo) => {
  const hashtags = extractHashtags(args.content)

  const post = await resolve(root, args, context, resolveInfo)

  if (post) {
    await updateHashtagsOfPost(post.id, hashtags, context)
  }

  return post
}

export default {
  Mutation: {
    CreatePost: handleContentDataOfPost,
    UpdatePost: handleContentDataOfPost,
  },
}
