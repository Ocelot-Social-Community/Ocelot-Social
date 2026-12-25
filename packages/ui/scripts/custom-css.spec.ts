import { describe, expect, it } from 'vitest'

import { hasCustomCss } from './custom-css'

describe(hasCustomCss, () => {
  describe('in a single-file component', () => {
    it('finds a <style> block', () => {
      expect(
        hasCustomCss('<script>export default {}</script>\n<style>\n.x {}\n</style>\n', 'Os.vue'),
      ).toBe(true)
    })

    it('finds a scoped <style> block', () => {
      expect(hasCustomCss('<style scoped>\n.x {}\n</style>\n', 'Os.vue')).toBe(true)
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
  })
})
