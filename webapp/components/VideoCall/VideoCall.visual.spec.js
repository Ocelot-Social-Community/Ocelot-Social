const { test, expect } = require('@playwright/test')
const { gotoStory } = require('../../storybook/visual-test-helpers')

// The minimized call on a phone: a bar below the page header, the page beneath in reach (#11153).
const STORIES = [
  { story: 'videocall--docked-on-a-phone', name: 'docked' },
  { story: 'videocall--docked-on-a-phone-muted-with-a-notice', name: 'docked-muted-notice' },
]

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

  // On a phone the bars lie on the videos, see-through: the name at the lower tile's edge lay
  // under the control bar, light on light (#11152). It moves up above the bar while the bars
  // are there, and back to the edge once they are gone.
  test('on a phone the names stay clear of the bars lying on the videos', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await gotoStory(page, 'videocall--maximized-on-a-phone')
    const controls = page.locator('.video-call__controls')
    await expect(controls).toBeVisible()
    const lower = page.locator('[data-tile-key="u3/main"] .video-tile__label')
    // Moved, and done moving (0.3s).
    await expect
      .poll(async () => (await lower.boundingBox()).y + (await lower.boundingBox()).height)
      .toBeLessThanOrEqual((await controls.boundingBox()).y)
    // Still shown: with the bars gone the label sits at the edge, above the controls moved
    // out of sight, and would pass the check above as well.
    await expect(page.locator('.video-call--bars-hidden')).toHaveCount(0)
    await page.waitForTimeout(400)
    await expect(page).toHaveScreenshot('phone-bars.png')
  })

  test('on a phone the names sit at the edge once the bars are away', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await gotoStory(page, 'videocall--maximized-on-a-phone-bars-away')
    await expect(page.locator('.video-call--bars-hidden')).toBeVisible()
    const tile = page.locator('[data-tile-key="u3/main"]')
    const lower = tile.locator('.video-tile__label')
    await expect
      .poll(async () => {
        const [label, box] = [await lower.boundingBox(), await tile.boundingBox()]
        return box.y + box.height - (label.y + label.height)
      })
      .toBeLessThan(10)
    await page.waitForTimeout(400)
    await expect(page).toHaveScreenshot('phone-bars-away.png')
  })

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

  // Minimized to the bar while leaving waited for the server: the question who moderates on
  // holds the page inert, so it has to stay in sight to be answered.
  test('the question who moderates on stays in sight over the bar', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await gotoStory(page, 'videocall--docked-on-a-phone-asked-who-moderates-on')
    await expect(page.locator('[data-test="video-call-dock"]')).toBeVisible()
    await expect(page.locator('[data-test="video-call-handover"]')).toBeVisible()
    await expect(page.locator('[data-test="handover-cancel"]')).toBeVisible()
    await expect(page).toHaveScreenshot('docked-handover.png')
  })
})
