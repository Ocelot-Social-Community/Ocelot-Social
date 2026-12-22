import { InMemoryCache } from 'apollo-cache-inmemory'
import gql from 'graphql-tag'
import { currentUserCountQuery } from './User'

// What the server answers: only the fields the query selects on `currentUser` (fragments included).
const answerFor = (query, user) => {
  const fragments = Object.fromEntries(
    query.definitions.filter((d) => d.kind === 'FragmentDefinition').map((d) => [d.name.value, d]),
  )
  const fieldsOf = (selectionSet) =>
    selectionSet.selections.flatMap((s) =>
      s.kind === 'FragmentSpread' ? fieldsOf(fragments[s.name.value].selectionSet) : [s.name.value],
    )
  const operation = query.definitions.find((d) => d.kind === 'OperationDefinition')
  const currentUser = operation.selectionSet.selections.find((s) => s.name.value === 'currentUser')
  const fields = fieldsOf(currentUser.selectionSet)
  return {
    currentUser: Object.fromEntries(
      Object.entries(user).filter(([key]) => key === '__typename' || fields.includes(key)),
    ),
  }
}

// The cache the app runs with: objects are stored by `__typename:id`.
describe('currentUserCountQuery', () => {
  const loggedIn = gql`
    query {
      currentUser {
        id
        name
      }
    }
  `
  const counts = {
    shoutedCount: 2,
    contributionsCount: 11,
    commentedCount: 4,
    followedByCount: 4,
    followingCount: 2,
    followedByCurrentUser: false,
    commentsCount: 24,
  }

  // Since the login the cache holds `currentUser` as `User:u5`. An answer without `id` could not
  // be stored over it: the query failed, and the delete-account page showed `{count}`.
  it('can be stored where the login already put the current user', () => {
    const cache = new InMemoryCache()
    cache.writeQuery({
      query: loggedIn,
      data: { currentUser: { __typename: 'User', id: 'u5', name: 'Dewey' } },
    })

    const query = currentUserCountQuery()
    cache.writeQuery({
      query,
      data: answerFor(query, { __typename: 'User', id: 'u5', name: 'Dewey', ...counts }),
    })

    expect(cache.readQuery({ query: currentUserCountQuery() }).currentUser).toMatchObject({
      id: 'u5',
      contributionsCount: 11,
      commentsCount: 24,
    })
  })
})
