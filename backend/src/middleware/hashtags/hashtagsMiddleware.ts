/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-return */
import extractHashtags from './extractHashtags'

// Replaces the tags of the post with the given hashtags. An empty list is a valid update too: every
// hashtag was removed from the content, so every tag comes off the post (UNWIND then yields no row).
const updateHashtagsOfPost = async (postId, hashtags, context) => {
  const session = context.driver.session()

  try {
    await session.writeTransaction((txc) => {
      return txc.run(
        ` 
          MATCH (post:Post { id: $postId})
          OPTIONAL MATCH (post)-[previousRelations:TAGGED]->(tag:Tag)
          DELETE previousRelations
          WITH post
          UNWIND $hashtags AS tagName
          MERGE (tag:Tag {id: tagName, disabled: false, deleted: false })
          MERGE (post)-[:TAGGED]->(tag)
          RETURN post, tag
        `,
        { postId, hashtags },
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
