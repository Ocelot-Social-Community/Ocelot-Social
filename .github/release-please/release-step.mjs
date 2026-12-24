// Recognising a workflow step that runs release-please, for lint.mjs.
//
// Two forms do: the action, with its `config-file`/`manifest-file` inputs, and release.mjs, which
// publish.yml runs for the application because the action cannot load the plugin root-config.json
// lists (package-breaking.mjs). For the checks that read the pairing (one workflow per config, the
// matching manifest, the heal in front) both are the same thing, so both are answered here — a lint
// that only knew the action would report the application as released by no workflow at all.

export const ACTION = 'googleapis/release-please-action@'
export const SCRIPT = 'release-please/release.mjs'

/**
 * The config/manifest pair a step runs release-please with, or null if it does not run it.
 *
 * The script form counts only as a whole `run` of `node <script> <config> <manifest>`, each
 * argument bare or quoted as one word — a step that merely mentions the script (an `echo`, a
 * `--dry-run`, a second command) releases nothing and must not satisfy the checks.
 *
 * @param {object} step a parsed workflow step
 * @returns {{ via: 'action' | 'script', configFile: string | undefined, manifestFile: string | undefined } | null}
 */
export function releaseStepOf(step) {
  if (typeof step?.uses === 'string' && step.uses.startsWith(ACTION)) {
    return { via: 'action', configFile: step.with?.['config-file'], manifestFile: step.with?.['manifest-file'] }
  }
  if (typeof step?.run !== 'string') return null
  const args = step.run.trim().split(/\s+/).map((arg) => arg.replace(/^(['"])(.*)\1$/, '$2'))
  if (args.length !== 4 || args[0] !== 'node') return null
  if (args[1] !== `.github/${SCRIPT}` && args[1] !== `./.github/${SCRIPT}`) return null
  return { via: 'script', configFile: args[2], manifestFile: args[3] }
}
