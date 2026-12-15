// Neo4j repository for group role definitions.
//
// Two node types, one shape: (:GroupRoleTemplate) holds the network-wide defaults per group
// type, (:GroupRole) the copy a single group owns, hanging off it via
// (:Group)-[:HAS_GROUP_ROLE]->(:GroupRole). Uniqueness is encoded in `id` —
// `<visibility>:<name>` and `<groupId>:<name>` — and enforced by the constraint the schema
// registry derives from the entity declarations. `permissions` is stored JSON-stringified,
// like Role.permissions.
//
// The editing paths at the bottom arrive with the mutations that call them — a repository
// function nobody calls is as dead as a permission nobody enforces.
import { roleHoldsPermission } from '@graphql/resolvers/helpers/groupAccessCypher'
import { sanitizeGroupPermissions } from '@src/groupPermission'

import { defaultTemplateFor } from './defaults'
import { ELEVATION_MINUTES } from './elevation'
import { nonMemberAccessFrom } from './nonMemberAccess'
import { parseStoredPermissions } from './storedPermissions'
import { NONE_ROLE, PENDING_ROLE } from './types'

import type { GroupRoleDefinition, GroupRoleTemplates } from './types'

type Statement = (args: {
  query: string
  variables?: Record<string, unknown>
}) => Promise<{ records: Array<{ get: (key: string) => unknown }> }>

/**
 * What this module needs of the database: a statement to read with and one to write with.
 * Structural, so the request's database context fits — and so does a running transaction
 * (see withinTransaction), which is how a caller makes several writes below ONE commit.
 */
interface DbContext {
  query: Statement
  write: Statement
}

/**
 * The bit of a Neo4j transaction this module needs. Structural rather than the driver's
 * own type, because the callback of `session.writeTransaction` is typed differently across
 * driver versions and all that is wanted here is "something I can run a statement on" —
 * which also makes the seeding path trivial to fake in a unit test.
 */
export interface RoleSeedTransaction {
  run: (
    query: string,
    parameters?: Record<string, unknown>,
  ) => Promise<{ records: Array<{ get: (key: string) => unknown }> }>
}

// Shared by both node types: the stored row, before the permission list is parsed.
interface RawRoleRow {
  name: string
  label: string | null
  system: boolean
  protected: boolean
  permissions: string
}

function toDefinition(row: RawRoleRow): GroupRoleDefinition {
  return {
    name: row.name,
    label: row.label,
    system: row.system,
    protected: row.protected,
    permissions: parseStoredPermissions(row.permissions),
  }
}

const rowOf = (record: { get: (key: string) => unknown }): RawRoleRow => ({
  name: record.get('name') as string,
  label: (record.get('label') as string | null) ?? null,
  system: Boolean(record.get('system')),
  protected: Boolean(record.get('protected')),
  permissions: (record.get('permissions') as string | null) ?? '[]',
})

const RETURN_ROLE_FIELDS = `r.name AS name, r.label AS label, r.system AS system,
          r.protected AS protected, r.permissions AS permissions`

// Copy the template's roles into a newly created group. Cypher only, so it joins the
// transaction that creates the group: a group that exists without roles is a group nobody
// can act in, and the two must therefore commit or fail together.
const COPY_TEMPLATE_CYPHER = `
  MATCH (g:Group {id: $groupId})
  MATCH (t:GroupRoleTemplate {template: $template})
  MERGE (g)-[:HAS_GROUP_ROLE]->(r:GroupRole {id: $groupId + ':' + t.name})
  ON CREATE SET r.groupId = $groupId,
                r.name = t.name,
                r.label = t.label,
                r.system = t.system,
                r.protected = t.protected,
                r.permissions = t.permissions,
                r.createdAt = $now,
                r.updatedAt = $now
  RETURN collect(r.name) AS names
`

const SEED_ROLES_CYPHER = `
  MATCH (g:Group {id: $groupId})
  UNWIND $roles AS role
  MERGE (g)-[:HAS_GROUP_ROLE]->(r:GroupRole {id: $groupId + ':' + role.name})
  ON CREATE SET r.groupId = $groupId,
                r.name = role.name,
                r.label = role.label,
                r.system = role.system,
                r.protected = role.protected,
                r.permissions = role.permissions,
                r.createdAt = $now,
                r.updatedAt = $now
`

