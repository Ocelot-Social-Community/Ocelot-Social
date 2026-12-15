/* eslint-disable @typescript-eslint/require-await */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-return */
/* eslint-disable @typescript-eslint/restrict-template-expressions */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */

/* eslint-disable @typescript-eslint/prefer-nullish-coalescing */
import {
  memberHoldsInGroup,
  nonMemberReadsContent,
  nonMemberReadsGroup,
} from './helpers/groupAccessCypher'
import { queryString } from './searches/queryString'

// see http://lucene.apache.org/core/8_3_1/queryparser/org/apache/lucene/queryparser/classic/package-summary.html#package.description

const cypherTemplate = (setup) => `
  CALL db.index.fulltext.queryNodes('${setup.fulltextIndex}', $query)
  YIELD node AS resource, score
  ${setup.match}
  ${setup.whereClause}
  ${setup.withClause}
  RETURN
  ${setup.returnClause}
  AS result${setup.returnScore === false ? '' : ', score'}
  SKIP toInteger($skip)
  ${setup.limit}
`

const simpleWhereClause =
  'WHERE score >= 0.0 AND NOT (resource.deleted = true OR resource.disabled = true)'

// The group visibility rule, in the same shape postFilter.ts and users.ts use it: a hit inside
// a non-public group is dropped unless the searcher is an active member — or wrote it, which
// here is just `author = user`, since the MATCH above already bound the post's author.
//
// Replaces `restriction IS NULL` over a materialised `(:User)-[:CANNOT_SEE]->(:Post)` edge.
const postVisibilityClause = `(
    NOT EXISTS {
      MATCH (resource)-[:IN]->(g:Group)
      WHERE NOT (${nonMemberReadsContent('g')})
        AND NOT ${memberHoldsInGroup('g', 'group.content.read', 'user.id')}
    }
    OR author.id = user.id
  )`

const postWhereClause = `WHERE score >= 0.0
  AND NOT (
    author.deleted = true OR author.disabled = true
    OR resource.deleted = true OR resource.disabled = true
  ) AND block IS NULL AND ${postVisibilityClause}`

const searchPostsSetup = {
  fulltextIndex: 'post_fulltext_search',
  // `user` stays a hard MATCH: it carries the mute check as well, and with a null $userId it
  // matches nothing, which is why post search returns nothing for a logged-out visitor. That
  // is pre-existing behaviour (searches.spec.ts) and deliberately left alone here.
  match: `MATCH (resource:Post)<-[:WROTE]-(author:User)
          MATCH (user:User {id: $userId})
          OPTIONAL MATCH (user)-[block:MUTED]->(author)
          WITH user, resource, author, block, score`,
  whereClause: postWhereClause,
  // No commentsCount here: Post.commentsCount counts only the comments the viewer may read (a
  // former member sees their own, not the members'), and a value projected here would bypass it.
  withClause: `WITH resource, author, score,
  [(resource)<-[:SHOUTED]-(user:User) | user] AS shouter`,
  returnClause: `resource {
    .*,
    __typename: 'Post',
    author: properties(author),
    shoutedCount: toString(size(shouter)),
    clickedCount: toString(resource.clickedCount),
    viewedTeaserCount: toString(resource.viewedTeaserCount)
  }`,
  limit: 'LIMIT toInteger($limit)',
}

const searchUsersSetup = {
  fulltextIndex: 'user_fulltext_search',
  match: 'MATCH (resource:User)',
  whereClause: simpleWhereClause,
  withClause: '',
  returnClause: `resource {.*, __typename: 'User'}`,
  limit: 'LIMIT toInteger($limit)',
}

const searchHashtagsSetup = {
  fulltextIndex: 'tag_fulltext_search',
  match: 'MATCH (resource:Tag)',
  whereClause: simpleWhereClause,
  withClause: '',
  returnClause: `resource {.*, __typename: 'Tag'}`,
  limit: 'LIMIT toInteger($limit)',
}

