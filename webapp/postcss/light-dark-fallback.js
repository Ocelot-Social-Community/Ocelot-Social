// light-dark() is understood by Chrome 123, Firefox 120 and Safari 17.5. A browser older than that
// keeps the custom properties (they accept any tokens) but drops every declaration that READS one —
// no text colour, no background, no border, in either theme. For those browsers this plugin adds
// the same custom properties with each half of every pair, inside
// `@supports not (color: light-dark(red, blue))`; a current browser skips the whole block:
//
//   :root                          the light halves   — the default
//   :root[data-theme='dark']       the dark halves    — the user chose dark
//   @media (prefers-color-scheme: dark) { :root[data-theme='system'], :root:not([data-theme]) }
//                                  the dark halves    — "system", and the device is dark
//
// That is the decision theme-dark.css makes for a current browser with `color-scheme`, written out for
// one that cannot. A browser without prefers-color-scheme (before 2019) follows the cookie only.
//
// color-mix() (Chrome 111) is older than light-dark() (Chrome 123), but a browser can lack both: a token that mixes
// gets its mix taken out under `@supports not (color: color-mix(…))`. A pair: the same three blocks once
// more inside the block above. Any other token: one `:root` block of its own. See withoutColorMix.
//
// A rule of a component that mixes gets its copy without the mix right after it, see appendRuleFallbacks.
//
// The pairs stay one declaration in the source (see theme-dark.css); this is only the fallback.
// A brand's `:root:root` colour replaces the pair in both themes in a current browser. So no block here
// may be MORE specific than `:root:root` (0,2,0): both system selectors are 0,2,0, so a brand loaded
// later wins, as it does there. The app only ever sets 'system', 'light' or 'dark' (utils/theme.js);
// no `:not()` list, which Chrome before 88 would drop.

// One parser for the whole project (packages/branding); the plugin is CommonJS and so is its dist.
const { lightOf, darkOf } = require('@ocelot-social/branding')

const SUPPORTS = 'not (color: light-dark(red, blue))'
const SUPPORTS_MIX = 'not (color: color-mix(in srgb, red, blue))'

// The two halves of a colour argument, `<colour> <weight>` in either order, the weight optional. A weight
// is a percentage, or a var() or calc() beside the colour: `var(--bar) var(--bar-opacity)`.
function colourAndWeight(argument) {
  const parts = []
  let depth = 0
  let part = ''
  for (const ch of argument.trim()) {
    if (ch === '(') depth++
    else if (ch === ')') depth--
    if (depth === 0 && /\s/.test(ch)) {
      if (part) parts.push(part)
      part = ''
    } else part += ch
  }
  if (part) parts.push(part)
  if (parts.length < 2) return { colour: parts[0], weight: undefined }
  const isPercentage = (text) => /^[\d.]+%$/.test(text)
  const at = isPercentage(parts[0]) ? 0 : parts.length - 1
  const weight = parts[at]
  parts.splice(at, 1)
  return { colour: parts.join(' '), weight }
}

// A mix with `transparent` is a hint of a colour below this weight, and the colour itself from it on.
const OPAQUE_FROM = 50

// What stands in for a mix of `colour` with `transparent`: nothing for a hint of a colour, the colour for
// one that covers at least half, such as the bars of a call over the video. A weight that cannot be read
// here (a var() or a calc()) counts as covering: a surface that should be there is missed more.
function tintFallback(mixed, other) {
  let percent = 50
  if (mixed.weight !== undefined) percent = parseFloat(mixed.weight)
  else if (other.weight !== undefined) percent = 100 - parseFloat(other.weight)
  return percent < OPAQUE_FROM ? 'transparent' : mixed.colour
}

// color-mix(in <space>, A, B …) without color-mix: its first colour, A. With `transparent` as the other
// one, see tintFallback. A browser that has neither light-dark() (Chrome 123) nor color-mix() (Chrome 111)
// would otherwise take the declaration that reads the token as invalid and paint nothing. The first colour
// is the one that is mixed from, so it is the brand's own, only not darkened.
function withoutColorMix(value) {
  for (;;) {
    const at = value.indexOf('color-mix(')
    if (at === -1) return value
    const open = at + 'color-mix('.length
    let depth = 1
    let end = open
    let comma = -1
    let second = -1
    for (; end < value.length && depth; end++) {
      const ch = value[end]
      if (ch === '(') depth++
      else if (ch === ')') depth--
      else if (ch === ',' && depth === 1) {
        if (comma === -1) comma = end
        else if (second === -1) second = end
      }
    }
    // end is one past the closing parenthesis; no second comma means the mix has one colour only
    const argument = (from, to) => colourAndWeight(value.slice(from, to))
    const first = argument(comma + 1, second === -1 ? end - 1 : second)
    const other = second === -1 ? undefined : argument(second + 1, end - 1)
    let plain = first.colour
    if (other && other.colour === 'transparent') plain = tintFallback(first, other)
    else if (other && first.colour === 'transparent') plain = tintFallback(other, first)
    value = value.slice(0, at) + plain + value.slice(end)
  }
}

