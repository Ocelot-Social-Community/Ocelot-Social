/* eslint-disable @typescript-eslint/no-unsafe-argument */

/* eslint-disable @typescript-eslint/no-unsafe-return */
/* eslint-disable @typescript-eslint/require-await */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */

import { allow, and, deny, guard, or, rule } from 'graphql-guard'

import CONFIG from '@config/index'
import { Errors } from '@graphql/errorRegistry'
import { AppError } from '@graphql/errors'
import { viewerOutranksRole, viewerOutranksUser } from '@graphql/resolvers/helpers/actOnHierarchy'
import {
  elevatedIn,
  memberRoleHolds,
  nonMemberReadsContent,
  optionalMemberRoleMatch,
  visibilityOf,
} from '@graphql/resolvers/helpers/groupAccessCypher'
import {
  assignmentError,
  roleAssignmentRefusal,
} from '@graphql/resolvers/helpers/networkRoleAuthority'
import { inviteCodeAllowsRegistration } from '@graphql/resolvers/inviteCodes'
import {
  coversRole,
  createPermissionForLevel,
  isMorePrivate,
  mayAssignGroupRole,
  mayRemoveGroupMember,
  NONE_ROLE,
  templateVisibility,
} from '@src/groupRole'
import { isPermissionAvailable } from '@src/permission'

import type { Context } from '@src/context'
import type { GroupPermissionKey } from '@src/groupPermission'
import type { GroupPrivacyLevel } from '@src/groupRole'
import type { GroupAuthorization } from '@src/groupRole/requestScope'
import type { PermissionKey } from '@src/permission'
import type { GraphQLSchema } from 'graphql'
import type { Options, Rules } from 'graphql-guard'

const debug = !!CONFIG.DEBUG

const isAuthenticated = rule({
  cache: 'contextual',
})(async (_parent, _args, ctx, _info) => {
  return !!ctx?.user?.id
})

// Generic permission gate. Reads the per-request effective permission set that
// the context resolves from the user's roles (RoleService). This REPLACES the
// former role-string checks (isAdmin / isModerator): the operation→permission
// mapping below stays in code (under review), only role→permission is dynamic
// data. The permission argument is typed against the catalog, so a typo or a
// removed key is a compile-time error (the shield→catalog drift guard).
// The single source of truth for "does this request currently hold this permission":
// the right must be in the resolved effective set AND its runtime feature gate (if any)
// must be open — e.g. apiKey.create needs the apiKeysEnabled policy. Couples the right to
// its env/policy flag in one place so every caller inherits identical semantics.
const hasPermissionEffective = (ctx: Context, permission: PermissionKey): boolean =>
  ctx.effectivePermissions.has(permission) && isPermissionAvailable(permission, ctx)

const hasPermission = (permission: PermissionKey) =>
  rule({ cache: 'contextual' })(async (_parent, _args, ctx: Context) =>
    hasPermissionEffective(ctx, permission),
  )

// Flat per-visibility creation rights (mirrors videoCall.create_*): creating a group that can
// be seen that far needs exactly that permission, independent of the others.
// The argument is a VISIBILITY, never a template name — a template derives to one (`channel` to
// `public`), and what creating costs is about the group that comes out, not about which preset
// it was made from.
// Exported for the drift test in permissionsMiddleware.spec.ts, which asserts that EVERY value of
// the GroupVisibility enum still maps to a permission. That is what the `default` below is for: a
// fourth visibility added to the schema and not to this switch must be refused, not created.
export const groupCreatePermissionFor = (visibility: string): PermissionKey | null => {
  switch (visibility) {
    case 'public':
      return 'group.create_public'
    case 'closed':
      return 'group.create_closed'
    case 'hidden':
      return 'group.create_hidden'
    default:
      return null
  }
}
/** The visibility a request asks for, where it asks for one at all. */
const requestedVisibility = (args: Record<string, unknown>): string | null =>
  (args.visibility as string | null) ?? null

const canCreateGroup = rule({ cache: 'no_cache' })(async (_parent, args, ctx: Context) => {
  // The create rights are gated by the feature; said here, as `groupsEnabled` says it elsewhere.
  if (!ctx.policy.getEffective('groupsEnabled')) {
    return new AppError(Errors.GROUPS_FEATURE_DISABLED)
  }
  // `template` is a free String — the set of templates is runtime data, not an enum — so an
  // unknown name is a possible request and gets said back as one. "Not Authorised" for a typo
  // would send somebody looking for a missing right instead of a missing template.
  const visibility = await templateVisibility(ctx.database, args.template as string)
  if (!visibility) {
    return new AppError(Errors.GROUP_TEMPLATE_NAME_UNKNOWN, { template: String(args.template) })
  }
  // What creating costs is read off the VISIBILITY the template derives to, not off its name:
  // a `channel` is a public group, and making one has to cost `group.create_public`.
  const permission = groupCreatePermissionFor(visibility)
  // Same check as hasPermission(), but the permission depends on the chosen template, so it
  // can't be a static hasPermission() gate. group.create_* is gated by groupsEnabled, so
  // hasPermissionEffective also blocks creation when groups are off.
  return !!permission && hasPermissionEffective(ctx, permission)
})

const apiKeysEnabled = rule({ cache: 'contextual' })(async (
  _parent,
  _args,
  { policy }: Context,
) => {
  return policy.get('apiKeysEnabled')
})

// Editing/deleting a social-media link is owner-gated, not permission-gated, so it
// does not inherit the socialMediaEnabled gate via hasPermission() the way
// CreateSocialMedia (socialMedia.create) does. Combine this with isMySocialMedia so
// the whole feature — create, edit, delete — hangs off the one policy toggle.
const socialMediaEnabled = rule({ cache: 'contextual' })(async (
  _parent,
  _args,
  { policy }: Context,
) => {
  return policy.getEffective('socialMediaEnabled')
})

