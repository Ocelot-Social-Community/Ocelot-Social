import { describe, expect, it } from 'vitest'

import { UnparsableStyleError, hasCustomCss } from './custom-css'

// The parser requires a <template> or <script>, as every component of ours has
const SCRIPT = '<script>\nexport default {}\n</script>\n'

describe(hasCustomCss, () => {
  describe('in a single-file component', () => {
    it('finds a <style> block', () => {
      expect(
        hasCustomCss('<script>export default {}</script>\n<style>\n.x {}\n</style>\n', 'Os.vue'),
      ).toBe(true)
    })

    it.each([
      ['an empty <style> block', `${SCRIPT}<style></style>\n`],
      ['a whitespace-only <style> block', `${SCRIPT}<style>\n  \n</style>\n`],
    ])('finds %s', (_, sfc) => {
      expect(hasCustomCss(sfc, 'Os.vue')).toBe(true)
    })

    it('throws on a component that does not parse, as it may have lost its <style>', () => {
      expect(() =>
        hasCustomCss('<script>\nexport default {}\n<style>\n.x {}\n</style>\n', 'Os.vue'),
      ).toThrow(new UnparsableStyleError('Element is missing end tag.'))
    })

    it('finds a scoped <style> block', () => {
      expect(hasCustomCss(`${SCRIPT}<style scoped>\n.x {}\n</style>\n`, 'Os.vue')).toBe(true)
    })

    it('ignores the text <style> in a script comment', () => {
      expect(
        hasCustomCss(
          '<script>\n// sized as in the <style> it had\nexport default {}\n</script>\n',
          'Os.vue',
        ),
      ).toBe(false)
    })

    it('passes a component without styles', () => {
      expect(hasCustomCss('<script lang="ts">\nexport default {}\n</script>\n', 'Os.vue')).toBe(
        false,
      )
    })
  })

  describe('in a stylesheet', () => {
    it.each([
      ['a class rule', '.foo { display: block; }'],
      ['an indented rule', '  .foo { display: block; }'],
      ['the universal selector', '* { display: block; }'],
      ['an element selector', 'fieldset { border: 0; }'],
      ['a rule inside @media', '@media (width >= 40rem) {\n  .foo { display: block; }\n}'],
      ['a rule inside @layer', '@layer components {\n  .foo { display: block; }\n}'],
    ])('finds %s', (_, css) => {
      expect(hasCustomCss(css, 'styles.css')).toBe(true)
    })

    it.each([
      [
        'keyframe steps',
        '@keyframes spin {\nfrom { opacity: 0; }\n50% { opacity: 0.5; }\nto { opacity: 1; }\n}',
      ],
      ['vendor-prefixed keyframes', '@-webkit-keyframes spin {\nfrom { opacity: 0; }\n}'],
      ['a rule inside a comment', '/*\nExample { display: block; }\n*/'],
      ['Tailwind at-rules', "@import 'tailwindcss';\n@theme {\n  --color-x: red;\n}"],
      ['an empty stylesheet', ''],
    ])('passes %s', (_, css) => {
      expect(hasCustomCss(css, 'styles.css')).toBe(false)
    })

    it('rethrows an error that is no syntax error, so a bug does not pass as "does not parse"', () => {
      const notCss = undefined as unknown as string

      expect(() => hasCustomCss(notCss, 'styles.css')).toThrow('instead of CSS string')
      expect(() => hasCustomCss(notCss, 'styles.css')).not.toThrow(UnparsableStyleError)
    })

    it('throws on a stylesheet that does not parse', () => {
      expect(() => hasCustomCss('.foo { display: block;', 'styles.css')).toThrow(
        new UnparsableStyleError('Unclosed block'),
      )
    })
  })
})
