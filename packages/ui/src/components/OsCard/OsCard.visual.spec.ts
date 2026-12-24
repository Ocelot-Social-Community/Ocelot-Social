import { expect, test } from '@playwright/test'

import { STORY_ROOT, checkA11y, waitForReady } from '#src/test/visual'

const STORY_URL = '/iframe.html?id=components-oscard'

test.describe('OsCard keyboard accessibility', () => {
  test('card is not focusable (non-interactive element)', async ({ page }) => {
    await page.goto(`${STORY_URL}--simple-wrapper&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()

    const cards = root.locator('.os-card')
    const count = await cards.count()

    expect(count).toBeGreaterThan(0)

    for (let i = 0; i < count; i++) {
      await expect(cards.nth(i)).not.toHaveAttribute('tabindex')
      await expect(cards.nth(i)).not.toHaveAttribute('role')
    }

    await page.keyboard.press('Tab')
    for (let i = 0; i < count; i++) {
      await expect(cards.nth(i)).not.toBeFocused()
    }
  })
})

test.describe('OsCard visual regression', () => {
  test('simple wrapper', async ({ page }) => {
    await page.goto(`${STORY_URL}--simple-wrapper&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()
    await waitForReady(page)

    await expect(root.locator('[data-testid="simple-wrapper"]')).toHaveScreenshot(
      'simple-wrapper.png',
    )

    await checkA11y(page)
  })

  test('custom class', async ({ page }) => {
    await page.goto(`${STORY_URL}--custom-class&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()
    await waitForReady(page)

    await expect(root.locator('[data-testid="custom-class"]')).toHaveScreenshot('custom-class.png')

    await checkA11y(page)
  })

  test('highlight', async ({ page }) => {
    await page.goto(`${STORY_URL}--highlight&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()
    await waitForReady(page)

    await expect(root.locator('[data-testid="highlight"]')).toHaveScreenshot('highlight.png')

    await checkA11y(page)
  })

  test('hero image', async ({ page }) => {
    await page.goto(`${STORY_URL}--hero-image&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()
    await waitForReady(page)

    await expect(root.locator('[data-testid="hero-image"]')).toHaveScreenshot('hero-image.png')

    await checkA11y(page)
  })
})