// The whole groups feature hangs off one policy toggle. Group creation is already gated
// via the group.create_* permissions (gatedBy groupsEnabled); this rule gates the rest —
// viewing/browsing groups and every group mutation that is NOT permission-based (join,
// leave, member management, invites, group rooms/calls) — so nothing group-related is
// reachable over the API while the feature is off. getEffective, so it also respects any
// (future) env dependency the policy declares.
//
// Refused with the reason rather than `false`: whether groups are on is no secret (the policy
// is public), and "Not Authorized!" would send somebody looking for a right they are missing.
const groupsEnabled = rule({ cache: 'contextual' })(
  async (_parent, _args, { policy }: Context) =>
    policy.getEffective('groupsEnabled') || new AppError(Errors.GROUPS_FEATURE_DISABLED),
)

// Gates the dev/test-only cache-resync trigger: db:reset/db:seed and the e2e harness
// must be able to call it when no users exist yet (right after a wipe), so it is open
// outside production and fully disabled in production. Prod cache resyncs are handled
// by the periodic resync (context/cacheResync.ts) or a restart, not this mutation.
const isNotProduction = rule({ cache: 'contextual' })(async () => !CONFIG.PRODUCTION)

const onlyYourself = rule({
  cache: 'no_cache',
})(async (_parent, args, context: Context, _info) => {
  return context.user?.id === args.id
})

const isMyOwn = rule({
  cache: 'no_cache',
})(async (parent, _args, { user }: Context, _info) => {
  return !!(user && user.id === parent.id)
})

const isMySocialMedia = rule({
  cache: 'no_cache',
})(async (_, args, context: Context) => {
  const { user } = context
  if (!user) {
    return false
  }
  // One question, one query: does an OWNED_BY edge run from this entry to the viewer? The
  // neode version loaded the node, serialised it with its eager `ownedBy` relation and then
  // compared an id out of that — three round trips for a boolean.
  const result = await context.database.query({
    query: `
      MATCH (socialMedia:SocialMedia {id: $id})-[:OWNED_BY]->(owner:User {id: $userId})
      RETURN count(owner) > 0 AS isMine
    `,
    variables: { id: args.id, userId: user.id },
  })
  return Boolean(result.records[0]?.get('isMine'))
})

// An invite code's bookkeeping — who redeemed it, how often, when it was made and runs out, the
// note its issuer wrote on it — belongs to whoever generated it. The code itself is public on
// purpose (validateInviteCode answers anybody holding it, so the registration screen can show
// who invites and into which group), which is why these fields cannot ride on how the code was
// reached: holding the code must not be enough to read its issuer's notes or its redeemers.
// Every legitimate path to them (User.inviteCodes, Group.inviteCodes, the generate/invalidate
// mutations) only ever hands the issuer their own codes, so nobody else needs them.
// `strict` caches per parent, so the five fields of one code cost one lookup.
const isOwnInviteCode = rule({
  cache: 'strict',
})(async (parent, _args, context: Context) => {
  const { user } = context
  const code = (parent as { code?: unknown } | null)?.code
  if (!user || typeof code !== 'string') {
    return false
  }
  const result = await context.database.query({
    query: `
      MATCH (:InviteCode {code: $code})<-[:GENERATED]-(generator:User {id: $userId})
      RETURN count(generator) > 0 AS isMine
    `,
    variables: { code, userId: user.id },
  })
  return Boolean(result.records[0]?.get('isMine'))
})

const isAuthor = rule({
  cache: 'no_cache',
})(async (_parent, args, { user, driver }: Context) => {
  if (!user) {
    return false
  }
  const { id: resourceId } = args
  const session = driver.session()
  const authorReadTxPromise = session.readTransaction(async (transaction) => {
    const authorTransactionResponse = await transaction.run(
      `
        MATCH (resource {id: $resourceId})<-[:WROTE]-(author {id: $userId})
        RETURN author
      `,
      { resourceId, userId: user.id },
    )
    return authorTransactionResponse.records.map((record) => record.get('author'))
  })
  try {
    const [author] = await authorReadTxPromise
    return !!author
  } finally {
    await session.close()
  }
})

const isDeletingOwnAccount = rule({
  cache: 'no_cache',
})(async (_parent, args, context: Context, _info) => {
  return context.user?.id === args.id
})

// Act-on hierarchy guard for per-user destructive actions (delete, disable): the actor may only
// act on a target whose role grants strictly less AUTHORITY than theirs (outranksInNetwork() —
// see role/authority.ts). Closes the privilege-escalation hole where a holder of
// user.delete.any / user.disable could act on a peer or a higher-privileged user (admin/owner).
//
// Takes the gating permission and checks it itself rather than leaving it to a sibling
// hasPermission() under `and`: only a holder of the right is told WHY the target is out of
// reach. `and` answers with the first custom error among ALL refusals, so a sibling check would
// not stop the explanation reaching somebody who may not act on anybody at all (and `chain`
// cannot run on this Node, see hasGroupPermission).
const canActOnTargetUser = (permission: PermissionKey) =>
  rule({ cache: 'no_cache' })(async (_parent, args, context: Context) => {
    if (!hasPermissionEffective(context, permission)) {
      return false
    }
    const targetId = args.id as string | undefined
    // Fail closed. Every mutation this rule is attached to today declares `id: ID!`, so the schema
    // makes this unreachable — it is here so that attaching the rule to a mutation whose target
    // argument is named differently DENIES rather than silently skipping the hierarchy check.
    /* v8 ignore next 3 -- unreachable while every guarded mutation declares a non-null id */
    if (!targetId) {
      return false
    }
    return (
      (await viewerOutranksUser(context, targetId)) ||
      new AppError(Errors.USER_ACTION_TARGET_NOT_OUTRANKED)
    )
  })

// The role mutations (#10485): `role.manage`, and then who acts on whom
// (resolvers/helpers/networkRoleAuthority.ts). Explained with a reason, because the admin pages
// only offer what passes and a refusal there means something changed underneath.
const canSetUserRole = rule({ cache: 'no_cache' })(async (_parent, args, context: Context) => {
  if (!hasPermissionEffective(context, 'role.manage')) {
    return false
  }
  const refusal = await roleAssignmentRefusal(
    context,
    args.userId as string,
    args.roleName as string,
  )
  return refusal ? assignmentError(refusal) : true
})