const toRow = (role: GroupRoleDefinition) => ({
  name: role.name,
  label: role.label ?? null,
  system: role.system,
  protected: role.protected,
  permissions: JSON.stringify(role.permissions),
})

/** Every role one group defines, permission lists sanitised against the catalog. */
export async function readGroupRoles(
  db: DbContext,
  groupId: string,
): Promise<GroupRoleDefinition[]> {
  const result = await db.query({
    query: `MATCH (:Group {id: $groupId})-[:HAS_GROUP_ROLE]->(r:GroupRole)
            RETURN ${RETURN_ROLE_FIELDS}
            ORDER BY r.name ASC`,
    variables: { groupId },
  })
  return result.records.map((record) => toDefinition(rowOf(record)))
}

/** The network-wide templates, keyed by the template name. */
export async function readGroupRoleTemplates(db: DbContext): Promise<GroupRoleTemplates> {
  const result = await db.query({
    query: `MATCH (r:GroupRoleTemplate)
            RETURN r.template AS template, ${RETURN_ROLE_FIELDS}
            ORDER BY r.template ASC, r.name ASC`,
  })
  const byTemplate = new Map<string, GroupRoleDefinition[]>()
  for (const record of result.records) {
    const template = record.get('template') as string
    const roles = byTemplate.get(template) ?? []
    roles.push(toDefinition(rowOf(record)))
    byTemplate.set(template, roles)
  }
  return Object.fromEntries(byTemplate)
}

/**
 * Seed one template role — ON CREATE only, so an operator's edit is never reverted on
 * restart. The boot-seed path, mirroring seedRole() for the network roles.
 */
export async function seedGroupRoleTemplate(
  db: DbContext,
  template: string,
  role: GroupRoleDefinition,
  now: string,
): Promise<void> {
  await db.write({
    query: `MERGE (r:GroupRoleTemplate {id: $id})
            ON CREATE SET r.template = $template,
                          r.name = $name,
                          r.label = $label,
                          r.system = $system,
                          r.protected = $protected,
                          r.permissions = $permissions,
                          r.createdAt = $now,
                          r.updatedAt = $now`,
    variables: {
      id: `${template}:${role.name}`,
      template,
      name: role.name,
      label: role.label ?? null,
      system: role.system,
      protected: role.protected,
      permissions: JSON.stringify(role.permissions),
      now,
    },
  })
}

/**
 * Give a group its role definitions — ON CREATE per role, so running it again (a second
 * deployment, a re-run of the migration, a group created while the migration was already
 * going) adds what is missing and touches nothing that exists.
 *
 * One statement for the whole set: UNWIND rather than a write per role, because this runs
 * once per group in the migration and the round trips are what would make it slow.
 */
const NONE_ROLE_PERMISSIONS_CYPHER = `
  MATCH (:Group {id: $groupId})-[:HAS_GROUP_ROLE]->(r:GroupRole {name: $noneRole})
  RETURN r.permissions AS permissions
`

const WRITE_NON_MEMBER_ACCESS_CYPHER = `
  MATCH (g:Group {id: $groupId})
  SET g.nonMemberRead = $nonMemberRead,
      g.nonMemberContentRead = $nonMemberContentRead,
      g.showMembers = $showMembers,
      g.nonMemberJoin = $nonMemberJoin
`

/**
 * A running transaction, as the db context the functions here take.
 *
 * Every function in this module writes through `db.write`, which is a transaction of its own
 * when `db` is the request's database context. Several of them in a row — the template, both
 * non-member roles, the mirrored columns — would then commit one by one, and a failure halfway
 * leaves a group whose stored template and rights disagree. Handed this instead, they all run
 * in the caller's transaction and commit or roll back together.
 */
export const withinTransaction = (transaction: RoleSeedTransaction): DbContext => ({
  query: async ({ query, variables }) => transaction.run(query, variables),
  write: async ({ query, variables }) => transaction.run(query, variables),
})

/** As much of the driver as opening one write transaction takes. */
export interface TransactionDriver {
  session: () => {
    writeTransaction: <T>(work: (transaction: RoleSeedTransaction) => Promise<T>) => Promise<T>
    close: () => Promise<void>
  }
}

