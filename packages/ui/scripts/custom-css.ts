/**
 * Finds custom CSS: a `<style>` block of a single-file component, or a selector rule in a
 * stylesheet. Both are parsed, not searched as text, so the text `<style>` in a comment, a
 * keyframe step (`from`, `50%`) or a rule in a CSS comment is no custom CSS, while an indented
 * rule, `*` or a rule inside `@media` is. A file that does not parse throws: the parser may
 * have lost a block of it, so it can neither pass nor count as custom CSS.
 */
import postcss, { CssSyntaxError } from 'postcss'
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

/** A file that does not parse: its CSS cannot be checked */
export class UnparsableStyleError extends Error {
  override name = 'UnparsableStyleError'
}

export function hasCustomCss(source: string, fileName: string): boolean {
  if (fileName.endsWith('.vue')) {
    // ignoreEmpty: an empty <style> is a style block too, which the parser drops by default
    const { descriptor, errors } = parseSfc(source, { filename: fileName, ignoreEmpty: false })
    if (errors.length > 0) {
      throw new UnparsableStyleError(errors.map((error) => error.message).join('; '))
    }
    return descriptor.styles.length > 0
  }
  let root: postcss.Root
  try {
    root = postcss.parse(source, { from: fileName })
  } catch (error) {
    if (error instanceof CssSyntaxError) {
      throw new UnparsableStyleError(error.reason)
    }
    throw error
  }
  let found = false
  root.walkRules((rule) => {
    if (!inKeyframes(rule.parent)) {
      found = true
      return false
    }
    return undefined
  })
  return found
}