// Shaping roles — creating, changing, renaming, deleting — needs `role.manage` and nothing else:
// that right is for shaping every role but `owner` freely, removing rights included, and adding
// any right there is. RoleService keeps the anchors: `owner` cannot be changed, renamed or
// deleted, `user` cannot be renamed or deleted, and a role with members cannot be deleted.
// Whom a role is given to stays ranked (canSetUserRole).
const canShapeRoles = hasPermission('role.manage')

// Same hierarchy guard for the report `review` mutation, which can disable the
// reported resource. Only Users carry a role, so Posts/Comments pass through; a
// reported User is subject to the dominance rule (a moderator must not disable an
// admin/owner by reviewing a report against them).
const canModerateTargetUser = rule({ cache: 'no_cache' })(async (
  _parent,
  args,
  context: Context,
) => {
  const resourceId = args.resourceId as string | undefined
  // Same fail-closed guard as canActOnTargetUser: `review(resourceId: ID!)` makes it unreachable
  // through the schema, and it stays so a differently-named argument denies instead of passing.
  /* v8 ignore next 3 -- unreachable while review declares a non-null resourceId */
  if (!resourceId) {
    return false
  }
  // Self-review is a conflict-of-interest case, not a privilege-escalation one: you can
  // never strictly dominate your own permission set, so the dominance check below would
  // reject it with a generic "Not Authorized!". Let it pass here and leave it to
  // validateReview, which rejects self-review with the specific REVIEW_TARGET_IS_OWN
  // error. Self stays blocked — just by the rule that owns that concern.
  if (resourceId === context.user?.id) {
    return true
  }
  const result = await context.database.query({
    query: `MATCH (resource {id: $resourceId})
              OPTIONAL MATCH (resource)-[:HAS_ROLE]->(r:Role)
              RETURN 'User' IN labels(resource) AS isUser, coalesce(r.name, 'user') AS roleName`,
    variables: { resourceId },
  })
  const row = result.records[0]
  // Resource not found — let the resolver handle it; no user can be escalated.
  if (!row) {
    return true
  }
  if (!(row.get('isUser') as boolean)) {
    return true
  }
  // coalesce() in the statement above already guarantees a name, same as in
  // viewerOutranksUser.
  if (viewerOutranksRole(context, row.get('roleName') as string)) {
    return true
  }
  // Explained to a moderator only, for the reason given at canActOnTargetUser.
  return hasPermissionEffective(context, 'content.moderate')
    ? new AppError(Errors.USER_ACTION_TARGET_NOT_OUTRANKED)
    : false
})

// No blind moderation: a report whose subject sits in a group this moderator may not read is
// masked in the queue (concept E19), so deciding it would mean deciding about something they
// cannot see. A moderator holding group.content.read.any_<type> elevates in that group first
// (#10506) — or it is escalated to somebody who does.
const canReviewReportedContent = rule({ cache: 'no_cache' })(async (
  _parent,
  args,
  ctx: Context,
) => {
  const resourceId = args.resourceId as string | undefined
  if (!resourceId) {
    return false
  }
  const result = await ctx.database.query({
    // The same question the moderation queue asks when it decides what to blank (see
    // resolvers/reports.ts): the group's own answer first — it opened its content to
    // non-members, or this moderator's role in it grants reading — and only then the
    // per-type network right below, together with a live elevation in this group.
    query: `MATCH (resource {id: $resourceId})
            OPTIONAL MATCH (resource)-[:IN]->(direct:Group)
            OPTIONAL MATCH (resource)-[:COMMENTS]->(:Post)-[:IN]->(viaPost:Group)
            WITH coalesce(direct, viaPost) AS group
            ${optionalMemberRoleMatch('group', '$viewerId')}
            RETURN ${visibilityOf('group')} AS visibility,
                   (group IS NULL
                     OR ${nonMemberReadsContent('group')}
                     OR ${memberRoleHolds('group.content.read')}) AS readableHere,
                   ${elevatedIn('group', '$viewerId')} AS elevatedHere`,
    variables: { resourceId, viewerId: ctx.user?.id ?? null },
  })
  const record = result.records[0]
  const visibility = record?.get('visibility') as string | null
  if (!visibility || record?.get('readableHere') === true) {
    return true
  }
  return (
    record.get('elevatedHere') === true &&
    hasPermissionEffective(ctx, `group.content.read.any_${visibility}` as PermissionKey)
  )
})

// Holding any of the per-type administration rights is what opens the admin group list; the
// resolver then restricts the result to exactly those types.
const canAdministerSomeGroup = rule({ cache: 'contextual' })(async (_parent, _args, ctx: Context) =>
  ['public', 'closed', 'hidden'].some((visibility) =>
    hasPermissionEffective(ctx, `group.administer.any_${visibility}` as PermissionKey),
  ),
)

const noEmailFilter = rule({
  cache: 'no_cache',
})(async (_, args) => {
  return !('email' in args)
})

const publicRegistration = rule()(async (_parent, _args, context: Context) =>
  context.policy.get('publicRegistration'),
)

const inviteRegistration = rule()(async (_parent, args, context: Context) => {
  if (!context.policy.get('inviteRegistration')) {
    return false
  }
  const { inviteCode } = args
  // Registering with a code is the question here, not whether the code is alive: a group
  // invite without `group.invite.external` brings people INTO a group, it does not open the
  // network's door (E11).
  return inviteCodeAllowsRegistration(context, inviteCode)
})

// ─────────────────────────────────────────────────────────────────────────────────────────
// Group-scoped authorization.
//
// One rule for every group right — `hasGroupPermission(key, locator)` — where the locator
// says which argument carries the group. Explicit per entry rather than a chain of fallbacks,
// so the shield map states where the group comes from and a renamed argument cannot silently
// resolve through something else. The answer itself comes from context.groupAuthorization,
// which resolves a group once per request (see groupRole/requestScope.ts).

type GroupLocation =
  // A group was named and found: check the right against it.
  | { type: 'group'; authorization: GroupAuthorization }
  // An id was given but no group came back — deny, the operation cannot be authorized.
  | { type: 'notFound' }
  // Nothing named a group: the operation has no group context, so the network permission
  // alone decides (a post outside any group, a direct-message room).
  | { type: 'noGroup' }

