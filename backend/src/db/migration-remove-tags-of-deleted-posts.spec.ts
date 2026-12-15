import { describe, beforeEach, afterAll, it, expect } from 'vitest'

import { cleanDatabase } from '@db/factories'
import { getDriver } from '@db/neo4j'

import { up } from './migrations/20261212170000-remove-tags-of-deleted-posts'

const noop = () => undefined

const run = async (query: string, params: Record<string, unknown> = {}) => {
  const session = getDriver().session()
  try {
    return await session.writeTransaction((tx) => tx.run(query, params))
  } finally {
    await session.close()
  }
}

/** Every tag with the ids of the posts carrying it. */
const tags = async (): Promise<[string, string[]][]> => {
  const result = await run(`
    MATCH (tag:Tag)
    OPTIONAL MATCH (tag)<-[:TAGGED]-(post:Post)
    WITH tag, post ORDER BY post.id
    RETURN tag.id AS id, collect(post.id) AS posts ORDER BY id
  `)
  return result.records.map((record) => [
    record.get('id') as string,
    record.get('posts') as string[],
  ])
}

// live: neither deleted nor disabled; hidden: disabled by a moderator, can be enabled again;
// gone: deleted before deleting a post took its tags off.
describe('migration: remove-tags-of-deleted-posts', () => {
  beforeEach(async () => {
    await cleanDatabase()
    await run(`
      CREATE (live:Post {id: 'live', deleted: false, disabled: false}),
             (hidden:Post {id: 'hidden', deleted: false, disabled: true}),
             (gone:Post {id: 'gone', deleted: true, disabled: false})
      CREATE (shared:Tag {id: 'Shared', deleted: false, disabled: false}),
             (onHiddenPost:Tag {id: 'OnHiddenPost', deleted: false, disabled: false}),
             (onDeletedPost:Tag {id: 'OnDeletedPost', deleted: false, disabled: false})
      CREATE (live)-[:TAGGED]->(shared),
             (gone)-[:TAGGED]->(shared),
             (hidden)-[:TAGGED]->(onHiddenPost),
             (gone)-[:TAGGED]->(onDeletedPost)
    `)
  })

  afterAll(async () => {
    await cleanDatabase()
  })

  it('takes the tags off deleted posts and keeps the tags themselves and those of other posts', async () => {
    await up(noop)

    expect(await tags()).toEqual([
      ['OnDeletedPost', []],
      ['OnHiddenPost', ['hidden']],
      ['Shared', ['live']],
    ])
  })

  it('is idempotent', async () => {
    await up(noop)
    await up(noop)

    expect(await tags()).toEqual([
      ['OnDeletedPost', []],
      ['OnHiddenPost', ['hidden']],
      ['Shared', ['live']],
    ])
  })
})
