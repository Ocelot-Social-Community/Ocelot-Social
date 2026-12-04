/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-shadow */
import { beforeAll, afterAll, beforeEach, afterEach, describe, it, expect } from 'vitest'

import { cleanDatabase } from '@db/factories'
import CreatePost from '@graphql/queries/posts/CreatePost.gql'
import DeletePost from '@graphql/queries/posts/DeletePost.gql'
import Post from '@graphql/queries/posts/Post.gql'
import UpdatePost from '@graphql/queries/posts/UpdatePost.gql'
import { createApolloTestSetup } from '@root/test/helpers'

import type { ApolloTestSetup } from '@root/test/helpers'
import type { Context } from '@src/context'

let hashtagingUser
let authenticatedUser: Context['user']
const context = () => ({ authenticatedUser })
let mutate: ApolloTestSetup['mutate']
let query: any // eslint-disable-line @typescript-eslint/no-explicit-any
let database: ApolloTestSetup['database']
let server: ApolloTestSetup['server']
const categoryIds = ['cat9']

beforeAll(async () => {
  await cleanDatabase()
  const apolloSetup = await createApolloTestSetup({ context })
  mutate = apolloSetup.mutate
  query = apolloSetup.query
  database = apolloSetup.database
  server = apolloSetup.server
})

afterAll(async () => {
  await cleanDatabase()
  void server.stop()
  void database.driver.close()
  database.neode.close()
})

beforeEach(async () => {
  hashtagingUser = await database.neode.create('User', {
    id: 'you',
    name: 'Al Capone',
    slug: 'al-capone',
  })
  await database.neode.create('Category', {
    id: 'cat9',
    name: 'Democracy & Politics',
    icon: 'university',
  })
})

// TODO: avoid database clean after each test in the future if possible for performance and flakyness reasons by filling the database step by step, see issue https://github.com/Ocelot-Social-Community/Ocelot-Social/issues/4543
afterEach(async () => {
  await cleanDatabase()
})

