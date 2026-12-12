import { getDriver } from '@db/neo4j'

export const description = `
  Remove the TAGGED relations of posts that are already deleted.

  DeletePost and DeleteUser (resource ['Post']) now take the tags off a post when they delete it.
  Posts deleted before that still carry their tags, so taggedCount and the hashtag suggestions
  count them. This brings existing data in line.

  Only relations of deleted posts are touched; Tag nodes stay, even when no post uses them anymore.
  Idempotent: a second run finds nothing to remove. Not reversible — see \`down\`.
`

export async function up(_next) {
  const session = getDriver().session()
  try {
    const result = await session.writeTransaction((transaction) =>
      transaction.run(`
        MATCH (:Post {deleted: true})-[tagged:TAGGED]->(:Tag)
        DELETE tagged
        RETURN count(tagged) AS removed
      `),
    )
    const removed = (result.records[0].get('removed') as { toNumber: () => number }).toNumber()
    // eslint-disable-next-line no-console
    console.log(`TAGGED relations removed from deleted posts: ${String(removed)}`)
  } finally {
    await session.close()
  }
}

export async function down(_next) {
  // Deliberately empty. The content of those posts is gone, so their tags carry nothing to restore.
  await Promise.resolve()
}
