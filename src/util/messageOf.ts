/**
 * The message of anything thrown: an `Error`'s message, otherwise the value
 * as a string. Pure.
 *
 * @module
 */

/**
 * The message of a thrown value.
 *
 * @param error - What was thrown.
 * @returns Its message.
 */
export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
