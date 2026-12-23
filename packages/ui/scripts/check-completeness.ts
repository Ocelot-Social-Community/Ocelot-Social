/* eslint-disable no-console */
/**
 * Completeness checker for @ocelot-social/ui components
 *
 * Checks:
 * 1. Every component has a story file (documentation)
 * 2. Every component has a visual regression test file (quality)
 * 3. Visual tests include accessibility checks via checkA11y() (quality)
 * 4. Every component has keyboard accessibility tests (quality)
 * 5. All variant values are demonstrated in stories (coverage)
 * 6. All stories have visual regression tests (coverage)
 * 7. No literal colours in component source — they have no dark-theme counterpart (theming)
 * 8. Every component carries the `// @vue/component` marker, without which eslint-plugin-vue
 *    skips it: it only recognises `defineComponent` from `vue`, ours comes from `vue-demi` (lint)
 * 9. Visual tests use the shared `checkA11y` of `src/test/visual.ts`, so every component is
 *    checked with the same axe configuration (quality)
 * 10. Every `v8`/`c8`/`istanbul`/`node:coverage ignore` gives its reason, spans at most 30 lines and never a whole file: a Vue 2 branch, an SSR
 *     guard, a defensive check — not a whole render function (coverage)
 *
 * Note: JSDoc comments on props are checked via ESLint (vue/require-prop-comment)
 */

import { readFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

import { glob } from 'glob'
import {
  createSourceFile,
  forEachChild,
  getLeadingCommentRanges,
  getTrailingCommentRanges,
  isConditionalExpression,
  isExpressionStatement,
  isIfStatement,
  ScriptTarget,
  SyntaxKind,
} from 'typescript'

import { findLiteralColours } from './literal-colours'

import type { CommentRange, Node, SourceFile } from 'typescript'

/**
 * Convert PascalCase to kebab-case (e.g., "AllVariants" -> "all-variants")
 */
function toKebabCase(str: string): string {
  return str.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()
}

/** Read file contents, returning null if the file does not exist */
async function tryReadFile(path: string): Promise<string | null> {
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- path from glob, not user input
    return await readFile(path, 'utf-8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null
    }
    throw error
  }
}

interface CheckResult {
  component: string
  errors: string[]
  warnings: string[]
}

function checkVisualTests(
  visualTestContent: string | null,
  visualTestPath: string,
  errors: string[],
): void {
  if (visualTestContent === null) {
    errors.push(`Missing visual test file: ${visualTestPath}`)
  } else if (!visualTestContent.includes('checkA11y(')) {
    errors.push(`Missing checkA11y() calls in visual tests: ${visualTestPath}`)
  } else if (
    !/import \{[^}]*\bcheckA11y\b[^}]*\} from '#src\/test\/visual'/.test(visualTestContent)
  ) {
    errors.push(
      `checkA11y() must come from '#src/test/visual', not a local copy: ${visualTestPath}`,
    )
  }
}

