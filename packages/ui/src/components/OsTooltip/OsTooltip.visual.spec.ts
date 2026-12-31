import { expect, test } from '@playwright/test'

import { STORY_ROOT, checkA11y, waitForReady } from '#src/test/visual'

import type { Page } from '@playwright/test'

const STORY_URL = '/iframe.html?id=components-ostooltip'
// The tooltips live under <body>, outside the story's root: axe checks them too.
const TOOLTIP = '[role="tooltip"]'
const SHOWN = '.os-tooltip[data-open]'

async function open(page: Page, story: string) {
  await page.goto(`${story}&viewMode=story`)
  const root = page.locator(STORY_ROOT)
  await root.waitFor()
  await waitForReady(page)
  return root
}

test.describe('OsTooltip keyboard accessibility', () => {
  test('keyboard focus shows the tooltip the element is described by', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--directive`)
    const button = root.getByRole('button', { name: 'Delete' })

    await page.keyboard.press('Tab')

    await expect(button).toBeFocused()
    await expect(page.locator(SHOWN)).toHaveText('Delete the post')
    await expect(button).toHaveAccessibleDescription('Delete the post')
  })

  test('Esc hides the tooltip, focus stays', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--directive`)
    await page.keyboard.press('Tab')
    await expect(page.locator(SHOWN)).toBeVisible()

    await page.keyboard.press('Escape')

    await expect(page.locator(SHOWN)).toHaveCount(0)
    await expect(root.getByRole('button', { name: 'Delete' })).toBeFocused()
  })

  test('moving on hides it and shows the next one', async ({ page }) => {
    await open(page, `${STORY_URL}--directive`)
    await page.keyboard.press('Tab')
    await expect(page.locator(SHOWN)).toHaveText('Delete the post')

    await page.keyboard.press('Tab')

    await expect(page.locator(SHOWN)).toHaveText('Share the post')
  })

  test('a click does not bring it up', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--directive`)
    const button = root.getByRole('button', { name: 'Delete' })

    await button.click()
    // eslint-disable-next-line playwright/no-wait-for-timeout -- the show delay has to pass
    await page.waitForTimeout(1000)

    await expect(page.locator(SHOWN)).toHaveCount(0)
  })
})

test.describe('OsTooltip hover', () => {
  test('shows after the delay and stays while the pointer is on it', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--directive`)

    await root.getByRole('button', { name: 'Delete' }).hover()
    await expect(page.locator(SHOWN)).toHaveText('Delete the post')

    await page.locator(SHOWN).hover()
    // eslint-disable-next-line playwright/no-wait-for-timeout -- the hide delay has to pass
    await page.waitForTimeout(200)

    await expect(page.locator(SHOWN)).toBeVisible()

    await page.mouse.move(0, 0)

    await expect(page.locator(SHOWN)).toHaveCount(0)
  })
})

test.describe('OsTooltip visual regression', () => {
  test('placements', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--placements`)

    await expect(root.locator('[data-testid="placements"]')).toHaveScreenshot('placements.png')

    await checkA11y(page, [TOOLTIP])
  })

  test('multiline', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--multiline`)

    await expect(root.locator('[data-testid="multiline"]')).toHaveScreenshot('multiline.png')

    await checkA11y(page, [TOOLTIP])
  })

  test('narrow', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--narrow`)

    await expect(root.locator('[data-testid="narrow"]')).toHaveScreenshot('narrow.png')

    await checkA11y(page, [TOOLTIP])
  })

  test('plain text', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--plain-text`)

    await expect(root.locator('[data-testid="plain-text"]')).toHaveScreenshot('plain-text.png')

    await checkA11y(page, [TOOLTIP])
  })

  test('in a dialog, shown above it', async ({ page }) => {
    await page.goto(`${STORY_URL}--in-dialog&viewMode=story`)
    const panel = page.locator('[data-testid="os-modal-panel"]')
    await panel.waitFor()
    await waitForReady(page)
    // Opening, the modal moves the focus to its panel; from there the keyboard goes on.
    await expect(panel).toBeFocused()
    // The close button, the content (focusable, to scroll it by keyboard), then the button.
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(panel.getByRole('button', { name: 'Delete' })).toBeFocused()
    const shown = page.locator(SHOWN)
    await expect(shown).toHaveText('It cannot be brought back')
    // Drawn above the dialog: what lies at its middle is the tooltip, not the dialog.
    const box = await shown.boundingBox()
    const atMiddle = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest('[role="tooltip"]') !== null,
      { x: (box?.x ?? 0) + (box?.width ?? 0) / 2, y: (box?.y ?? 0) + (box?.height ?? 0) / 2 },
    )

    expect(atMiddle).toBe(true)
    await expect(panel).toHaveScreenshot('in-dialog.png')

    await checkA11y(page, [TOOLTIP])
  })

  test('directive', async ({ page }) => {
    const root = await open(page, `${STORY_URL}--directive`)
    await page.keyboard.press('Tab')
    await expect(page.locator(SHOWN)).toBeVisible()

    await expect(root.locator('[data-testid="directive"]')).toHaveScreenshot('directive.png')

    await checkA11y(page, [TOOLTIP])
  })
})
