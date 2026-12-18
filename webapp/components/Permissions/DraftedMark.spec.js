import { mount } from '@vue/test-utils'
import DraftedMark from './DraftedMark.vue'

const localVue = global.localVue

const Wrapper = (propsData = {}) =>
  mount(DraftedMark, { localVue, propsData, mocks: { $t: (key) => `T:${key}` } })

describe('DraftedMark', () => {
  it('is called "Unsaved changes", for the eye and for a screen reader', () => {
    const mark = Wrapper()

    expect(mark.attributes('role')).toBe('img')
    expect(mark.attributes('aria-label')).toBe('T:actions.unsavedChanges.title')
    expect(mark.attributes('title')).toBe('T:actions.unsavedChanges.title')
  })

  it('is called what the page says instead, if it says something', () => {
    const mark = Wrapper({ title: 'Not saved' })

    expect(mark.attributes('aria-label')).toBe('Not saved')
    expect(mark.attributes('title')).toBe('Not saved')
  })
})
