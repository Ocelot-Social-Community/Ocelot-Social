/**
 * Finds custom CSS: a `<style>` block of a single-file component, or a selector rule in a
 * stylesheet. Both are parsed, not searched as text, so the text `<style>` in a comment, a
 * keyframe step (`from`, `50%`) or a rule in a CSS comment is no custom CSS, while an indented
 * rule, `*` or a rule inside `@media` is.
 */
import postcss from 'postcss'
import { parse as parseSfc } from 'vue/compiler-sfc'

import type { AtRule, Container, Document } from 'postcss'

const isAtRule = (node: Container | Document): node is AtRule => node.type === 'atrule'

/** Whether a node lies inside `@keyframes`, whose steps PostCSS reads as rules */
function inKeyframes(node: Container | Document | undefined): boolean {
  for (let parent = node; parent; parent = parent.parent) {
    if (isAtRule(parent) && /keyframes$/i.test(parent.name)) {
      return true
    }
  }
  return false
}

export function hasCustomCss(source: string, fileName: string): boolean {
  if (fileName.endsWith('.vue')) {
    return parseSfc(source, { filename: fileName }).descriptor.styles.length > 0
  }
  let found = false
  postcss.parse(source, { from: fileName }).walkRules((rule) => {
    if (!inKeyframes(rule.parent)) {
      found = true
      return false
    }
    return undefined
  })
  return found
}
