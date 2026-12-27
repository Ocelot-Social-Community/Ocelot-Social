import { expect, test } from '@playwright/test'

import { STORY_ROOT, checkA11y } from '#src/test/visual'

import type { Page } from '@playwright/test'

const STORY_URL = '/iframe.html?id=ocelot-countericon'

async function waitForFonts(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready
    // The count is a layer of its own (`will-change`). One drawn before the font arrived keeps its
    // subpixel offset, and the edges of a wide count differ from run to run: draw it anew
    const root = document.querySelector<HTMLElement>('#storybook-root')
    if (!root) {
      return
    }
    root.style.display = 'none'
    root.getBoundingClientRect()
    // eslint-disable-next-line promise/avoid-new -- requestAnimationFrame has no promise of its own
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    root.style.display = ''
  })
}

test.describe('OsCounterIcon keyboard accessibility', () => {
  test('element is not focusable (decorative)', async ({ page }) => {
    await page.goto(`${STORY_URL}--playground&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()

    await page.keyboard.press('Tab')

    // CounterIcon should not receive focus — it's decorative
    const counterIcon = root.locator('.os-counter-icon').first()
    const isFocused = await counterIcon.evaluate((el) => document.activeElement === el)

    expect(isFocused).toBe(false)
  })
})

test.describe('OsCounterIcon visual regression', () => {
  test('playground', async ({ page }) => {
    await page.goto(`${STORY_URL}--playground&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()
    await waitForFonts(page)

    await expect(root).toHaveScreenshot('playground.png')

    await checkA11y(page)
  })

  test('danger', async ({ page }) => {
    await page.goto(`${STORY_URL}--danger&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()
    await waitForFonts(page)

    await expect(root).toHaveScreenshot('danger.png')

    await checkA11y(page)
  })

  test('soft', async ({ page }) => {
    await page.goto(`${STORY_URL}--soft&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()
    await waitForFonts(page)

    await expect(root).toHaveScreenshot('soft.png')

    await checkA11y(page)
  })

  test('capped', async ({ page }) => {
    await page.goto(`${STORY_URL}--capped&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()
    await waitForFonts(page)

    await expect(root).toHaveScreenshot('capped.png')

    await checkA11y(page)
  })

  test('zero', async ({ page }) => {
    await page.goto(`${STORY_URL}--zero&viewMode=story`)
    const root = page.locator(STORY_ROOT)
    await root.waitFor()
    await waitForFonts(page)

    await expect(root).toHaveScreenshot('zero.png')

    await checkA11y(page)
  })
})
