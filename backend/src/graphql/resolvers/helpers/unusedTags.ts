import type { Transaction } from 'neo4j-driver'

// A tag is in use as long as a post that is not deleted carries it. Disabled posts count: a
// moderator can enable them again, and their tags have to be there when that happens.
//
// Tags a moderator disabled or deleted are never removed here, so that decision is not lost
// when the last post using the tag goes away.
export const deleteUnusedTagsCypher = `
  UNWIND $tagIds AS tagId
  MATCH (tag:Tag {id: tagId})
  WHERE NOT coalesce(tag.disabled, false)
    AND NOT coalesce(tag.deleted, false)
    AND size([(tag)<-[:TAGGED]-(post:Post) WHERE NOT coalesce(post.deleted, false) | post]) = 0
  DETACH DELETE tag
`

// Deletes those of the given tags that no post uses anymore.
export const deleteUnusedTags = async (
  transaction: Pick<Transaction, 'run'>,
  tagIds: string[],
): Promise<void> => {
  if (!tagIds.length) {
    return
  }
  await transaction.run(deleteUnusedTagsCypher, { tagIds })
}

// Takes the tags off the given posts and deletes the ones that are unused afterwards. Used when
// posts are deleted: their content is gone, so they must not keep a tag alive or be found by it.
export const untagPosts = async (
  transaction: Pick<Transaction, 'run'>,
  postIds: string[],
): Promise<void> => {
  if (!postIds.length) {
    return
  }
  const result = await transaction.run(
    `
      UNWIND $postIds AS postId
      MATCH (:Post {id: postId})-[tagged:TAGGED]->(tag:Tag)
      DELETE tagged
      RETURN collect(DISTINCT tag.id) AS tagIds
    `,
    { postIds },
  )
  const tagIds = (result.records[0]?.get('tagIds') as string[] | undefined) ?? []
  await deleteUnusedTags(transaction, tagIds)
}