/**
 * Run `work` in one write transaction when the context has a driver to open one with (the
 * server's database context), and on the context itself otherwise (a fake in a unit test).
 */
const inOneTransaction = async (
  db: DbContext & { driver?: TransactionDriver },
  work: (db: DbContext) => Promise<void>,
): Promise<void> => {
  if (!db.driver) {
    await work(db)
    return
  }
  const session = db.driver.session()
  try {
    await session.writeTransaction(async (transaction) => work(withinTransaction(transaction)))
  } finally {
    await session.close()
  }
}

/** A db context, as the runner the seeding path already speaks. */
const runnerFor = (db: DbContext): RoleSeedTransaction => ({
  run: async (query, variables) => db.write({ query, variables }),
})

/**
 * Recompute a group's derived non-member access from its `none` role (see ./nonMemberAccess).
 *
 * Takes the runner rather than a db context, so seeding can do this inside the very
 * transaction that writes the roles: a group whose roles exist while its derived columns do
 * not would be missing from the list it belongs in and from every feed.
 */
export async function syncNonMemberAccess(
  run: RoleSeedTransaction,
  groupId: string,
): Promise<void> {
  const result = await run.run(NONE_ROLE_PERMISSIONS_CYPHER, { groupId, noneRole: NONE_ROLE })
  const row = result.records[0]
  if (!row) {
    // No non-member role to mirror. Writing "nothing is open to a stranger" here would be a
    // statement this function is not entitled to make: a group whose roles are not seeded yet
    // would silently go invisible to everybody, where the queries' coalesce fallback reads it
    // as its TYPE says. Leaving the columns alone keeps that fallback in charge until the roles
    // exist — which seedRolesForGroupsWithoutRoles() makes sure of on the next boot.
    return
  }
  // A malformed list reads as empty, which is the safe answer for a damaged row.
  const access = nonMemberAccessFrom(parseStoredPermissions(row.get('permissions') as string))
  // The VISIBILITY is not written here, and is not stored at all: it is a function of two of
  // these very columns (privacyLevelFrom / the `visibilityOf` expression in Cypher), so a
  // column for it would be a third copy of the same two bits — one a direct write or a restore
  // could leave disagreeing with the rights it claims to describe.
  await run.run(WRITE_NON_MEMBER_ACCESS_CYPHER, { groupId, ...access })
}

// Who is in a group's chat room: every membership whose role holds `group.chat.read` — or
// `group.chat.write`, which implies it, should a list ever have been stored without the
// implication. The non-member role never takes part: it has no MEMBER_OF edge to match, and the
// chat rights are moot on it (MEMBER_ONLY_RIGHTS).
//
// Restricted to one user when `$userId` is given (a membership changed), the whole group
// otherwise (a role changed). Edges are removed first and added second, so one statement
// leaves the room exactly as the rights say, whichever way they moved.
//
// It starts by taking the group's write lock (a property written and removed at once), held
// until the transaction ends. Both callers — a membership change and a role edit — write first
// and sync second; each sync then reads what the other has COMMITTED, as the other one's lock
// makes it wait for that. Without it, the two could each read the other's old state and leave
// an edge a revoked read right should have taken away.
const SYNC_GROUP_CHAT_ROOM_CYPHER = `
  MATCH (lock:Group {id: $groupId})
  SET lock.chatSyncLock = true
  REMOVE lock.chatSyncLock
  WITH lock
  MATCH (room:Room)-[:ROOM_FOR]->(g:Group {id: $groupId})
  OPTIONAL MATCH (participant:User)-[chatsIn:CHATS_IN]->(room)
  WHERE ($userId IS NULL OR participant.id = $userId)
    AND NOT EXISTS {
      MATCH (participant)-[membership:MEMBER_OF]->(g),
            (g)-[:HAS_GROUP_ROLE]->(role:GroupRole)
      WHERE role.name = membership.role
        AND (${roleHoldsPermission('role', 'group.chat.read')}
          OR ${roleHoldsPermission('role', 'group.chat.write')})
    }
  DELETE chatsIn
  WITH DISTINCT room, g
  MATCH (reader:User)-[membership:MEMBER_OF]->(g),
        (g)-[:HAS_GROUP_ROLE]->(role:GroupRole)
  WHERE ($userId IS NULL OR reader.id = $userId)
    AND role.name = membership.role
    AND (${roleHoldsPermission('role', 'group.chat.read')}
      OR ${roleHoldsPermission('role', 'group.chat.write')})
  MERGE (reader)-[:CHATS_IN]->(room)
`

