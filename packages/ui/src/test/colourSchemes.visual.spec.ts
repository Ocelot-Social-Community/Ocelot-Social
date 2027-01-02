import { expect, test } from '@playwright/test'

import { STORY_ROOT, waitForReady } from '#src/test/visual'

import type { Page } from '@playwright/test'

// Storybook's colour schemes (.storybook/colour-schemes.ts). No screenshots: the references of the
// components are those of the default scheme.
const open = async (page: Page, globals: string) => {
  await page.goto(`/iframe.html?id=components-osbadge--all-variants&viewMode=story${globals}`)
  await page.locator(STORY_ROOT).waitFor()
  await waitForReady(page)
  return page.evaluate(() => {
    const style = getComputedStyle(document.documentElement)
    return {
      primary: style.getPropertyValue('--color-primary'),
      webappOnly: style.getPropertyValue('--background-color-softer'),
      font: style.fontFamily,
      lato: [...document.fonts].some((f) => f.family === 'LatoWeb' && f.status === 'loaded'),
    }
  })
}

test('the default scheme is the watercolour one', async ({ page }) => {
  const scheme = await open(page, '')

  expect(scheme.webappOnly).toBe('')
  expect(scheme.font).toContain('Inter')
  expect(scheme.lato).toBe(false)
})

test('the ocelot.social scheme has the tokens and the font of the webapp', async ({ page }) => {
  const { primary } = await open(page, '')
  const scheme = await open(page, '&globals=colourScheme:ocelot')

  expect(scheme.primary).not.toBe(primary)
  expect(scheme.webappOnly).not.toBe('')
  expect(scheme.font).toContain('LatoWeb')
  expect(scheme.lato).toBe(true)
})
