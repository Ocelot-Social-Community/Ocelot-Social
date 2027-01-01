import { expect, test } from '@playwright/test'

import { STORY_ROOT, checkA11y, waitForReady } from '#src/test/visual'

import type { Locator, Page } from '@playwright/test'

const STORY_URL = '/iframe.html?id=components-osavatar'

async function openStory(page: Page, url: string): Promise<Locator> {
  await page.goto(url)
  const content = page.locator(STORY_ROOT).locator('[data-testid]')
  await content.waitFor()
  await waitForReady(page)
  return content
}

/** Waits until every picture of the story has loaded and faded in. */
async function waitForPictures(content: Locator, count: number): Promise<void> {
  const pictures = content.locator('.os-avatar__image')
  await expect(pictures).toHaveCount(count)
  for (let i = 0; i < count; i++) {
    await expect(pictures.nth(i)).toHaveCSS('opacity', '1')
  }
}

test.describe('OsAvatar keyboard accessibility', () => {
  test('avatar is not focusable (non-interactive element)', async ({ page }) => {
    const content = await openStory(page, `${STORY_URL}--all-sizes&viewMode=story`)
    await page.keyboard.press('Tab')

    await expect(content.locator('.os-avatar:focus')).toHaveCount(0)
  })
})

test.describe('OsAvatar visual regression', () => {
  test('all sizes', async ({ page }) => {
    const content = await openStory(page, `${STORY_URL}--all-sizes&viewMode=story`)
    await waitForPictures(content, 4)

    await expect(content).toHaveScreenshot('all-sizes.png')

    await checkA11y(page)
  })

  test('white picture', async ({ page }) => {
    const content = await openStory(page, `${STORY_URL}--white-picture&viewMode=story`)
    await waitForPictures(content, 1)

    await expect(content).toHaveScreenshot('white-picture.png')

    await checkA11y(page)
  })

  test('broken picture', async ({ page }) => {
    const content = await openStory(page, `${STORY_URL}--broken-picture&viewMode=story`)
    await waitForPictures(content, 0)

    await expect(content).toHaveScreenshot('broken-picture.png')

    await checkA11y(page)
  })

  test('custom icon', async ({ page }) => {
    const content = await openStory(page, `${STORY_URL}--custom-icon&viewMode=story`)

    await expect(content).toHaveScreenshot('custom-icon.png')

    await checkA11y(page)
  })
})
