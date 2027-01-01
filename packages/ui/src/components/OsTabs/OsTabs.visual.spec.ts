import { expect, test } from '@playwright/test'

import { STORY_ROOT, checkA11y, waitForReady } from '#src/test/visual'

import type { Page } from '@playwright/test'

const STORY_URL = '/iframe.html?id=components-ostabs'

async function open(page: Page, story: string) {
  await page.goto(`${STORY_URL}${story}&viewMode=story`)
  const root = page.locator(STORY_ROOT)
  await root.waitFor()
  await waitForReady(page)
  return root
}

test.describe('OsTabs keyboard accessibility', () => {
  test('the row is one tab stop: the open tab', async ({ page }) => {
    const root = await open(page, '--large')

    await page.keyboard.press('Tab')

    await expect(root.getByRole('tab', { name: /Posts/ })).toBeFocused()
  })

  test('the arrow keys open the tab they reach; a disabled one is reached, not opened', async ({
    page,
  }) => {
    const root = await open(page, '--large')

    await page.keyboard.press('Tab')
    await page.keyboard.press('ArrowRight')

    const commented = root.getByRole('tab', { name: /Commented/ })
    await expect(commented).toBeFocused()
    await expect(commented).toHaveAttribute('aria-selected', 'true')

    await page.keyboard.press('ArrowRight')
    const shouted = root.getByRole('tab', { name: /Shouted/ })
    await expect(shouted).toBeFocused()
    await expect(shouted).toHaveAttribute('aria-selected', 'false')
    await expect(commented).toHaveAttribute('aria-selected', 'true')

    // At the end, on to the first again.
    await page.keyboard.press('ArrowRight')
    await expect(root.getByRole('tab', { name: /Posts/ })).toBeFocused()
  })

  test('Home and End go to the first and the last tab', async ({ page }) => {
    const root = await open(page, '--compact')

    await page.keyboard.press('Tab')
    await page.keyboard.press('Home')
    await expect(root.getByRole('tab', { name: 'People' })).toBeFocused()

    await page.keyboard.press('End')
    await expect(root.getByRole('tab', { name: 'Group' })).toBeFocused()
  })
})

test.describe('OsTabs visual regression', () => {
  test('large', async ({ page }) => {
    const root = await open(page, '--large')

    await expect(root.locator('[data-testid="large"]')).toHaveScreenshot('large.png')

    await checkA11y(page)
  })

  test('large, the open tab disabled', async ({ page }) => {
    const root = await open(page, '--large-open-disabled')

    await expect(root.locator('[data-testid="large-open-disabled"]')).toHaveScreenshot(
      'large-open-disabled.png',
    )

    await checkA11y(page)
  })

  test('compact', async ({ page }) => {
    const root = await open(page, '--compact')

    await expect(root.locator('[data-testid="compact"]')).toHaveScreenshot('compact.png')

    await checkA11y(page)
  })

  test('compact, narrow', async ({ page }) => {
    const root = await open(page, '--compact-narrow')

    await expect(root.locator('[data-testid="compact-narrow"]')).toHaveScreenshot(
      'compact-narrow.png',
    )

    await checkA11y(page)
  })

  test('focus ring', async ({ page }) => {
    const root = await open(page, '--compact')

    await page.keyboard.press('Tab')

    await expect(root.locator('[data-testid="compact"]')).toHaveScreenshot('focus-ring.png')
  })
})
