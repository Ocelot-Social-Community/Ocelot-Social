import { describe, beforeEach, afterAll, it, expect } from 'vitest'

import { cleanDatabase } from '@db/factories'
import { getDriver } from '@db/neo4j'

import { up } from './migrations/20261204120000-delete-unused-tags'

const noop = () => undefined

const run = async (query: string, params: Record<string, unknown> = {}) => {
  const session = getDriver().session()
  try {
    return await session.writeTransaction((tx) => tx.run(query, params))
  } finally {
    await session.close()
  }
}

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

// live: a post that is neither deleted nor disabled; hidden: disabled by a moderator;
// gone: deleted by its author before deleting took the tags off.
describe('migration: delete-unused-tags', () => {
  beforeEach(async () => {
    await cleanDatabase()
    await run(`
      CREATE (live:Post {id: 'live', deleted: false, disabled: false}),
             (hidden:Post {id: 'hidden', deleted: false, disabled: true}),
             (gone:Post {id: 'gone', deleted: true, disabled: false})
      CREATE (used:Tag {id: 'Used', deleted: false, disabled: false}),
             (onHiddenPost:Tag {id: 'OnHiddenPost', deleted: false, disabled: false}),
             (onDeletedPost:Tag {id: 'OnDeletedPost', deleted: false, disabled: false}),
             (orphan:Tag {id: 'Orphan', deleted: false, disabled: false}),
             (disabledOrphan:Tag {id: 'DisabledOrphan', deleted: false, disabled: true}),
             (deletedOrphan:Tag {id: 'DeletedOrphan', deleted: true, disabled: false})
      CREATE (live)-[:TAGGED]->(used),
             (gone)-[:TAGGED]->(used),
             (hidden)-[:TAGGED]->(onHiddenPost),
             (gone)-[:TAGGED]->(onDeletedPost)
    `)
  })

  afterAll(async () => {
    await cleanDatabase()
  })

  it('deletes the unused tags, takes the tags off deleted posts and keeps everything else', async () => {
    await up(noop)

    expect(await tags()).toEqual([
      ['DeletedOrphan', []],
      ['DisabledOrphan', []],
      ['OnHiddenPost', ['hidden']],
      ['Used', ['live']],
    ])
  })

  it('is idempotent', async () => {
    await up(noop)
    await up(noop)

    expect(await tags()).toEqual([
      ['DeletedOrphan', []],
      ['DisabledOrphan', []],
      ['OnHiddenPost', ['hidden']],
      ['Used', ['live']],
    ])
  })
})
