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

test.describe('OsAvatar centring', () => {
  test('the capitals and the icon sit in the middle of every size', async ({ page }) => {
    const content = await openStory(page, `${STORY_URL}--all-sizes&viewMode=story`)

    const offsets = await content
      .locator('.os-avatar__initials, .os-avatar__icon')
      .evaluateAll((elements) =>
        elements.map((element) => {
          const inner = element.getBoundingClientRect()
          const outer = (element.closest('.os-avatar') as HTMLElement).getBoundingClientRect()
          return {
            x: Math.abs(inner.x + inner.width / 2 - (outer.x + outer.width / 2)),
            y: Math.abs(inner.y + inner.height / 2 - (outer.y + outer.height / 2)),
            // Trimmed to the capitals, or the box is centred and the letters in it are not
            trimmed:
              element.matches('.os-avatar__icon') ||
              inner.height < parseFloat(getComputedStyle(element).fontSize) * 0.8,
          }
        }),
      )

    expect(offsets).toHaveLength(12)

    for (const { x, y, trimmed } of offsets) {
      expect(x).toBeLessThan(0.1)
      expect(y).toBeLessThan(0.1)
      expect(trimmed).toBe(true)
    }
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
