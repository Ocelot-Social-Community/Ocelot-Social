import { getDriver } from '@db/neo4j'

export const description = `
  Trim the goal (about) of every group.

  CreateGroup and UpdateGroup now store the goal without surrounding whitespace, so a goal made of
  spaces only becomes empty and the group teaser shows no goal heading for it. Goals saved before
  that still carry their whitespace. This brings existing data in line.

  Idempotent: a second run finds nothing to trim. Not reversible — see \`down\`.
`

export async function up(_next) {
  const session = getDriver().session()
  try {
    const result = await session.writeTransaction((transaction) =>
      transaction.run(`
        MATCH (group:Group)
        WHERE group.about IS NOT NULL AND trim(group.about) <> group.about
        SET group.about = trim(group.about)
        RETURN count(group) AS trimmed
      `),
    )
    const trimmed = (result.records[0].get('trimmed') as { toNumber: () => number }).toNumber()
    // eslint-disable-next-line no-console
    console.log(`Group goals trimmed: ${String(trimmed)}`)
  } finally {
    await session.close()
  }
}

export async function down(_next) {
  // Deliberately empty. The removed whitespace carried no information to restore.
  await Promise.resolve()
}
