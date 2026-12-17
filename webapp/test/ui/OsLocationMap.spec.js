import { mount } from '@vue/test-utils'
import { OsLocationMap } from '@ocelot-social/ui/ocelot'

const localVue = global.localVue

// The Vue 2 half of packages/ui's OsLocationMap search tests: Vue 2's h() drops HTML attributes
// given at the top level of an element's data, and takes an input's live value only as a DOM
// property. Without care the search has no names, no placeholder, and buttons that submit a form.
describe('OsLocationMap in Vue 2, with its search', () => {
  const mapboxGl = {
    // Just enough of a map for the search, which sits beside it.
    Map: function () {
      return {
        on: jest.fn(),
        addControl: jest.fn(),
        removeControl: jest.fn(),
        remove: jest.fn(),
        getContainer: () => document.createElement('div'),
        getCanvas: () => document.createElement('canvas'),
      }
    },
    Marker: function () {},
    NavigationControl: jest.fn(),
    FullscreenControl: jest.fn(),
    GeolocateControl: jest.fn(),
    ScaleControl: jest.fn(),
  }
  const props = {
    mapboxGl,
    accessToken: 'test-token',
    showSearch: true,
    searchPlaceholder: 'Find a place',
    searchAriaLabel: 'Search a place',
    searchClearLabel: 'Clear the search',
    searchResults: [{ id: '1', label: 'Berlin, Germany', lat: 52.5, lng: 13.4 }],
  }
  const Map = (propsData = {}) =>
    mount(OsLocationMap, { localVue, propsData: { ...props, ...propsData } })

  const typeInto = async (wrapper, text) => {
    const input = wrapper.find('.os-location-map__search-input')
    input.element.value = text
    await input.trigger('input')
    return input
  }

  it('names its input and gives it a placeholder', () => {
    expect(Map().find('.os-location-map__search-input').attributes()).toMatchObject({
      type: 'text',
      placeholder: 'Find a place',
      'aria-label': 'Search a place',
    })
  })

  it('names its clear button, which submits no form', async () => {
    const wrapper = Map()
    await typeInto(wrapper, 'Berlin')

    expect(wrapper.find('.os-location-map__search-clear').attributes()).toMatchObject({
      type: 'button',
      'aria-label': 'Clear the search',
    })
  })

  it('lets no result submit a form', async () => {
    const wrapper = Map()
    await typeInto(wrapper, 'Berlin')

    expect(wrapper.find('.os-location-map__search-result').attributes('type')).toBe('button')
  })

  it('names its toggle while folded, which submits no form', () => {
    expect(
      Map({ searchCollapsible: true }).find('.os-location-map__search-toggle').attributes(),
    ).toMatchObject({ type: 'button', 'aria-label': 'Search a place' })
  })

  it('empties the input when cleared', async () => {
    const wrapper = Map()
    const input = await typeInto(wrapper, 'Berlin')

    await wrapper.find('.os-location-map__search-clear').trigger('click')

    expect(input.element.value).toBe('')
  })
})