function checkKeyboardA11y(
  unitTestContent: string | null,
  unitTestPath: string,
  errors: string[],
): void {
  if (unitTestContent !== null) {
    if (!/describe\(\s*['"]keyboard accessibility['"]/.test(unitTestContent)) {
      errors.push(`Missing keyboard accessibility tests in: ${unitTestPath}`)
    }
  } else {
    errors.push(`Missing unit test file: ${unitTestPath}`)
  }
}

function checkStoryCoverage(
  storyContent: string,
  visualTestContent: string,
  warnings: string[],
): void {
  const storyExports = storyContent.matchAll(/export\s+const\s+(\w+):\s*Story/g)

  for (const match of storyExports) {
    const storyName = match[1]
    if (storyName === 'Playground') {
      continue
    }
    const kebabName = toKebabCase(storyName)

    if (!visualTestContent.includes(`--${kebabName}`)) {
      warnings.push(`Story "${storyName}" missing visual test (--${kebabName})`)
    }
  }
}

const results: CheckResult[] = []

// Find all Vue components (excluding index files)
const components = [
  ...(await glob('src/components/**/Os*.vue')),
  ...(await glob('src/ocelot/components/**/*.vue')),
]

for (const componentPath of components) {
  const componentName = basename(componentPath, '.vue')
  const componentDir = dirname(componentPath)
  const storyPath = join(componentDir, `${componentName}.stories.ts`)
  const visualTestPath = join(componentDir, `${componentName}.visual.spec.ts`)
  const unitTestPath = join(componentDir, `${componentName}.spec.ts`)
  const variantsPath = join(
    componentDir,
    `${componentName.replace(/^Os/, '').toLowerCase()}.variants.ts`,
  )

  const result: CheckResult = {
    component: componentName,
    errors: [],
    warnings: [],
  }

  // Read all files once (null = file does not exist)
  const [storyContent, visualTestContent, unitTestContent, variantsContent] = await Promise.all([
    tryReadFile(storyPath),
    tryReadFile(visualTestPath),
    tryReadFile(unitTestPath),
    tryReadFile(variantsPath),
  ])

  // Check 8: eslint-plugin-vue sees the component
  const componentSource = (await tryReadFile(componentPath)) ?? ''
  if (!/\/\/ @vue\/component\b.*\r?\n\s*export default defineComponent\(/.test(componentSource)) {
    result.errors.push(
      `Missing "// @vue/component" right above "export default defineComponent(": ${componentPath}`,
    )
  }

  // Check 1: Story file exists
  if (storyContent === null) {
    result.errors.push(`Missing story file: ${storyPath}`)
  }

  // Check 2 & 3: Visual regression tests with a11y checks
  checkVisualTests(visualTestContent, visualTestPath, result.errors)

  // Check 4: Keyboard accessibility tests exist
  checkKeyboardA11y(unitTestContent, unitTestPath, result.errors)

  // Check 5 & 6: Story and visual test coverage
  if (storyContent !== null && visualTestContent !== null) {
    checkStoryCoverage(storyContent, visualTestContent, result.warnings)
  }

  // Check 5: Variant values are demonstrated in stories
  if (storyContent !== null && variantsContent !== null) {
    const variantsBlockMatch = /variants:\s*\{([\s\S]*?)\n\s{4}\},/m.exec(variantsContent)

    if (variantsBlockMatch) {
      const variantsBlock = variantsBlockMatch[1]
      const variantTypeMatches = variantsBlock.matchAll(/^\s{6}(\w+):\s*\{([\s\S]*?)\n\s{6}\}/gm)

      for (const match of variantTypeMatches) {
        const variantName = match[1]
        const variantValues = match[2]
        const valueMatches = variantValues.matchAll(/^\s+(\w+):\s*\[/gm)

        for (const valueMatch of valueMatches) {
          const value = valueMatch[1]
          const patterns = [
            `${variantName}="${value}"`,
            `${variantName}='${value}'`,
            `${variantName}: '${value}'`,
            `${variantName}: "${value}"`,
          ]

          if (!patterns.some((p) => storyContent.includes(p))) {
            result.warnings.push(`Variant "${variantName}=${value}" not demonstrated in story`)
          }
        }
      }
    }
  }

  if (result.errors.length > 0 || result.warnings.length > 0) {
    results.push(result)
  }
}

// --- Ocelot stories without .vue files (e.g. icon stories) ---
const ocelotStories = await glob('src/ocelot/**/*.stories.ts')
const componentDirs = new Set(components.map((c) => dirname(c)))

for (const storyPath of ocelotStories) {
  const storyName = basename(storyPath, '.stories.ts')
  const storyDir = dirname(storyPath)

  // Skip stories that already have a .vue component (checked in the component loop above)
  if (componentDirs.has(storyDir)) {
    continue
  }

  const visualTestPath = join(storyDir, `${storyName}.visual.spec.ts`)
  const unitTestPath = join(storyDir, 'index.spec.ts')

  const result: CheckResult = {
    component: storyName,
    errors: [],
    warnings: [],
  }

  const [storyContent, visualTestContent, unitTestContent] = await Promise.all([
    tryReadFile(storyPath),
    tryReadFile(visualTestPath),
    tryReadFile(unitTestPath),
  ])

  // Check: Visual regression tests with a11y checks
  checkVisualTests(visualTestContent, visualTestPath, result.errors)

  // Check: Keyboard accessibility tests exist
  checkKeyboardA11y(unitTestContent, unitTestPath, result.errors)

  // Check: Story-to-visual-test coverage
  if (storyContent !== null && visualTestContent !== null) {
    checkStoryCoverage(storyContent, visualTestContent, result.warnings)
  }

  if (result.errors.length > 0 || result.warnings.length > 0) {
    results.push(result)
  }
}

// --- Check 7: Literal colours ---
// A colour outside a theme token stays the same in light and dark (OsDrawer's white panel, #11092).
// Each exception names the file, the literal and why it is not a token. Keep it short: an entry
// that no longer matches fails the check too, so the list cannot outlive its reason.
const LITERAL_COLOUR_EXCEPTIONS: { file: string; literal: string; reason: string }[] = [
  {
    file: 'src/components/OsButton/button.variants.ts',
    literal: 'rgba(0,0,0,0.05)',
    reason: 'Inset edge of a filled button: darkens its own colour in both themes, like a backdrop',
  },
  {
    file: 'src/components/OsDrawer/OsDrawer.vue',
    literal: 'bg-black/50',
    reason: 'Backdrop: darkens the page in both themes; a theme colour would lighten it in dark',
  },
  {
    file: 'src/components/OsModal/OsModal.vue',
    literal: 'bg-black/70',
    reason: 'Backdrop: darkens the page in both themes; a theme colour would lighten it in dark',
  },
  {
    file: 'src/ocelot/components/OsLocationMap/OsLocationMap.vue',
    literal: '#fff',
    reason:
      'Picker cursor (an SVG data URL, no CSS variables): drawn over map tiles, not a surface',
  },
  {
    file: 'src/ocelot/components/OsLocationMap/OsLocationMap.vue',
    literal: '#3FB1CE',
    reason: "pinColor default: mapbox-gl's own marker colour, on map tiles; the app passes its own",
  },
]

const colourFiles = await glob('src/**/*.{vue,ts,css}', {
  ignore: ['src/**/*.spec.ts', 'src/**/*.stories.ts', 'src/**/*.d.ts', 'src/test/**'],
})
const usedExceptions = new Set<(typeof LITERAL_COLOUR_EXCEPTIONS)[number]>()

for (const file of colourFiles.sort()) {
  const content = await tryReadFile(file)
  const errors = findLiteralColours(content ?? '', file)
    .filter(({ literal }) => {
      const exception = LITERAL_COLOUR_EXCEPTIONS.find(
        (entry) => entry.file === file && entry.literal === literal,
      )
      if (exception) {
        usedExceptions.add(exception)
      }
      return !exception
    })
    .map(
      ({ literal, line }) =>
        `Literal colour "${literal}" at ${file}:${String(line)} — use a theme token, the literal only as var() fallback`,
    )

  if (errors.length > 0) {
    results.push({ component: file, errors, warnings: [] })
  }
}

const staleExceptions = LITERAL_COLOUR_EXCEPTIONS.filter((entry) => !usedExceptions.has(entry)).map(
  ({ file, literal }) =>
    `Literal colour exception "${literal}" in ${file} no longer matches — remove it`,
)
if (staleExceptions.length > 0) {
  results.push({ component: 'Literal colour exceptions', errors: staleExceptions, warnings: [] })
}

// --- Check 10: v8 ignore comments ---
// Coverage is 100 %, so an ignore has to say why the lines cannot run in the Vue 3 unit tests, and
// it stays narrow: OsMenu once ignored its whole render function and hid untested code and a bug.
const MAX_IGNORED_LINES = 30
// The files coverage measures: the same list as `coverage.include` in vite.config.ts
const ignoreFiles = await glob(['src/**/*.{vue,ts}', 'scripts/literal-colours.ts'], {
  ignore: ['src/**/*.spec.ts', 'src/**/*.stories.ts', 'src/**/*.d.ts'],
})
// The hints as the coverage provider (ast-v8-to-istanbul) reads them. A start/stop boundary can
// stand anywhere on a source line, in a comment or not, and only the first one on a line counts.
const BOUNDARY = /(v8|c8|istanbul|node:coverage)\s+ignore\s+(start|stop)(?=\W|$)/g
// A next/if/else/file hint is a comment that begins with it; text later in a comment is no hint.
const NODE_HINT = /^\s*(v8|c8|istanbul|node:coverage)\s+ignore\s+(if|else|next|file)(?=\W|$)/

/** The reason of a hint is the text after "--" on its line, without "@preserve" and comment closers */
function hasReason(rest: string): boolean {
  const reason = (rest.split('\n')[0] ?? '').replace(/(\*\/|-->).*$/, '').replace(/@preserve\b/, '')
  return /--\s*\S/.test(reason)
}

/** Every comment of the code: the trivia before each token and after it on its line */
function commentsOf(code: SourceFile): CommentRange[] {
  const comments = new Map<number, CommentRange>()
  const visit = (node: Node): void => {
    if (node.kind >= SyntaxKind.FirstJSDocNode && node.kind <= SyntaxKind.LastJSDocNode) {
      return
    }
    for (const range of [
      ...(getLeadingCommentRanges(code.text, node.pos) ?? []),
      ...(getTrailingCommentRanges(code.text, node.end) ?? []),
    ]) {
      comments.set(range.pos, range)
    }
    node.getChildren(code).forEach(visit)
  }
  visit(code)
  return [...comments.values()].sort((one, other) => one.pos - other.pos)
}

/**
 * The lines a bare `next`, `if` or `else` hint hides: the provider ignores the AST node after the
 * hint (for `if`/`else` the branch of the following `if` or conditional), whatever count it carries.
 */
function hiddenLines(code: SourceFile, kind: string, after: number): number {
  let found: Node | undefined
  const visit = (node: Node): void => {
    if (node.end <= after) {
      return
    }
    const start = node.getStart(code)
    if (start < after) {
      forEachChild(node, visit)
    } else if (!found || start < found.getStart(code)) {
      found = node
    }
  }
  forEachChild(code, visit)
  if (!found) {
    return 0
  }
  let hidden: Node = found
  if (isExpressionStatement(found) && isConditionalExpression(found.expression)) {
    hidden = found.expression
  }
  if (kind === 'else' && isIfStatement(hidden) && !hidden.elseStatement) {
    // Nothing to hide: the provider skips only an existing else branch
    return 0
  }
  if (kind !== 'next' && (isIfStatement(hidden) || isConditionalExpression(hidden))) {
    const branch = isIfStatement(hidden)
      ? kind === 'if'
        ? hidden.thenStatement
        : hidden.elseStatement
      : kind === 'if'
        ? hidden.whenTrue
        : hidden.whenFalse
    hidden = branch ?? hidden
  }
  const first = code.getLineAndCharacterOfPosition(hidden.getStart(code)).line
  const last = code.getLineAndCharacterOfPosition(hidden.end).line
  return last - first + 1
}

for (const file of ignoreFiles.sort()) {
  const text = (await tryReadFile(file)) ?? ''
  // In a .vue file the code is the <script> block; blanked outside it, so offsets stay the same
  let source = text
  if (file.endsWith('.vue')) {
    source = text.replace(/[^\n]/g, ' ')
    for (const block of text.matchAll(/(<script\b[^>]*>)([\s\S]*?)<\/script>/g)) {
      const from = block.index + block[1].length
      source = source.slice(0, from) + block[2] + source.slice(from + block[2].length)
    }
  }
  const code = createSourceFile(file, source, ScriptTarget.Latest, true)
  const lineOf = (offset: number): number => text.slice(0, offset).split('\n').length - 1
  const errors: string[] = []
  let openedAt: number | null = null
  for (const [index, line] of text.split('\n').entries()) {
    const boundaries = [...line.matchAll(BOUNDARY)]
    if (boundaries.length === 0) {
      continue
    }
    const [first] = boundaries
    const [head, tool, kind] = first
    const where = `${file}:${String(index + 1)}`
    if (boundaries.length > 1) {
      errors.push(
        `${String(boundaries.length)} ignore start/stop hints on line ${where} — the coverage provider reads only the first; one per line`,
      )
    }
    if (kind === 'stop') {
      if (openedAt !== null && index - openedAt > MAX_IGNORED_LINES) {
        errors.push(
          `${tool} ignore block of ${String(index - openedAt)} lines at ${file}:${String(openedAt + 1)} — at most ${String(MAX_IGNORED_LINES)}; test the code instead`,
        )
      }
      openedAt = null
      continue
    }
    if (!hasReason(line.slice(first.index + head.length))) {
      errors.push(`${tool} ignore without a reason at ${where} — add "-- <why it cannot run here>"`)
    }
    if (openedAt === null) {
      openedAt = index
    } else {
      errors.push(
        `${tool} ignore start at ${where} inside the block opened at line ${String(openedAt + 1)} — close that one first`,
      )
    }
  }
  for (const comment of commentsOf(code)) {
    const body = source.slice(comment.pos, comment.end).replace(/^\/\*\*?|^\/\/|\*\/$/g, '')
    const hint = NODE_HINT.exec(body)
    if (!hint) {
      continue
    }
    const [head, tool, kind] = hint
    const where = `${file}:${String(lineOf(comment.pos) + 1)}`
    if (kind === 'file') {
      errors.push(
        `${tool} ignore file at ${where} — it hides the whole file; test the code instead`,
      )
      continue
    }
    if (!hasReason(body.slice(head.length))) {
      errors.push(`${tool} ignore without a reason at ${where} — add "-- <why it cannot run here>"`)
    }
    const hidden = hiddenLines(code, kind, comment.end)
    if (hidden > MAX_IGNORED_LINES) {
      errors.push(
        `${tool} ignore ${kind} at ${where} hides ${String(hidden)} lines — at most ${String(MAX_IGNORED_LINES)}; test the code instead`,
      )
    }
  }
  if (openedAt !== null) {
    errors.push(
      `ignore start without a stop at ${file}:${String(openedAt + 1)} — close it within ${String(MAX_IGNORED_LINES)} lines`,
    )
  }
  if (errors.length > 0) {
    results.push({ component: file, errors, warnings: [] })
  }
}

// Output results
if (results.length === 0) {
  console.log('✓ All completeness checks passed!')
} else {
  console.log('Completeness check results:\n')

  for (const result of results) {
    console.log(`${result.component}:`)

    for (const error of result.errors) {
      console.log(`  ✗ ${error}`)
    }

    for (const warning of result.warnings) {
      console.log(`  ✗ ${warning}`)
    }

    console.log('')
  }

  console.log('Completeness check failed.')
  process.exit(1)
}
