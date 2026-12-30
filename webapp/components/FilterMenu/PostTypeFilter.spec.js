import { mount } from '@vue/test-utils'
import Vuex from 'vuex'
import PostTypeFilter from './PostTypeFilter'

const localVue = global.localVue

describe('PostTypeFilter.vue', () => {
  const togglePostType = jest.fn()

  const Wrapper = (filteredPostTypes = []) =>
    mount(PostTypeFilter, {
      localVue,
      mocks: { $t: (key) => key },
      store: new Vuex.Store({
        getters: { 'posts/filteredPostTypes': () => filteredPostTypes },
        mutations: { 'posts/TOGGLE_POST_TYPE': togglePostType },
      }),
    })

  const pressed = (wrapper) =>
    ['.all-item', '.article-item', '.event-item'].map((item) =>
      wrapper.find(`${item} button`).attributes('aria-pressed'),
    )

  it('announces "all" as pressed without a filter', () => {
    expect(pressed(Wrapper())).toEqual(['true', 'false', 'false'])
  })

  it('announces the types filtered by as pressed', () => {
    expect(pressed(Wrapper(['Event']))).toEqual(['false', 'false', 'true'])
  })

  it('has each label read once, as the name of its button', () => {
    const item = Wrapper().find('.event-item')

    expect(item.find('button').attributes('aria-label')).toBe('filter-menu.event')
    expect(item.find('.os-labeled-button__label').attributes('aria-hidden')).toBe('true')
  })

  it('toggles the type clicked', async () => {
    await Wrapper().find('.event-item button').trigger('click')

    expect(togglePostType).toHaveBeenCalledWith(expect.anything(), 'Event')
  })
})
