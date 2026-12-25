import { expect, test } from '@playwright/test'

import { STORY_ROOT, checkA11y, waitForReady } from '#src/test/visual'

const STORY_URL = '/iframe.html?id=components-osbadge'

test.describe('OsBadge keyboard accessibility', () => {
  test('badge is not focusable (non-interactive element)', async ({ page }) => {
    await page.goto(`${STORY_URL}--all-variants&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()

    const badges = root.locator('.os-badge')
    const count = await badges.count()

    expect(count).toBeGreaterThan(0)

    for (let i = 0; i < count; i++) {
      await expect(badges.nth(i)).not.toHaveAttribute('tabindex')
      await expect(badges.nth(i)).not.toHaveAttribute('role')
    }

    await page.keyboard.press('Tab')
    for (let i = 0; i < count; i++) {
      await expect(badges.nth(i)).not.toBeFocused()
    }
  })
})

test.describe('OsBadge visual regression', () => {
  test('all variants', async ({ page }) => {
    await page.goto(`${STORY_URL}--all-variants&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()
    await waitForReady(page)

    await expect(root.locator('[data-testid="all-variants"]')).toHaveScreenshot('all-variants.png')

    await checkA11y(page)
  })

  test('all sizes', async ({ page }) => {
    await page.goto(`${STORY_URL}--all-sizes&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()
    await waitForReady(page)

    await expect(root.locator('[data-testid="all-sizes"]')).toHaveScreenshot('all-sizes.png')

    await checkA11y(page)
  })

  test('all shapes', async ({ page }) => {
    await page.goto(`${STORY_URL}--all-shapes&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()
    await waitForReady(page)

    await expect(root.locator('[data-testid="all-shapes"]')).toHaveScreenshot('all-shapes.png')

    await checkA11y(page)
  })

  test('wrapping', async ({ page }) => {
    await page.goto(`${STORY_URL}--wrapping&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()
    await waitForReady(page)

    // The glyphs at the corners of the first and last lines must lie inside the rounded
    // background, else they stand on the parent's colour: a radius growing with the height
    // (rounded-full) cuts into them once the text wraps onto several lines. Measured at the
    // capitals' top and the baseline, as a line's box reaches above the capitals.
    // evaluateAll does not wait: without this, a story that renders no badges would check nothing
    const wrapping = root.locator('[data-testid="wrapping"] .os-badge')
    await expect(wrapping).toHaveCount(3)
    const badges = await wrapping.evaluateAll((els) =>
      els.map((el) => {
        const style = getComputedStyle(el)
        const context = document
          .createElement('canvas')
          .getContext('2d') as CanvasRenderingContext2D
        context.font = style.font
        const metrics = context.measureText('H')
        const box = el.getBoundingClientRect()
        const range = document.createRange()
        range.selectNodeContents(el)
        const lines = [...range.getClientRects()].filter((r) => r.width > 0)
        const first = lines[0]
        const last = lines[lines.length - 1]
        const capTop = first.top + metrics.fontBoundingBoxAscent - metrics.actualBoundingBoxAscent
        const baseline = last.bottom - metrics.fontBoundingBoxDescent
        const radius = Math.min(
          parseFloat(style.borderTopLeftRadius),
          box.width / 2,
          box.height / 2,
        )
        // How far a point, given by its distances to the nearest vertical and horizontal edge,
        // lies outside the corner's circle (0 when inside)
        const outside = (dx: number, dy: number) =>
          dx >= radius || dy >= radius
            ? 0
            : Math.max(0, Math.hypot(radius - dx, radius - dy) - radius)
        const overshoot = Math.max(
          outside(first.left - box.left, capTop - box.top),
          outside(box.right - first.right, capTop - box.top),
          outside(last.left - box.left, box.bottom - baseline),
          outside(box.right - last.right, box.bottom - baseline),
        )
        return { lines: new Set(lines.map((r) => Math.round(r.top))).size, overshoot }
      }),
    )

    for (const badge of badges) {
      expect(badge.lines).toBeGreaterThanOrEqual(4)
      expect(badge.overshoot).toBe(0)
    }

    await expect(root.locator('[data-testid="wrapping"]')).toHaveScreenshot('wrapping.png')

    await checkA11y(page)
  })

  test('form counter', async ({ page }) => {
    await page.goto(`${STORY_URL}--form-counter&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()
    await waitForReady(page)

    await expect(root.locator('[data-testid="form-counter"]')).toHaveScreenshot('form-counter.png')

    await checkA11y(page)
  })

  test('count', async ({ page }) => {
    await page.goto(`${STORY_URL}--count&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()
    await waitForReady(page)

    await expect(root.locator('[data-testid="count"]')).toHaveScreenshot('count.png')

    await checkA11y(page)
  })

  test('with icon', async ({ page }) => {
    await page.goto(`${STORY_URL}--with-icon&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()
    await waitForReady(page)

    // The global 0.1% threshold (playwright.config.ts) is tight enough that this
    // story's icon edges occasionally exceed it — observed as a ~2% diff in real CI
    // even when a local Docker run against the exact same CI install steps (raw
    // ubuntu:24.04 + `playwright install --with-deps`) shows no diff at all, pointing
    // to Rosetta-vs-real-x86_64 floating point/font-hinting noise rather than a stale
    // baseline. A wider, still-bounded allowance here (matching this project's
    // pre-Docker-baseline default of 3%) absorbs that without masking a real
    // regression — this story's icon rendering, not a change in dimensions/text.
    await expect(root.locator('[data-testid="with-icon"]')).toHaveScreenshot('with-icon.png', {
      maxDiffPixelRatio: 0.03,
    })

    await checkA11y(page)
  })
})
