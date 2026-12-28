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
 * 10. No custom CSS: no `<style>` block in a component and no selector rule in `src/styles`, only
 *     Tailwind classes, except where listed with a reason (styling)
 * 11. The API speaks the vocabulary of `src/types.d.ts`: values of the shared scales only, no look as
 *     a boolean, `label` for texts, `update:x` only next to a prop `x`; slots and events are
 *     documented in the component's comment (API)
 *
 * Note: JSDoc comments on props are checked via ESLint (vue/require-prop-comment)
 */

import { readFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'

import { glob } from 'glob'
import { createChecker } from 'vue-component-meta'

import { findApiProblems, parseVocabulary } from './component-api'
import { UnparsableStyleError, hasCustomCss } from './custom-css'
import { findLiteralColours } from './literal-colours'

import type { PropertyMetaSchema } from 'vue-component-meta'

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
    literal: 'inset-ring-black/5',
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

// posix: forward slashes on Windows too, as in the exception keys
const colourFiles = await glob('src/**/*.{vue,ts,css}', {
  posix: true,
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

// --- Check 10: Custom CSS ---
// Components are styled with Tailwind classes, which the scale and colour checks reach; a stylesheet
// escapes them. An exception names the file and why Tailwind cannot do it. Entries marked
// `until` are migrations still to do (PLAN.md); an entry that no longer matches fails the check.
const CUSTOM_CSS_EXCEPTIONS: { file: string; reason: string }[] = [
  {
    file: 'src/ocelot/components/OsLocationMap/OsLocationMap.vue',
    reason:
      'Styles the controls mapbox-gl creates in the DOM itself, which no class of ours reaches',
  },
  {
    file: 'src/styles/index.css',
    reason:
      'until: OsMenu moves to Tailwind (PLAN.md). The :where(.os-fieldset) reset stays: zero specificity, which a utility class cannot have',
  },
]
// posix: forward slashes on Windows too, as in the exception keys
const cssFiles = await glob('src/**/*.{vue,css}', { posix: true })
const customCssFiles = new Set<string>()
// A file that does not parse is reported on its own and says nothing about its exception
const unparsedCssFiles = new Set<string>()
for (const file of cssFiles.sort()) {
  const content = (await tryReadFile(file)) ?? ''
  let custom: boolean
  try {
    custom = hasCustomCss(content, file)
  } catch (error) {
    if (!(error instanceof UnparsableStyleError)) {
      throw error
    }
    unparsedCssFiles.add(file)
    results.push({
      component: file,
      errors: [`${file} does not parse, so its CSS cannot be checked — ${error.message}`],
      warnings: [],
    })
    continue
  }
  if (!custom) {
    continue
  }
  customCssFiles.add(file)
  if (!CUSTOM_CSS_EXCEPTIONS.some((entry) => entry.file === file)) {
    results.push({
      component: file,
      errors: [
        file.endsWith('.vue')
          ? `<style> block in ${file} — style with Tailwind classes`
          : `Selector rule in ${file} — style the component with Tailwind classes`,
      ],
      warnings: [],
    })
  }
}
const staleCssExceptions = CUSTOM_CSS_EXCEPTIONS.filter(
  ({ file }) => !customCssFiles.has(file) && !unparsedCssFiles.has(file),
).map(({ file }) => `Custom CSS exception for ${file} no longer matches — remove it`)
if (staleCssExceptions.length > 0) {
  results.push({ component: 'Custom CSS exceptions', errors: staleCssExceptions, warnings: [] })
}

// --- Check 11: API vocabulary ---
// Each exception names the component, what is reported and the change that removes it: they are
// breaking, so each goes with its component's API PR (PLAN.md, API alignment). An entry that no
// longer matches fails the check.
const API_EXCEPTIONS: { component: string; key: string; reason: string }[] = [
  { component: 'OsActionButton', key: 'filled', reason: 'until: `appearance`' },
  { component: 'OsBadge', key: 'shape', reason: 'until: `rounded`, or no `rounded` at all' },
  { component: 'OsCounterIcon', key: 'danger', reason: 'until: `variant`' },
  { component: 'OsCounterIcon', key: 'soft', reason: 'until: `appearance`' },
  { component: 'OsLabeledButton', key: 'filled', reason: 'until: `appearance`' },
  { component: 'OsRibbon', key: 'text', reason: 'until: `label`' },
  { component: 'OsValidationHint', key: 'text', reason: 'until: `label`' },
  { component: 'OsValidationHint', key: 'variant="error"', reason: 'until: `danger`' },
]

/** The parts of a prop's type: the members of a union, else the type itself */
function typeParts(schema: PropertyMetaSchema): string[] {
  if (typeof schema === 'string') {
    return [schema]
  }
  return schema.kind === 'enum' ? (schema.schema ?? []).flatMap(typeParts) : [schema.type]
}

const vocabulary = parseVocabulary(await readFile('src/types.d.ts', 'utf-8'))
const metaChecker = createChecker(resolve('tsconfig.json'), { schema: true })
const usedApiExceptions = new Set<(typeof API_EXCEPTIONS)[number]>()

for (const componentPath of [...components].sort()) {
  const component = basename(componentPath, '.vue')
  const meta = metaChecker.getComponentMeta(resolve(componentPath))
  const errors = findApiProblems(
    {
      props: meta.props
        .filter(({ global }) => !global)
        .map(({ name, schema }) => ({ name, types: typeParts(schema) })),
      events: meta.events.map(({ name }) => name),
      source: (await tryReadFile(componentPath)) ?? '',
    },
    vocabulary,
  )
    .filter(({ key }) => {
      const exception = API_EXCEPTIONS.find(
        (entry) => entry.component === component && entry.key === key,
      )
      if (exception) {
        usedApiExceptions.add(exception)
      }
      return !exception
    })
    .map(({ message }) => message)

  if (errors.length > 0) {
    results.push({ component, errors, warnings: [] })
  }
}

const staleApiExceptions = API_EXCEPTIONS.filter((entry) => !usedApiExceptions.has(entry)).map(
  ({ component, key }) => `API exception "${key}" of ${component} no longer matches — remove it`,
)
if (staleApiExceptions.length > 0) {
  results.push({ component: 'API exceptions', errors: staleApiExceptions, warnings: [] })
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
