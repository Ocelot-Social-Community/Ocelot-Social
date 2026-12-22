/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-use-before-define */
import { beforeAll, afterAll, beforeEach, afterEach, describe, it, expect, vi } from 'vitest'

import Factory, { cleanDatabase } from '@db/factories'
import Signup from '@graphql/queries/auth/Signup.gql'
import SignupVerification from '@graphql/queries/auth/SignupVerification.gql'
import { createApolloTestSetup } from '@root/test/helpers'
import { getBranding, setBranding } from '@src/branding'

import type { ApolloTestSetup } from '@root/test/helpers'
import type { Context } from '@src/context'
import type { NetworkPolicy } from '@src/policy'

// SignupVerification.gql is the document the WEBAPP sends, and it passes neither `inviteCode`
// nor `locationName`. Both are part of the mutation the schema declares (and the signup form does
// send them), so the two arguments need a document of their own here.
const SignupVerificationWithExtras = `
  mutation (
    $password: String!
    $email: String!
    $name: String!
    $nonce: String!
    $termsAndConditionsAgreedVersion: String!
    $locale: String
    $inviteCode: String
    $locationName: String
    $locationId: ID
    $lat: Float
    $lng: Float
  ) {
    SignupVerification(
      email: $email
      password: $password
      name: $name
      nonce: $nonce
      termsAndConditionsAgreedVersion: $termsAndConditionsAgreedVersion
      locale: $locale
      inviteCode: $inviteCode
      locationName: $locationName
      locationId: $locationId
      lat: $lat
      lng: $lng
    ) {
      id
    }
  }
`

let variables

let authenticatedUser: Context['user']
const context = () => ({ authenticatedUser, policy })
let mutate: ApolloTestSetup['mutate']
let database: ApolloTestSetup['database']
let server: ApolloTestSetup['server']
let policy: Partial<NetworkPolicy> = {}

beforeAll(async () => {
  await cleanDatabase()
  const apolloSetup = await createApolloTestSetup({ context })
  mutate = apolloSetup.mutate
  database = apolloSetup.database
  server = apolloSetup.server
})

afterAll(() => {
  void server.stop()
  void database.driver.close()
  database.neode.close()
})

beforeEach(() => {
  policy = {}
  variables = {}
})

afterEach(async () => {
  await cleanDatabase()
})

