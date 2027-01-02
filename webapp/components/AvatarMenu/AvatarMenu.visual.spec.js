const { test, expect } = require('@playwright/test')
const { gotoStory } = require('../../storybook/visual-test-helpers')

test.describe('AvatarMenu visual regression', () => {
  test('dropdown', async ({ page }) => {
    const root = await gotoStory(page, 'avatarmenu--dropdown')
    await expect(root).toHaveScreenshot('dropdown.png')
  })

  // Opened: the menu, and below its line logging out in the danger colour.
  test('dropdown, open', async ({ page }) => {
    const root = await gotoStory(page, 'avatarmenu--dropdown')
    await root.locator('.avatar-menu-trigger').click()
    const popover = page.locator('.avatar-menu-popover')
    await expect(popover).toBeVisible()
    await expect(popover).toHaveScreenshot('dropdown-open.png')
  })
})
