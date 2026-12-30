import { readFile } from 'node:fs/promises'

import { describe, expect, it } from 'vitest'

import { findApiProblems, parseVocabulary } from './component-api'

import type { ComponentApi } from './component-api'

const vocabulary = parseVocabulary(`
  export type Size = 'sm' | 'md'
  export type Shape = 'pill' | 'square'
  export type Variant = 'default' | 'danger'
  export type Appearance = 'filled' | 'ghost'
`)

const problems = (api: Partial<ComponentApi>) =>
  findApiProblems({ props: [], events: [], source: '', ...api }, vocabulary)
const keys = (api: Partial<ComponentApi>) => problems(api).map(({ key }) => key)

const BOOLEAN = ['undefined', 'false', 'true']
const STRING = ['undefined', 'string']

describe(parseVocabulary, () => {
  it('takes the unions of strings, named after the prop', () => {
    expect(
      parseVocabulary(`
        export type Size = 'sm' | 'md'
        /** Over several lines */
        export type Shape =
          | 'pill'
          | 'square'
        export type Mixed = 'a' | number
        export type Alias = Size
        export interface Other { a: string }
      `),
    ).toStrictEqual(
      new Map([
        ['size', new Set(['sm', 'md'])],
        ['shape', new Set(['pill', 'square'])],
      ]),
    )
  })

  it('takes the values around comments, and those before another declaration', () => {
    expect(
      parseVocabulary(`
        export type Appearance = 'filled' /* solid */ | 'outline' | 'ghost' // text only
        export interface Other { a: string }
      `),
    ).toStrictEqual(new Map([['appearance', new Set(['filled', 'outline', 'ghost'])]]))
  })

  it('takes a union in parentheses like one without', () => {
    expect(
      parseVocabulary(`
        export type Size = ('sm' | 'md')
        export type Rounded = 'none' | ('sm' | ('full'))
      `),
    ).toStrictEqual(
      new Map([
        ['size', new Set(['sm', 'md'])],
        ['rounded', new Set(['none', 'sm', 'full'])],
      ]),
    )
  })

  it('finds every scale of the library', async () => {
    const source = await readFile('src/types.d.ts', 'utf-8')

    expect([...parseVocabulary(source).keys()]).toStrictEqual([
      'size',
      'shape',
      'shadow',
      'variant',
      'appearance',
    ])
  })
})

