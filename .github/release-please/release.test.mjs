import assert from 'node:assert/strict'
import test from 'node:test'

import { PLUGIN_NAME } from './package-breaking.mjs'
import { formatOutputs, main, pullRequestOutputs, registerPackageBreakingPlugin, releaseOutputs } from './release.mjs'

// What Manifest#createReleases returns for a merged root release pull request, trimmed.
const rootRelease = {
  id: 1,
  path: '.',
  version: '3.23.0',
  major: 3,
  minor: 23,
  patch: 0,
  prNumber: 11188,
  tagName: '3.23.0',
  sha: 'abc',
  notes: '## 3.23.0\n\n### Features',
  url: 'https://github.com/o/r/releases/tag/3.23.0',
  uploadUrl: 'https://uploads.github.com/…',
}

test('a release yields the action’s unprefixed root outputs', () => {
  const outputs = releaseOutputs([undefined, rootRelease])
  assert.equal(outputs.releases_created, true)
  assert.equal(outputs.release_created, true)
  assert.equal(outputs.version, '3.23.0')
  assert.equal(outputs.tag_name, '3.23.0')
  assert.equal(outputs.body, '## 3.23.0\n\n### Features')
  assert.equal(outputs.html_url, rootRelease.url)
  assert.equal(outputs.upload_url, rootRelease.uploadUrl)
  assert.equal(outputs.paths_released, '["."]')
  assert.equal('tagName' in outputs, false)
})

test('no release, no version — publish.yml then sees an empty `version`', () => {
  assert.deepEqual(releaseOutputs([undefined]), { releases_created: false, paths_released: '[]' })
})

test('a release of another path is counted but not output as the root’s', () => {
  const outputs = releaseOutputs([{ ...rootRelease, path: 'packages/ui', version: '0.1.0' }])
  assert.equal(outputs.releases_created, true)
  assert.equal(outputs.paths_released, '["packages/ui"]')
  assert.equal('version' in outputs, false)
})

test('pull request outputs', () => {
  assert.deepEqual(pullRequestOutputs([undefined]), { prs_created: false })
  const pr = { number: 11188, title: 'chore(release): v3.23.0' }
  assert.deepEqual(pullRequestOutputs([pr]), { prs_created: true, pr: JSON.stringify(pr), prs: JSON.stringify([pr]) })
})

test('outputs in the $GITHUB_OUTPUT heredoc form, multi-line values included', () => {
  assert.equal(formatOutputs({ version: '3.23.0', release_created: true, body: 'a\nb' }), [
    'version<<ghadelimiter_release_please', '3.23.0', 'ghadelimiter_release_please',
    'release_created<<ghadelimiter_release_please', 'true', 'ghadelimiter_release_please',
    'body<<ghadelimiter_release_please', 'a', 'b', 'ghadelimiter_release_please', '',
  ].join('\n'))
})

test('a release without notes still yields every output, its body empty', () => {
  const outputs = releaseOutputs([{ ...rootRelease, notes: undefined }])
  assert.equal(outputs.version, '3.23.0')
  assert.equal(formatOutputs({ body: outputs.body, version: outputs.version }), [
    'body<<ghadelimiter_release_please', '', 'ghadelimiter_release_please',
    'version<<ghadelimiter_release_please', '3.23.0', 'ghadelimiter_release_please', '',
  ].join('\n'))
})

test('a value containing the delimiter cannot end its block early', () => {
  const text = formatOutputs({ body: 'x\nghadelimiter_release_please\ny' })
  assert.equal(text, 'body<<ghadelimiter_release_please_\nx\nghadelimiter_release_please\ny\nghadelimiter_release_please_\n')
})

test('registers the plugin under the name the config lists, demoting package breaking changes', () => {
  const registered = new Map()
  class ManifestPlugin {
    constructor(github, targetBranch, repositoryConfig, logger) {
      Object.assign(this, { github, targetBranch, repositoryConfig, logger })
    }
  }
  const fakeRequire = (id) =>
    ({
      'release-please': { registerPlugin: (name, builder) => registered.set(name, builder) },
      'release-please/build/src/plugin': { ManifestPlugin },
    })[id]

  registerPackageBreakingPlugin(fakeRequire)

  const logged = []
  const plugin = registered.get(PLUGIN_NAME)({ github: {}, targetBranch: 'master', repositoryConfig: {}, logger: { info: (l) => logged.push(l) } })
  assert.ok(plugin instanceof ManifestPlugin)
  const [commit] = plugin.processCommits([
    { sha: 'b7ffb0b79', message: 'feat(package/ui)!: x', type: 'feat', scope: 'package/ui', bareMessage: 'x', breaking: true, notes: [{ title: 'BREAKING CHANGE', text: 'x' }] },
  ])
  assert.equal(commit.breaking, false)
  assert.equal(logged.length, 1)
})

test('refuses to run without its arguments and environment', async () => {
  const env = { GH_TOKEN: 't', GITHUB_REPOSITORY: 'o/r' }
  for (const [argv, environment] of [
    [[], env],
    [['root-config.json'], env],
    [['root-config.json', 'root-manifest.json', 'extra'], env],
    [['root-config.json', 'root-manifest.json'], { ...env, GH_TOKEN: undefined }],
    [['root-config.json', 'root-manifest.json'], { ...env, GITHUB_REPOSITORY: 'no-slash' }],
  ]) {
    const lines = []
    assert.equal(await main({ argv, env: environment, out: (l) => lines.push(l) }), 2, JSON.stringify(argv))
    assert.match(lines[0], /^usage:/)
  }
})