describe('Signup', () => {
  beforeEach(() => {
    variables = { ...variables, email: 'someuser@example.org', locale: 'de' }
  })

  describe('unauthenticated', () => {
    beforeEach(() => {
      authenticatedUser = null
      policy = {
        inviteRegistration: false,
        publicRegistration: false,
      }
    })

    it('throws AuthorizationError', async () => {
      await expect(mutate({ mutation: Signup, variables })).resolves.toMatchObject({
        errors: [{ message: 'Not Authorized!' }],
      })
    })

    describe('as admin', () => {
      beforeEach(async () => {
        const admin = await Factory.build(
          'user',
          {
            role: 'admin',
          },
          {
            email: 'admin@example.org',
            password: '1234',
          },
        )
        authenticatedUser = await admin.toJson()
      })

      it('is allowed to signup users by email', async () => {
        await expect(mutate({ mutation: Signup, variables })).resolves.toMatchObject({
          data: { Signup: { email: 'someuser@example.org' } },
          errors: undefined,
        })
      })

      // Nothing above this resolver checks the address: `email: String!` only pins the type, and
      // existingEmailAddress just normalises and looks it up. The node declaration is the only
      // validation there is, and it runs BEFORE the write — an address that cannot receive the
      // verification nonce must not leave an EmailAddress node behind for it.
      it('refuses an address that is not one, and writes nothing', async () => {
        const { errors } = await mutate({
          mutation: Signup,
          variables: { ...variables, email: 'not-an-address' },
        })

        expect(errors?.[0].message).toContain('email')

        const { records } = await database.query({
          query: `MATCH (email:EmailAddress { email: 'not-an-address' }) RETURN count(email) AS count`,
        })

        expect(records[0].get('count').toNumber()).toBe(0)
      })

      describe('creates a EmailAddress node', () => {
        it('with `createdAt` attribute', async () => {
          await mutate({ mutation: Signup, variables })
          const emailAddress = await database.neode.first(
            'EmailAddress',
            { email: 'someuser@example.org' },
            undefined,
          )
          const emailAddressJson = await emailAddress.toJson()

          expect(emailAddressJson.createdAt).toBeTruthy()
          expect(Date.parse(emailAddressJson.createdAt as string)).toEqual(expect.any(Number))
        })

        it('with a cryptographic `nonce`', async () => {
          await mutate({ mutation: Signup, variables })
          const emailAddress = await database.neode.first(
            'EmailAddress',
            { email: 'someuser@example.org' },
            undefined,
          )
          const emailAddressJson = await emailAddress.toJson()

          expect(emailAddressJson.nonce).toEqual(expect.any(String))
        })

        describe('if the email already exists', () => {
          let emailAddress

          beforeEach(async () => {
            emailAddress = await Factory.build('emailAddress', {
              email: 'someuser@example.org',
              verifiedAt: null,
            })
          })

          describe('and the user has registered already', () => {
            beforeEach(async () => {
              const user = await Factory.build('userWithoutEmailAddress')
              await emailAddress.relateTo(user, 'belongsTo')
            })

            it('does not throw UserInputError error', async () => {
              await expect(mutate({ mutation: Signup, variables })).resolves.toMatchObject({
                data: { Signup: { email: 'someuser@example.org' } },
              })
            })
          })

          describe('but the user has not yet registered', () => {
            it('resolves with the already existing email', async () => {
              await expect(mutate({ mutation: Signup, variables })).resolves.toMatchObject({
                data: { Signup: { email: 'someuser@example.org' } },
                errors: undefined,
              })
            })

            it('creates no additional `EmailAddress` node', async () => {
              // admin account and the already existing user
              await expect(database.neode.all('EmailAddress')).resolves.toHaveLength(2)
              await expect(mutate({ mutation: Signup, variables })).resolves.toMatchObject({
                data: { Signup: { email: 'someuser@example.org' } },
                errors: undefined,
              })
              await expect(database.neode.all('EmailAddress')).resolves.toHaveLength(2)
            })
          })
        })
      })
    })
  })
})