/**
 * Make a group's chat room follow the right to read it.
 *
 * The CHATS_IN edge is what every chat path reads by — the room list, the messages, the unread
 * count, the live updates and the notification e-mails — so it is the edge, not each of those
 * paths, that has to agree with `group.chat.read`. It used to follow the role NAME (every role
 * but `pending`), which made the right a write right only: a member without it still read
 * everything.
 *
 * A group without a room yet has nothing to sync; CreateGroupRoom calls this once it exists.
 * Takes the runner, like syncNonMemberAccess, so a membership change can do it in its own
 * transaction.
 */
export async function syncGroupChatRoom(
  run: RoleSeedTransaction,
  groupId: string,
  userId: string | null = null,
): Promise<void> {
  await run.run(SYNC_GROUP_CHAT_ROOM_CYPHER, { groupId, userId })
}

/**
 * Give a brand-new group its roles, inside the caller's transaction.
 *
 * Copies the stored (:GroupRoleTemplate) set for the group's type, so an operator's edits to
 * the templates are what a new group starts from. Falls back to the code defaults when no
 * template exists at all — the state of a freshly wiped database, which is every test run
 * after cleanDatabase(); without the fallback a group created there would have no roles and
 * nobody could do anything in it.
 */
export async function seedRolesForNewGroup(
  transaction: RoleSeedTransaction,
  groupId: string,
  template: string,
  now: string,
): Promise<void> {
  await transaction.run(`MATCH (g:Group {id: $groupId}) SET g.template = $template`, {
    groupId,
    template,
  })
  const copied = await transaction.run(COPY_TEMPLATE_CYPHER, { groupId, template, now })
  const names = (copied.records[0]?.get('names') as string[] | undefined) ?? []
  if (names.length > 0) {
    await syncNonMemberAccess(transaction, groupId)
    return
  }
  const fallback = defaultTemplateFor(template)
  if (!fallback) {
    // Unreachable through the API (the visibility comes from the GraphQL enum, and every enum
    // value names a template — asserted in defaults.spec.ts). Left as a throw rather than a
    // silent skip so a fourth template shows up here instead of as a group without rights.
    throw new Error(`No group role template named '${template}'`)
  }
  await transaction.run(SEED_ROLES_CYPHER, {
    groupId,
    now,
    roles: fallback.map(toRow),
  })
  await syncNonMemberAccess(transaction, groupId)
}

/** How many members carry each role of a group. `none` never appears: it is the absence of an edge. */
export async function memberCountsByRole(
  db: DbContext,
  groupId: string,
): Promise<Map<string, number>> {
  const result = await db.query({
    query: `MATCH (:User)-[m:MEMBER_OF]->(:Group {id: $groupId})
            RETURN m.role AS roleName, toString(count(*)) AS count`,
    variables: { groupId },
  })
  return new Map(
    result.records.map((record) => [
      record.get('roleName') as string,
      Number.parseInt(record.get('count') as string, 10),
    ]),
  )
}

/** Create or replace one role of a group. */
export async function writeGroupRole(
  db: DbContext,
  groupId: string,
  role: GroupRoleDefinition,
  actor: string,
  now: string,
): Promise<void> {
  await db.write({
    query: `MATCH (g:Group {id: $groupId})
            MERGE (g)-[:HAS_GROUP_ROLE]->(r:GroupRole {id: $groupId + ':' + $name})
            ON CREATE SET r.createdAt = $now, r.groupId = $groupId, r.name = $name
            SET r.label = $label,
                r.system = $system,
                r.protected = $protected,
                r.permissions = $permissions,
                r.updatedAt = $now,
                r.updatedBy = $actor`,
    variables: {
      groupId,
      name: role.name,
      label: role.label ?? null,
      system: role.system,
      protected: role.protected,
      permissions: JSON.stringify(role.permissions),
      actor,
      now,
    },
  })
  if (role.name === NONE_ROLE) {
    await syncNonMemberAccess(runnerFor(db), groupId)
  }
  await syncGroupChatRoom(runnerFor(db), groupId)
}

