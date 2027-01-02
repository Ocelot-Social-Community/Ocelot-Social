import { expect, test } from '@playwright/test'

import { STORY_ROOT, checkA11y, waitForReady } from '#src/test/visual'

import type { Locator, Page } from '@playwright/test'

const STORY_URL = '/iframe.html?id=components-osemptystate'

async function openStory(page: Page, url: string): Promise<Locator> {
  await page.goto(url)
  const content = page.locator(STORY_ROOT).locator('[data-testid]')
  await content.waitFor()
  await waitForReady(page)
  return content
}

test.describe('OsEmptyState keyboard accessibility', () => {
  test('only the action in it takes the focus', async ({ page }) => {
    const content = await openStory(page, `${STORY_URL}--with-action&viewMode=story`)
    await page.keyboard.press('Tab')

    await expect(content.getByRole('button', { name: 'Try again' })).toBeFocused()
  })
})

test.describe('OsEmptyState visual regression', () => {
  test('with picture', async ({ page }) => {
    const content = await openStory(page, `${STORY_URL}--with-picture&viewMode=story`)

    await expect(content).toHaveScreenshot('with-picture.png')

    await checkA11y(page)
  })

  test('with action', async ({ page }) => {
    const content = await openStory(page, `${STORY_URL}--with-action&viewMode=story`)

    await expect(content).toHaveScreenshot('with-action.png')

    await checkA11y(page)
  })

  test('inline picture', async ({ page }) => {
    const content = await openStory(page, `${STORY_URL}--inline-picture&viewMode=story`)

    await expect(content).toHaveScreenshot('inline-picture.png')

    await checkA11y(page)
  })

  test('appearances', async ({ page }) => {
    const content = await openStory(page, `${STORY_URL}--appearances&viewMode=story`)

    await expect(content).toHaveScreenshot('appearances.png')

    await checkA11y(page)
  })

  test('all sizes', async ({ page }) => {
    const content = await openStory(page, `${STORY_URL}--all-sizes&viewMode=story`)

    await expect(content).toHaveScreenshot('all-sizes.png')

    await checkA11y(page)
  })
})
