import { describe, beforeEach, afterAll, it, expect } from 'vitest'

import { cleanDatabase } from '@db/factories'
import { getDriver } from '@db/neo4j'

import { up } from './migrations/20261218120000-trim-group-goal'

const noop = () => undefined

const run = async (query: string) => {
  const session = getDriver().session()
  try {
    return await session.writeTransaction((tx) => tx.run(query))
  } finally {
    await session.close()
  }
}

/** The goal of every group, by group id. */
const goals = async (): Promise<Record<string, string | null>> => {
  const result = await run(`MATCH (group:Group) RETURN group.id AS id, group.about AS about`)
  return Object.fromEntries(
    result.records.map((record) => [record.get('id') as string, record.get('about') as string]),
  )
}

describe('migration: trim-group-goal', () => {
  beforeEach(async () => {
    await cleanDatabase()
    await run(`
      CREATE (:Group {id: 'clean', about: 'Yoga'}),
             (:Group {id: 'padded', about: '  Yoga \n'}),
             (:Group {id: 'spaces', about: '   '}),
             (:Group {id: 'empty', about: ''}),
             (:Group {id: 'none'})
    `)
  })

  afterAll(async () => {
    await cleanDatabase()
  })

  const trimmed = {
    clean: 'Yoga',
    padded: 'Yoga',
    spaces: '',
    empty: '',
    none: null,
  }

  it('trims the goals and leaves the clean, empty and missing ones as they are', async () => {
    await up(noop)

    expect(await goals()).toEqual(trimmed)
  })

  it('is idempotent', async () => {
    await up(noop)
    await up(noop)

    expect(await goals()).toEqual(trimmed)
  })
})