/**
 * Rename a role in place AND move the memberships pointing at it.
 *
 * This is where the group layer differs from the network one: a HAS_ROLE edge references the
 * role NODE, so renaming a network role leaves its members alone — a membership names its group
 * role by STRING, so a rename that forgot the edges would turn every member of that role into
 * someone holding a role that does not exist (and, failing closed, holding nothing).
 */
export async function renameGroupRole(
  db: DbContext,
  groupId: string,
  oldName: string,
  newName: string,
  actor: string,
  now: string,
): Promise<void> {
  await db.write({
    query: `MATCH (g:Group {id: $groupId})-[:HAS_GROUP_ROLE]->(r:GroupRole {name: $oldName})
            SET r.id = $groupId + ':' + $newName,
                r.name = $newName,
                r.updatedAt = $now,
                r.updatedBy = $actor
            WITH g
            MATCH (:User)-[m:MEMBER_OF]->(g)
            WHERE m.role = $oldName
            SET m.role = $newName, m.updatedAt = $now`,
    variables: { groupId, oldName, newName, actor, now },
  })
}

/** Delete a role and move its members to another one, in a single statement. */
export async function deleteGroupRole(
  db: DbContext,
  groupId: string,
  name: string,
  reassignTo: string,
  now: string,
): Promise<void> {
  await db.write({
    query: `MATCH (g:Group {id: $groupId})-[:HAS_GROUP_ROLE]->(r:GroupRole {name: $name})
            WITH g, r
            OPTIONAL MATCH (:User)-[m:MEMBER_OF]->(g)
            WHERE m.role = $name
            SET m.role = $reassignTo, m.updatedAt = $now
            WITH r
            DETACH DELETE r`,
    variables: { groupId, name, reassignTo, now },
  })
  // Its members now hold the role they were moved to, which may read the chat or not.
  await syncGroupChatRoom(runnerFor(db), groupId)
}

/**
 * Put a group's roles back on a template.
 *
 * Roles the template does not have are dropped and their members moved to `fallbackRoleName`
 * — otherwise a reset would leave memberships pointing at names that no longer exist. The
 * roles the template does have are overwritten, so an edited `usual` returns to the default.
 */
export async function replaceGroupRoles(
  db: DbContext,
  groupId: string,
  roles: readonly GroupRoleDefinition[],
  fallbackRoleName: string,
  actor: string,
  now: string,
): Promise<void> {
  const keep = roles.map((role) => role.name)
  await db.write({
    query: `MATCH (g:Group {id: $groupId})-[:HAS_GROUP_ROLE]->(r:GroupRole)
            WHERE NOT r.name IN $keep
            WITH g, collect(r) AS obsolete, [role IN collect(r) | role.name] AS obsoleteNames
            OPTIONAL MATCH (:User)-[m:MEMBER_OF]->(g)
            WHERE m.role IN obsoleteNames
            SET m.role = $fallbackRoleName, m.updatedAt = $now
            WITH obsolete
            UNWIND obsolete AS role
            DETACH DELETE role`,
    variables: { groupId, keep, fallbackRoleName, now },
  })
  for (const role of roles) {
    await writeGroupRole(db, groupId, role, actor, now)
  }
}

/**
 * Re-apply a visibility's template to the roles that say what OUTSIDERS may do.
 *
 * Changing the type IS a change to exactly that question — `closed` means "the profile, not the
 * content", `hidden` means "nothing at all" — so the switch WRITES those rights instead of
 * being consulted at read time. Without this, a group switched from public to closed would
 * keep a non-member role that still reads everything, and the switch would do nothing.
 *
 * Only `none` and `pending` are touched. What the group granted its own members, and any role
 * it invented, is its own business and survives the switch — as does a label it gave these two.
 */
