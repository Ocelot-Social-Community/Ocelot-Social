import { AxeBuilder } from '@axe-core/playwright'
import { expect } from '@playwright/test'

import type { Page } from '@playwright/test'

/** Where Storybook renders a story in its iframe. */
export const STORY_ROOT = '#storybook-root'

/** Waits until the web fonts are in, so a screenshot does not catch the fallback font. */
export async function waitForReady(page: Page): Promise<void> {
  await page.evaluate(async () => document.fonts.ready)
}

/**
 * Runs axe on the story and fails on any violation. One configuration for every component: axe's
 * full default rule set (WCAG 2.x A/AA and best practices), no rule switched off.
 *
 * @param include - further roots besides the story, for what a component renders outside of it
 *   (a popover appended to `body`)
 */
export async function checkA11y(page: Page, include: string[] = []): Promise<void> {
  let builder = new AxeBuilder({ page }).include(STORY_ROOT)
  for (const selector of include) {
    builder = builder.include(selector)
  }
  const results = await builder.analyze()

  expect(results.violations).toEqual([])
}
