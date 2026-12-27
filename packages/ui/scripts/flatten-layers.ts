import postcss from 'postcss'

/**
 * Takes Tailwind's `@layer properties` out of the built stylesheet and leaves its rules in place.
 *
 * It is the only cascade layer in there: start values of Tailwind's variables for browsers without
 * `@property`. An app that builds the stylesheet with postcss-preset-env gets every class of the
 * library raised to the specificity of an id because of it (`.h-fit:not(#\#)`), which no override of
 * the app wins against. The rules select `*`, so without the layer every class still overrides them.
 *
 * Any other layer has rules whose precedence it decides, so it is an error here, not flattened.
 */
export function flattenPropertiesLayer(css: string): string {
  const root = postcss.parse(css)
  root.walkAtRules('layer', (layer) => {
    if (layer.params !== 'properties') {
      throw new Error(`Unexpected cascade layer in the built stylesheet: @layer ${layer.params}`)
    }
    // `@layer properties;` only declares the order
    if (layer.nodes) {
      layer.replaceWith(layer.nodes)
    } else {
      layer.remove()
    }
  })
  return root.toString()
}