const hashtagContent = (...hashtags: string[]) =>
  `<p>${hashtags
    .map((tag) => `<a class="hashtag" data-hashtag-id="${tag}" href="/?hashtag=${tag}">#${tag}</a>`)
    .join(' ')} for everyone.</p>`

const cypher = async (statement: string, params: Record<string, unknown> = {}) => {
  const session = database.driver.session()
  try {
    return await session.writeTransaction((txc) => txc.run(statement, params))
  } finally {
    await session.close()
  }
}

// All tags in the database, with the ids of the posts carrying them.
const allTags = async () => {
  const result = await cypher(`
    MATCH (tag:Tag)
    OPTIONAL MATCH (tag)<-[:TAGGED]-(post:Post)
    WITH tag, post ORDER BY post.id
    RETURN tag.id AS id, collect(post.id) AS posts ORDER BY id
  `)
  return result.records.map((record) => ({
    id: record.get('id') as string,
    posts: record.get('posts') as string[],
  }))
}

const createPost = async (id: string, ...hashtags: string[]) =>
  mutate({
    mutation: CreatePost,
    variables: { id, title: `Post ${id}`, content: hashtagContent(...hashtags), categoryIds },
  })

const updatePost = async (id: string, ...hashtags: string[]) =>
  mutate({
    mutation: UpdatePost,
    variables: { id, title: `Post ${id}`, content: hashtagContent(...hashtags), categoryIds },
  })

describe('hashtags', () => {
  const id = 'p135'
  const title = 'Two Hashtags'
  const content = `
    <p>
      Hey Dude,
      <a
        class="hashtag"
        data-hashtag-id="Democracy"
        href="/?hashtag=Democracy">
          #Democracy
      </a>
      should work equal for everybody!? That seems to be the only way to have
      equal
      <a
        class="hashtag"
        data-hashtag-id="Liberty"
        href="/?hashtag=Liberty"
      >
        #Liberty
      </a>
      for everyone.
    </p>
  `
  const postWithHastagsVariables = {
    id,
  }

  describe('authenticated', () => {
    beforeEach(async () => {
      authenticatedUser = await hashtagingUser.toJson()
    })

    describe('create a Post with Hashtags', () => {
      beforeEach(async () => {
        await mutate({
          mutation: CreatePost,
          variables: {
            id,
            title,
            content,
            categoryIds,
          },
        })
      })

      it('both hashtags are created with the "id" set to their "name"', async () => {
        await expect(
          query({
            query: Post,
            variables: postWithHastagsVariables,
          }),
        ).resolves.toMatchObject({
          data: {
            Post: [
              {
                tags: expect.arrayContaining([
                  expect.objectContaining({
                    id: 'Democracy',
                  }),
                  expect.objectContaining({
                    id: 'Liberty',
                  }),
                ]),
              },
            ],
          },
        })
      })

      describe('updates the Post by removing, keeping and adding one hashtag respectively', () => {
        // The already existing hashtag has no class at this point.
        const content = `
          <p>
            Hey Dude,
            <a
              class="hashtag"
              data-hashtag-id="Elections"
              href="?hashtag=Elections"
            >
              #Elections
            </a>
            should work equal for everybody!? That seems to be the only way to
            have equal
            <a
              data-hashtag-id="Liberty"
              href="?hashtag=Liberty"
            >
              #Liberty
            </a>
            for everyone.
          </p>
        `

        it('only one previous Hashtag and the new Hashtag exists', async () => {
          await mutate({
            mutation: UpdatePost,
            variables: {
              id,
              title,
              content,
              categoryIds,
            },
          })

          await expect(
            query({
              query: Post,
              variables: postWithHastagsVariables,
            }),
          ).resolves.toMatchObject({
            data: {
              Post: [
                {
                  tags: expect.arrayContaining([
                    expect.objectContaining({
                      id: 'Elections',
                    }),
                    expect.objectContaining({
                      id: 'Liberty',
                    }),
                  ]),
                },
              ],
            },
          })
        })
      })
    })
  })

  describe('unused hashtags', () => {
    beforeEach(async () => {
      authenticatedUser = await hashtagingUser.toJson()
    })

    describe('updating a post', () => {
      beforeEach(async () => {
        await createPost('p1', 'Democracy', 'Liberty')
      })

      it('takes all tags off the post when every hashtag is removed from the content', async () => {
        await updatePost('p1')

        await expect(query({ query: Post, variables: { id: 'p1' } })).resolves.toMatchObject({
          data: { Post: [{ tags: [] }] },
        })
      })

      it('deletes the tags no post uses anymore when every hashtag is removed', async () => {
        await updatePost('p1')

        expect(await allTags()).toEqual([])
      })

      it('deletes only the removed tag and keeps the others', async () => {
        await updatePost('p1', 'Liberty', 'Elections')

        expect(await allTags()).toEqual([
          { id: 'Elections', posts: ['p1'] },
          { id: 'Liberty', posts: ['p1'] },
        ])
      })

      it('keeps a removed tag that another post still uses', async () => {
        await createPost('p2', 'Democracy')
        await updatePost('p1', 'Liberty')

        expect(await allTags()).toEqual([
          { id: 'Democracy', posts: ['p2'] },
          { id: 'Liberty', posts: ['p1'] },
        ])
      })

      it('keeps a removed tag that a disabled post still uses', async () => {
        await createPost('p2', 'Democracy')
        await cypher(`MATCH (post:Post {id: 'p2'}) SET post.disabled = true`)
        await updatePost('p1', 'Liberty')

        expect(await allTags()).toEqual([
          { id: 'Democracy', posts: ['p2'] },
          { id: 'Liberty', posts: ['p1'] },
        ])
      })

      it('deletes a removed tag that only deleted posts are still tagged with', async () => {
        // Data written before deleting a post took its tags off.
        await createPost('p2', 'Democracy')
        await cypher(`MATCH (post:Post {id: 'p2'}) SET post.deleted = true`)
        await updatePost('p1', 'Liberty')

        expect(await allTags()).toEqual([{ id: 'Liberty', posts: ['p1'] }])
      })

      it('keeps a tag a moderator disabled or deleted, even when no post uses it', async () => {
        await cypher(`MATCH (tag:Tag {id: 'Democracy'}) SET tag.disabled = true`)
        await cypher(`MATCH (tag:Tag {id: 'Liberty'}) SET tag.deleted = true`)
        await updatePost('p1')

        expect(await allTags()).toEqual([
          { id: 'Democracy', posts: [] },
          { id: 'Liberty', posts: [] },
        ])
      })
    })

    describe('deleting a post', () => {
      beforeEach(async () => {
        await createPost('p1', 'Democracy', 'Liberty')
        await createPost('p2', 'Liberty')
      })

      it('takes the tags off the deleted post and deletes the ones no other post uses', async () => {
        await expect(
          mutate({ mutation: DeletePost, variables: { id: 'p1' } }),
        ).resolves.toMatchObject({ data: { DeletePost: { id: 'p1', deleted: true } } })

        expect(await allTags()).toEqual([{ id: 'Liberty', posts: ['p2'] }])
      })

      it('no longer finds the deleted post by its hashtag', async () => {
        await mutate({ mutation: DeletePost, variables: { id: 'p1' } })

        const result = await cypher(
          `MATCH (:Tag {id: 'Liberty'})<-[:TAGGED]-(post:Post) RETURN collect(post.id) AS posts`,
        )

        expect(result.records[0].get('posts')).toEqual(['p2'])
      })
    })
  })
})
