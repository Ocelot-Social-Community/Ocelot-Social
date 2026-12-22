/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
// The parts of inviteCodes.ts no GraphQL request reaches, called directly.
//
// The `newUser` variants are the largest group here and they are NOT dead code: the
// `redeemInviteCode` MUTATION always passes newUser = false, and the only caller that passes true
// is registration.ts:142, on Signup. Driving a full signup (nonce, e-mail verification, terms) to
// arrive at a follow edge would test the registration flow, not this file — so the helper is
// called the way registration calls it.
//
// Plus the field-resolver fallbacks for a parent without a code, and the defensive row check in
// redeemInviteCode.
import { PubSub } from 'graphql-subscriptions'
import { beforeAll, afterAll, beforeEach, describe, it, expect, vi } from 'vitest'

import { GROUP_MEMBERS_CHANGED } from '@constants/subscriptions'
import databaseContext from '@context/database'
import Factory, { cleanDatabase } from '@db/factories'
import { closeDriver } from '@db/neo4j'
import { createGroupAuthorizationScope } from '@src/groupRole/requestScope'

import inviteCodesResolvers, { redeemInviteCode } from './inviteCodes'

import type { Context } from '@src/context'

let database: ReturnType<typeof databaseContext>
// As on the server: a redemption that changes a membership tells who has the group open.
const pubsub = new PubSub()
const published = vi.spyOn(pubsub, 'publish')

// The real authorization scope, not a stub: where an invited membership lands follows the
// group's own rights (`group.join` on its non-member role), so a stub would be deciding the
// outcome instead of the code under test. No network permissions and an open groups gate — the
// group read rights have no network prerequisite.
const contextFor = (id: string | null) =>
  ({
    user: id ? { id } : null,
    database,
    pubsub,
    groupAuthorization: createGroupAuthorizationScope({
      database,
      userId: id,
      effectivePermissions: new Set(),
      policy: { getEffective: () => true },
    }),
  }) as unknown as Context

const codesOf = async (query: string, variables: Record<string, unknown> = {}) => {
  const { records } = await database.query({ query, variables })
  return records
}

beforeAll(async () => {
  await cleanDatabase()
  database = databaseContext()
})

afterAll(async () => {
  await cleanDatabase()
  await database.driver.close()
  database.neode.close()
  await closeDriver()
})

