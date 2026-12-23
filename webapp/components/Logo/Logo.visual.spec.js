const { test, expect } = require('@playwright/test')
const { gotoStory } = require('../../storybook/visual-test-helpers')

// The project decides the theme (chromium: light, chromium-dark: dark), so the same story shows the
// light logo in one and the dark logo in the other.
test.describe('Logo visual regression', () => {
  test('one logo for both themes', async ({ page }) => {
    const root = await gotoStory(page, 'logo--one-logo-for-both-themes')
    await expect(root).toHaveScreenshot('one-logo-for-both-themes.png')
  })

  test('header logo for the dark theme', async ({ page }) => {
    const root = await gotoStory(page, 'logo--header-logo-for-the-dark-theme')
    await expect(root).toHaveScreenshot('header-logo-for-the-dark-theme.png')
  })

  test('logo of a page for the dark theme', async ({ page }) => {
    const root = await gotoStory(page, 'logo--logo-of-a-page-for-the-dark-theme')
    await expect(root).toHaveScreenshot('logo-of-a-page-for-the-dark-theme.png')
  })
})
