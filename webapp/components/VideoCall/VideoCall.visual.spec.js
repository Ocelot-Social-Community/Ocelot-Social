const { test, expect } = require('@playwright/test')
const { gotoStory } = require('../../storybook/visual-test-helpers')

// The minimized call on a phone: a bar below the page header, the page beneath in reach (#11153).
const STORIES = [
  { story: 'videocall--docked-on-a-phone', name: 'docked' },
  { story: 'videocall--docked-on-a-phone-muted-with-a-notice', name: 'docked-muted-notice' },
]

test.describe('VideoCall visual regression', () => {
  for (const { story, name } of STORIES) {
    test(`the minimized call is a bar below the page header, ${name}`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await gotoStory(page, story)
      const dock = page.locator('[data-test="video-call-dock"]')
      await expect(dock).toBeVisible()
      // Right below the header, from the left edge; the rest of the call out of sight.
      expect(await dock.boundingBox()).toMatchObject({ x: 0, y: 56, height: 48 })
      await expect(page.locator('.video-call__controls')).toBeHidden()
      await expect(page.getByRole('heading', { name: 'A post on the page beneath' })).toBeVisible()
      await expect(page).toHaveScreenshot(`${name}.png`)
    })
  }
})
