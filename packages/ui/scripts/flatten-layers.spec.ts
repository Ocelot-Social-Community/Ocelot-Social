import { describe, expect, it } from 'vitest'

import { flattenPropertiesLayer } from './flatten-layers'

describe(flattenPropertiesLayer, () => {
  it('leaves the rules of the properties layer in place, without the layer', () => {
    expect(
      flattenPropertiesLayer(
        '@layer properties{@supports (color:red){*,:before{--tw-shadow:0 0 #0000}}}.h-fit{height:fit-content}',
      ),
    ).toBe('@supports (color:red){*,:before{--tw-shadow:0 0 #0000}}.h-fit{height:fit-content}')
  })

  it('removes a statement that only declares the layer', () => {
    expect(flattenPropertiesLayer('@layer properties;.flex{display:flex}')).toBe(
      '.flex{display:flex}',
    )
  })

  it('returns a stylesheet without layers as it is', () => {
    const css = String.raw`.w-1\/2{width:50%}@media (width>=40rem){.sm\:flex{display:flex}}`

    expect(flattenPropertiesLayer(css)).toBe(css)
  })

  it.each(['@layer utilities{.flex{display:flex}}', '@layer theme, properties;'])(
    'throws on any other layer: %s',
    (css) => {
      expect(() => flattenPropertiesLayer(css)).toThrow('Unexpected cascade layer')
    },
  )
})