type GroupLocator = (args: Record<string, unknown>, ctx: Context) => Promise<GroupLocation>

const stringArg = (args: Record<string, unknown>, name: string): string | null => {
  const value = args[name] // eslint-disable-line security/detect-object-injection -- name is a literal at every call site
  return typeof value === 'string' && value !== '' ? value : null
}

/** The group is named directly by an argument (`groupId`, or `id` on group operations). */
const byArg =
  (argument: string): GroupLocator =>
  async (args, ctx) => {
    const groupId = stringArg(args, argument)
    if (groupId === null) {
      return { type: 'noGroup' }
    }
    const authorization = await ctx.groupAuthorization.forGroup(groupId)
    return authorization ? { type: 'group', authorization } : { type: 'notFound' }
  }

/** The group is the one a post lives in. A post outside any group carries no group context. */
const byPost =
  (argument: string): GroupLocator =>
  async (args, ctx) => {
    const postId = stringArg(args, argument)
    if (postId === null) {
      return { type: 'noGroup' }
    }
    const authorization = await ctx.groupAuthorization.forPost(postId)
    return authorization ? { type: 'group', authorization } : { type: 'noGroup' }
  }

/**
 * The group a post lives in, for an operation that only exists for GROUP posts: a post that is
 * not there, or not in a group, is nothing it can be authorized on — rather than the "no group,
 * the network decides" that byPost answers for a comment.
 */
const byGroupPost =
  (argument: string): GroupLocator =>
  async (args, ctx) => {
    const location = await byPost(argument)(args, ctx)
    return location.type === 'noGroup' ? { type: 'notFound' } : location
  }

/** The group a chat room belongs to. A direct-message room belongs to none. */
const byRoom =
  (argument: string): GroupLocator =>
  async (args, ctx) => {
    const roomId = stringArg(args, argument)
    if (roomId === null) {
      return { type: 'noGroup' }
    }
    const authorization = await ctx.groupAuthorization.forRoom(roomId)
    return authorization ? { type: 'group', authorization } : { type: 'noGroup' }
  }

/**
 * A refusal is "Not Authorized!" by default, and deliberately so: why somebody may not act in a
 * group is mostly about that group — whether it exists, what its roles hold — which a stranger
 * must not be able to read off the answer.
 *
 * `refuseNonMember` names the one reason that gives nothing away: the actor has no membership.
 * It is given for a group that does not exist just the same, so the answer is no way to find out
 * whether a hidden group is there. A member who merely lacks the right still gets the default,
 * and so does a guest: the reason is only worth giving to somebody who could get a membership.
 * (Decided here rather than by ordering the rules: `and` answers with the first custom error
 * among ALL refusals.)
 */
const hasGroupPermission = (
  permission: GroupPermissionKey,
  locate: GroupLocator = byArg('groupId'),
  refuseNonMember?: () => AppError,
) =>
  rule({ cache: 'no_cache' })(async (_parent, args, ctx: Context) => {
    const location = await locate(args as Record<string, unknown>, ctx)
    const explain = ctx.user ? refuseNonMember : undefined
    if (location.type === 'notFound') {
      return explain?.() ?? false
    }
    if (location.type === 'noGroup') {
      return true
    }
    const { authorization } = location
    if (authorization.has(permission)) {
      return true
    }
    // With the feature off, no group right is held by anybody (gated in code). Some operations
    // cannot put `groupsEnabled` in front — posting to a room is a direct message just as well —
    // so the reason is given here, for the group the request turned out to be about.
    if (!ctx.policy.getEffective('groupsEnabled')) {
      return new AppError(Errors.GROUPS_FEATURE_DISABLED)
    }
    if (!authorization.isMember && explain) {
      return explain()
    }
    return false
  })

/** Field rules on the Group type: the group is the parent object. */
const parentHasGroupPermission = (permission: GroupPermissionKey) =>
  rule({ cache: 'no_cache' })(async (parent, _args, ctx: Context) => {
    const groupId = (parent as { id?: string } | null)?.id
    if (typeof groupId !== 'string') {
      return false
    }
    const authorization = await ctx.groupAuthorization.forGroup(groupId)
    return !!authorization && authorization.has(permission)
  })

// Setting the visibility writes the matching role template onto the group's non-member and
// applicant roles — so it asks for the right that governs roles, capped by the network right to
// CREATE a group that private (E10): switching is never a way around group.create_<visibility>.
/**
 * Creating a group-defined role is switched off for now (#10356).
 *
 * Returns the reason rather than `false`: graphql-guard passes an Error through as the
 * message, and "Not Authorized!" would send an owner looking for a right they are missing
 * instead of telling them the capability is not there yet.
 */
const groupRolesAreFixed = rule({ cache: 'no_cache' })(
  () => new AppError(Errors.GROUP_ROLE_CREATE_NOT_AVAILABLE),
)

/**
 * The deprecated `showMembers` argument of UpdateGroup is a write to the non-member role: it
 * adds or takes away `group.members.read` there. So it asks what editing that role asks —
 * `group.role.manage`, and, to open the list, holding the right oneself (the coverage rule of
 * updateGroupRole). It used to need only `group.settings.manage`, which admins hold and
 * `group.role.manage` they do not: a way to change a right without the right to change rights.
 *
 * Sending the value the group already has is not a change. Older clients post every field of
 * the form on every save, and demanding the right for an unchanged value would stop an admin
 * from renaming the group.
 */
const canChangeMemberListAccess = rule({ cache: 'no_cache' })(async (
  _parent,
  args,
  ctx: Context,
) => {
  if (args.showMembers === undefined || args.showMembers === null) {
    return true
  }
  const authorization = await ctx.groupAuthorization.forGroup(args.id)
  if (!authorization) {
    return false
  }
  // The deprecated argument means what it always meant: the member-list setting of a CLOSED
  // group (see UpdateGroup). The current form sends it on every save, so for any other group it
  // is no change and needs no right — or saving a public group's name would cost
  // `group.role.manage`. Opening a hidden group's list is refused by the resolver, with a reason.
  if ((requestedVisibility(args) ?? authorization.visibility) !== 'closed') {
    return true
  }
  const nonMember = await ctx.groupAuthorization.rolePermissions(args.id, NONE_ROLE)
  const open = nonMember?.has('group.members.read') ?? false
  if (open === (args.showMembers === true)) {
    return true
  }
  if (!authorization.has('group.role.manage')) {
    return false
  }
  return args.showMembers !== true || authorization.has('group.members.read')
})