export async function applyTemplateToNonMemberRoles(
  db: DbContext,
  groupId: string,
  template: string,
  actor: string,
  now: string,
): Promise<void> {
  // Applying a template is also a statement about which one the group runs on from now on.
  await db.write({
    query: `MATCH (g:Group {id: $groupId}) SET g.template = $template`,
    variables: { groupId, template },
  })
  const definitions = defaultTemplateFor(template)
  if (!definitions) {
    // Unreachable through the API: the visibility comes from the GraphQL enum and every value
    // names a template (asserted in defaults.spec.ts). Leaving the roles untouched is the safe
    // arm — it keeps the group as it was rather than opening it.
    return
  }
  const existing = await readGroupRoles(db, groupId)
  // Filtering the template rather than looking each name up in it: every template has both
  // roles (the drift guard in defaults.spec.ts says so), so a "role missing from the template"
  // arm would be code no test can reach.
  const nonMemberRoles = definitions.filter(
    (role) => role.name === NONE_ROLE || role.name === PENDING_ROLE,
  )
  for (const fromTemplate of nonMemberRoles) {
    await writeGroupRole(
      db,
      groupId,
      {
        ...fromTemplate,
        label: existing.find((role) => role.name === fromTemplate.name)?.label ?? null,
      },
      actor,
      now,
    )
  }
}

/**
 * Mark a group as having customised its roles (concept E12).
 *
 * Only the FIRST edit is recorded: the timestamp is what the "apply the template to groups that
 * never touched their roles" admin action selects by, so it must not move every time somebody
 * flips a checkbox.
 */
/**
 * The group runs on its template again, unedited — after its roles were reset to it. Without
 * this, a group that was once customised would be left out of every later
 * applyGroupRoleTemplates, although it holds exactly what the template says.
 */
export async function markGroupRolesUncustomized(db: DbContext, groupId: string): Promise<void> {
  await db.write({
    query: `MATCH (g:Group {id: $groupId}) REMOVE g.rolesCustomizedAt`,
    variables: { groupId },
  })
}

export async function markGroupRolesCustomized(
  db: DbContext,
  groupId: string,
  now: string,
): Promise<void> {
  await db.write({
    query: `MATCH (g:Group {id: $groupId})
            WHERE g.rolesCustomizedAt IS NULL
            SET g.rolesCustomizedAt = $now`,
    variables: { groupId, now },
  })
}

/**
 * Switch `group.members.read` on the group's non-member role — the right that the deprecated
 * `showMembers` setting is really about.
 *
 * Kept as its own narrow function rather than going through writeGroupRole: the setting lives in
 * the group form, not in the rights matrix, and it must not overwrite whatever else the group
 * granted its non-members.
 */
export async function setNonMemberMemberListAccess(
  db: DbContext,
  groupId: string,
  allowed: boolean,
  now: string,
): Promise<void> {
  const roles = await readGroupRoles(db, groupId)
  const none = roles.find((role) => role.name === 'none')
  if (!none) {
    return
  }
  const has = none.permissions.includes('group.members.read')
  if (has === allowed) {
    return
  }
  const permissions = allowed
    ? [...none.permissions, 'group.members.read' as const]
    : none.permissions.filter((key) => key !== 'group.members.read')
  await db.write({
    query: `MATCH (:Group {id: $groupId})-[:HAS_GROUP_ROLE]->(r:GroupRole {name: 'none'})
            SET r.permissions = $permissions, r.updatedAt = $now`,
    variables: { groupId, permissions: JSON.stringify(sanitizeGroupPermissions(permissions)), now },
  })
  await syncNonMemberAccess(runnerFor(db), groupId)
}

/**
 * A group that predates the roles and had its member list opened (`showMembers`, the setting
 * before the rights existed) keeps it open: its non-member role gets `group.members.read`.
 *
 * Only where outsiders can see the group at all. On a hidden group the right would be stored
 * without `group.read` and hand its members to anybody who knows the group's id — a member list
 * nobody can find was not open, whatever the old flag said. (GroupMembers now asks for both
 * rights as well; this keeps the stored list from claiming otherwise.)
 */
async function keepMemberListOpen(db: DbContext, groupId: string, now: string): Promise<void> {
  const none = (await readGroupRoles(db, groupId)).find((role) => role.name === NONE_ROLE)
  if (!none?.permissions.includes('group.read')) {
    return
  }
  await setNonMemberMemberListAccess(db, groupId, true, now)
}