// The declarations of a rule that mix and win in it: a later one of the same property without a mix (or an
// !important one) overrides the mix, and a copy of the mix after the rule would override that in turn.
function winningMixes(rule) {
  const winners = new Map()
  for (const node of rule.nodes) {
    if (node.type !== 'decl') continue
    const winner = winners.get(node.prop)
    if (winner && winner.important && !node.important) continue
    winners.delete(node.prop)
    winners.set(node.prop, node)
  }
  return [...winners.values()].filter((decl) => decl.value.includes('color-mix('))
}

const isTopLevelRoot = (rule) => rule.selector === ':root' && rule.parent.type === 'root'

// Every rule outside the tokens that mixes (the styles of the components): right after it, the same
// selector with the mixes taken out, for a browser before color-mix(). Same selector and same place in the
// cascade, so it wins over the rule it copies and over nothing else. The custom properties of a top-level
// :root are left to the token blocks below.
function appendRuleFallbacks(root, { AtRule }) {
  const found = []
  root.walkRules((rule) => {
    if (rule.parent.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return
    const decls = winningMixes(rule).filter(
      (decl) => !(isTopLevelRoot(rule) && decl.prop.startsWith('--')),
    )
    if (decls.length) found.push([rule, decls])
  })
  for (const [rule, decls] of found) {
    const copy = rule.clone({ nodes: [] })
    for (const decl of decls) copy.append(decl.clone({ value: withoutColorMix(decl.value) }))
    const noMix = new AtRule({ name: 'supports', params: SUPPORTS_MIX })
    rule.after(noMix.append(copy))
  }
}

module.exports = () => ({
  postcssPlugin: 'ocelot-light-dark-fallback',
  Once(root, { AtRule, Rule, Declaration }) {
    appendRuleFallbacks(root, { AtRule })
    const light = new Map()
    const dark = new Map()
    const mixOnly = new Map()
    root.walkRules(':root', (rule) => {
      if (rule.parent.type !== 'root') return
      rule.walkDecls(/^--/, (decl) => {
        if (!decl.value.includes('light-dark(')) {
          if (decl.value.includes('color-mix(')) mixOnly.set(decl.prop, withoutColorMix(decl.value))
          return
        }
        light.set(decl.prop, lightOf(decl.value))
        dark.set(decl.prop, darkOf(decl.value))
      })
    })
    // A token that mixes and is no pair: the same without the mix, for a browser before color-mix().
    const appendMixOnly = () => {
      if (!mixOnly.size) return
      const noMix = new AtRule({ name: 'supports', params: SUPPORTS_MIX })
      const rule = new Rule({ selector: ':root' })
      for (const [prop, value] of mixOnly) rule.append(new Declaration({ prop, value }))
      root.append(noMix.append(rule))
    }
    if (!light.size) return appendMixOnly()
    const block = (selector, values) => {
      const rule = new Rule({ selector })
      for (const [prop, value] of values) rule.append(new Declaration({ prop, value }))
      return rule
    }
    const supports = new AtRule({ name: 'supports', params: SUPPORTS })
    supports.append(block(':root', light))
    supports.append(block(":root[data-theme='dark']", dark))
    supports.append(
      new AtRule({ name: 'media', params: '(prefers-color-scheme: dark)' }).append(
        block(":root[data-theme='system'], :root:not([data-theme])", dark),
      ),
    )
    // A pair that mixes: the same three blocks again with the mixes taken out, for the years between
    // the two functions. After the blocks above, so on equal specificity it wins.
    const mixed = [...light.keys()].filter(
      (prop) => light.get(prop).includes('color-mix(') || dark.get(prop).includes('color-mix('),
    )
    if (mixed.length) {
      const plain = (map) => new Map(mixed.map((prop) => [prop, withoutColorMix(map.get(prop))]))
      const noMix = new AtRule({ name: 'supports', params: SUPPORTS_MIX })
      noMix.append(block(':root', plain(light)))
      noMix.append(block(":root[data-theme='dark']", plain(dark)))
      noMix.append(
        new AtRule({ name: 'media', params: '(prefers-color-scheme: dark)' }).append(
          block(":root[data-theme='system'], :root:not([data-theme])", plain(dark)),
        ),
      )
      supports.append(noMix)
    }
    root.append(supports)
    appendMixOnly()
  },
})
module.exports.postcss = true