describe(redeemInviteCode, () => {
  // The mutation sits behind `isAuthenticated`, so this can only be reached by an internal
  // caller. Redeeming for nobody would write a REDEEMED edge from `undefined` and, on the group
  // branch, a MEMBER_OF edge with no member — silently, because both are MERGEs.
  it('refuses to redeem without an authenticated user', async () => {
    await expect(redeemInviteCode(contextFor(null), 'ABC123')).rejects.toThrow(
      'Missing authenticated user.',
    )
  })

  // The row check below the query. Today's Cypher MATCHes (not OPTIONAL MATCHes) both the code
  // and its host, so a row without either cannot come back — this asserts the contract that keeps
  // it that way, since turning either into an OPTIONAL MATCH would otherwise start redeeming
  // codes that have no host to follow.
  it('treats a row without an invite code or host as not redeemable', async () => {
    const stubbed = (values: Record<string, unknown>) => {
      const row = new Map(Object.entries(values))
      return {
        user: { id: 'someone' },
        database: {
          query: async () => Promise.resolve({ records: [{ get: (key: string) => row.get(key) }] }),
        },
      } as unknown as Context
    }

    await expect(
      redeemInviteCode(stubbed({ inviteCode: null, host: { id: 'host' }, group: null }), 'ABC123'),
    ).resolves.toBe(false)
    await expect(
      redeemInviteCode(stubbed({ inviteCode: { code: 'ABC123' }, host: null, group: null }), 'X'),
    ).resolves.toBe(false)
  })

  describe('redeemed by a user who is signing up (newUser)', () => {
    beforeEach(async () => {
      await cleanDatabase()
      await Factory.build('user', { id: 'invite-host', name: 'Host' })
      await Factory.build('user', { id: 'invited-user', name: 'Invited' })
    })

    // The personal-link branch. Redeeming the same link from an EXISTING account deliberately
    // does nothing (that case is covered through the mutation); on signup it is what connects the
    // brand-new account to the person who invited them — mutual FOLLOWS, plus the INVITED edge
    // the invite statistics count.
    it('follows host and new user to each other for a personal invite link', async () => {
      await database.write({
        query: `MATCH (host:User { id: 'invite-host' })
                MERGE (host)-[:GENERATED]->(:InviteCode { code: 'PERS01' })`,
      })

      await expect(redeemInviteCode(contextFor('invited-user'), 'PERS01', true)).resolves.toBe(true)

      const records = await codesOf(`
        MATCH (host:User { id: 'invite-host' }), (user:User { id: 'invited-user' })
        RETURN exists((host)-[:INVITED]->(user)) AS invited,
               exists((host)-[:FOLLOWS]->(user)) AS hostFollows,
               exists((user)-[:FOLLOWS]->(host)) AS userFollows,
               exists((user)-[:REDEEMED]->(:InviteCode { code: 'PERS01' })) AS redeemed`)

      expect(records[0].toObject()).toEqual({
        invited: true,
        hostFollows: true,
        userFollows: true,
        redeemed: true,
      })
    })

    // The group-link branch differs from the personal one: it does NOT create follow edges, only
    // the membership — but on signup it still has to record who invited whom, which is the one
    // statement `newUser` switches on here.
    //
    // The group below is a bare node with no role definitions, which is also the mid-migration
    // state: where the membership lands then falls back to the TEMPLATE the group runs on
    // (`Group.template`, the one thing about the preset that is stored — the visibility itself is
    // derived from the roles and a group without them has none), so a deployment between the code
    // and its migration does not quietly turn invited people into applicants.
    it('records the invitation alongside the membership for a group invite link', async () => {
      await database.write({
        query: `MATCH (host:User { id: 'invite-host' })
                MERGE (group:Group { id: 'invite-group', template: 'public' })
                MERGE (host)-[:GENERATED]->(code:InviteCode { code: 'GRP001' })
                MERGE (code)-[:INVITES_TO]->(group)`,
      })

      published.mockClear()

      await expect(redeemInviteCode(contextFor('invited-user'), 'GRP001', true)).resolves.toBe(true)

      // Signing up through a group's link is joining it: open member lists follow.
      expect(published).toHaveBeenCalledWith(GROUP_MEMBERS_CHANGED, {
        groupMembersChanged: { groupId: 'invite-group' },
      })

      const records = await codesOf(`
        MATCH (host:User { id: 'invite-host' }), (user:User { id: 'invited-user' })
        RETURN exists((host)-[:INVITED]->(user)) AS invited,
               exists((host)-[:FOLLOWS]->(user)) AS hostFollows,
               head([(user)-[m:MEMBER_OF]->(:Group { id: 'invite-group' }) | m.role]) AS role`)

      expect(records[0].toObject()).toEqual({
        invited: true,
        hostFollows: false,
        role: 'usual',
      })
    })

    // The same link into a group whose door is SHUT to strangers. An invitation is the
    // approval, so it does not land the invited person in a waiting room — which is what it
    // used to do, in the one kind of group where an invitation is the only way in at all.
    it('lands an invited person as a member even where strangers must ask', async () => {
      await database.write({
        query: `MATCH (host:User { id: 'invite-host' })
                MERGE (group:Group { id: 'rights-group', template: 'closed' })
                MERGE (group)-[:HAS_GROUP_ROLE]->(role:GroupRole { id: 'rights-group:none' })
                SET role.name = 'none', role.permissions = $permissions
                MERGE (host)-[:GENERATED]->(code:InviteCode { code: 'GRP002' })
                MERGE (code)-[:INVITES_TO]->(group)`,
        variables: { permissions: JSON.stringify(['group.read', 'group.join.request']) },
      })

      await expect(redeemInviteCode(contextFor('invited-user'), 'GRP002', true)).resolves.toBe(true)

      const records = await codesOf(`
        MATCH (user:User { id: 'invited-user' })
        RETURN head([(user)-[m:MEMBER_OF]->(:Group { id: 'rights-group' }) | m.role]) AS role`)

      expect(records[0].get('role')).toBe('usual')
    })

    it('lands them as a member in an unlisted group, where there is no other way in', async () => {
      // The dead end this replaces: an unlisted group grants no join right, so the invitee
      // became an applicant holding nothing but `group.leave` — able to leave something they
      // could not see, waiting for an approval from the person who had already invited them.
      await database.write({
        query: `MATCH (host:User { id: 'invite-host' })
                MERGE (group:Group { id: 'secret-group', template: 'hidden' })
                MERGE (group)-[:HAS_GROUP_ROLE]->(role:GroupRole { id: 'secret-group:none' })
                SET role.name = 'none', role.permissions = '[]'
                MERGE (host)-[:GENERATED]->(code:InviteCode { code: 'GRP003' })
                MERGE (code)-[:INVITES_TO]->(group)`,
      })

      await expect(redeemInviteCode(contextFor('invited-user'), 'GRP003', true)).resolves.toBe(true)

      const records = await codesOf(`
        MATCH (user:User { id: 'invited-user' })
        RETURN head([(user)-[m:MEMBER_OF]->(:Group { id: 'secret-group' }) | m.role]) AS role`)

      expect(records[0].get('role')).toBe('usual')
    })

    // The code is read, then written apart from that read. A host invalidating it in between
    // (as invalidateInviteCode does: the expiry set to that moment) closes it for the write too.
    it('redeems nothing when the code is invalidated between its check and the write', async () => {
      await database.write({
        query: `MATCH (host:User { id: 'invite-host' })
                MERGE (group:Group { id: 'race-group', template: 'public' })
                MERGE (host)-[:GENERATED]->(code:InviteCode { code: 'GRP005' })
                MERGE (code)-[:INVITES_TO]->(group)`,
      })
      const racing: typeof database = {
        ...database,
        query: async (args) => {
          const read = await database.query(args)
          await database.write({
            query: `MATCH (code:InviteCode { code: 'GRP005' })
                    SET code.expiresAt = toString(datetime() - duration('PT1S'))`,
          })
          return read
        },
      }
      published.mockClear()

      await expect(
        redeemInviteCode({ ...contextFor('invited-user'), database: racing }, 'GRP005'),
      ).resolves.toBe(false)

      const records = await codesOf(`
        MATCH (user:User { id: 'invited-user' })
        RETURN exists((user)-[:REDEEMED]->(:InviteCode { code: 'GRP005' })) AS redeemed,
               exists((user)-[:MEMBER_OF]->(:Group { id: 'race-group' })) AS member`)

      expect(records[0].toObject()).toEqual({ redeemed: false, member: false })
      expect(published).not.toHaveBeenCalled()
    })

    describe('for somebody who is in the group already', () => {
      const roleAfterRedeeming = async (roleBefore: string) => {
        await database.write({
          query: `MATCH (host:User { id: 'invite-host' }), (invited:User { id: 'invited-user' })
                  MERGE (group:Group { id: 'asked-group', template: 'closed' })
                  MERGE (host)-[:GENERATED]->(code:InviteCode { code: 'GRP004' })
                  MERGE (code)-[:INVITES_TO]->(group)
                  MERGE (invited)-[m:MEMBER_OF]->(group)
                  SET m.role = $roleBefore, m.updatedAt = '2020-01-01T00:00:00.000Z'`,
          variables: { roleBefore },
        })
        await redeemInviteCode(contextFor('invited-user'), 'GRP004')
        const records = await codesOf(`
          MATCH (:User { id: 'invited-user' })-[m:MEMBER_OF]->(:Group { id: 'asked-group' })
          RETURN m.role AS role, m.updatedAt AS updatedAt`)
        return records[0].toObject() as { role: string; updatedAt: string }
      }

      it('lets in an applicant, whose invitation is the approval they were waiting for', async () => {
        const { role, updatedAt } = await roleAfterRedeeming('pending')

        expect(role).toBe('usual')
        expect(updatedAt).not.toBe('2020-01-01T00:00:00.000Z')
      })

      it('leaves a higher role exactly as it was', async () => {
        await expect(roleAfterRedeeming('admin')).resolves.toEqual({
          role: 'admin',
          updatedAt: '2020-01-01T00:00:00.000Z',
        })
      })
    })
  })
})

// Both fields resolve from `parent.code`, which is the InviteCode's id attribute. A parent
// without one reaches them whenever a projection did not select `code` — asking the database for
// `{code: null}` would scan every InviteCode and answer with an arbitrary one.
describe('InviteCode field resolvers for a parent without a code', () => {
  it('resolves invitedTo to null', async () => {
    await expect(
      inviteCodesResolvers.InviteCode.invitedTo({}, {}, contextFor('someone'), null),
    ).resolves.toBeNull()
  })

  it('resolves isValid to false', async () => {
    await expect(
      inviteCodesResolvers.InviteCode.isValid({}, {}, contextFor('someone'), null),
    ).resolves.toBe(false)
  })

  it('resolves allowsRegistration to false', async () => {
    // The stricter of the two answers: an unknown code must not be read as one that opens the
    // network's door.
    await expect(
      inviteCodesResolvers.InviteCode.allowsRegistration({}, {}, contextFor('someone'), null),
    ).resolves.toBe(false)
  })
})
