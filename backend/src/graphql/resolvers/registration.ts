/* eslint-disable @typescript-eslint/no-unsafe-argument */
/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-return */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import { hash } from 'bcryptjs'

import { EmailAddress } from '@db/schema/entities/EmailAddress'
import { validateProperties } from '@db/schema/validate'
import { Errors } from '@graphql/errorRegistry'
import { AppError, UserInputError } from '@graphql/errors'

import existingEmailAddress from './helpers/existingEmailAddress'
import generateNonce from './helpers/generateNonce'
import normalizeEmail from './helpers/normalizeEmail'
import { redeemInviteCode } from './inviteCodes'
import { NEIGHBORHOOD_REVERSE_GEOCODE_TYPES, resolveLocationInput } from './users/location'

import type { Context } from '@src/context'

export default {
  Mutation: {
    Signup: async (_parent, args, context) => {
      args.nonce = generateNonce()
      args.email = normalizeEmail(args.email)
      const emailAddress = await existingEmailAddress({ args, context })
      /*
      if (emailAddress.user) {
        // what to do?
      }
      */
      if (emailAddress.alreadyExistingEmail) {
        return emailAddress.alreadyExistingEmail
      }
      // neode validated the address against db/models/EmailAddress before writing; that check
      // moves to the declaration. `args` carries more than the node does (locale, inviteCode),
      // so only the declared properties go in — `additionalProperties: false` would reject the
      // rest, and they are arguments, not node properties.
      const properties = {
        email: args.email as string,
        nonce: args.nonce as string,
        createdAt: new Date().toISOString(),
      }
      const invalid = validateProperties(EmailAddress, properties)
      if (invalid) {
        throw new UserInputError(invalid)
      }
      const created = await context.database.write({
        query: `
          CREATE (emailAddress:EmailAddress)
          SET emailAddress += $properties
          RETURN emailAddress {.*}
        `,
        variables: { properties },
      })
      return created.records[0].get('emailAddress')
    },
    SignupVerification: async (_parent, args, context: Context) => {
      const { termsAndConditionsAgreedVersion } = args
      const regEx = /^[0-9]+\.[0-9]+\.[0-9]+$/g
      if (!regEx.test(termsAndConditionsAgreedVersion)) {
        throw new UserInputError('Invalid version format!')
      }
      args.termsAndConditionsAgreedAt = new Date().toISOString()

      // The place picked on the last slide, resolved before the account is created — the same way
      // as a profile's (UpdateUser): by its Mapbox id where the form sends one, otherwise by its
      // exact name. Searched by name alone and falling back to Mapbox's top result, "Schweiz"
      // used to become Schweizer-Reneke in South Africa (#7018, #7239). A place that cannot be
      // resolved refuses the registration instead of creating the account without it.
      const location = await resolveLocationInput(
        args,
        context,
        NEIGHBORHOOD_REVERSE_GEOCODE_TYPES,
        'User',
      )

      let { nonce, email, inviteCode, locationName } = args
      email = normalizeEmail(email)
      delete args.nonce
      delete args.email
      delete args.inviteCode
      args.encryptedPassword = await hash(args.password, 10)
      delete args.password
      delete args.locationName

      const { driver } = context
      const session = driver.session()
      const writeTxResultPromise = session.writeTransaction(async (transaction) => {
        // No visibility backfill. Signing up used to walk every post in every non-public group
        // and write a CANNOT_SEE edge to each — O(posts) writes inside the signup transaction,
        // so the cost of registering grew with the age of the network. It was also racy: a post
        // created in a closed group by a transaction that had not committed yet was invisible
        // to this query, and this user was invisible to that one, so the post stayed readable
        // for the new account. A new user simply holds no memberships, which is all the
        // visibility rule needs to know.
        const createUserTransactionResponse = await transaction.run(
          `
            MATCH (email:EmailAddress {nonce: $nonce, email: $email})
            WHERE NOT (email)-[:BELONGS_TO]->()
            CREATE (user:User)
            MERGE (user)-[:PRIMARY_EMAIL]->(email)
            MERGE (user)<-[:BELONGS_TO]-(email)
            SET user += $args
            SET user.id = randomUUID()
            SET user.createdAt = toString(datetime())
            SET user.updatedAt = toString(datetime())
            SET user.allowEmbedIframes = false
            SET user.showShoutsPublicly = true
            SET user.locationName = $locationName
            SET email.verifiedAt = toString(datetime())
            WITH user, email
            OPTIONAL MATCH (baselineRole:Role {id: 'user'})
            FOREACH (r IN CASE WHEN baselineRole IS NULL THEN [] ELSE [baselineRole] END |
              MERGE (user)-[:HAS_ROLE]->(r)
            )
            RETURN user {.*} AS user, baselineRole IS NOT NULL AS roleAssigned,
              email.createdAt AS signedUpAt
          `,
          {
            args,
            nonce,
            email,
            inviteCode,
            locationName,
          },
        )
        const [record] = createUserTransactionResponse.records
        const user = record?.get('user')
        if (!user) {
          throw new AppError(Errors.REGISTRATION_CONFIRMATION_CODE_INVALID)
        }
        // The single-role model requires exactly one HAS_ROLE edge. If the baseline
        // 'user' role node is not seeded, fail hard (rolls back this transaction)
        // rather than persist a half-initialized, edgeless user that later breaks
        // roleName / userRoles / role filters.
        if (!record.get('roleAssigned')) {
          throw new Error(
            'The baseline "user" role is not seeded; cannot assign a role to the new account.',
          )
        }

        return { user, signedUpAt: record.get('signedUpAt') as string | null }
      })
      try {
        const { user, signedUpAt } = await writeTxResultPromise

        // To allow redeeming and return an User object we require a User in the context
        context.user = user

        if (inviteCode) {
          // Redeemed if it was valid when this address was signed up (see redeemInviteCode).
          await redeemInviteCode(context, inviteCode, true, signedUpAt ?? undefined)
        }

        await location.attach(session, 'User', user.id)
        return user
      } catch (e) {
        if (e.code === 'Neo.ClientError.Schema.ConstraintValidationFailed') {
          throw new AppError(Errors.REGISTRATION_USER_SLUG_ALREADY_TAKEN)
        }
        // Already a coded input error (e.g. an invalid nonce from the transaction above): keep it,
        // re-wrapping would drop its errorCode.
        if (e instanceof AppError || e instanceof UserInputError) {
          throw e
        }
        throw new UserInputError(e.message)
      } finally {
        await session.close()
      }
    },
  },
}