const canChangeVisibility = rule({ cache: 'no_cache' })(async (_parent, args, ctx: Context) => {
  const requested = requestedVisibility(args)
  if (requested === null) {
    return true
  }
  const authorization = await ctx.groupAuthorization.forGroup(args.id)
  if (!authorization) {
    return false
  }
  // Sending the type the group already has is not a change. The group form posts every field
  // it knows, so demanding the right for an unchanged value would stop an owner who may not
  // create hidden groups from editing the hidden group they already own.
  if (requested === authorization.visibility) {
    return true
  }
  // Setting the type IS editing the group's non-member and applicant roles — the preset writes
  // them, and the type is derived back out of them. So it asks for the right that governs those
  // roles rather than one of its own: a separate `group.type.change` would have been a second
  // name for `group.role.manage` restricted to one way of using it.
  if (!authorization.has('group.role.manage')) {
    return false
  }
  // And the network cap (E10): switching to a more private type needs the right to have
  // created the group that way, or "public now, hidden in a minute" is the way around
  // `group.create_hidden`. The same cap guards the rights matrix, which is the other way to
  // the same result (see requirePrivacyCap in resolvers/groupRoles.ts) — and answers with the
  // same error, so both say WHY rather than "Not Authorized!", which would send an owner
  // looking for a group right they already hold.
  const target = requested as GroupPrivacyLevel
  if (!isMorePrivate(target, authorization.visibility as GroupPrivacyLevel)) {
    return true
  }
  const needed = createPermissionForLevel(target)
  return (
    (!!needed && hasPermissionEffective(ctx, needed)) ||
    new AppError(Errors.GROUP_VISIBILITY_RAISE_NOT_PERMITTED)
  )
})

// Joining is two different acts sharing one mutation: joining oneself, and adding somebody
// else. The first is governed by group.join / group.join.request (which of the two the viewer
// holds also decides whether they land as a member or as an applicant — the resolver reads the
// same pair). The second gives another person a role in the group, which is what
// group.member.role.assign names.
//
// There is no separate approve right because approving is the same act: an applicant is
// promoted by ChangeGroupMemberRole (pending → usual), which this right already guards, and
// the members tab lists applicants (`includePending`) with that dropdown. What is missing is
// an affordance built for it — accept/decline, a count, a notification — which is #10352.
// Before any of this, ANY authenticated user could add ANY other user to a public group.
const canJoinGroup = rule({ cache: 'no_cache' })(async (_parent, args, ctx: Context) => {
  if (!ctx.user) {
    return false
  }
  const authorization = await ctx.groupAuthorization.forGroup(args.groupId)
  if (!authorization) {
    return false
  }
  if (args.userId === ctx.user.id) {
    return authorization.has('group.join') || authorization.has('group.join.request')
  }
  return authorization.has('group.member.role.assign')
})

// Leaving is about one's own membership only; removing somebody else is RemoveUserFromGroup.
const isLeavingSelf = rule({ cache: 'no_cache' })(async (_parent, args, ctx: Context) => {
  return !!ctx.user && ctx.user.id === args.userId
})

// The chat rights a role may carry: what self-assignment must not hand out to oneself.
const CHAT_RIGHTS = ['group.chat.read', 'group.chat.write'] as const

// Changing a member's role: the right, plus the two act-on rules from groupRole/authority.ts —
// dominance over the member as they are now, and coverage of the role they would become.
const canAssignGroupRole = rule({ cache: 'no_cache' })(async (_parent, args, ctx: Context) => {
  if (!ctx.user) {
    return false
  }
  const { groupId, userId } = args
  // ChangeGroupMemberRole calls it roleInGroup, its successor setGroupMemberRole calls it
  // roleName. One rule serves both while the deprecated mutation is still around.
  const roleInGroup = (args.roleName ?? args.roleInGroup) as string | undefined
  if (typeof roleInGroup !== 'string') {
    return false
  }
  const authorization = await ctx.groupAuthorization.forGroup(groupId)
  if (!authorization?.has('group.member.role.assign')) {
    return false
  }
  const assigned = await ctx.groupAuthorization.rolePermissions(groupId, roleInGroup)
  if (assigned === null) {
    return false
  }
  if (userId === ctx.user.id) {
    // Changing one's OWN role: coverage alone. Dominance can never hold against oneself, and
    // demoting yourself is not an act of power over anybody — it is what an owner does when
    // handing a group over (#6173), and with an owner-less group being legal it needs no
    // second owner to exist first.
    //
    // Coverage leaves out what a member DOES (authority.ts), so on its own it would let somebody
    // who may not read the group's chat give themselves a role that may — and the role, through
    // syncGroupChatRoom, the room's whole history. The chat rights are asked for here too.
    return (
      coversRole(authorization.effective, assigned) &&
      CHAT_RIGHTS.every((right) => !assigned.has(right) || authorization.effective.has(right))
    )
  }
  // Assigning the role somebody already holds changes nothing, so it does not need the
  // authority to change them — and the group UI sends it (a role picker set to its current
  // value). The old rule had the same exception, spelled `sameUserRoleInGroup`.
  const current = await ctx.groupAuthorization.forGroupMemberRole(groupId, userId)
  if (current === roleInGroup) {
    return true
  }
  const target = await ctx.groupAuthorization.memberPermissions(groupId, userId)
  return mayAssignGroupRole(authorization.effective, target, assigned, {
    outranksMembers: authorization.outranksMembers,
  })
})

const canRemoveGroupMember = rule({ cache: 'no_cache' })(async (_parent, args, ctx: Context) => {
  if (!ctx.user || ctx.user.id === args.userId) {
    return false
  }
  const authorization = await ctx.groupAuthorization.forGroup(args.groupId)
  if (!authorization) {
    return false
  }
  const target = await ctx.groupAuthorization.memberPermissions(args.groupId, args.userId)
  return mayRemoveGroupMember(authorization.effective, target, {
    outranksMembers: authorization.outranksMembers,
  })
})

