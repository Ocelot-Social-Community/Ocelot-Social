import assert from 'node:assert/strict'
import test from 'node:test'

import { demotePackageBreaking, isPackageBreaking } from './package-breaking.mjs'

// Shaped like release-please's ConventionalCommit for `feat(package/ui)!: …` — the `!` sets
// `breaking` and adds a BREAKING CHANGE note carrying the subject.
const commit = (overrides = {}) => ({
  sha: 'b7ffb0b79aaaaaaa',
  message: 'feat(package/ui)!: components require the texts they render',
  type: 'feat',
  scope: 'package/ui',
  bareMessage: 'components require the texts they render',
  breaking: true,
  notes: [{ title: 'BREAKING CHANGE', text: 'components require the texts they render' }],
  references: [],
  ...overrides,
})

test('a breaking change of a package is not one of the application', () => {
  const [demoted] = demotePackageBreaking([commit()])
  assert.equal(demoted.breaking, false)
  assert.deepEqual(demoted.notes, [])
  // The changelog writer reads the message as the header and would find the `!` there.
  assert.equal(demoted.message, 'feat(package/ui): components require the texts they render')
  // Still listed, under its own type, with its own subject.
  assert.equal(demoted.type, 'feat')
  assert.equal(demoted.bareMessage, 'components require the texts they render')
})

test('every package counts, whatever the type', () => {
  for (const [type, scope] of [
    ['feat', 'package/branding'],
    ['fix', 'package/ui'],
    ['refactor', 'package/ui'],
  ]) {
    assert.equal(demotePackageBreaking([commit({ type, scope })])[0].breaking, false, `${type}(${scope})!`)
  }
})

test('a breaking change of the application stays one', () => {
  for (const scope of ['webapp', 'backend', 'other', null]) {
    const original = commit({ scope })
    assert.equal(demotePackageBreaking([original])[0], original, `scope ${scope}`)
  }
})

test('only the exact package scope counts', () => {
  for (const scope of ['package', 'package/', 'package/ui/extra', 'packages/ui', 'webapp,package/ui']) {
    assert.equal(isPackageBreaking(commit({ scope })), false, `scope ${scope}`)
  }
})

test('non-breaking commits pass untouched', () => {
  const original = commit({ breaking: false, notes: [] })
  assert.equal(demotePackageBreaking([original])[0], original)
})

test('only the BREAKING CHANGE note goes, other notes stay', () => {
  const other = { title: 'Release-As', text: '1.0.0' }
  const [demoted] = demotePackageBreaking([commit({ notes: [{ title: 'BREAKING CHANGE', text: 'x' }, other] })])
  assert.deepEqual(demoted.notes, [other])
})

test('a breaking change given by footer has no `!` to remove, and keeps its message', () => {
  const message = 'feat(package/ui): texts are required\n\nBREAKING CHANGE: no English fallback'
  assert.equal(demotePackageBreaking([commit({ message })])[0].message, message)
})

test('does not mutate what it was given', () => {
  const original = commit()
  demotePackageBreaking([original])
  assert.equal(original.breaking, true)
  assert.equal(original.notes.length, 1)
})

test('says which commits it demoted', () => {
  const lines = []
  demotePackageBreaking([commit(), commit({ scope: 'webapp' })], (line) => lines.push(line))
  assert.deepEqual(lines, ['not a breaking change of the application: b7ffb0b79 feat(package/ui)!: components require the texts they render'])
})
