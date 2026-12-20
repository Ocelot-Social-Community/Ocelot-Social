import { expect, test } from '@playwright/test'

import { STORY_ROOT, checkA11y, waitForReady } from '#src/test/visual'

const STORY_URL = '/iframe.html?id=components-osfieldset'

test.describe('OsFieldset keyboard accessibility', () => {
  test('the fieldset itself is not focusable, its controls are', async ({ page }) => {
    await page.goto(`${STORY_URL}--framed&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()

    const fieldset = root.locator('.os-fieldset')

    await expect(fieldset).not.toHaveAttribute('tabindex')

    await page.keyboard.press('Tab')

    await expect(fieldset).not.toBeFocused()
    await expect(root.locator('button').first()).toBeFocused()
  })
})

test.describe('OsFieldset visual regression', () => {
  test('plain', async ({ page }) => {
    await page.goto(`${STORY_URL}--plain&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()
    await waitForReady(page)

    await expect(root.locator('[data-testid="plain"]')).toHaveScreenshot('plain.png')

    await checkA11y(page)
  })

  test('framed', async ({ page }) => {
    await page.goto(`${STORY_URL}--framed&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()
    await waitForReady(page)

    await expect(root.locator('[data-testid="framed"]')).toHaveScreenshot('framed.png')

    await checkA11y(page)
  })

  test('legend slot', async ({ page }) => {
    await page.goto(`${STORY_URL}--legend-slot&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()
    await waitForReady(page)

    await expect(root.locator('[data-testid="legend-slot"]')).toHaveScreenshot('legend-slot.png')

    await checkA11y(page)
  })
})
