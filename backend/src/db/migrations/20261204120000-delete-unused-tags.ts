import { getDriver } from '@db/neo4j'

export const description =
  'Delete the hashtags no post uses anymore, so they are no longer suggested. Deleted posts lose their tags first: their content is gone, so they must neither keep a tag alive nor be found by it. Tags a moderator disabled or deleted are kept. Idempotent.'

export async function up(_next) {
  const session = getDriver().session()
  try {
    await session.writeTransaction(async (transaction) => {
      await transaction.run(`
        MATCH (post:Post)-[tagged:TAGGED]->(:Tag)
        WHERE post.deleted = true
        DELETE tagged
      `)
      // The same condition as deleteUnusedTagsCypher in graphql/resolvers/helpers/unusedTags.ts,
      // for every tag instead of the ones a single post touched.
      await transaction.run(`
        MATCH (tag:Tag)
        WHERE NOT coalesce(tag.disabled, false)
          AND NOT coalesce(tag.deleted, false)
          AND size([(tag)<-[:TAGGED]-(post:Post) WHERE NOT coalesce(post.deleted, false) | post]) = 0
        DETACH DELETE tag
      `)
    })
  } finally {
    await session.close()
  }
}

// Nothing to restore: an unused tag carries no information beyond its name, and a post that
// uses the name again creates the tag again.
export async function down(_next) {
  // intentionally empty — see the comment above
}
