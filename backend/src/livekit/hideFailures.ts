import { GraphQLError } from 'graphql'

import { Errors } from '@graphql/errorRegistry'
import { AppError } from '@graphql/errors'
import logger from '@src/logger'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Resolver = (...args: any[]) => unknown

/**
 * Wraps the video call resolvers so that a failure behind them never reaches the client as it is.
 * What the media server answers when it refuses a request (a Twirp error), a timeout and any other
 * error that is not one of ours can carry the API key, host names and internal details: they go to
 * the server log, the client gets the neutral VIDEO_CALL_UNAVAILABLE (#11417). Errors of our own
 * (AppError and the shield's) pass unchanged, they are meant for the client.
 */
export const hidingFailures = <Resolvers extends Record<string, Resolver>>(
  resolvers: Resolvers,
): Resolvers =>
  Object.fromEntries(
    Object.entries(resolvers).map(([name, resolve]) => [
      name,
      async (...args: unknown[]) => {
        try {
          return await resolve(...args)
        } catch (err: unknown) {
          if (err instanceof GraphQLError) {
            throw err
          }
          logger.error(`${name} failed:`, err)
          throw new AppError(Errors.VIDEO_CALL_UNAVAILABLE)
        }
      },
    ]),
  ) as Resolvers