describe('SignupVerification', () => {
  describe('given valid password and email', () => {
    beforeEach(() => {
      variables = {
        ...variables,
        nonce: '12345',
        name: 'John Doe',
        password: '123',
        email: 'john@example.org',
        termsAndConditionsAgreedVersion: '0.1.0',
        locale: 'en',
      }
    })

    describe('unauthenticated', () => {
      beforeEach(() => {
        authenticatedUser = null
      })

      describe('EmailAddress exists, but is already related to a user account', () => {
        beforeEach(async () => {
          const { email, nonce } = variables
          const [emailAddress, user] = await Promise.all([
            database.neode.model('EmailAddress').create({ email, nonce }),
            database.neode
              .model('User')
              .create({ name: 'Somebody', password: '1234', email: 'john@example.org' }),
          ])
          await emailAddress.relateTo(user, 'belongsTo')
        })

        describe('sending a valid nonce', () => {
          beforeEach(() => {
            variables = { ...variables, nonce: '12345' }
          })

          it('rejects', async () => {
            await expect(
              mutate({ mutation: SignupVerification, variables }),
            ).resolves.toMatchObject({
              errors: [{ message: 'Invalid email or nonce.' }],
            })
          })
        })
      })

      describe('disconnected EmailAddress exists', () => {
        beforeEach(async () => {
          const args = {
            email: 'john@example.org',
            nonce: '12345',
          }
          await database.neode.model('EmailAddress').create(args)
        })

        describe('sending a valid nonce', () => {
          it('creates a user account', async () => {
            await expect(
              mutate({ mutation: SignupVerification, variables }),
            ).resolves.toMatchObject({
              data: {
                SignupVerification: expect.objectContaining({
                  id: expect.any(String),
                }),
              },
            })
          })

          // The signup form submits an empty string for a location the user did not fill in, and
          // that is NOT a location named "". resolveLocationInput distinguishes the two by
          // reference: `undefined` means "leave it alone", `null` means "clear it", and only ''
          // arrives from the client — so without the normalisation every signup without a
          // location would forward '' to Mapbox and fail as an invalid locationName.
          it('accepts an empty locationName as "no location"', async () => {
            const { data, errors } = await mutate({
              mutation: SignupVerificationWithExtras,
              variables: { ...variables, locationName: '' },
            })

            expect(errors).toBeUndefined()
            expect(data.SignupVerification).toEqual(
              expect.objectContaining({ id: expect.any(String) }),
            )

            const { records } = await database.query({
              query: `MATCH (user:User { id: $id })
                      RETURN size([(user)-[:IS_IN]->(:Location) | 1]) AS locations`,
              variables: { id: data.SignupVerification.id },
            })

            expect(records[0].get('locations').toNumber()).toBe(0)
          })

          // #7018, #7239: the place picked on the last slide, as the network stores it.
          describe('with a location', () => {
            const feature = (attributes: Record<string, unknown>) => ({
              text_en: 'Switzerland',
              text_de: 'Schweiz',
              text_fr: 'Suisse',
              text_nl: 'Zwitserland',
              text_it: 'Svizzera',
              text_es: 'Suiza',
              text_pt: 'Suíça',
              text_pl: 'Szwajcaria',
              text_ru: 'Швейцария',
              text_sq: 'Zvicra',
              ...attributes,
            })
            // What Mapbox answers for the text "Schweiz" searched in several languages: Schweizer-
            // Reneke first, Switzerland under its English name — the name the page showed is in
            // none of them.
            const schweizSearch = {
              features: [
                feature({
                  id: 'place.98142462',
                  place_name: 'Schweizer-Reneke, North West, South Africa',
                  place_type: ['place'],
                }),
                feature({ id: 'country.8738', place_name: 'Switzerland', place_type: ['country'] }),
              ],
            }
            const switzerland = {
              features: [
                feature({ id: 'country.8738', place_name: 'Switzerland', place_type: ['country'] }),
              ],
            }

            let fetchSpy: ReturnType<typeof vi.spyOn>

            afterEach(() => {
              fetchSpy.mockRestore()
            })

            const located = async () => {
              const { records } = await database.query({
                query: `MATCH (user:User)-[:IS_IN]->(location:Location) RETURN location.id AS id`,
              })
              return records.map((record) => record.get('id') as string)
            }

            it('stores the place picked by its Mapbox id, whatever language it was shown in', async () => {
              fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
                json: async () => Promise.resolve(switzerland),
              } as unknown as Response)

              const { errors } = await mutate({
                mutation: SignupVerificationWithExtras,
                variables: {
                  ...variables,
                  locationName: 'Schweiz',
                  locationId: 'country.8738',
                  lat: 46.8,
                  lng: 8.2,
                },
              })

              expect(errors).toBeUndefined()
              expect(await located()).toEqual(['country.8738'])
            })

            // It used to store Schweizer-Reneke and create the account.
            it('refuses a name it cannot match exactly, before creating the account', async () => {
              fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
                json: async () => Promise.resolve(schweizSearch),
              } as unknown as Response)

              const { errors } = await mutate({
                mutation: SignupVerificationWithExtras,
                variables: { ...variables, locationName: 'Schweiz' },
              })

              expect(errors?.[0].extensions?.errorCode).toBe('LOCATION_NAME_NO_EXACT_MATCH')

              const { records } = await database.query({ query: 'MATCH (user:User) RETURN user' })

              expect(records).toHaveLength(0)
            })
          })

          // A GROUP invite code on signup: the invited account has to end up IN the group, as a
          // MEMBER — an invitation is the approval, so there is nothing left to approve (see
          // resolvers/inviteCodes.ts). This is the whole chain an invited person walks —
          // registering, redeeming, and arriving somewhere they may actually be.
          describe('signing up with a group invite code', () => {
            const GROUP_DESCRIPTION =
              'A description for the invite-code group that is comfortably longer than the hundred characters the Group model asks for.'

            const signUpWith = async (code: string) => {
              const { data, errors } = await mutate({
                mutation: SignupVerificationWithExtras,
                variables: { ...variables, inviteCode: code },
              })

              expect(errors).toBeUndefined()

              const { records } = await database.query({
                query: `MATCH (user:User { id: $id })-[membership:MEMBER_OF]->(:Group { id: 'invite-group' })
                        RETURN membership.role AS role`,
                variables: { id: data.SignupVerification.id as string },
              })
              return records[0]?.get('role') as string | undefined
            }

            const buildInviteGroup = async (template: string) => {
              await Factory.build('user', { id: 'group-host', name: 'Group Host' })
              await Factory.build(
                'group',
                { id: 'invite-group', template, description: GROUP_DESCRIPTION },
                { ownerId: 'group-host' },
              )
              await database.write({
                query: `MATCH (host:User { id: 'group-host' }), (group:Group { id: 'invite-group' })
                        MERGE (host)-[:GENERATED]->(code:InviteCode { code: 'GRPSUP' })
                        MERGE (code)-[:INVITES_TO]->(group)`,
              })
            }

            it('admits the new account as a member of a public group', async () => {
              await buildInviteGroup('public')

              expect(await signUpWith('GRPSUP')).toBe('usual')
            })

            it('admits it as a member of a closed group too, because it was invited', async () => {
              // It used to land as an applicant here: the door said "ask first", so the invited
              // account queued at a door somebody inside had already opened for it — and in a
              // SECRET group it queued where it could not even see what it was queuing for.
              // Who may walk in uninvited and who was invited are two questions.
              await buildInviteGroup('closed')

              expect(await signUpWith('GRPSUP')).toBe('usual')
            })

            it('does not consult the door at all', async () => {
              // The same closed group with the direct-join right taken off its non-member role:
              // nobody may walk in, and the invited account is still a member.
              await buildInviteGroup('closed')
              await database.write({
                query: `MATCH (:Group { id: 'invite-group' })-[:HAS_GROUP_ROLE]->(role:GroupRole { name: 'none' })
                        SET role.permissions = $permissions`,
                variables: { permissions: JSON.stringify(['group.read']) },
              })

              expect(await signUpWith('GRPSUP')).toBe('usual')
            })
          })

          // The one caller that passes `newUser = true` to redeemInviteCode. Redeeming on signup
          // is what links the fresh account to whoever invited it — the mutual FOLLOWS and the
          // INVITED edge that the invite statistics count. Redeeming the same link from an
          // ALREADY registered account deliberately does none of that.
          it('redeems the invite code the account signed up with', async () => {
            await Factory.build('user', { id: 'invite-host', name: 'Invite Host' })
            await database.write({
              query: `MATCH (host:User { id: 'invite-host' })
                      MERGE (host)-[:GENERATED]->(:InviteCode { code: 'SIGNUP' })`,
            })

            const { data, errors } = await mutate({
              mutation: SignupVerificationWithExtras,
              variables: { ...variables, inviteCode: 'SIGNUP' },
            })

            expect(errors).toBeUndefined()

            // BOTH follow directions, because the resolver writes both (inviteCodes.ts MERGEs
            // user→host and host→user) and "mutual" is the whole point: the invitee lands on a
            // populated feed, the host sees the account they brought in. Asserting one direction
            // would let the other silently go missing — and a half-followed pair looks fine from
            // whichever side happens to be checked first.
            const { records } = await database.query({
              query: `MATCH (host:User { id: 'invite-host' }), (user:User { id: $id })
                      RETURN exists((host)-[:INVITED]->(user)) AS invited,
                             exists((user)-[:REDEEMED]->(:InviteCode { code: 'SIGNUP' })) AS redeemed,
                             exists((user)-[:FOLLOWS]->(host)) AS followsHost,
                             exists((host)-[:FOLLOWS]->(user)) AS followedByHost`,
              variables: { id: data.SignupVerification.id },
            })

            expect(records[0].toObject()).toEqual({
              invited: true,
              redeemed: true,
              followsHost: true,
              followedByHost: true,
            })
          })

          // Signing up with a code takes two steps, and the code was accepted in the first
          // (Signup). That acceptance holds when the e-mail address is verified: a code that
          // expired, or was invalidated, in between is still redeemed for this registration.
          // Which code Signup accepted is not kept (#11426), so what counts is whether the code
          // was valid when the address was signed up. Only existing accounts get no expired code
          // (#10887, inviteCodes.spec.ts).
          describe('with a code that is no longer valid', () => {
            // The address was signed up two days ago.
            beforeEach(async () => {
              await database.write({
                query: `MATCH (email:EmailAddress { email: 'john@example.org' })
                        SET email.createdAt = toString(datetime() - duration('P2D'))`,
              })
            })

            const expiredCode = async (code: string, groupId?: string, expiredAgo = 'P1D') => {
              await Factory.build('user', { id: 'invite-host', name: 'Invite Host' })
              if (groupId) {
                await Factory.build(
                  'group',
                  {
                    id: groupId,
                    template: 'public',
                    description:
                      'A description for the invite-code group that is comfortably longer than the hundred characters the Group model asks for.',
                  },
                  { ownerId: 'invite-host' },
                )
              }
              await database.write({
                query: `MATCH (host:User { id: 'invite-host' })
                        MERGE (host)-[:GENERATED]->(code:InviteCode { code: $code })
                        SET code.expiresAt = toString(datetime() - duration($expiredAgo))
                        WITH code
                        OPTIONAL MATCH (group:Group { id: $groupId })
                        FOREACH (_ IN CASE WHEN group IS NULL THEN [] ELSE [1] END |
                          MERGE (code)-[:INVITES_TO]->(group))`,
                variables: { code, groupId: groupId ?? null, expiredAgo },
              })
            }

            const signUpWith = async (code: string) => {
              const { data, errors } = await mutate({
                mutation: SignupVerificationWithExtras,
                variables: { ...variables, inviteCode: code },
              })

              expect(errors).toBeUndefined()

              const { records } = await database.query({
                query: `MATCH (host:User { id: 'invite-host' }), (user:User { id: $id })
                        RETURN exists((user)-[:REDEEMED]->(:InviteCode { code: $code })) AS redeemed,
                               exists((host)-[:INVITED]->(user)) AS invited,
                               exists((user)-[:MEMBER_OF]->(:Group)) AS member`,
                variables: { id: data.SignupVerification.id as string, code },
              })
              return records[0].toObject()
            }

            it('still redeems a personal code that expired after Signup', async () => {
              await expiredCode('EXPPRS')

              expect(await signUpWith('EXPPRS')).toEqual({
                redeemed: true,
                invited: true,
                member: false,
              })
            })

            it('still redeems a group code that expired after Signup, into the group', async () => {
              await expiredCode('EXPGRP', 'expired-invite-group')

              expect(await signUpWith('EXPGRP')).toEqual({
                redeemed: true,
                invited: true,
                member: true,
              })
            })

            // A leaked link its host had closed before: sent along at verification instead of the
            // code Signup accepted, it lets nobody in.
            it.each([
              ['a personal', 'OLDPRS', undefined],
              ['a group', 'OLDGRP', 'closed-invite-group'],
            ])(
              'redeems no %s code that was invalidated before Signup',
              async (_kind, code, groupId) => {
                await expiredCode(code, groupId, 'P3D')

                expect(await signUpWith(code)).toEqual({
                  redeemed: false,
                  invited: false,
                  member: false,
                })
              },
            )
          })

          it('fails hard and persists no user when the baseline "user" role is missing', async () => {
            // Simulate a misconfigured DB where role seeding never ran. The single-
            // role model needs exactly one HAS_ROLE edge, so signup must roll back
            // rather than create an edgeless, half-initialized account.
            await database.write({ query: `MATCH (r:Role {id: 'user'}) DETACH DELETE r` })

            const { data, errors } = await mutate({ mutation: SignupVerification, variables })

            // Assert the specific baseline-role failure (not just any error) and that
            // the mutation yielded no account — otherwise an unrelated error would let
            // this test pass and mask a regression.
            expect(errors).toEqual([
              expect.objectContaining({
                message: expect.stringContaining('baseline "user" role is not seeded'),
              }),
            ])
            expect(data?.SignupVerification ?? null).toBeNull()

            const { records } = await database.neode.cypher(
              `MATCH (u:User {name: $name}) RETURN u`,
              { name: 'John Doe' },
            )

            expect(records).toHaveLength(0)
          })

          it('sets `verifiedAt` attribute of EmailAddress', async () => {
            await mutate({ mutation: SignupVerification, variables })
            const email = await database.neode.first(
              'EmailAddress',
              { email: 'john@example.org' },
              undefined,
            )

            await expect(email.toJson()).resolves.toEqual(
              expect.objectContaining({
                verifiedAt: expect.any(String),
              }),
            )
          })

          it('connects User with EmailAddress', async () => {
            const cypher = `
                MATCH(email:EmailAddress)-[:BELONGS_TO]->(u:User {name: $name})
                RETURN email
              `
            await mutate({ mutation: SignupVerification, variables })
            const { records: emails } = await database.neode.cypher(cypher, { name: 'John Doe' })

            expect(emails).toHaveLength(1)
          })

          it('sets `about` attribute of User', async () => {
            variables = { ...variables, about: 'Find this description in the user profile' }
            await mutate({ mutation: SignupVerification, variables })
            const user = await database.neode.first('User', { name: 'John Doe' }, undefined)

            await expect(user.toJson()).resolves.toMatchObject({
              about: 'Find this description in the user profile',
            })
          })

          it('allowing the about field to be an empty string', async () => {
            variables = { ...variables, about: '' }

            await expect(
              mutate({ mutation: SignupVerification, variables }),
            ).resolves.toMatchObject({
              data: {
                SignupVerification: expect.objectContaining({
                  id: expect.any(String),
                }),
              },
            })
          })

          it('marks the EmailAddress as primary', async () => {
            const cypher = `
                MATCH(email:EmailAddress)<-[:PRIMARY_EMAIL]-(u:User {name: $name})
                RETURN email
              `
            await mutate({ mutation: SignupVerification, variables })
            const { records: emails } = await database.neode.cypher(cypher, { name: 'John Doe' })

            expect(emails).toHaveLength(1)
          })

          it('updates termsAndConditionsAgreedVersion', async () => {
            await expect(
              mutate({ mutation: SignupVerification, variables }),
            ).resolves.toMatchObject({
              data: {
                SignupVerification: expect.objectContaining({
                  termsAndConditionsAgreedVersion: '0.1.0',
                }),
              },
            })
          })

          it('updates termsAndConditionsAgreedAt', async () => {
            await expect(
              mutate({ mutation: SignupVerification, variables }),
            ).resolves.toMatchObject({
              data: {
                SignupVerification: expect.objectContaining({
                  termsAndConditionsAgreedAt: expect.any(String),
                }),
              },
            })
          })

          it('rejects if version of terms and conditions is missing', async () => {
            variables = { ...variables, termsAndConditionsAgreedVersion: null }

            await expect(
              mutate({ mutation: SignupVerification, variables }),
            ).resolves.toMatchObject({
              errors: [
                {
                  message:
                    'Variable "$termsAndConditionsAgreedVersion" of non-null type "String!" must not be null.',
                },
              ],
            })
          })

          it('rejects if version of terms and conditions has wrong format', async () => {
            variables = { ...variables, termsAndConditionsAgreedVersion: 'invalid version format' }

            await expect(
              mutate({ mutation: SignupVerification, variables }),
            ).resolves.toMatchObject({
              errors: [{ message: 'Invalid version format!' }],
            })
          })

          // The webapp holds the name to branding.user.nameLength*, but the API used to take any
          // name at signup — only UpdateUser checked one, and that only for its minimum.
          describe('holds the name to the brand bounds', () => {
            it('rejects a name shorter than the minimum, not counting surrounding spaces', async () => {
              variables = { ...variables, name: '  ab  ' }

              await expect(
                mutate({ mutation: SignupVerification, variables }),
              ).resolves.toMatchObject({
                data: { SignupVerification: null },
                errors: [{ message: 'The name must be at least 3 characters long.' }],
              })
            })

            it('rejects a name longer than the maximum', async () => {
              variables = { ...variables, name: 'a'.repeat(51) }

              await expect(
                mutate({ mutation: SignupVerification, variables }),
              ).resolves.toMatchObject({
                data: { SignupVerification: null },
                errors: [{ message: 'The name must be at most 50 characters long.' }],
              })
            })

            it('stores the name without surrounding spaces', async () => {
              variables = { ...variables, name: '  John Doe  ' }
              await mutate({ mutation: SignupVerification, variables })

              const { records } = await database.neode.cypher(
                'MATCH (u:User)-[:PRIMARY_EMAIL]->(:EmailAddress {email: $email}) RETURN u.name AS name',
                { email: variables.email },
              )

              expect(records.map((record) => record.get('name') as string)).toEqual(['John Doe'])
            })

            it('creates no user for a refused name', async () => {
              variables = { ...variables, name: 'ab' }
              await mutate({ mutation: SignupVerification, variables })

              const { records } = await database.neode.cypher(
                'MATCH (u:User {name: $name}) RETURN u',
                { name: 'ab' },
              )

              expect(records).toHaveLength(0)
            })

            it('reads the bounds from the branding', async () => {
              const original = getBranding()
              setBranding({ ...original, user: { ...original.user, nameLengthMin: 2 } })
              try {
                variables = { ...variables, name: 'Jo' }

                await expect(
                  mutate({ mutation: SignupVerification, variables }),
                ).resolves.toMatchObject({
                  data: { SignupVerification: { id: expect.any(String) } },
                })
              } finally {
                setBranding(original)
              }
            })
          })

          describe('holds the slug to the brand bounds', () => {
            it('rejects a chosen slug shorter than the minimum', async () => {
              variables = { ...variables, slug: 'jd' }

              await expect(
                mutate({ mutation: SignupVerification, variables }),
              ).resolves.toMatchObject({
                data: { SignupVerification: null },
                errors: [{ message: 'The slug must be at least 3 characters long.' }],
              })
            })

            it('rejects a chosen slug longer than the maximum', async () => {
              variables = { ...variables, slug: 'j'.repeat(51) }

              await expect(
                mutate({ mutation: SignupVerification, variables }),
              ).resolves.toMatchObject({
                data: { SignupVerification: null },
                errors: [{ message: 'The slug must be at most 50 characters long.' }],
              })
            })

            it('rejects a chosen slug with characters outside the alphabet', async () => {
              variables = { ...variables, slug: 'Foo Bar!' }

              await expect(
                mutate({ mutation: SignupVerification, variables }),
              ).resolves.toMatchObject({
                data: { SignupVerification: null },
                errors: [
                  {
                    message:
                      'The slug may only contain lowercase letters (a–z), numbers (0–9), underscores and hyphens.',
                  },
                ],
              })
            })

            it('derives a slug inside the alphabet from a name outside it', async () => {
              variables = { ...variables, name: 'Foo Bar!' }

              await expect(
                mutate({ mutation: SignupVerification, variables }),
              ).resolves.toMatchObject({
                data: { SignupVerification: { slug: 'foo-bar' } },
              })
            })

            it('derives a slug within the bounds from a name that transliterates longer', async () => {
              // 50 characters of name, 100 of slug before the cut
              variables = { ...variables, name: 'ä'.repeat(50) }

              await expect(
                mutate({ mutation: SignupVerification, variables }),
              ).resolves.toMatchObject({
                data: { SignupVerification: { slug: 'ae'.repeat(25) } },
              })
            })

            it('derives a slug at least as long as the minimum from a name that strips to less', async () => {
              variables = { ...variables, name: 'Jo 😀' }

              await expect(
                mutate({ mutation: SignupVerification, variables }),
              ).resolves.toMatchObject({
                data: { SignupVerification: { slug: 'jo-1' } },
              })
            })
          })
        })

        describe('sending invalid nonce', () => {
          beforeEach(() => {
            variables = { ...variables, nonce: 'wut2' }
          })

          it('rejects', async () => {
            await expect(
              mutate({ mutation: SignupVerification, variables }),
            ).resolves.toMatchObject({
              errors: [{ message: 'Invalid email or nonce.' }],
            })
          })
        })
      })
    })
  })
})