// Exported for permissionsMiddleware.group.spec.ts.
//
// These rules ARE the group authorization, and several of their arms cannot be reached through
// a GraphQL request at all: a group id that resolves to nothing, an argument the schema types
// as non-null, a parent object the server builds itself. Asserting them directly is the
// difference between a guard that holds and a guard that is merely written down. The shield map
// below is their only production user.
export const groupAuthorizationRules = {
  byArg,
  byPost,
  byGroupPost,
  byRoom,
  hasGroupPermission,
  parentHasGroupPermission,
  canChangeVisibility,
  canChangeMemberListAccess,
  canJoinGroup,
  isLeavingSelf,
  canAssignGroupRole,
  canRemoveGroupMember,
  canAdministerSomeGroup,
  canReviewReportedContent,
}

// Permissions
// guard() returns a new schema rather than a middleware, so the permissions are a function of the
// schema that middleware/index.ts calls at their place in the middleware order.
const guardSchema =
  (rules: Rules, options: Options) =>
  (schema: GraphQLSchema): GraphQLSchema =>
    guard(schema, rules, options)

export default guardSchema(
  {
    Query: {
      '*': deny,
      searchResults: allow,
      searchChatTargets: isAuthenticated,
      searchPosts: allow,
      searchUsers: allow,
      searchGroups: groupsEnabled,
      searchHashtags: allow,
      embed: allow,
      embedProviders: allow,
      Category: allow,
      Tag: allow,
      reports: hasPermission('content.moderate'),
      statistics: hasPermission('network.statistics.read'),
      currentUser: isAuthenticated,
      Group: and(groupsEnabled, isAuthenticated),
      // `group.read` as well: a member list belongs to a group one can see. The rights matrix
      // keeps the two together (members.read implies read), but a list stored without it — by
      // hand, a restore, an older write path — must not open the members of a hidden group to
      // anybody who knows its id.
      GroupMembers: and(
        groupsEnabled,
        hasGroupPermission('group.read', byArg('id')),
        hasGroupPermission('group.members.read', byArg('id')),
      ),
      GroupCount: and(groupsEnabled, isAuthenticated),
      Post: allow,
      profilePagePosts: allow,
      Comment: allow,
      User: and(isAuthenticated, or(noEmailFilter, hasPermission('user.email.readAny'))),
      Badge: allow,
      PostsEmotionsCountByEmotion: allow,
      PostsEmotionsByCurrentUser: isAuthenticated,
      mutedUsers: isAuthenticated,
      blockedUsers: isAuthenticated,
      mentionSuggestions: isAuthenticated,
      hashtagSuggestions: isAuthenticated,
      notifications: isAuthenticated,
      Donations: isAuthenticated,
      userData: isAuthenticated,
      VerifyNonce: allow,
      queryLocations: allow,
      permissionCatalog: hasPermission('role.manage'),
      roles: hasPermission('role.manage'),
      userRoles: hasPermission('role.manage'),
      myPermissions: isAuthenticated,
      // The group rights catalog is the same for everybody and drives the group rights UI;
      // which of them a viewer holds is Group.myGroupPermissions, resolved per group.
      groupPermissionCatalog: and(groupsEnabled, isAuthenticated),
      groupRoleTemplates: hasPermission('group.roleTemplate.manage'),
      // The NAMES only. Which presets exist is product vocabulary, not a secret — and a group
      // owner has to be able to name one to put it on their group, without being handed the
      // network's template editor.
      groupTemplates: and(groupsEnabled, isAuthenticated),
      // The admin group list. One rule for "may administer groups at all"; WHICH groups come
      // back is decided in the resolver by the per-type rights, so a viewer who may only
      // administer public groups cannot enumerate the hidden ones.
      adminGroups: canAdministerSomeGroup,
      adminGroupCount: canAdministerSomeGroup,
      Room: isAuthenticated,
      Message: isAuthenticated,
      UnreadRooms: isAuthenticated,
      videoCallConfig: allow,
      videoCallParticipantCount: and(isAuthenticated, hasGroupPermission('group.videoCall.join')),
      videoCallRemoved: and(isAuthenticated, hasGroupPermission('group.videoCall.join')),
      // Taking part in the call is checked in the resolvers (livekit/moderation.ts): only the
      // media server knows who is in it.
      videoCallModerationRights: and(
        groupsEnabled,
        isAuthenticated,
        hasGroupPermission('group.videoCall.join'),
      ),
      videoCallModerationSuccessor: and(
        groupsEnabled,
        isAuthenticated,
        hasGroupPermission('group.videoCall.join'),
      ),
      // Which calls are listed is decided per group in the resolver, on the same right.
      activeVideoCalls: isAuthenticated,
      PostsPinnedCounts: hasPermission('post.pin'),

      // Invite Code
      validateInviteCode: allow,

      // API Keys
      myApiKeys: and(isAuthenticated, apiKeysEnabled),
      apiKeyUsers: hasPermission('apiKey.administer'),
      apiKeysForUser: hasPermission('apiKey.administer'),

      // Network Policy — one query for everyone; per-field visibility (which
      // keys a viewer actually receives) is enforced inside the resolver via
      // canView(). Anonymous viewers still need it (login/register screen).
      policy: allow,
      // Configured defaults + last-change audit info are policy-admin-only
      // (deployment config); bundled in the single policyDefaults query.
      policyDefaults: hasPermission('policy.manage'),
      // Per-policy config layers + hard env requirements. Same admin scope as
      // policyDefaults; only env presence state is returned, never secret values.
      policyConfig: hasPermission('policy.manage'),
      // Every recognised env var (registry + policy overlay) for the config tab.
      // Same admin scope; secret values are never returned, only presence state.
      systemConfig: hasPermission('policy.manage'),
    },
    Mutation: {
      '*': deny,
      login: allow,
      // The isAdmin branch (admin-initiated registration) maps to role.manage —
      // user/role administration, which the default admin role holds.
      Signup: or(publicRegistration, inviteRegistration, hasPermission('role.manage')),
      SignupVerification: allow,
      UpdateUser: onlyYourself,
      CreateGroup: and(isAuthenticated, canCreateGroup),
      UpdateGroup: and(
        groupsEnabled,
        hasGroupPermission('group.settings.manage', byArg('id')),
        canChangeVisibility,
        canChangeMemberListAccess,
      ),
      JoinGroup: and(groupsEnabled, canJoinGroup),
      LeaveGroup: and(groupsEnabled, isLeavingSelf, hasGroupPermission('group.leave')),
      ChangeGroupMemberRole: and(groupsEnabled, canAssignGroupRole),
      RemoveUserFromGroup: and(groupsEnabled, canRemoveGroupMember),
      CreatePost: and(
        isAuthenticated,
        hasPermission('post.create'),
        hasGroupPermission('group.post.create'),
      ),
      UpdatePost: isAuthor,
      DeletePost: isAuthor,
      fileReport: isAuthenticated,
      CreateSocialMedia: and(isAuthenticated, hasPermission('socialMedia.create')),
      UpdateSocialMedia: and(socialMediaEnabled, isMySocialMedia),
      DeleteSocialMedia: and(socialMediaEnabled, isMySocialMedia),
      setVerificationBadge: hasPermission('badge.manage'),
      rewardTrophyBadge: hasPermission('badge.manage'),
      revokeBadge: hasPermission('badge.manage'),
      followUser: isAuthenticated,
      unfollowUser: isAuthenticated,
      shout: isAuthenticated,
      unshout: isAuthenticated,
      changePassword: isAuthenticated,
      review: and(
        hasPermission('content.moderate'),
        canModerateTargetUser,
        canReviewReportedContent,
      ),
      CreateComment: and(
        isAuthenticated,
        hasPermission('comment.create'),
        hasGroupPermission('group.comment.create', byPost('postId')),
      ),
      UpdateComment: isAuthor,
      DeleteComment: isAuthor,
      DeleteUser: or(isDeletingOwnAccount, canActOnTargetUser('user.delete.any')),
      disableUser: canActOnTargetUser('user.disable'),
      requestPasswordReset: allow,
      resetPassword: allow,
      AddPostEmotions: isAuthenticated,
      RemovePostEmotions: isAuthenticated,
      muteUser: isAuthenticated,
      unmuteUser: isAuthenticated,
      blockUser: isAuthenticated,
      unblockUser: isAuthenticated,
      markAsRead: isAuthenticated,
      markAsUnread: isAuthenticated,
      markAllAsRead: isAuthenticated,
      AddEmailAddress: isAuthenticated,
      VerifyEmailAddress: isAuthenticated,
      pinPost: hasPermission('post.pin'),
      unpinPost: hasPermission('post.pin'),
      pinGroupPost: and(groupsEnabled, hasGroupPermission('group.post.pin', byPost('id'))),
      unpinGroupPost: and(groupsEnabled, hasGroupPermission('group.post.pin', byGroupPost('id'))),
      pushPost: hasPermission('post.push'),
      unpushPost: hasPermission('post.push'),
      UpdateDonations: hasPermission('donation.manage'),

      // InviteCode
      generatePersonalInviteCode: and(isAuthenticated, hasPermission('user.invite')),
      generateGroupInviteCode: and(
        groupsEnabled,
        isAuthenticated,
        hasGroupPermission(
          'group.invite',
          byArg('groupId'),
          () => new AppError(Errors.INVITE_CODE_CREATE_GROUP_MEMBERSHIP_REQUIRED),
        ),
      ),
      invalidateInviteCode: isAuthenticated,
      redeemInviteCode: isAuthenticated,

      // API Keys
      // apiKey.create is gated by the apiKeysEnabled policy via the catalog (gatedBy),
      // so hasPermission() already enforces the toggle — no separate apiKeysEnabled here.
      createApiKey: and(isAuthenticated, hasPermission('apiKey.create')),
      updateApiKey: isAuthenticated,
      revokeApiKey: isAuthenticated,
      adminRevokeApiKey: hasPermission('apiKey.administer'),
      adminRevokeUserApiKeys: hasPermission('apiKey.administer'),

      createRole: canShapeRoles,
      updateRole: canShapeRoles,
      renameRole: canShapeRoles,
      deleteRole: canShapeRoles,
      setUserRole: canSetUserRole,

      // Group roles: editing a group's own role definitions is the group's meta right, and
      // every one of these additionally requires that the actor holds what they hand out
      // (checked in the resolver, which is where the resulting set is known).
      updateGroupRole: and(groupsEnabled, hasGroupPermission('group.role.manage')),
      // Parked rather than removed (#10356). A group inventing its OWN roles is the corner of
      // this model with the least product around it: nothing tells the owner what a new role is
      // for, the simple view cannot express one, and the matrix is the only way to reach it — so
      // it produces roles whose purpose nobody can read afterwards. The five system roles carry
      // every case the product currently names.
      //
      // In the shield rather than in the resolver, so the resolver stays whole and tested: when
      // the UI has an answer for the sixth role, this line is the only thing to take back out.
      createGroupRole: groupRolesAreFixed,
      renameGroupRole: and(groupsEnabled, hasGroupPermission('group.role.manage')),
      deleteGroupRole: and(groupsEnabled, hasGroupPermission('group.role.manage')),
      resetGroupRoles: and(groupsEnabled, hasGroupPermission('group.role.manage')),
      setGroupMemberRole: and(groupsEnabled, canAssignGroupRole),

      // The network-wide defaults new groups are seeded from, and the bulk application of them
      // to groups that never touched their own roles.
      // Taking a post out of a group: the group's own right, or the network-wide one folded in
      // for a moderator who is not a member.
      removePostFromGroup: and(groupsEnabled, hasGroupPermission('group.post.moderate')),
      // Picking up a network right needs no right of its own: the resolver refuses unless the
      // viewer actually holds something beyond reading in that group, which is the only thing
      // there is to pick up. Authentication is what the shield has to insist on.
      elevateInGroup: and(groupsEnabled, isAuthenticated),
      endGroupElevation: and(groupsEnabled, isAuthenticated),
      updateGroupRoleTemplate: hasPermission('group.roleTemplate.manage'),
      applyGroupRoleTemplates: hasPermission('group.roleTemplate.manage'),
      markTeaserAsViewed: allow,

      // Network Policy
      setPolicy: hasPermission('policy.manage'),
      resetPolicy: hasPermission('policy.manage'),
      resetPolicies: hasPermission('policy.manage'),

      // Branding: switch the live branding (stored as the activeBranding policy value, but
      // gated by its own dedicated right rather than the broad policy.manage).
      setActiveBranding: hasPermission('branding.manage'),
      setBrandingComposition: hasPermission('branding.manage'),

      // Cache resync: dev/test recovery hook only (db:reset/seed + e2e). Disabled in
      // production — instances resync there by themselves (context/cacheResync.ts).
      resyncCaches: isNotProduction,

      saveCategorySettings: isAuthenticated,
      updateOnlineStatus: isAuthenticated,
      // Setting the room up is part of reading it: a member who may only read opens the chat
      // through this mutation too (the webapp falls back to it when the room does not exist).
      CreateGroupRoom: and(groupsEnabled, isAuthenticated, hasGroupPermission('group.chat.read')),
      CreateMessage: and(isAuthenticated, hasGroupPermission('group.chat.write', byRoom('roomId'))),
      joinGroupVideoCall: and(
        groupsEnabled,
        isAuthenticated,
        hasGroupPermission('group.videoCall.join'),
      ),
      joinGroupVideoCallChat: and(
        groupsEnabled,
        isAuthenticated,
        hasGroupPermission('group.videoCall.join'),
      ),
      // Whether the caller moderates the call, and ranks high enough for what they ask, is the
      // call's business and decided in the resolvers (videoCallModeration.ts).
      moderateVideoCallParticipant: and(
        groupsEnabled,
        isAuthenticated,
        hasGroupPermission('group.videoCall.join'),
      ),
      muteAllInVideoCall: and(
        groupsEnabled,
        isAuthenticated,
        hasGroupPermission('group.videoCall.join'),
      ),
      setVideoCallModerator: and(
        groupsEnabled,
        isAuthenticated,
        hasGroupPermission('group.videoCall.join'),
      ),
      setVideoCallEveryoneModerates: and(
        groupsEnabled,
        isAuthenticated,
        hasGroupPermission('group.videoCall.join'),
      ),
      setVideoCallFloor: and(
        groupsEnabled,
        isAuthenticated,
        hasGroupPermission('group.videoCall.join'),
      ),
      handOverVideoCallModeration: and(
        groupsEnabled,
        isAuthenticated,
        hasGroupPermission('group.videoCall.join'),
      ),
      takeOverVideoCallModeration: and(
        groupsEnabled,
        isAuthenticated,
        hasGroupPermission('group.videoCall.join'),
        hasGroupPermission('group.videoCall.moderate'),
      ),
      // As for a message: whoever may write in the room may keep a draft there.
      SaveRoomDraft: and(isAuthenticated, hasGroupPermission('group.chat.write', byRoom('roomId'))),
      AddRoomDraftFile: and(
        isAuthenticated,
        hasGroupPermission('group.chat.write', byRoom('roomId')),
      ),
      RemoveRoomDraftFile: and(
        isAuthenticated,
        hasGroupPermission('group.chat.write', byRoom('roomId')),
      ),
      // No group gate: the mutation names messages, not a room, so a `byRoom('roomId')` locator
      // finds nothing and the check passed for everybody — a gate in appearance only. What the
      // resolver does is bounded by the caller anyway: it removes their OWN unread markers, which
      // only exist on messages in rooms they are in (CHATS_IN follows group.chat.read).
      MarkMessagesAsSeen: isAuthenticated,
      toggleObservePost: isAuthenticated,
      muteGroup: and(groupsEnabled, isAuthenticated, hasGroupPermission('group.content.read')),
      unmuteGroup: and(groupsEnabled, isAuthenticated, hasGroupPermission('group.content.read')),
      setGroupMembershipVisibility: and(
        groupsEnabled,
        isAuthenticated,
        hasGroupPermission('group.content.read'),
      ),
      setTrophyBadgeSelected: isAuthenticated,
      resetTrophyBadgesSelected: isAuthenticated,
    },
    User: {
      '*': isAuthenticated,
      id: allow,
      name: allow,
      slug: allow,
      avatar: allow,
      email: or(isMyOwn, hasPermission('user.email.readAny')),
      emailNotificationSettings: isMyOwn,
      inviteCodes: isMyOwn,
      // Users may read their own role name (for the role badge); role.manage admins
      // read anyone's.
      roleName: or(isMyOwn, hasPermission('role.manage')),
      // Counts comments in groups and on posts the viewer may not see (it is what deleting the
      // account deletes), so only for the user themselves and for those administering user
      // accounts — the rights that open the user list, whose comments column shows it.
      commentsCount: or(
        isMyOwn,
        hasPermission('user.delete.any'),
        hasPermission('user.disable'),
        hasPermission('badge.manage'),
      ),
    },
    Group: {
      '*': isAuthenticated,
      slug: allow,
      avatar: allow,
      name: allow,
      about: allow,
      visibility: allow,
      // The two READ rights are not enforced here but in the field resolvers, which blank
      // instead of refusing (see resolvers/groups.ts, mayReadGroup). A rule would null the
      // whole group out of the one list where a group the viewer may not read legitimately
      // appears — their own, with an applicant to a hidden group seeing that they applied.
      //
      // A group's role definitions are its own business; reading them is the same right as
      // editing them, because the matrix IS the editing UI.
      roles: and(isAuthenticated, parentHasGroupPermission('group.role.manage')),
    },
    InviteCode: {
      '*': allow,
      redeemedBy: isOwnInviteCode,
      redeemedByCount: isOwnInviteCode,
      createdAt: isOwnInviteCode,
      expiresAt: isOwnInviteCode,
      comment: isOwnInviteCode,
    },
    Location: {
      distanceToMe: isAuthenticated,
    },
    Report: hasPermission('content.moderate'),
  },
  {
    debug,
    fallbackRule: allow,
    fallbackError: new AppError(Errors.PERMISSION_RULE_ACCESS_DENIED),
  },
)
