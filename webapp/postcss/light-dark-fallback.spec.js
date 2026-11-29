const postcss = require('postcss')
const plugin = require('./light-dark-fallback')

const run = async (css) => (await postcss([plugin()]).process(css, { from: undefined })).css

describe('the plugin', () => {
  const SUPPORTS = '@supports not (color: light-dark(red, blue))'

  it('adds the light halves under @supports not, after the :root rule', async () => {
    const out = await run(':root { --bg: light-dark(#fff, #000); --size: 4px; }')
    expect(out).toContain(SUPPORTS)
    expect(out).toMatch(/@supports[^{]*\{\s*:root\s*\{\s*--bg: #fff;?\s*\}/)
    expect(out).not.toMatch(/--size[^}]*\}\s*\}\s*$/)
    expect(out.indexOf(':root { --bg')).toBeLessThan(out.indexOf('@supports'))
  })

  it("adds the dark halves for data-theme='dark'", async () => {
    const out = await run(':root { --bg: light-dark(#fff, #000); }')
    expect(out).toMatch(/:root\[data-theme='dark'\]\s*\{\s*--bg: #000;?\s*\}/)
  })

  it('adds the dark halves for "system" when the device prefers dark', async () => {
    const out = await run(':root { --bg: light-dark(#fff, #000); }')
    expect(out).toMatch(
      /@media \(prefers-color-scheme: dark\)\s*\{\s*:root\[data-theme='system'\],\s*:root:not\(\[data-theme\]\)\s*\{\s*--bg: #000;?\s*\}\s*\}/,
    )
  })

  it('keeps all three blocks inside the one @supports rule, light first', async () => {
    const out = await run(':root { --bg: light-dark(#fff, #000); }')
    const at = out.indexOf(SUPPORTS)
    expect(at).toBeGreaterThan(-1)
    const inside = out.slice(at)
    expect(inside.indexOf(':root {')).toBeLessThan(inside.indexOf("[data-theme='dark']"))
    expect(inside.indexOf("[data-theme='dark']")).toBeLessThan(inside.indexOf('@media'))
    expect(out.match(/@supports/g)).toHaveLength(1)
  })

  it('takes both halves of a value with several pairs, and what lies between', async () => {
    const out = await run(
      ':root { --s: 0 0 2px light-dark(transparent, black), 0 0 4px light-dark(red, blue); }',
    )
    expect(out).toContain('--s: 0 0 2px transparent, 0 0 4px red')
    expect(out).toContain('--s: 0 0 2px black, 0 0 4px blue')
  })

  it('leaves the source declaration as it was', async () => {
    expect(await run(':root { --bg: light-dark(#fff, #000); }')).toContain(
      '--bg: light-dark(#fff, #000)',
    )
  })

  it('adds nothing without a pair', async () => {
    const css = ':root { --size: 4px; }'
    expect(await run(css)).toBe(css)
  })

  it('reads only a top-level :root, not a media block or another selector', async () => {
    const css =
      '.a { --x: light-dark(red, blue); } @media print { :root { --y: light-dark(red, blue); } }'
    expect(await run(css)).toBe(css)
  })

  it('takes the last declaration of a property', async () => {
    const out = await run(':root { --c: light-dark(red, blue); --c: light-dark(green, navy); }')
    expect(out).toContain('--c: green')
    expect(out).toContain('--c: navy')
    expect(out).not.toMatch(/@supports[\s\S]*--c: red/)
    expect(out).not.toMatch(/@supports[\s\S]*--c: blue/)
  })

  describe('a pair that mixes', () => {
    const MIX = '@supports not (color: color-mix(in srgb, red, blue))'
    const css =
      ':root { --fill: light-dark(var(--p), color-mix(in srgb, var(--p), black 25%)); --bg: light-dark(#fff, #000); }'

    it('adds a block without color-mix inside the @supports rule, for the mixing token only', async () => {
      const out = await run(css)
      const inner = out.slice(out.indexOf(MIX))
      expect(out).toContain(MIX)
      expect(inner).toMatch(/:root\[data-theme='dark'\]\s*\{\s*--fill: var\(--p\);?\s*\}/)
      expect(inner).not.toContain('--bg')
      expect(inner).not.toContain('color-mix(in srgb, var(--p), black')
    })

    it('puts it after the dark blocks, in all three places', async () => {
      const out = await run(css)
      expect(out.indexOf(MIX)).toBeGreaterThan(out.indexOf("[data-theme='system']"))
      expect(out.slice(out.indexOf(MIX)).match(/--fill: var\(--p\)/g)).toHaveLength(3)
    })

    it('adds nothing for a pair without color-mix', async () => {
      expect(await run(':root { --bg: light-dark(#fff, #000); }')).not.toContain('color-mix')
    })

    it('takes the first colour out of a nested mix, whatever its own parentheses hold', async () => {
      const out = await run(
        ':root { --a: light-dark(red, color-mix(in srgb, color-mix(in srgb, rgb(1, 2, 3), white 10%), black 25%)); }',
      )
      expect(out.slice(out.indexOf(MIX))).toContain('--a: rgb(1, 2, 3)')
    })

    it('keeps a mix of one colour as that colour', async () => {
      const out = await run(':root { --a: light-dark(red, color-mix(in srgb, blue)); }')
      expect(out.slice(out.indexOf(MIX))).toContain('--a: blue')
    })
  })

  describe('a token that mixes and is no pair', () => {
    const MIX = '@supports not (color: color-mix(in srgb, red, blue))'

    it('gets its own :root block without the mix, whatever else the file holds', async () => {
      const out = await run(
        ':root { --active: color-mix(in srgb, var(--p), black 20%); --size: 4px; }',
      )
      expect(out).toMatch(
        /@supports not \(color: color-mix\(in srgb, red, blue\)\)\s*\{\s*:root\s*\{\s*--active: var\(--p\);?\s*\}\s*\}/,
      )
      expect(out).not.toContain('light-dark')
      expect(out.slice(out.indexOf(MIX))).not.toContain('--size')
    })

    it('drops the percentage of the colour it keeps, before or after it', async () => {
      const out = await run(
        ':root { --a: color-mix(in srgb, red 30%, blue); --b: color-mix(in srgb, 30% red, blue); }',
      )
      expect(out).toContain('--a: red')
      expect(out).toContain('--b: red')
    })

    it('turns a tint into transparent, not into the full colour', async () => {
      const out = await run(
        ':root { --a: color-mix(in srgb, var(--c) 14%, transparent); --b: color-mix(in srgb, transparent, var(--c) 14%); }',
      )
      expect(out.slice(out.indexOf(MIX))).toContain('--a: transparent')
      expect(out.slice(out.indexOf(MIX))).toContain('--b: transparent')
    })

    it('keeps the colour of a mix with transparent from a weight of 40% on', async () => {
      const out = await run(
        ':root { --a: color-mix(in srgb, red 40%, transparent); --b: color-mix(in srgb, red 39%, transparent); --c: color-mix(in srgb, red, transparent); --d: color-mix(in srgb, red, transparent 70%); --e: color-mix(in srgb, transparent, red 90%); }',
      )
      const inner = out.slice(out.indexOf(MIX))
      expect(inner).toContain('--a: red')
      expect(inner).toContain('--b: transparent')
      expect(inner).toContain('--c: red')
      expect(inner).toContain('--d: transparent')
      expect(inner).toContain('--e: red')
    })

    it('scales both weights down where they add up to more than 100%', async () => {
      const out = await run(
        ':root { --a: color-mix(in srgb, red 60%, transparent 100%); --b: color-mix(in srgb, red 90%, transparent 60%); --c: color-mix(in srgb, red 30%, transparent 20%); }',
      )
      const inner = out.slice(out.indexOf(MIX))
      expect(inner).toContain('--a: transparent')
      expect(inner).toContain('--b: red')
      expect(inner).toContain('--c: transparent')
    })

    it('keeps the colour of a mix with transparent whose weight is a var() or a calc()', async () => {
      const out = await run(
        ':root { --a: color-mix(in srgb, var(--bar) var(--opacity), transparent); --b: color-mix(in srgb, rgb(0 0 0) calc(var(--o) * 1%), transparent); }',
      )
      const inner = out.slice(out.indexOf(MIX))
      expect(inner).toMatch(/--a: var\(--bar\);/)
      expect(inner).toContain('--b: rgb(0 0 0)')
    })

    it('takes a calc() for the weight, before the colour or after it', async () => {
      const out = await run(
        ':root { --a: color-mix(in srgb, calc(60%) red, transparent); --b: color-mix(in srgb, red calc(60%), black); --c: color-mix(in srgb, calc(10%) red, black); }',
      )
      const inner = out.slice(out.indexOf(MIX))
      expect(inner).toContain('--a: red')
      expect(inner).toContain('--b: red')
      expect(inner).toContain('--c: red')
    })

    it('takes a var() beside a colour written out for the weight, before it or after it', async () => {
      const out = await run(
        ':root { --a: color-mix(in srgb, var(--w) red, transparent); --b: color-mix(in srgb, red var(--w), black); --c: color-mix(in srgb, var(--c1) var(--w), black); --d: color-mix(in srgb, var(--c1) 20%, black); }',
      )
      const inner = out.slice(out.indexOf(MIX))
      expect(inner).toContain('--a: red')
      expect(inner).toContain('--b: red')
      expect(inner).toContain('--c: var(--c1)')
      expect(inner).toContain('--d: var(--c1)')
    })

    it('keeps the colour where either weight cannot be read, whatever the other says', async () => {
      const out = await run(
        ':root { --a: color-mix(in srgb, red 10%, transparent var(--fade)); --b: color-mix(in srgb, red var(--w), transparent 90%); }',
      )
      const inner = out.slice(out.indexOf(MIX))
      expect(inner).toContain('--a: red')
      expect(inner).toContain('--b: red')
    })

    it('comes once, next to the pairs block when there is one', async () => {
      const out = await run(
        ':root { --a: color-mix(in srgb, red, black 10%); --b: light-dark(#fff, #000); }',
      )
      expect(out.match(/@supports not \(color: light-dark/g)).toHaveLength(1)
      expect(out.slice(out.indexOf(MIX))).toContain('--a: red')
    })
  })

  describe('a rule that mixes', () => {
    const MIX = '@supports not (color: color-mix(in srgb, red, blue))'
    const flat = (css) => css.replace(/\s+/g, ' ')
    const copies = async (css) => {
      const out = postcss.parse(await run(css))
      const found = []
      out.walkAtRules('supports', (at) => found.push(flat(at.toString())))
      return found
    }

    it('gets a copy without the mix right after it, with the same selector', async () => {
      const out = await run(
        '.a:hover { color: color-mix(in srgb, var(--danger), black 10%); } .b { color: red; }',
      )
      expect(flat(out)).toContain(`${MIX} {.a:hover { color: var(--danger)`)
      expect(out.indexOf(MIX)).toBeGreaterThan(out.indexOf('.a:hover {'))
      expect(out.indexOf(MIX)).toBeLessThan(out.indexOf('.b {'))
    })

    it('copies from the first mix on, not what stands before it, and keeps !important', async () => {
      const [copy] = await copies(
        '.a { width: 2px; background: color-mix(in srgb, var(--s) 14%, transparent) !important; border-color: var(--s); }',
      )
      expect(copy).toContain('background: transparent !important')
      expect(copy).toContain('border-color: var(--s)')
      expect(copy).not.toContain('width')
    })

    it('takes a nested mix over several lines apart', async () => {
      const [copy] = await copies(`.a {
        background: color-mix(
          in srgb,
          color-mix(in srgb, var(--warning), var(--yellow)),
          black 30%
        );
      }`)
      expect(copy).toContain('background: var(--warning)')
    })

    it('keeps the bars of a call, whose weight is a token, covering', async () => {
      const [copy] = await copies(`.bar {
        background: color-mix(
          in srgb,
          var(--bar-color) var(--bar-opacity),
          transparent
        );
      }`)
      expect(copy).toContain('background: var(--bar-color)')
    })

    it('mixes inside a var() fallback and a longer value', async () => {
      const [copy] = await copies(
        '.a { border-color: var(--x, color-mix(in srgb, var(--w, rgb(1, 2, 3)), black 20%)) transparent; box-shadow: 0 2px 10px color-mix(in srgb, var(--ink) 25%, transparent); }',
      )
      expect(copy).toContain('border-color: var(--x, var(--w, rgb(1, 2, 3))) transparent')
      expect(copy).toContain('box-shadow: 0 2px 10px transparent')
    })

    it('stays inside the @media of its rule', async () => {
      const out = await run('@media print { .a { color: color-mix(in srgb, red, black 10%); } }')
      expect(flat(out)).toMatch(
        /^@media print \{ \.a \{.*@supports not .*\.a \{ color: red;? \} \} \}$/,
      )
    })

    it('keeps the selector a scoped style has been given, and a list of selectors', async () => {
      const [copy] = await copies(
        '.a[data-v-1], .b .c[data-v-1] { color: color-mix(in srgb, red, black 10%); }',
      )
      expect(copy).toContain('.a[data-v-1], .b .c[data-v-1] { color: red')
    })

    // What overrides a mix in the rule has to override it in the copy too.
    it.each([
      ['a later declaration', 'color: color-mix(in srgb, red, black 10%); color: blue'],
      [
        'a longhand of a mixed shorthand',
        'background: color-mix(in srgb, red, black 10%); background-color: blue',
      ],
      [
        'a longhand of another name',
        'border-color: color-mix(in srgb, red, black 10%); border-top-color: blue',
      ],
      [
        'a shorthand over a mixed longhand',
        'background-color: color-mix(in srgb, red, black 10%); background: blue',
      ],
    ])('repeats %s after the mix', async (_, declarations) => {
      const [copy] = await copies(`.a { ${declarations}; }`)
      expect(copy).toContain(declarations.replace('color-mix(in srgb, red, black 10%)', 'red'))
    })

    it('keeps an !important declaration beside the mix it overrides', async () => {
      const [copy] = await copies(
        '.a { color: blue !important; color: color-mix(in srgb, red, black 10%); }',
      )
      expect(copy).toContain('color: red')
      expect(copy).not.toContain('color: blue')
    })

    it('leaves out a mixing custom property that a later declaration overrides', async () => {
      const css = '.a { --c: color-mix(in srgb, red, black 10%); --c: blue; }'
      expect(await run(css)).toBe(css)
    })

    it('puts the fallback of a token before a later rule that declares it again', async () => {
      const out = flat(
        await run(
          ':root { --a: color-mix(in srgb, red, black 10%); } @media print { :root { --a: color-mix(in srgb, blue, black 10%); } }',
        ),
      )
      expect(out.indexOf('--a: red')).toBeGreaterThan(-1)
      expect(out.indexOf('--a: red')).toBeLessThan(out.indexOf('@media print'))
      expect(out.indexOf('--a: blue')).toBeGreaterThan(out.indexOf('@media print'))
    })

    it('leaves a string alone that only names the function', async () => {
      const css = '.a::before { content: "color-mix(in srgb, red, blue)"; }'
      expect(await run(css)).toBe(css)
    })

    it('takes a mix apart that stands beside a string naming the function', async () => {
      const [copy] = await copies(
        ".a { --label: 'color-mix(' color-mix(in srgb, red, black 10%); }",
      )
      expect(copy).toContain("--label: 'color-mix(' red")
    })

    it('does not let an earlier pair come back over a later mix of the same token', async () => {
      const out = await run(
        ':root { --b: light-dark(#fff, #000); --a: light-dark(red, blue); --a: color-mix(in srgb, green, black 10%); }',
      )
      expect(out).toContain('--a: green')
      expect(out).not.toMatch(/--a: red/)
    })

    it('leaves the steps of an animation alone', async () => {
      const css = '@keyframes x { from { color: color-mix(in srgb, red, black 10%); } }'
      expect(await run(css)).toBe(css)
    })

    it('covers a :root inside a media block, and a plain declaration of a top-level :root', async () => {
      const found = await copies(
        ':root { accent-color: color-mix(in srgb, red, black 10%); } @media print { :root { --a: color-mix(in srgb, blue, black 10%); } }',
      )
      expect(found).toHaveLength(2)
      expect(found[0]).toContain('accent-color: red')
      expect(found[1]).toContain('--a: blue')
    })

    it('does not copy the tokens of a top-level :root a second time', async () => {
      expect(await copies(':root { --a: color-mix(in srgb, red, black 10%); }')).toHaveLength(1)
    })
  })
})
