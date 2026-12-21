import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { brandingDefaults } from '../dist/defaults.js'
import { resolveLogos } from '../dist/logos.js'
import { defineBranding } from '../dist/merge.js'

describe('resolveLogos', () => {
  it('gives both themes the plain logos when no theme has one of its own', () => {
    const { logos } = defineBranding({})
    assert.deepEqual(resolveLogos(logos, 'light'), resolveLogos(logos, 'dark'))
    assert.equal(resolveLogos(logos, 'dark').headerPath, brandingDefaults.logos.headerPath)
  })

  it('takes a theme logo place by place, else the plain logo', () => {
    const { logos } = defineBranding({
      logos: {
        headerPath: 'a.svg',
        signupPath: 's.svg',
        dark: { headerPath: 'a-dark.svg' },
      },
    })
    const dark = resolveLogos(logos, 'dark')
    assert.equal(dark.headerPath, 'a-dark.svg')
    assert.equal(dark.signupPath, 's.svg')
    assert.equal(resolveLogos(logos, 'light').headerPath, 'a.svg')
  })

  it('keeps the logos of the two themes apart', () => {
    const { logos } = defineBranding({
      logos: { light: { welcomePath: 'w-light.svg' }, dark: { welcomePath: 'w-dark.svg' } },
    })
    assert.equal(resolveLogos(logos, 'light').welcomePath, 'w-light.svg')
    assert.equal(resolveLogos(logos, 'dark').welcomePath, 'w-dark.svg')
  })

  describe('the tablet header logo', () => {
    it('follows the header logo of its theme when neither has a tablet logo', () => {
      const { logos } = defineBranding({
        logos: { headerPath: 'a.svg', dark: { headerPath: 'a-dark.svg' } },
      })
      assert.equal(resolveLogos(logos, 'light').headerTabletPath, 'a.svg')
      assert.equal(resolveLogos(logos, 'dark').headerTabletPath, 'a-dark.svg')
    })

    it('keeps the plain tablet logo in a theme that has none of its own', () => {
      const { logos } = defineBranding({
        logos: {
          headerPath: 'a.svg',
          headerTabletPath: 't.svg',
          dark: { headerPath: 'a-dark.svg' },
        },
      })
      assert.equal(resolveLogos(logos, 'dark').headerTabletPath, 't.svg')
    })

    it('takes the tablet logo of the theme first', () => {
      const { logos } = defineBranding({
        logos: { headerTabletPath: 't.svg', dark: { headerTabletPath: 't-dark.svg' } },
      })
      assert.equal(resolveLogos(logos, 'dark').headerTabletPath, 't-dark.svg')
      assert.equal(resolveLogos(logos, 'light').headerTabletPath, 't.svg')
    })
  })

  it('does not share the theme blocks between brands', () => {
    const one = defineBranding({ logos: { dark: { headerPath: 'x.svg' } } })
    const other = defineBranding({})
    assert.equal(other.logos.dark.headerPath, null)
    assert.equal(brandingDefaults.logos.dark.headerPath, null)
    assert.notEqual(one.logos.dark, other.logos.dark)
  })
})
