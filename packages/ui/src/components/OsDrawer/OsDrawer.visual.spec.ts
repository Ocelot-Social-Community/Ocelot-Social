import { expect, test } from '@playwright/test'

import { checkA11y, waitForReady } from '#src/test/visual'

const STORY_URL = '/iframe.html?id=components-osdrawer'

test.describe('OsDrawer keyboard accessibility', () => {
  test('focus is on the panel when it opens, and Tab stays inside', async ({ page }) => {
    await page.goto(`${STORY_URL}--right&viewMode=story`)
    const panel = page.locator('[data-testid="os-drawer-panel"]')
    await expect(panel).toBeFocused()

    const close = page.locator('[data-testid="os-drawer-close"]')
    const link = panel.locator('a')
    await page.keyboard.press('Tab')
    await expect(close).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(link).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(close).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(link).toBeFocused()
  })

  test('Escape closes it and gives the focus back to the opener', async ({ page }) => {
    await page.goto(`${STORY_URL}--playground&viewMode=story`)
    const opener = page.getByRole('button', { name: 'Open drawer' })
    await opener.click()
    const panel = page.locator('[data-testid="os-drawer-panel"]')
    await expect(panel).toBeFocused()

    await page.keyboard.press('Escape')

    await expect(panel).toBeHidden()
    await expect(opener).toBeFocused()
  })
})

test.describe('OsDrawer visual regression', () => {
  test('right', async ({ page }) => {
    await page.goto(`${STORY_URL}--right&viewMode=story`)
    const panel = page.locator('[data-testid="os-drawer-panel"]')
    await expect(panel).toBeVisible()
    await waitForReady(page)

    await expect(page).toHaveScreenshot('right.png')

    await checkA11y(page)
  })

  test('left', async ({ page }) => {
    await page.goto(`${STORY_URL}--left&viewMode=story`)
    const panel = page.locator('[data-testid="os-drawer-panel"]')
    await expect(panel).toBeVisible()
    await waitForReady(page)

    await expect(page).toHaveScreenshot('left.png')

    await checkA11y(page)
  })
})

test.describe('OsDrawer theming', () => {
  test('the panel takes its surface colour from the theme token', async ({ page }) => {
    // The webapp's dark theme reaches the panel through --background-color-base (#11092). Storybook
    // sets no such token, so the screenshots above show the white fallback; here the token is set,
    // as an app's dark theme does, and the rendered panel has to follow it. The dark-theme screenshot
    // itself comes with the dark visual run (#11124).
    await page.goto(`${STORY_URL}--right&viewMode=story`)
    await page.addStyleTag({ content: ':root { --background-color-base: rgb(25, 23, 28); }' })

    await expect(page.locator('[data-testid="os-drawer-panel"]')).toHaveCSS(
      'background-color',
      'rgb(25, 23, 28)',
    )
  })
})

test.describe('OsDrawer layering', () => {
  test('covers the page at the app level --z-index-modal, the backdrop one below', async ({
    page,
  }) => {
    await page.goto(`${STORY_URL}--right&viewMode=story`)
    await page.addStyleTag({ content: ':root { --z-index-modal: 1234; }' })

    await expect(page.locator('[data-testid="os-drawer-panel"]')).toHaveCSS('z-index', '1234')
    await expect(page.locator('[data-testid="os-drawer-backdrop"]')).toHaveCSS('z-index', '1233')
  })
})