describe(findApiProblems, () => {
  describe('values of a shared scale', () => {
    it('accepts a subset, optional and nullable', () => {
      expect(
        problems({ props: [{ name: 'size', types: ['undefined', 'null', '"sm"'] }] }),
      ).toStrictEqual([])
    })

    it('reports a value of its own', () => {
      expect(
        problems({ props: [{ name: 'variant', types: ['"error"', '"danger"'] }] }),
      ).toStrictEqual([
        {
          key: 'variant="error"',
          message: 'Prop "variant" takes "error", which is not in the vocabulary (src/types.d.ts)',
        },
      ])
    })

    it('reports a scale open to any string', () => {
      expect(keys({ props: [{ name: 'size', types: STRING }] })).toStrictEqual(['size=string'])
    })

    it.each([
      ['rounded', 'shape'],
      ['radius', 'shape'],
      ['color', 'variant'],
    ])('reports %s as another name of %s', (name, scale) => {
      expect(problems({ props: [{ name, types: ['"full"'] }] })).toStrictEqual([
        { key: name, message: `Prop "${name}" is "${scale}" in the vocabulary` },
      ])
    })
  })

  describe('booleans', () => {
    it('reports a value of a scale as a boolean, with the scale', () => {
      const [danger, filled] = problems({
        props: [
          { name: 'danger', types: BOOLEAN },
          { name: 'filled', types: BOOLEAN },
        ],
      })

      expect(danger.message).toContain('a value of "variant"')
      expect(filled.message).toContain('a value of "appearance"')
    })

    it('reports a look the vocabulary does not have', () => {
      expect(problems({ props: [{ name: 'soft', types: BOOLEAN }] })).toStrictEqual([
        {
          key: 'soft',
          message: 'Boolean prop "soft" is a look: make it a value of "variant" or "appearance"',
        },
      ])
    })

    it('accepts a state or a behaviour, and a look that is no boolean', () => {
      expect(
        problems({
          props: [
            { name: 'disabled', types: BOOLEAN },
            { name: 'danger', types: ['number'] },
          ],
        }),
      ).toStrictEqual([])
    })
  })

  describe('texts', () => {
    it.each(['text', 'caption', 'helpText'])('reports %s', (name) => {
      expect(keys({ props: [{ name, types: STRING }] })).toStrictEqual([name])
    })

    it('accepts labels, and a name that is no text', () => {
      expect(
        problems({
          props: [
            { name: 'label', types: STRING },
            { name: 'closeLabel', types: STRING },
            { name: 'text', types: ['number'] },
          ],
        }),
      ).toStrictEqual([])
    })
  })

  describe('events', () => {
    const source = '/**\n * @event update:open - Closes\n */'

    it('accepts update:x next to a prop x', () => {
      expect(
        problems({ props: [{ name: 'open', types: BOOLEAN }], events: ['update:open'], source }),
      ).toStrictEqual([])
    })

    it('reports update:x without a prop x', () => {
      expect(problems({ events: ['update:open'], source })).toStrictEqual([
        { key: 'update:open', message: 'Event "update:open" has no prop "open" to update' },
      ])
    })

    it('reports an event without documentation, and documentation without an event', () => {
      expect(
        problems({ events: ['close'], source: '/** @event opened - It is open */' }),
      ).toStrictEqual([
        {
          key: '@event close',
          message:
            'The event "close" is not documented: add "@event close - …" to the component\'s comment',
        },
        {
          key: '@event opened',
          message: '"@event opened" documents an event the component does not emit',
        },
      ])
    })

    it('does not count a tag without a description', () => {
      expect(keys({ events: ['close'], source: '/**\n * @event close -\n */' })).toStrictEqual([
        '@event close',
      ])
    })
  })

  describe('slots', () => {
    const script = (code: string) => `<script lang="ts">\n${code}\n</script>`
    const template = (code: string) => `<template>\n${code}\n</template>`

    it.each([
      ['a render function', script('slots.icon?.()'), 'icon'],
      ['script setup', '<script setup lang="ts">\nslots.icon?.()\n</script>', 'icon'],
      ['optional chaining', script('context.slots?.icon()'), 'icon'],
      ['a quoted name', script("slots['hero-image']?.()"), 'hero-image'],
      ['a quoted name with spaces', script("slots[ 'icon' ]?.()"), 'icon'],
      ['destructuring', script('const { icon } = slots; icon?.()'), 'icon'],
      ['destructuring from the context', script('const { icon } = context.slots'), 'icon'],
      ['destructuring under another name', script('const { icon: render } = slots'), 'icon'],
      ['destructuring a quoted name', script("const { 'hero-image': hero } = slots"), 'hero-image'],
      ['destructuring a name in brackets', script("const { ['icon']: render } = slots"), 'icon'],
      ['a destructured parameter', script('function setup(props, { slots: { icon } }) {}'), 'icon'],
      ['useSlots', script('const { icon } = useSlots()'), 'icon'],
      ['a template', template('<slot name="icon" />'), 'icon'],
      ['a template with single quotes', template("<slot name='icon' />"), 'icon'],
      ['a template with spaces around =', template('<slot name = "icon" />'), 'icon'],
      ['a template expression', template('<i v-if="$slots.icon" />'), 'icon'],
      ['a template without a name', template('<slot />'), 'default'],
    ])('finds an undocumented slot in %s', (_where, source, name) => {
      expect(problems({ source })).toStrictEqual([
        {
          key: `@slot ${name}`,
          message: `The slot "${name}" is not documented: add "@slot ${name} - …" to the component's comment`,
        },
      ])
    })

    it.each([
      ['a render function', script("const name = 'icon'; slots[name]?.()")],
      ['optional chaining', script('slots?.[name]()')],
      ['destructuring', script('const { [name]: render } = slots')],
      ['the rest of a destructuring', script('const { ...rest } = slots')],
      ['a template', template('<slot :name="name" />')],
      ['a template with spaces around =', template('<slot :name = "name" />')],
      ['a template with v-bind', template('<slot v-bind:name="name" />')],
    ])('reports a computed name in %s, not the documented slot', (_where, code) => {
      expect(problems({ source: `/**\n * @slot icon - An icon\n */\n${code}` })).toStrictEqual([
        {
          key: '@slot computed',
          message:
            'A slot has a computed name, so its documentation cannot be checked: write the name out, as in `slots.icon` or `<slot name="icon">`',
        },
      ])
    })

    it('still finds an undocumented slot next to a computed name', () => {
      expect(keys({ source: script('slots[name]?.(); slots.icon?.()') })).toStrictEqual([
        '@slot computed',
        '@slot icon',
      ])
    })

    it('accepts a documented slot', () => {
      const source = script('/**\n * @slot icon - An icon\n */\nslots.icon?.()')

      expect(problems({ source })).toStrictEqual([])
    })

    it('accepts a documented slot that is destructured', () => {
      const source = script('/**\n * @slot icon - An icon\n */\nconst { icon } = slots; icon?.()')

      expect(problems({ source })).toStrictEqual([])
    })

    it.each([
      ['destructuring something else', 'const { icon } = props; const { a: { b } } = props'],
      ['a loop variable', 'for (const { icon } of items) {}'],
      ['a call of another function', 'const { icon } = useIcons(); api.useSlots().icon'],
      ['_renderSlot without a name', '_renderSlot(icon)'],
    ])('takes no slot from %s', (_where, code) => {
      expect(problems({ source: script(code) })).toStrictEqual([])
    })

    it('ignores what a string says about slots', () => {
      const source = script(
        "/**\n * @slot icon - An icon\n */\nconst doc = 'use slots[name] or slots.other'; slots.icon?.()",
      )

      expect(problems({ source })).toStrictEqual([])
    })

    it('reports a documented slot that is only named in comments', () => {
      const source = [
        script('/**\n * @slot icon - An icon\n */\n// slots.icon'),
        template('<!-- <slot name="icon" /> --><i />'),
      ].join('\n')

      expect(problems({ source })).toStrictEqual([
        {
          key: '@slot icon',
          message: '"@slot icon" documents a slot the component does not render',
        },
      ])
    })
  })
})
