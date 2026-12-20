/** Vue warnings of the running test; `src/test/setup.ts` fails the test on any left over. */
export const vueWarnings: string[] = []

/** Returns the warnings so far and clears them — for a test that expects one. */
export function takeVueWarnings(): string[] {
  return vueWarnings.splice(0)
}
