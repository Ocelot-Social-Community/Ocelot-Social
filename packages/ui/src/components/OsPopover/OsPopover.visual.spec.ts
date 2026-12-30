import { expect, test } from '@playwright/test'

import { STORY_ROOT, checkA11y, waitForReady } from '#src/test/visual'

import type { Page } from '@playwright/test'

const STORY_URL = '/iframe.html?id=components-ospopover'
// The open popovers live under <body>, outside the story's root: axe checks them too.
const POPOVER = '.os-popover__content'
const OPEN = '.os-popover__content[data-open]'

async function open(page: Page, story: string) {
  await page.goto(`${story}&viewMode=story`)
  const root = page.locator(STORY_ROOT)
  await root.waitFor()
  await waitForReady(page)
  return root
}

test.describe('OsPopover keyboard accessibility', () => {
  test('Enter on the trigger opens it and says so', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--menu`)
    const trigger = root.getByRole('button', { name: 'Actions' })

    await page.keyboard.press('Tab')
    await expect(trigger).toBeFocused()
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')

    await page.keyboard.press('Enter')

    await expect(page.locator(OPEN)).toBeVisible()
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  })

  test('Esc closes it, and the focus goes back to the trigger', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--menu`)
    const trigger = root.getByRole('button', { name: 'Actions' })
    await trigger.click()
    await page.locator(OPEN).getByRole('link', { name: 'Edit' }).focus()

    await page.keyboard.press('Escape')

    await expect(page.locator(OPEN)).toHaveCount(0)
    await expect(trigger).toBeFocused()
  })
})

test.describe('OsPopover pointer', () => {
  test('a click outside closes it', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--menu`)
    await root.getByRole('button', { name: 'Actions' }).click()
    await expect(page.locator(OPEN)).toBeVisible()

    await page.mouse.click(400, 10)

    await expect(page.locator(OPEN)).toHaveCount(0)
  })
})

test.describe('OsPopover visual regression', () => {
  test('placements', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--placements`)
    await expect(page.locator(OPEN)).toHaveCount(4)

    await expect(root.locator('[data-testid="placements"]')).toHaveScreenshot('placements.png')

    await checkA11y(page, [POPOVER])
  })

  test('menu', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--menu`)
    await root.getByRole('button', { name: 'Actions' }).click()
    await expect(page.locator(OPEN)).toBeVisible()

    await expect(root.locator('[data-testid="menu"]')).toHaveScreenshot('menu.png')

    await checkA11y(page, [POPOVER])
  })
})
