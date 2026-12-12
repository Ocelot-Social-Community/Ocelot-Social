/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-shadow */
import { beforeAll, afterAll, beforeEach, afterEach, describe, it, expect } from 'vitest'

import { cleanDatabase } from '@db/factories'
import CreatePost from '@graphql/queries/posts/CreatePost.gql'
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

afterEach(async () => {
  await cleanDatabase()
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

      describe('updates the Post by removing every hashtag', () => {
        const content = '<p>Hey Dude, no hashtags anymore.</p>'

        beforeEach(async () => {
          await mutate({
            mutation: UpdatePost,
            variables: {
              id,
              title,
              content,
              categoryIds,
            },
          })
        })

        it('the Post has no tags anymore', async () => {
          await expect(
            query({
              query: Post,
              variables: postWithHastagsVariables,
            }),
          ).resolves.toMatchObject({
            data: {
              Post: [
                {
                  tags: [],
                },
              ],
            },
          })
        })

        it('the tags themselves are kept', async () => {
          const session = database.driver.session()
          try {
            const result = await session.readTransaction((txc) =>
              txc.run('MATCH (tag:Tag) RETURN tag.id AS id ORDER BY id'),
            )

            expect(result.records.map((record) => record.get('id') as string)).toEqual([
              'Democracy',
              'Liberty',
            ])
          } finally {
            await session.close()
          }
        })
      })
    })
  })
})
