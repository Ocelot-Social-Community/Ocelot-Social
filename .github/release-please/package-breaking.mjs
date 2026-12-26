// A breaking change in one of the packages is not a breaking change of the application.
//
// The application's release (root-config.json) sees every commit of the repository, the packages'
// commits included — deliberately, see README.md ("The application is different from the
// packages"): a `feat(package/ui)` ships with the app, so it bumps the app and is listed in its
// changelog. The `!` (or a `BREAKING CHANGE:` footer) on such a commit is a different matter. It
// says the package's API broke — `@ocelot-social/ui` stopped falling back to English texts, say
// (#11540) — and the webapp adapted to it in the same pull request. For the people running the
// application nothing broke, yet release-please would cut a new major of it.
//
// release-please reads one commit message for every config, so the marker cannot be dropped from
// the commit without the package losing its breaking bump too, and its config has no scope-based
// filter. What it does have is the `processCommits` plugin hook, which runs on the parsed commits
// of one config before the version is computed and the changelog written. The plugin here, listed
// only in root-config.json, demotes package-scoped breaking commits there: the application sees a
// plain `feat`/`fix`, the package's own config still sees the `!`.
//
// No dependency on release-please in this module, so node --test runs it as is; release.mjs wraps it
// into a plugin class.

// The name root-config.json lists under `plugins`. release.mjs registers it under this name;
// release-please-action does not know it and fails with `Unknown plugin type`, which is why that
// config has to run through release.mjs (lint.mjs checks both).
export const PLUGIN_NAME = 'package-breaking-is-not-app-breaking'

// The scope a package's commits carry: `package/ui`, `package/branding`. Exactly one segment after
// the slash, so a scope that merely starts like one is not mistaken for it.
const PACKAGE_SCOPE = /^package\/[^/]+$/

/**
 * Whether a parsed commit is a breaking change of a package rather than of the application.
 *
 * @param {{ scope: string | null, breaking: boolean }} commit a release-please ConventionalCommit
 * @returns {boolean}
 */
export const isPackageBreaking = (commit) => commit.breaking && PACKAGE_SCOPE.test(commit.scope ?? '')

// The `!` of a header: `feat(package/ui)!: …`.
const BANG = /^([\w-]+\([^)]*\))!:/

/**
 * Demotes package-scoped breaking commits to ordinary ones.
 *
 * Three things mark a parsed commit as breaking, and all three go, so the commit is listed under
 * its type's section like any other:
 * - `breaking` decides the major bump (DefaultVersioningStrategy);
 * - the `BREAKING CHANGE` notes are what DefaultChangelogNotes hands the changelog writer;
 * - the `!` in `message`, because the writer gets the message as the commit's header, and the
 *   conventionalcommits preset re-creates a breaking note from a `!` it finds there
 *   (`addBangNotes`) — dropping only the notes still printed a "⚠ BREAKING CHANGES" section.
 * `bareMessage`, the text the changelog prints, never had the `!`.
 *
 * Returns new objects; release-please hands each config its own parsed copies anyway, but nothing
 * here relies on that.
 *
 * @template {{ scope: string | null, breaking: boolean, notes: { title: string }[] }} C
 * @param {C[]} commits the parsed commits of one config
 * @param {(message: string) => void} [log] told about every commit demoted
 * @returns {C[]}
 */
export function demotePackageBreaking(commits, log = () => {}) {
  return commits.map((commit) => {
    if (!isPackageBreaking(commit)) return commit
    log(`not a breaking change of the application: ${commit.sha?.slice(0, 9) ?? '?'} ${commit.type}(${commit.scope})!: ${commit.bareMessage}`)
    return {
      ...commit,
      breaking: false,
      message: commit.message.replace(BANG, '$1:'),
      notes: commit.notes.filter((note) => note.title !== 'BREAKING CHANGE'),
    }
  })
}
