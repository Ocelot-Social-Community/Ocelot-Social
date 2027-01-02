import { expect, test } from '@playwright/test'

import { STORY_ROOT, checkA11y, waitForReady } from '#src/test/visual'

import type { Page } from '@playwright/test'

const STORY_URL = '/iframe.html?id=components-osdropdown'
// The open dropdown lives under <body>, outside the story's root: axe checks it too.
const POPOVER = '.os-popover__content'
const OPEN = '.os-popover__content[data-open]'

async function open(page: Page, story: string) {
  await page.goto(`${story}&viewMode=story`)
  const root = page.locator(STORY_ROOT)
  await root.waitFor()
  await waitForReady(page)
  return root
}

test.describe('OsDropdown keyboard accessibility', () => {
  test('Enter on the button opens the menu, Esc closes it again', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--menu`)
    const trigger = root.getByRole('button', { name: 'Actions' })

    await page.keyboard.press('Tab')
    await expect(trigger).toBeFocused()

    await page.keyboard.press('Enter')

    await expect(page.locator(OPEN)).toBeVisible()
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')

    await page.keyboard.press('Escape')

    await expect(page.locator(OPEN)).toHaveCount(0)
    await expect(trigger).toBeFocused()
  })

  test('the arrow keys move in the menu, Enter chooses and closes it', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--menu`)
    const trigger = root.getByRole('button', { name: 'Actions' })
    const entry = (name: string) => page.getByRole('menuitem', { name })

    await trigger.press('Enter')
    await expect(entry('Approve')).toBeFocused()

    await page.keyboard.press('ArrowDown')
    await expect(entry('Add')).toBeFocused()
    await page.keyboard.press('End')
    await expect(entry('Delete')).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(entry('Approve')).toBeFocused()
    await page.keyboard.press('ArrowUp')
    await expect(entry('Delete')).toBeFocused()
    await page.keyboard.press('Home')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')

    await expect(page.locator(OPEN)).toHaveCount(0)
    await expect(root.locator('output')).toHaveText('Add')
    await expect(trigger).toBeFocused()
  })

  test('Tab leaves the menu and goes on from its button', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--menu`)
    const trigger = root.getByRole('button', { name: 'Actions' })
    await trigger.press('Enter')
    await expect(page.getByRole('menuitem', { name: 'Approve' })).toBeFocused()

    await page.keyboard.press('Shift+Tab')

    await expect(page.locator(OPEN)).toHaveCount(0)
    await expect(page.getByRole('menuitem')).toHaveCount(0)
  })

  test('a choice opens with the focus on the active entry', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--choice`)
    await root.getByRole('button').press('Enter')
    await expect(page.getByRole('menuitem', { name: 'Deutsch' })).toBeFocused()

    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await root.getByRole('button', { name: 'Français' }).press('Enter')

    await expect(page.getByRole('menuitem', { name: 'Français' })).toBeFocused()
  })

  test("the keyboard's focus on a hover trigger shows the details, and Tab reaches them", async ({
    page,
  }) => {
    const root = await open(page, `${STORY_URL}--hover-details`)

    await page.keyboard.press('Tab')
    await expect(root.getByRole('link', { name: 'Jenny Rostock' })).toBeFocused()

    await expect(page.locator(OPEN)).toBeVisible()

    // Under <body> while open, so next in the order of Tab.
    await page.keyboard.press('Tab')
    await expect(page.locator(OPEN).getByRole('link', { name: 'Open the profile' })).toBeFocused()
    await expect(page.locator(OPEN)).toBeVisible()

    await page.keyboard.press('Tab')

    await expect(page.locator(OPEN)).toHaveCount(0)
  })
})

test.describe('OsDropdown pointer', () => {
  test('a click outside closes the menu', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--menu`)
    await root.getByRole('button', { name: 'Actions' }).click()
    await expect(page.locator(OPEN)).toBeVisible()

    await page.mouse.click(400, 10)

    await expect(page.locator(OPEN)).toHaveCount(0)
  })

  test('the details stay while the pointer moves onto them', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--hover-details`)
    await root.getByRole('link', { name: 'Jenny Rostock' }).hover()
    await expect(page.locator(OPEN)).toBeVisible()

    await page.locator(OPEN).getByRole('link', { name: 'Open the profile' }).hover()
    // eslint-disable-next-line playwright/no-wait-for-timeout -- the close delay has to pass
    await page.waitForTimeout(500)

    await expect(page.locator(OPEN)).toBeVisible()

    await page.mouse.move(600, 10)

    await expect(page.locator(OPEN)).toHaveCount(0)
  })
})

test.describe('OsDropdown visual regression', () => {
  test('menu', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--menu`)
    await root.getByRole('button', { name: 'Actions' }).click()
    await expect(page.locator(OPEN)).toBeVisible()

    await expect(root.locator('[data-testid="menu"]')).toHaveScreenshot('menu.png')

    await checkA11y(page, [POPOVER])
  })

  test('choice', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--choice`)
    await root.getByRole('button').click()
    await expect(page.getByRole('menuitem', { name: 'Deutsch' })).toBeFocused()

    await expect(root.locator('[data-testid="choice"]')).toHaveScreenshot('choice.png')

    await checkA11y(page, [POPOVER])
  })

  test('hover details', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--hover-details`)
    await root.getByRole('link', { name: 'Jenny Rostock' }).hover()
    await expect(page.locator(OPEN)).toBeVisible()

    await expect(root.locator('[data-testid="hover-details"]')).toHaveScreenshot(
      'hover-details.png',
    )

    await checkA11y(page, [POPOVER])
  })
})
