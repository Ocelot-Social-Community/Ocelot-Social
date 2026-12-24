// Runs release-please for one config/manifest pair the way release-please-action does, plus the
// plugin of package-breaking.mjs. Used by publish.yml for the application instead of the action:
// the action bundles release-please and offers no way to register a plugin of one's own, and an
// unknown name under `plugins` makes it fail with `Unknown plugin type`.
//
// What the action does (release-please-action v5.0.4, src/index.ts), and therefore this script:
// build the manifest from the config file and create the GitHub releases of merged release pull
// requests, then build it again and create or refresh the release pull request. The outputs are the
// action's, for the root path — unprefixed, as the action writes them for `.`. publish.yml reads
// only `version`.
//
// release-please comes from this directory's own package.json/package-lock.json, not the root one
// (see lint.mjs on why); Dependabot keeps it current, and the lint validates against the same lock.
//
//   npm ci --prefix .github/release-please
//   GH_TOKEN=… GITHUB_REPOSITORY=owner/name node release.mjs <config file> <manifest file> [--dry-run]
//
// `--dry-run` writes nothing: it prints the release pull request(s) the run would open or refresh —
// title, version, notes — which is how a config change is checked before it lands.

import { appendFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

import { PLUGIN_NAME, demotePackageBreaking } from './package-breaking.mjs'

const usage = 'usage: GH_TOKEN=… GITHUB_REPOSITORY=owner/name node release.mjs <config file> <manifest file> [--dry-run]'

/**
 * The action's outputs for the releases a run created, root path only — this script releases the
 * application, whose path is `.`. Key renames as in the action's `outputReleases`.
 *
 * @param {object[]} releases what Manifest#createReleases returned, `undefined` entries included
 * @returns {Record<string, string | number | boolean>}
 */
export function releaseOutputs(releases) {
  const created = releases.filter(Boolean)
  const outputs = { releases_created: created.length > 0 }
  const paths = []
  const rename = { tagName: 'tag_name', uploadUrl: 'upload_url', notes: 'body', url: 'html_url' }
  for (const release of created) {
    const releasePath = release.path || '.'
    paths.push(releasePath)
    if (releasePath !== '.') continue
    outputs.release_created = true
    for (const [key, value] of Object.entries(release)) outputs[rename[key] ?? key] = value
  }
  outputs.paths_released = JSON.stringify(paths)
  return outputs
}

/**
 * The action's outputs for the release pull requests a run created or refreshed.
 *
 * @param {object[]} prs what Manifest#createPullRequests returned, `undefined` entries included
 * @returns {Record<string, string | boolean>}
 */
export function pullRequestOutputs(prs) {
  const created = prs.filter(Boolean)
  if (created.length === 0) return { prs_created: false }
  return { prs_created: true, pr: JSON.stringify(created[0]), prs: JSON.stringify(created) }
}

/**
 * Outputs in the `$GITHUB_OUTPUT` file format. Every value in the heredoc form, which takes
 * multi-line values (a release body) and single-line ones alike; the delimiter is checked against
 * the value so a body cannot end the block early.
 *
 * @param {Record<string, unknown>} outputs
 * @returns {string}
 */
export function formatOutputs(outputs) {
  return Object.entries(outputs)
    .map(([key, value]) => {
      // `undefined` (a release without notes leaves `body` so) is written as empty, not dropped:
      // JSON.stringify gives no string for it, and the step's outputs are all or nothing.
      const text = typeof value === 'string' ? value : (JSON.stringify(value) ?? '')
      let delimiter = 'ghadelimiter_release_please'
      while (text.includes(delimiter)) delimiter += '_'
      return `${key}<<${delimiter}\n${text}\n${delimiter}\n`
    })
    .join('')
}

/**
 * Registers the plugin with release-please, under the name the config lists.
 *
 * ManifestPlugin is not exported from release-please's index, but it is the base class every
 * built-in plugin extends, and extending it means hooks a later release-please adds get their
 * no-op default instead of a TypeError.
 *
 * @param {(id: string) => any} require resolving against the release-please install
 */
export function registerPackageBreakingPlugin(require) {
  const { registerPlugin } = require('release-please')
  const { ManifestPlugin } = require('release-please/build/src/plugin')
  class PackageBreakingIsNotAppBreaking extends ManifestPlugin {
    processCommits(commits) {
      return demotePackageBreaking(commits, (line) => this.logger.info(line))
    }
  }
  registerPlugin(PLUGIN_NAME, (options) => new PackageBreakingIsNotAppBreaking(options.github, options.targetBranch, options.repositoryConfig, options.logger))
}

/**
 * @param {object} options
 * @param {string[]} options.argv the arguments after the script path
 * @param {Record<string, string | undefined>} options.env
 * @param {(line: string) => void} options.out
 * @returns {Promise<number>} the exit code
 */
export async function main({ argv, env, out }) {
  const dryRun = argv.includes('--dry-run')
  const [configFile, manifestFile, ...rest] = argv.filter((arg) => arg !== '--dry-run')
  const { GH_TOKEN: token, GITHUB_REPOSITORY: repository } = env
  if (!configFile || !manifestFile || rest.length > 0 || !token || !repository?.includes('/')) {
    out(usage)
    return 2
  }

  const require = createRequire(import.meta.url)
  const { GitHub, Manifest, VERSION } = require('release-please')
  registerPackageBreakingPlugin(require)
  out(`release-please ${VERSION}, ${configFile}${dryRun ? ' (dry run)' : ''}`)

  const [owner, repo] = repository.split('/')
  const github = await GitHub.create({
    owner,
    repo,
    token,
    apiUrl: env.GITHUB_API_URL || 'https://api.github.com',
    graphqlUrl: (env.GITHUB_GRAPHQL_URL || '').replace(/\/graphql$/, '') || 'https://api.github.com',
  })
  // Built anew for each phase, as the action does: creating the releases changes what the pull
  // request phase finds.
  const manifest = () => Manifest.fromManifest(github, github.repository.defaultBranch, configFile, manifestFile)

  if (dryRun) {
    for (const pr of await (await manifest()).buildPullRequests()) {
      out(`\n${pr.title.toString()}  (version ${pr.version?.toString() ?? 'none'}, branch ${pr.headRefName})\n`)
      out(pr.body.toString())
    }
    return 0
  }

  const outputs = {
    ...releaseOutputs(await (await manifest()).createReleases()),
    ...pullRequestOutputs(await (await manifest()).createPullRequests()),
  }
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, formatOutputs(outputs))
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = await main({ argv: process.argv.slice(2), env: process.env, out: console.log })
  } catch (error) {
    console.error(`release-please failed: ${error.message}`)
    process.exitCode = 1
  }
}
