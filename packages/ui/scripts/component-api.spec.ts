import { readFile } from 'node:fs/promises'

import { describe, expect, it } from 'vitest'

import { findApiProblems, parseVocabulary } from './component-api'

import type { ComponentApi } from './component-api'

const vocabulary = parseVocabulary(`
  export type Size = 'sm' | 'md'
  export type Rounded = 'none' | 'full'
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
        export type Rounded =
          | 'none'
          | 'full'
        export type Mixed = 'a' | number
        export type Alias = Size
        export interface Other { a: string }
      `),
    ).toStrictEqual(
      new Map([
        ['size', new Set(['sm', 'md'])],
        ['rounded', new Set(['none', 'full'])],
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

  it('finds every scale of the library', async () => {
    const source = await readFile('src/types.d.ts', 'utf-8')

    expect([...parseVocabulary(source).keys()]).toStrictEqual([
      'size',
      'rounded',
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
      ['shape', 'rounded'],
      ['color', 'variant'],
    ])('reports %s as another name of %s', (name, scale) => {
      expect(problems({ props: [{ name, types: ['"pill"'] }] })).toStrictEqual([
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
    it.each([
      ['a render function', 'slots.icon?.()', 'icon'],
      ['optional chaining', 'context.slots?.icon()', 'icon'],
      ['a quoted name', "slots['hero-image']?.()", 'hero-image'],
      ['a template', '<slot name="icon" />', 'icon'],
      ['a template without a name', '<slot />', 'default'],
    ])('finds an undocumented slot in %s', (_where, source, name) => {
      expect(problems({ source })).toStrictEqual([
        {
          key: `@slot ${name}`,
          message: `The slot "${name}" is not documented: add "@slot ${name} - …" to the component's comment`,
        },
      ])
    })

    it.each([
      ['a render function', "const name = 'icon'; slots[name]?.()"],
      ['optional chaining', 'slots?.[name]()'],
      ['a template', '<slot :name="name" />'],
      ['a template with v-bind', '<slot v-bind:name="name" />'],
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
      expect(keys({ source: 'slots[name]?.(); slots.icon?.()' })).toStrictEqual([
        '@slot computed',
        '@slot icon',
      ])
    })

    it('accepts a documented slot', () => {
      expect(
        problems({ source: '/**\n * @slot icon - An icon\n */\nslots.icon?.()' }),
      ).toStrictEqual([])
    })

    it('reports a documented slot that is only named in comments', () => {
      const source = '/**\n * @slot icon - An icon\n */\n// slots.icon\n<!-- <slot name="icon"> -->'

      expect(problems({ source })).toStrictEqual([
        {
          key: '@slot icon',
          message: '"@slot icon" documents a slot the component does not render',
        },
      ])
    })
  })
})