const searchGroupsSetup = {
  fulltextIndex: 'group_fulltext_search',
  match: `MATCH (resource:Group)
          MATCH (user:User {id: $userId})
          OPTIONAL MATCH (user)-[membership:MEMBER_OF]->(resource)
          WITH user, resource, membership, score`,
  whereClause: `WHERE score >= 0.0
                AND NOT (resource.deleted = true OR resource.disabled = true)
                AND (${nonMemberReadsGroup('resource')}
                  OR ${memberHoldsInGroup('resource', 'group.read', 'user.id')})`,
  withClause: 'WITH resource, membership, score',
  returnClause: `resource { .*, myRole: membership.role, __typename: 'Group' }`,
  limit: 'LIMIT toInteger($limit)',
}

// The groups whose chat the viewer may open — the chat search's other half. Asked of the right
// the room follows (group.chat.read) rather than of the role name: a member whose group
// withholds its chat would otherwise find it here and get an error for clicking it, and an
// applicant whose role was given the read right finds it as the group page offers it.
const searchMyGroupsSetup = {
  fulltextIndex: 'group_fulltext_search',
  match: `MATCH (resource:Group)
          MATCH (user:User {id: $userId})-[membership:MEMBER_OF]->(resource)
          WITH user, resource, membership, score`,
  whereClause: `WHERE score >= 0.0
                AND NOT (resource.deleted = true OR resource.disabled = true)
                AND (${memberHoldsInGroup('resource', 'group.chat.read', 'user.id')}
                  OR ${memberHoldsInGroup('resource', 'group.chat.write', 'user.id')})`,
  withClause: 'WITH resource, membership, score',
  returnClause: `resource { .*, myRole: membership.role, __typename: 'Group' }`,
  limit: 'LIMIT toInteger($limit)',
}

const countSetup = {
  returnClause: 'toString(size(collect(resource)))',
  returnScore: false,
  limit: '',
}

const countUsersSetup = {
  ...searchUsersSetup,
  ...countSetup,
}
const countPostsSetup = {
  ...searchPostsSetup,
  ...countSetup,
}
const countHashtagsSetup = {
  ...searchHashtagsSetup,
  ...countSetup,
}
const countGroupsSetup = {
  ...searchGroupsSetup,
  ...countSetup,
}

const searchResultPromise = async (session, setup, params) => {
  return session.readTransaction(async (transaction) => {
    return transaction.run(cypherTemplate(setup), params)
  })
}

// The `score` column is optional in the template (`returnScore: false`), and the setups that drop
// it — the count ones — are all read by countResultCallback instead, so this callback only ever
// sees records that HAVE a score. The guard is what keeps a future count setup wired to the
// default callback from producing `_score: undefined` and a comparator that returns NaN.
const searchResultCallback = (result) => {
  const response = result.records.map((r) => ({
    ...r.get('result'),
    /* v8 ignore next -- unreachable: every returnScore:false setup is read by countResultCallback */
    _score: r.has('score') ? r.get('score') : 0,
  }))
  if (Array.isArray(response) && response.length && response[0].__typename === 'Post') {
    response.forEach((post) => {
      post.postType = [post.postType]
    })
  }
  return response
}

const countResultCallback = (result) => {
  return result.records[0].get('result')
}

const getSearchResults = async (context, setup, params, resultCallback = searchResultCallback) => {
  const session = context.driver.session()
  try {
    const results = await searchResultPromise(session, setup, params)
    return resultCallback(results)
  } finally {
    await session.close()
  }
}

const multiSearchMap = [
  { symbol: '!', setup: searchPostsSetup, resultName: 'posts' },
  { symbol: '@', setup: searchUsersSetup, resultName: 'users' },
  { symbol: '#', setup: searchHashtagsSetup, resultName: 'hashtags' },
  { symbol: '&', setup: searchGroupsSetup, resultName: 'groups' },
]

