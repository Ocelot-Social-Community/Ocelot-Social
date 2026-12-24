import { expect, test } from '@playwright/test'

import { STORY_ROOT, checkA11y } from '#src/test/visual'

import type { Page } from '@playwright/test'

const STORY_URL = '/iframe.html?id=ocelot-labeledbutton'

async function waitForFonts(page: Page) {
  await page.evaluate(async () => document.fonts.ready)
}

test.describe('OsLabeledButton keyboard accessibility', () => {
  test('button shows visible focus indicator', async ({ page }) => {
    await page.goto(`${STORY_URL}--playground&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()

    await page.keyboard.press('Tab')
    const button = root.locator('button').first()
    const outline = await button.evaluate((el) => getComputedStyle(el).outlineStyle)

    expect(outline, 'Button must have visible focus outline via Tab').not.toBe('none')
  })
})

test.describe('OsLabeledButton visual regression', () => {
  test('playground', async ({ page }) => {
    await page.goto(`${STORY_URL}--playground&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()
    await waitForFonts(page)

    await expect(root).toHaveScreenshot('playground.png')

    await checkA11y(page)
  })

  test('filled', async ({ page }) => {
    await page.goto(`${STORY_URL}--filled&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()
    await waitForFonts(page)

    await expect(root).toHaveScreenshot('filled.png')

    await checkA11y(page)
  })

  test('multiple buttons', async ({ page }) => {
    await page.goto(`${STORY_URL}--multiple-buttons&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()
    await waitForFonts(page)

    await expect(root).toHaveScreenshot('multiple-buttons.png')

    await checkA11y(page)
  })
})