const GROUPS_WITHOUT_ROLES_CYPHER = `
  MATCH (g:Group)
  WHERE NOT (g)-[:HAS_GROUP_ROLE]->(:GroupRole)
  // Which template to seed from is the group's own, stored, because — unlike its visibility —
  // nothing derives it. A row from before the templates still carries its groupType, whose
  // values ARE the template names (a restored dump, a group created by an instance that had not
  // been upgraded yet) — that keeps it as private as it was. A row that has lost both is seeded
  // from the most private template: a group nobody can read is repairable, one accidentally
  // opened is not.
  RETURN g.id AS groupId, coalesce(g.template, g.groupType, 'hidden') AS template,
         coalesce(g.showMembers, false) AS showMembers
`

/**
 * Give every group that has NO role definitions the template for its type.
 *
 * The invariant this repairs is "a group always has its roles": they are written in the same
 * transaction as the group itself, and a migration seeded the ones that predate them. Neither
 * covers a database restored from an older dump, a group created while the migration had not
 * run, or a row deleted by hand — and a group without roles is one where the shield lets
 * nobody do anything, including its own owner.
 *
 * Runs on boot, right after the template seeding it depends on (a group copies the templates).
 * Idempotent, and bounded by the number of groups in that state — normally zero, so one scan.
 */
export async function seedRolesForGroupsWithoutRoles(
  db: DbContext & { driver?: TransactionDriver },
  now: string,
): Promise<{ seeded: string[]; skipped: string[] }> {
  const result = await db.query({ query: GROUPS_WITHOUT_ROLES_CYPHER, variables: {} })
  const seeded: string[] = []
  const skipped: string[] = []
  for (const record of result.records) {
    const groupId = record.get('groupId') as string
    const template = record.get('template') as string
    // A name the code has no template for is reported rather than thrown: one odd row must not
    // stop a deployment, and leaving it alone changes nothing about it.
    if (!defaultTemplateFor(template)) {
      skipped.push(groupId)
      continue
    }
    // One commit per group: its roles, its member list, and its chat room (a group that had a
    // room before it had roles — a restored dump — now follows the roles it was just given).
    // Committed one by one, a crash after the roles would leave the room unsynced, and the
    // next boot, finding roles, would not come back to it.
    await inOneTransaction(db, async (group) => {
      await seedRolesForNewGroup(runnerFor(group), groupId, template, now)
      if (record.get('showMembers') === true) {
        await keepMemberListOpen(group, groupId, now)
      }
      await syncGroupChatRoom(runnerFor(group), groupId)
    })
    seeded.push(groupId)
  }
  return { seeded, skipped }
}

/** Write one template role, creating it when it is not there yet (the admin edit path). */
export async function writeGroupRoleTemplate(
  db: DbContext,
  template: string,
  role: GroupRoleDefinition,
  actor: string,
  now: string,
): Promise<void> {
  await db.write({
    query: `MERGE (r:GroupRoleTemplate {id: $id})
            ON CREATE SET r.createdAt = $now, r.template = $template, r.name = $name
            SET r.label = $label,
                r.system = $system,
                r.protected = $protected,
                r.permissions = $permissions,
                r.updatedAt = $now,
                r.updatedBy = $actor`,
    variables: {
      id: `${template}:${role.name}`,
      template,
      name: role.name,
      label: role.label ?? null,
      system: role.system,
      protected: role.protected,
      permissions: JSON.stringify(role.permissions),
      actor,
      now,
    },
  })
}

/**
 * The groups that still run on their template untouched, keyed by that template.
 *
 * By TEMPLATE, not by visibility: two templates can derive to the same visibility (`channel` is
 * public), and what an apply reaches is the groups created from one particular preset.
 *
 * `rolesCustomizedAt IS NULL` is the whole criterion (concept E12): a group that edited its own
 * roles is never overwritten by a network default, however tempting a bulk update is.
 */
export interface GroupsOfTemplate {
  /** The groups on that template whose roles nobody has edited — what an apply would reach. */
  untouchedIds: string[]
  /** How many groups run on it at all, so a count can be read as a share. */
  total: number
}