export default {
  Query: {
    searchPosts: async (_parent, args, context, _resolveInfo) => {
      const { query, postsOffset, firstPosts } = args
      let userId = null
      if (context.user) {
        userId = context.user.id
      }
      return {
        postCount: getSearchResults(
          context,
          countPostsSetup,
          {
            query: queryString(query),
            skip: 0,
            userId,
          },
          countResultCallback,
        ),
        posts: getSearchResults(context, searchPostsSetup, {
          query: queryString(query),
          skip: postsOffset,
          limit: firstPosts,
          userId,
        }),
      }
    },
    searchUsers: async (_parent, args, context, _resolveInfo) => {
      const { query, usersOffset, firstUsers } = args
      return {
        userCount: getSearchResults(
          context,
          countUsersSetup,
          {
            query: queryString(query),
            skip: 0,
          },
          countResultCallback,
        ),
        users: getSearchResults(context, searchUsersSetup, {
          query: queryString(query),
          skip: usersOffset,
          limit: firstUsers,
        }),
      }
    },
    searchHashtags: async (_parent, args, context, _resolveInfo) => {
      const { query, hashtagsOffset, firstHashtags } = args
      return {
        hashtagCount: getSearchResults(
          context,
          countHashtagsSetup,
          {
            query: queryString(query),
            skip: 0,
          },
          countResultCallback,
        ),
        hashtags: getSearchResults(context, searchHashtagsSetup, {
          query: queryString(query),
          skip: hashtagsOffset,
          limit: firstHashtags,
        }),
      }
    },
    searchGroups: async (_parent, args, context, _resolveInfo) => {
      const { query, groupsOffset, firstGroups } = args
      let userId = null
      if (context.user) {
        userId = context.user.id
      }
      return {
        groupCount: getSearchResults(
          context,
          countGroupsSetup,
          {
            query: queryString(query),
            skip: 0,
            userId,
          },
          countResultCallback,
        ),
        groups: getSearchResults(context, searchGroupsSetup, {
          query: queryString(query),
          skip: groupsOffset,
          limit: firstGroups,
          userId,
        }),
      }
    },
    searchChatTargets: async (_parent, args, context, _resolveInfo) => {
      const { query } = args
      const limit = Math.max(1, Math.min(Number(args.limit) || 10, 50))
      // Unlike searchResults (`allow`), this query is behind `isAuthenticated` in the shield —
      // both of its setups match on `(user:User {id: $userId})`, so an anonymous caller would get
      // an empty list rather than an error. The fallback keeps that true if the rule is loosened.
      /* v8 ignore next -- unreachable: the shield rule guarantees an authenticated viewer */
      const userId = context.user?.id || null
      const params = {
        query: queryString(query),
        skip: 0,
        limit,
        userId,
      }
      // Groups off ⇒ no group chat targets (mirrors searchGroups being gated); DM targets stay.
      const groupsOff = context.policy?.getEffective('groupsEnabled') === false
      const results = [
        ...(await getSearchResults(context, searchUsersSetup, params)),
        ...(groupsOff ? [] : await getSearchResults(context, searchMyGroupsSetup, params)),
      ]
      // Users and groups are two separate index queries, so their scores only become comparable
      // here. A Lucene hit always scores above zero, which is why the guards never fire — they are
      // there so a missing score sorts last instead of turning every comparison into NaN, which
      // Array.sort answers by leaving the order untouched (silently unranked results).
      /* v8 ignore next -- unreachable: a fulltext hit always carries a non-zero score */
      results.sort((a, b) => (b._score || 0) - (a._score || 0))
      return results.slice(0, limit)
    },
    searchResults: async (_parent, args, context, _resolveInfo) => {
      const { query, limit } = args
      const userId = context.user?.id || null

      const searchType = query.replace(/^([!@#&]?).*$/, '$1')
      const searchString = query.replace(/^([!@#&])/, '')

      const params = {
        query: queryString(searchString),
        skip: 0,
        limit,
        userId,
      }

      // Groups off ⇒ groups drop out of the global search too (mirrors the gated searchGroups).
      const groupsOff = context.policy?.getEffective('groupsEnabled') === false

      if (searchType === '') {
        return [
          ...(await getSearchResults(context, searchPostsSetup, params)),
          ...(await getSearchResults(context, searchUsersSetup, params)),
          ...(groupsOff ? [] : await getSearchResults(context, searchGroupsSetup, params)),
          ...(await getSearchResults(context, searchHashtagsSetup, params)),
        ]
      }

      params.limit = 15
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const type: any = multiSearchMap.find((obj) => obj.symbol === searchType)
      if (groupsOff && type?.setup === searchGroupsSetup) {
        return []
      }
      return getSearchResults(context, type.setup, params)
    },
  },
}
