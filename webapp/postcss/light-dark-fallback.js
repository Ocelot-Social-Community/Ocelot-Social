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
// more inside the block above. See withoutColorMix.
//
// Any other rule that mixes, a token block or the style of a component, gets its copy without the mix right
// after it, see appendRuleFallbacks.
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
// is a percentage, or a calc() or var() beside the colour: `var(--bar) var(--bar-opacity)`. A percentage or
// a calc() is never the colour. A var() beside a colour written out is the weight; of two var()s, the second.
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
  const isWeight = (text) => /^([\d.]+%$|calc\()/i.test(text)
  const isVar = (text) => /^var\(/i.test(text)
  const leads = isWeight(parts[0]) || (isVar(parts[0]) && !isVar(parts[1]) && !isWeight(parts[1]))
  const at = leads ? 0 : parts.length - 1
  const weight = parts[at]
  parts.splice(at, 1)
  return { colour: parts.join(' '), weight }
}

// A mix with `transparent` is a hint of a colour below this weight, and the colour itself from it on. The
// hints in the styles weigh up to 30%; from 40% on something is to be seen: the lit divider beside the
// videos (40%), the icons that cannot be worked (45%).
const OPAQUE_FROM = 40

// What stands in for a mix of `colour` with `transparent`: nothing for a hint of a colour, the colour for
// one that is there to be seen, such as the bars of a call over the video. What it covers is its weight,
// scaled down as CSS does where both weights add up to more than 100%; with the other weight alone, the
// rest of it. A weight that cannot be read here (a var() or a calc()) counts as covering: a surface that
// should be there is missed more.
function tintFallback(mixed, other) {
  const [own, others] = [mixed, other].map(({ weight }) =>
    weight === undefined ? undefined : parseFloat(weight),
  )
  if (Number.isNaN(own) || Number.isNaN(others)) return mixed.colour
  let percent = 50
  if (own !== undefined) percent = own + others > 100 ? (own * 100) / (own + others) : own
  else if (others !== undefined) percent = 100 - others
  return percent < OPAQUE_FROM ? 'transparent' : mixed.colour
}

// Where the next color-mix() starts, -1 without one. Not in a string: `content: 'color-mix(…)'` is text.
function mixAt(value) {
  for (const match of value.matchAll(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|color-mix\(/g)) {
    if (match[0] === 'color-mix(') return match.index
  }
  return -1
}

// color-mix(in <space>, A, B …) without color-mix: its first colour, A. With `transparent` as the other
// one, see tintFallback. A browser that has neither light-dark() (Chrome 123) nor color-mix() (Chrome 111)
// would otherwise take the declaration that reads the token as invalid and paint nothing. The first colour
// is the one that is mixed from, so it is the brand's own, only not darkened.
function withoutColorMix(value) {
  for (;;) {
    const at = mixAt(value)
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

const isTopLevelRoot = (rule) => rule.selector === ':root' && rule.parent.type === 'root'

// The declarations a copy of the rule has to repeat for a browser before color-mix(), in their order.
//
// A custom property stands for itself: the one that wins in the rule (the last, or the !important one), if
// it mixes. Not a pair of a top-level :root, which has blocks of its own, see below.
//
// Any other property can share its ground with another (`background` and `background-color`, `border-color`
// and `border-top-color`). So from the first one that mixes, all of them are repeated: whatever overrode
// the mix in the rule overrides it in the copy too.
function fallbackDecls(rule) {
  const decls = rule.nodes.filter((node) => node.type === 'decl')
  const winners = new Map()
  for (const decl of decls) {
    if (winners.get(decl.prop)?.important && !decl.important) continue
    winners.set(decl.prop, decl)
  }
  const mixes = (decl) => mixAt(decl.value) !== -1
  const first = decls.findIndex((decl) => !decl.prop.startsWith('--') && mixes(decl))
  return decls.filter((decl, index) => {
    if (!decl.prop.startsWith('--')) return first !== -1 && index >= first
    if (winners.get(decl.prop) !== decl || !mixes(decl)) return false
    return !(isTopLevelRoot(rule) && decl.value.includes('light-dark('))
  })
}

// Every rule that mixes, a token block as much as the styles of a component: right after it, the same
// selector with the mixes taken out, for a browser before color-mix(). Same selector and same place in the
// cascade, so it wins over the rule it copies and over nothing that comes later.
function appendRuleFallbacks(root, { AtRule }) {
  const found = []
  root.walkRules((rule) => {
    if (rule.parent.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return
    const decls = fallbackDecls(rule)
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
    root.walkRules(':root', (rule) => {
      if (rule.parent.type !== 'root') return
      rule.walkDecls(/^--/, (decl) => {
        // A later declaration that is no pair takes the token out of the blocks, which come after it.
        if (!decl.value.includes('light-dark(')) {
          light.delete(decl.prop)
          dark.delete(decl.prop)
          return
        }
        light.set(decl.prop, lightOf(decl.value))
        dark.set(decl.prop, darkOf(decl.value))
      })
    })
    if (!light.size) return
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
  },
})
module.exports.postcss = true