export async function untouchedGroupIdsByTemplate(
  db: DbContext,
): Promise<Map<string, GroupsOfTemplate>> {
  // Both numbers in one statement: "4 untouched" means nothing without "of how many", and two
  // queries could answer about two different moments.
  const result = await db.query({
    // Grouped by the TEMPLATE a group runs on, not by what its rights currently derive to: a
    // group created from `closed` and later opened up still runs on that template, and this
    // counts the groups an `applyGroupRoleTemplates` would reach.
    query: `MATCH (g:Group)
            RETURN coalesce(g.template, g.groupType, 'hidden') AS template,
                   collect(CASE WHEN g.rolesCustomizedAt IS NULL THEN g.id END) AS ids,
                   toString(count(g)) AS total`,
  })
  return new Map(
    result.records.map((record) => [
      record.get('template') as string,
      {
        // `collect` keeps a null per non-matching row in Neo4j 4.4, so they are dropped here.
        untouchedIds: (record.get('ids') as (string | null)[]).filter(
          (id): id is string => id !== null,
        ),
        // Counted as a string in Cypher, as everywhere else here: a Neo4j integer is not a
        // JS number and GraphQL wants one.
        total: parseInt(record.get('total') as string, 10),
      },
    ]),
  )
}

/** The live elevation of one viewer in one group, or null when there is none (./elevation.ts). */
export async function readElevation(
  db: DbContext,
  groupId: string,
  userId: string,
): Promise<{ groupId: string; expiresAt: string; reason: string | null } | null> {
  const result = await db.query({
    query: `MATCH (:User {id: $userId})-[e:ELEVATED_IN]->(:Group {id: $groupId})
            WHERE e.expiresAt > datetime()
            RETURN toString(e.expiresAt) AS expiresAt, e.reason AS reason`,
    variables: { groupId, userId },
  })
  const row = result.records[0]
  return row
    ? {
        groupId,
        expiresAt: row.get('expiresAt') as string,
        reason: (row.get('reason') as string | null) ?? null,
      }
    : null
}

/**
 * Pick up the network rights in one group for a while. MERGE rather than CREATE: asking twice
 * extends the same record instead of leaving two, and the reason of the latest ask is the one
 * that stands.
 */
export async function writeElevation(
  db: DbContext,
  groupId: string,
  userId: string,
  reason: string | null,
): Promise<{ groupId: string; expiresAt: string; reason: string | null }> {
  const result = await db.write({
    query: `MATCH (u:User {id: $userId}), (g:Group {id: $groupId})
            MERGE (u)-[e:ELEVATED_IN]->(g)
            SET e.createdAt = datetime(),
                e.expiresAt = datetime() + duration({minutes: $minutes}),
                e.reason = $reason
            RETURN toString(e.expiresAt) AS expiresAt`,
    variables: { groupId, userId, reason, minutes: ELEVATION_MINUTES },
  })
  const row = result.records[0]
  if (!row) {
    throw new Error(`Cannot elevate in ${groupId}: no such group or user`)
  }
  return { groupId, expiresAt: row.get('expiresAt') as string, reason }
}

/** Put them down again. Answers whether there was anything to put down. */
export async function clearElevation(
  db: DbContext,
  groupId: string,
  userId: string,
): Promise<boolean> {
  const result = await db.write({
    query: `MATCH (:User {id: $userId})-[e:ELEVATED_IN]->(:Group {id: $groupId})
            WITH e, count(e) AS found
            DELETE e
            RETURN toString(found) AS found`,
    variables: { groupId, userId },
  })
  return (result.records[0]?.get('found') as string | undefined) !== undefined
}

/**
 * Which template a group runs on: a row from before the templates by its `groupType` (whose
 * values are the template names), and the strictest one for a row that has neither.
 */
export async function readGroupTemplate(db: DbContext, groupId: string): Promise<string> {
  const result = await db.query({
    query: `MATCH (g:Group {id: $groupId})
            RETURN coalesce(g.template, g.groupType, 'hidden') AS template`,
    variables: { groupId },
  })
  return (result.records[0]?.get('template') as string | undefined) ?? 'hidden'
}

/**
 * Record which template the group runs on now.
 *
 * Written whenever a whole template is put on a group, because that is the question
 * `untouchedGroupIdsByTemplate` answers for the admin area: "how many groups would this edit
 * reach". A group given the channel template and still recorded as `public` would be counted
 * under the wrong one and silently rewritten by an edit meant for somebody else.
 */
export async function writeGroupTemplate(
  db: DbContext,
  groupId: string,
  template: string,
): Promise<void> {
  await db.write({
    query: `MATCH (g:Group {id: $groupId}) SET g.template = $template`,
    variables: { groupId, template },
  })
}
