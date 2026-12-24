import assert from 'node:assert/strict'
import test from 'node:test'

import { commandArgs, releaseStepOf } from './release-step.mjs'

const CONFIG = '.github/release-please/root-config.json'
const MANIFEST = '.github/release-please/root-manifest.json'

test('the action, with its inputs', () => {
  const step = { uses: 'googleapis/release-please-action@27f1e904 # v5.0.4', with: { 'config-file': CONFIG, 'manifest-file': MANIFEST } }
  assert.deepEqual(releaseStepOf(step), { via: 'action', configFile: CONFIG, manifestFile: MANIFEST })
})

test('the action without inputs still counts, with the inputs missing', () => {
  assert.deepEqual(releaseStepOf({ uses: 'googleapis/release-please-action@abc' }), { via: 'action', configFile: undefined, manifestFile: undefined })
})

test('release.mjs, bare, prefixed or quoted', () => {
  for (const run of [
    `node .github/release-please/release.mjs ${CONFIG} ${MANIFEST}`,
    `node ./.github/release-please/release.mjs ${CONFIG} ${MANIFEST}\n`,
    `node ".github/release-please/release.mjs" '${CONFIG}' "${MANIFEST}"`,
  ]) {
    assert.deepEqual(releaseStepOf({ run }), { via: 'script', configFile: CONFIG, manifestFile: MANIFEST }, run)
  }
})

test('a step that only mentions the script releases nothing', () => {
  for (const run of [
    `node .github/release-please/release.mjs ${CONFIG} ${MANIFEST} --dry-run`,
    `node .github/release-please/release.mjs ${CONFIG}`,
    `echo .github/release-please/release.mjs ${CONFIG} ${MANIFEST}`,
    `node .github/release-please/heal-release-notes.mjs ${CONFIG} ${MANIFEST}`,
  ]) {
    assert.equal(releaseStepOf({ run }), null, run)
  }
})

test('other steps', () => {
  assert.equal(releaseStepOf({ uses: 'actions/checkout@v7' }), null)
  assert.equal(releaseStepOf({}), null)
  assert.equal(releaseStepOf(null), null)
})

test('a script and its arguments on separate lines are two commands, not a release step', () => {
  for (const run of [
    `node .github/release-please/release.mjs\n${CONFIG} ${MANIFEST}\n`,
    `node .github/release-please/release.mjs \\\n  ${CONFIG} ${MANIFEST}`,
    `node .github/release-please/release.mjs ${CONFIG}\r\n${MANIFEST}`,
  ]) {
    assert.equal(releaseStepOf({ run }), null, JSON.stringify(run))
  }
})

test('commandArgs: one command, trailing line break trimmed, quotes around whole words removed', () => {
  assert.deepEqual(commandArgs(`  node "a b" 'c'\n`), ['node', '"a', 'b"', 'c'])
  assert.deepEqual(commandArgs('node x\n'), ['node', 'x'])
  assert.equal(commandArgs('node x\nnode y'), null)
  assert.equal(commandArgs(undefined), null)
})
