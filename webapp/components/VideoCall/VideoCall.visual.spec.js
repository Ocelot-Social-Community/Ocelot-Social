const { test, expect } = require('@playwright/test')
const { gotoStory } = require('../../storybook/visual-test-helpers')

// The parked window's control bar is see-through: the tile's name, white, lying where it comes in,
// showed through it (#11152). The name fades out while the bars are there, and is back once they
// are gone.
test.describe('VideoCall visual regression', () => {
  test('the parked window shows the name while its bars are away', async ({ page }) => {
    await gotoStory(page, 'videocall--parked')
    const call = page.locator('.video-call--parked-bars')
    await expect(call).toBeVisible()
    await expect(page.locator('.video-tile__label')).toHaveCSS('opacity', '1')
    await expect(call).toHaveScreenshot('parked.png')
  })

  test('the parked window hides the name behind its bars', async ({ page }) => {
    await gotoStory(page, 'videocall--parked')
    const call = page.locator('.video-call--parked-bars')
    await call.hover()
    await expect(call).toHaveClass(/video-call--bars-held/)
    await expect(page.locator('.video-tile__label')).toHaveCSS('opacity', '0')
    await expect(call).toHaveScreenshot('parked-bars-held.png')
  })
})
