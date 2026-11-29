const { test, expect } = require('@playwright/test')
const { gotoStory } = require('../../storybook/visual-test-helpers')

test.describe('Editor visual regression', () => {
  test('empty', async ({ page }) => {
    const root = await gotoStory(page, 'editor--empty')
    await expect(root).toHaveScreenshot('empty.png')
  })

  test('basic formatting', async ({ page }) => {
    const root = await gotoStory(page, 'editor--basic-formatting')
    await expect(root).toHaveScreenshot('basic-formatting.png')
  })

  test('mentions', async ({ page }) => {
    const root = await gotoStory(page, 'editor--mentions')
    await expect(root).toHaveScreenshot('mentions.png')
  })

  test('hashtags', async ({ page }) => {
    const root = await gotoStory(page, 'editor--hashtags')
    await expect(root).toHaveScreenshot('hashtags.png')
  })

  test('embeds with iframe', async ({ page }) => {
    const root = await gotoStory(page, 'editor--embeds-with-iframe')
    await expect(root).toHaveScreenshot('embeds-with-iframe.png')
  })

  test('embeds with plain link', async ({ page }) => {
    const root = await gotoStory(page, 'editor--embeds-with-plain-link')
    await expect(root).toHaveScreenshot('embeds-with-plain-link.png')
  })

  // The menu bar once it has left its place: its outline, edge and shadow over the text running
  // past underneath (#11091). A cut-out of the window, as the story's root would be captured
  // scrolled back into place.
  for (const focused of [false, true]) {
    const name = focused ? 'sticky menu bar with focus' : 'sticky menu bar'

    test(name, async ({ page }) => {
      await gotoStory(page, 'editor--sticky-menu-bar')
      const bar = page.locator('.editor-menubar')
      await expect(bar).not.toHaveClass(/is-stuck/)

      const textField = page.locator('.ProseMirror')
      // Without scrolling to the cursor, which would move the page again.
      if (focused) await textField.evaluate((element) => element.focus({ preventScroll: true }))

      // Past the editor's top by a fixed distance, so that the same text lies below the bar.
      await bar.evaluate((element) => {
        const stickyTop = parseFloat(getComputedStyle(element).top)
        window.scrollBy(0, element.getBoundingClientRect().top - stickyTop + 200)
      })
      await expect(bar).toHaveClass(/is-stuck/)
      if (focused) await expect(textField).toBeFocused()

      const { x, y, width, height } = await bar.boundingBox()
      // Room at the sides for the shadow, and below for some lines of the text field.
      const margin = 16
      await expect(page).toHaveScreenshot(`${name.replace(/ /g, '-')}.png`, {
        clip: { x: x - margin, y, width: width + 2 * margin, height: height + 80 },
      })
    })
  }
})
