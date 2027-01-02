import mapboxgl from 'mapbox-gl'
import { defineBranding, setBranding } from '@ocelot-social/branding'
import { mount } from '@vue/test-utils'
import flushPromises from 'flush-promises'
import VueMeta from 'vue-meta'
import Vuex from 'vuex'
import { print } from 'graphql'
import Map from './map'
import MapboxGeocoder from '@mapbox/mapbox-gl-geocoder'

jest.mock('@mapbox/mapbox-gl-geocoder', () => {
  return jest.fn().mockImplementation(() => {
    const mockParent = global.document.createElement('div')
    const container = global.document.createElement('div')
    mockParent.appendChild(container)
    return { container, clear: jest.fn(), setPlaceholder: jest.fn() }
  })
})

jest.mock('~/components/UserAvatar/UserAvatarPopover', () => ({
  name: 'UserAvatarPopover',
  props: ['userId', 'userLink'],
  render: (h) => h('div', { class: 'user-avatar-popover-stub' }),
}))

jest.mock('~/components/GroupAvatar/GroupAvatarPopover', () => ({
  name: 'GroupAvatarPopover',
  props: ['groupId', 'groupLink'],
  render: (h) => h('div', { class: 'group-avatar-popover-stub' }),
}))

jest.mock('~/components/Map/MapEventPopover', () => ({
  name: 'MapEventPopover',
  props: ['postId'],
  render: (h) => h('div', { class: 'map-event-popover-stub' }),
}))

jest.mock('mapbox-gl', () => {
  const popupInstance = {
    isOpen: jest.fn(() => false),
    remove: jest.fn(),
    on: jest.fn(),
    setLngLat: jest.fn(() => popupInstance),
    setHTML: jest.fn(() => popupInstance),
    setDOMContent: jest.fn(() => popupInstance),
    addTo: jest.fn(() => popupInstance),
  }
  return {
    accessToken: null,
    FullscreenControl: jest.fn(),
    GeolocateControl: jest.fn(),
    Map: jest.fn(() => ({
      addControl: jest.fn(),
      on: jest.fn(),
      remove: jest.fn(),
    })),
    NavigationControl: jest.fn(),
    Popup: jest.fn(() => popupInstance),
    supported: jest.fn(() => true),
    __popupInstance: popupInstance,
  }
})

const localVue = global.localVue
localVue.use(VueMeta, { keyName: 'head' })

const onEventMocks = {}

const mapOnMock = jest.fn((key, ...args) => {
  onEventMocks[key] = args[args.length - 1]
})
const mapAddControlMock = jest.fn()
const mapAddSourceMock = jest.fn()
const mapAddLayerMock = jest.fn()
const mapSetFilterMock = jest.fn()
const mapSetDataMock = jest.fn()
const mapGetSourceMock = jest.fn(() => ({ setData: mapSetDataMock }))
const mapAddImageMock = jest.fn()
const mapHasImageMock = jest.fn(() => false)
const mapSetStyleMock = jest.fn()
const mapSetLayoutPropertyMock = jest.fn()
const mapFlyToMock = jest.fn()
const containerClickHandlers = []
// The corner stacks of the map's tools, where mapbox-gl puts every control (see the tooltips test).
// Fresh for each test: a page a test leaves undestroyed would otherwise keep watching it.
let mapControlContainer
const mapGetContainerMock = jest.fn(() => ({
  addEventListener: jest.fn((event, handler) => {
    if (event === 'click') containerClickHandlers.push(handler)
  }),
  querySelector: jest.fn((selector) =>
    selector === '.mapboxgl-control-container' ? mapControlContainer : null,
  ),
  querySelectorAll: jest.fn((selector) => mapControlContainer.querySelectorAll(selector)),
}))
const mapQueryRenderedFeaturesMock = jest.fn(() => [])

const mapLoadImageMock = jest.fn((url, callback) => {
  callback(null, 'image-data')
})

const mapGetStyleMock = jest.fn(() => ({
  layers: [
    { id: 'some-label', layout: {} },
    { id: 'water-fill', layout: {} },
  ],
}))

const mapMock = {
  on: mapOnMock,
  addControl: mapAddControlMock,
  addSource: mapAddSourceMock,
  addLayer: mapAddLayerMock,
  setFilter: mapSetFilterMock,
  getSource: mapGetSourceMock,
  addImage: mapAddImageMock,
  hasImage: mapHasImageMock,
  loadImage: mapLoadImageMock,
  setStyle: mapSetStyleMock,
  setLayoutProperty: mapSetLayoutPropertyMock,
  flyTo: mapFlyToMock,
  getContainer: mapGetContainerMock,
  queryRenderedFeatures: mapQueryRenderedFeaturesMock,
  getLayer: jest.fn(() => true),
  getStyle: mapGetStyleMock,
  getCanvas: jest.fn().mockReturnValue({
    style: { cursor: '' },
  }),
}

const stubs = {
  'client-only': {
    template: '<div><slot /></div>',
  },
  'mgl-map': {
    name: 'MglMapStub',
    template: '<div class="mgl-map-stub"><slot /></div>',
  },
  MglFullscreenControl: true,
  MglNavigationControl: true,
  MglGeolocateControl: true,
  MglScaleControl: true,
  'os-empty-state': true,
}

const currentUser = {
  id: 'u1',
  slug: 'peter',
  name: 'Peter Lustig',
  about: 'Some about text',
}

const userLocation = {
  id: 'loc1',
  name: 'Berlin',
  lng: 13.38333,
  lat: 52.51667,
}

const otherUsers = [
  {
    id: 'u2',
    slug: 'bob',
    name: 'Bob',
    about: 'Builder',
    location: { id: 'loc2', name: 'Hamburg', lng: 10.0, lat: 53.55 },
  },
  {
    id: 'u3',
    slug: 'jenny',
    name: 'Jenny',
    about: null,
    location: { id: 'loc3', name: 'Paris', lng: 2.35183, lat: 48.85658 },
  },
]

const groups = [
  {
    id: 'g1',
    slug: 'journalism',
    name: 'Investigative Journalism',
    about: 'Investigating things',
    location: { id: 'loc2', name: 'Hamburg', lng: 10.0, lat: 53.55 },
  },
]

const posts = [
  {
    id: 'e1',
    slug: 'kindergeburtstag',
    title: 'Kindergeburtstag',
    content: '<p>Fun event</p>',
    postType: 'Event',
    eventLocation: { id: 'loc4', name: 'Stuttgart', lng: 9.17702, lat: 48.78232 },
  },
]

describe('map', () => {
  beforeEach(() => {
    mapControlContainer = document.createElement('div')
  })

  let wrapper
  let mocks
  let store

  beforeEach(() => {
    jest.clearAllMocks()
    MapboxGeocoder.mockClear()
    containerClickHandlers.length = 0

    // Reset popup mock
    mapboxgl.__popupInstance.isOpen.mockReturnValue(false)

    mocks = {
      $t: (t) => t,
      $i18n: { locale: () => 'en' },
      $policy: { get: (key) => key === 'groupsEnabled' },
      $route: { path: '/map', query: {} },
      $router: { replace: jest.fn(), push: jest.fn() },
      $env: {
        MAPBOX_TOKEN: 'MY_MAPBOX_TOKEN',
      },
      $toast: {
        error: jest.fn(),
      },
      $apollo: {
        query: jest.fn().mockResolvedValue({
          data: { User: [{ location: null }] },
        }),
      },
      $filters: {
        removeHtml: jest.fn((html) => html.replace(/<[^>]*>/g, '')),
      },
    }

    store = new Vuex.Store({
      getters: { 'auth/user': () => currentUser },
    })
  })

  const createWrapper = () => {
    return mount(Map, {
      mocks,
      localVue,
      stubs,
      store,
    })
  }

  describe('without MAPBOX_TOKEN', () => {
    beforeEach(() => {
      mocks.$env.MAPBOX_TOKEN = ''
      wrapper = createWrapper()
    })

    it('shows empty alert', () => {
      expect(wrapper.find('os-empty-state-stub').exists()).toBe(true)
    })

    it('does not render map', () => {
      expect(wrapper.find('.mgl-map-stub').exists()).toBe(false)
    })
  })

  // A browser without WebGL: mapbox-gl's "Failed to initialize WebGL" ended the rendering of
  // the page (an unhandled rejection from the map's mount).
  describe('in a browser that cannot draw the map', () => {
    beforeEach(() => {
      mapboxgl.supported.mockReturnValueOnce(false)
      wrapper = createWrapper()
    })

    it('says so instead of the map', () => {
      expect(wrapper.find('os-empty-state-stub').attributes('message')).toBe('map.unavailable')
      expect(wrapper.find('.mgl-map-stub').exists()).toBe(false)
    })
  })

  // `supported()` asks a test canvas of its own; the map's canvas can still fail. v-mapbox builds
  // the map in a promise without a catch, so the page has to hear of it from the Map itself.
  describe('in a browser whose map canvas fails after all', () => {
    // What the page hands v-mapbox as mapbox-gl.
    const handedMapboxgl = () =>
      wrapper.findComponent({ name: 'MglMapStub' }).vm.$attrs['mapbox-gl']

    const buildingFailsWith = (error) => {
      mapboxgl.Map.mockImplementationOnce(() => {
        throw error
      })
      wrapper = createWrapper()
      const handed = handedMapboxgl()
      return () => new handed.Map({})
    }

    it('says so instead of the map, and throws nothing on', async () => {
      const build = buildingFailsWith(new Error('Failed to initialize WebGL.'))

      expect(build).not.toThrow()
      await wrapper.vm.$nextTick()
      expect(wrapper.find('os-empty-state-stub').attributes('message')).toBe('map.unavailable')
      expect(wrapper.find('.mgl-map-stub').exists()).toBe(false)
    })

    it.each([
      ['an error not about WebGL', new Error('Container not found.')],
      ['something that only looks like a WebGL error', { message: 'Failed to initialize WebGL.' }],
    ])('still throws %s', (_case, thrown) => {
      const build = buildingFailsWith(thrown)

      expect(build).toThrow()
      expect(wrapper.find('.mgl-map-stub').exists()).toBe(true)
    })

    it('builds the map as mapbox-gl does while the canvas works', () => {
      wrapper = createWrapper()

      const map = new (handedMapboxgl().Map)({ container: 'map' })

      expect(mapboxgl.Map).toHaveBeenCalledWith({ container: 'map' })
      expect(map.addControl).toBeDefined()
    })

    it('hands every other part of mapbox-gl through', () => {
      wrapper = createWrapper()

      expect(handedMapboxgl().NavigationControl).toBe(mapboxgl.NavigationControl)
    })
  })

  describe('with MAPBOX_TOKEN', () => {
    beforeEach(() => {
      wrapper = createWrapper()
    })

    it('draws the map in a browser that can, and no word against it', () => {
      expect(wrapper.find('.mgl-map-stub').exists()).toBe(true)
      expect(wrapper.find('os-empty-state-stub').exists()).toBe(false)
    })

    it('renders map page', () => {
      expect(wrapper.find('.map-page').exists()).toBe(true)
    })

    it('has correct <head> content', () => {
      expect(wrapper.vm.$metaInfo.title).toBe('map.pageTitle')
    })

    it('renders legend with all marker types', () => {
      const items = wrapper.findAll('[data-test="marker-type-item"]')
      expect(items.length).toBe(4)
    })

    it('leaves groups out of the legend while groups are switched off', () => {
      mocks.$policy = { get: () => false }
      const items = createWrapper().findAll('[data-test="marker-type-item"]')
      expect(items.length).toBe(3)
      expect(items.wrappers.map((item) => item.text())).not.toContain('map.legend.group')
    })

    it('renders a "show past events" toggle button in the legend', () => {
      expect(wrapper.find('.map-legend-past-events-toggle').exists()).toBe(true)
    })

    it('legend is closed by default on mobile', () => {
      expect(wrapper.vm.legendOpen).toBe(false)
    })

    describe('legend toggle', () => {
      it('toggles legendOpen on click', async () => {
        const toggle = wrapper.find('.map-legend-toggle')
        await toggle.trigger('click')
        expect(wrapper.vm.legendOpen).toBe(true)
        await toggle.trigger('click')
        expect(wrapper.vm.legendOpen).toBe(false)
      })

      it('shows arrow up when closed', () => {
        expect(wrapper.find('.map-legend-arrow').text()).toBe('▲')
      })

      it('shows arrow down when open', async () => {
        await wrapper.find('.map-legend-toggle').trigger('click')
        expect(wrapper.find('.map-legend-arrow').text()).toBe('▼')
      })
    })

    describe('computed properties', () => {
      it('mapCenter returns default center without user location', () => {
        expect(wrapper.vm.mapCenter).toEqual([10.452764, 51.165707])
      })

      it('mapZoom returns 4 without user location', () => {
        expect(wrapper.vm.mapZoom).toBe(4)
      })

      it('mapCenter returns user coordinates when available', async () => {
        await wrapper.setData({ currentUserCoordinates: [13.38, 52.52] })
        expect(wrapper.vm.mapCenter).toEqual([13.38, 52.52])
      })

      it('mapZoom returns 10 when user has location', async () => {
        await wrapper.setData({ currentUserCoordinates: [13.38, 52.52] })
        expect(wrapper.vm.mapZoom).toBe(10)
      })

      it('availableStyles has 5 styles with titles', () => {
        const styles = wrapper.vm.availableStyles
        expect(Object.keys(styles)).toEqual([
          'outdoors',
          'navigation-night',
          'streets',
          'satellite',
          'dark',
        ])
        expect(styles.outdoors.title).toBe('map.styles.outdoors')
      })

      it('mapOptions uses outdoors style by default', () => {
        expect(wrapper.vm.mapOptions.style).toContain('outdoors')
      })

      it('mapOptions uses activeStyle when set', async () => {
        await wrapper.setData({ activeStyle: 'mapbox://custom' })
        expect(wrapper.vm.mapOptions.style).toBe('mapbox://custom')
      })

      it('isPreparedForMarkers is false initially', () => {
        expect(wrapper.vm.isPreparedForMarkers).toBe(false)
      })
    })

    describe('lat/lng query params (deep link, e.g. from an event map)', () => {
      it('centers on the query coordinates, taking priority over the user location', async () => {
        mocks.$route = { query: { lat: '52.52', lng: '13.38' } }
        wrapper = createWrapper()
        await wrapper.setData({ currentUserCoordinates: [9.63, 48.87] })

        expect(wrapper.vm.mapCenter).toEqual([13.38, 52.52])
        expect(wrapper.vm.mapZoom).toBe(15)
      })

      it('falls back to the user location / default center when absent or invalid', () => {
        mocks.$route = { query: { lat: 'not-a-number', lng: '13.38' } }
        wrapper = createWrapper()

        expect(wrapper.vm.mapCenter).toEqual([10.452764, 51.165707])
        expect(wrapper.vm.mapZoom).toBe(4)
      })
    })

    describe('updateMapPosition', () => {
      it('sets top from navbar height', () => {
        const navbar = document.createElement('div')
        navbar.id = 'navbar'
        Object.defineProperty(navbar, 'offsetHeight', { value: 60 })
        document.body.appendChild(navbar)
        wrapper.vm.updateMapPosition()
        expect(wrapper.vm.$el.style.top).toBe('60px')
        document.body.removeChild(navbar)
      })

      it('sets bottom to 0 when footer is hidden', () => {
        wrapper.vm.updateMapPosition()
        expect(wrapper.vm.$el.style.bottom).toBe('0px')
      })

      it('sets bottom from footer height when visible', () => {
        const footer = document.createElement('div')
        footer.id = 'footer'
        Object.defineProperty(footer, 'offsetHeight', { value: 40 })
        document.body.appendChild(footer)
        wrapper.vm.updateMapPosition()
        expect(wrapper.vm.$el.style.bottom).toBe('40px')
        document.body.removeChild(footer)
      })
    })

    describe('onMapLoad', () => {
      beforeEach(async () => {
        wrapper.vm.onMapLoad({ map: mapMock })
      })

      it('registers style.load event', () => {
        expect(mapOnMock).toHaveBeenCalledWith('style.load', expect.any(Function))
      })

      describe('the style changed while the map was loading', () => {
        beforeEach(() => {
          mapSetStyleMock.mockClear()
        })

        it('keeps the style when nothing changed', () => {
          wrapper.vm.onMapLoad({ map: mapMock })
          expect(mapSetStyleMock).not.toHaveBeenCalled()
        })

        it('brings the map to the style wanted by then', async () => {
          await wrapper.setData({ activeStyle: 'mapbox://styles/mapbox/dark-v10' })
          mapSetStyleMock.mockClear()
          wrapper.vm.onMapLoad({ map: mapMock })
          expect(mapSetStyleMock).toHaveBeenCalledWith('mapbox://styles/mapbox/dark-v10')
        })
      })

      it('registers mouseenter event on markers layer', () => {
        expect(mapOnMock).toHaveBeenCalledWith('mouseenter', 'markers', expect.any(Function))
      })

      it('registers mouseleave event on markers layer', () => {
        expect(mapOnMock).toHaveBeenCalledWith('mouseleave', 'markers', expect.any(Function))
      })

      it('registers click event on markers layer', () => {
        expect(mapOnMock).toHaveBeenCalledWith('click', 'markers', expect.any(Function))
      })

      describe('tooltips of the tools', () => {
        const tooltipOf = (element) =>
          document.getElementById(element.getAttribute('aria-describedby'))

        it("turns the tools' titles into tooltips to the left, and removes them with the page", async () => {
          const zoomIn = document.createElement('button')
          zoomIn.title = 'Zoom in'
          mapControlContainer.append(zoomIn)
          await Promise.resolve()

          expect(zoomIn.hasAttribute('title')).toBe(false)
          const tooltip = tooltipOf(zoomIn)
          expect(tooltip.textContent).toBe('Zoom in')

          wrapper.destroy()

          expect(tooltip.isConnected).toBe(false)
        })

        it('removes them when the Mapbox notice replaces the map', async () => {
          const zoomIn = document.createElement('button')
          zoomIn.title = 'Zoom in'
          mapControlContainer.append(zoomIn)
          await Promise.resolve()
          const tooltip = tooltipOf(zoomIn)

          await wrapper.setData({ mapboxBlocked: true })

          expect(tooltip.isConnected).toBe(false)
          expect(wrapper.vm.controlTooltips).toBeNull()
        })

        describe('in another language', () => {
          const switcherOf = () =>
            mapAddControlMock.mock.calls
              .map(([control]) => control && control.onAdd && control.onAdd())
              .find((container) => container && container.className.includes('map-style-switcher'))

          it("relabels mapbox-gl's own tools", async () => {
            const zoomIn = document.createElement('button')
            zoomIn.className = 'mapboxgl-ctrl-zoom-in'
            mapControlContainer.append(zoomIn)

            wrapper.vm.relabelMapTools({ 'NavigationControl.ZoomIn': 'Vergrößern' })
            await Promise.resolve()

            expect(zoomIn.getAttribute('aria-label')).toBe('Vergrößern')
            expect(tooltipOf(zoomIn).textContent).toBe('Vergrößern')
          })

          it('relabels the pin tool and the style switcher with its menu', () => {
            switcherOf()
            const { eventPinToolToggle, styleSwitcherToggle, styleSwitcherPopover } = wrapper.vm
            const entries = [...styleSwitcherPopover.querySelectorAll('.map-style-popover-btn')]
            // Labelled in the language before.
            ;[eventPinToolToggle, styleSwitcherToggle, styleSwitcherPopover].forEach((element) =>
              element.setAttribute('aria-label', 'before'),
            )
            entries.forEach((entry) => {
              entry.textContent = 'before'
            })

            wrapper.vm.relabelMapTools({})

            expect(eventPinToolToggle.getAttribute('aria-label')).toBe(
              'map.createEvent.pickLocation',
            )
            expect(styleSwitcherToggle.getAttribute('aria-label')).toBe('map.styles.title')
            expect(styleSwitcherPopover.getAttribute('aria-label')).toBe('map.styles.title')
            expect(wrapper.vm.geocoder.setPlaceholder).toHaveBeenCalledWith('map.controls.search')
            expect(entries.map((entry) => entry.textContent)).toContain('map.styles.outdoors')
          })

          it('follows a language change', () => {
            const relabel = jest.spyOn(wrapper.vm, 'relabelMapTools').mockImplementation(() => {})

            wrapper.vm.$options.watch.mapboxLocale.call(wrapper.vm, {
              'NavigationControl.ZoomIn': 'Vergrößern',
            })

            expect(relabel).toHaveBeenCalledWith({ 'NavigationControl.ZoomIn': 'Vergrößern' })
          })

          it('does nothing before the map is there', () => {
            wrapper.vm.map = null

            expect(() => wrapper.vm.relabelMapTools({})).not.toThrow()
          })

          it('relabels once the map has loaded, for a change while it loaded', () => {
            const relabel = jest.spyOn(wrapper.vm, 'relabelMapTools')

            wrapper.vm.onMapLoad({ map: mapMock })

            expect(relabel).toHaveBeenCalledWith(wrapper.vm.mapboxLocale)
          })
        })

        it("gives the style menu's entries no tooltip: their label is on them", () => {
          const switcher = mapAddControlMock.mock.calls
            .map(([control]) => control && control.onAdd && control.onAdd())
            .find((container) => container && container.className.includes('map-style-switcher'))
          const entries = switcher.querySelectorAll('.map-style-popover-btn')

          expect(entries.length).toBeGreaterThan(0)
          entries.forEach((entry) => expect(entry.hasAttribute('title')).toBe(false))
        })
      })

      it('adds geocoder control', () => {
        expect(MapboxGeocoder).toHaveBeenCalledWith(
          expect.objectContaining({
            accessToken: 'MY_MAPBOX_TOKEN',
            marker: false,
            placeholder: 'map.controls.search',
          }),
        )
        expect(mapAddControlMock).toHaveBeenCalled()
      })

      it('adds style switcher control', () => {
        const styleSwitcherCall = mapAddControlMock.mock.calls.find(
          (call) =>
            call[1] === 'top-right' &&
            call[0].onAdd &&
            call[0].onAdd().className.includes('map-style-switcher'),
        )
        expect(styleSwitcherCall).toBeTruthy()
      })

      it('registers every top-right control in the documented order: geocoder → pin tool → zoom → fullscreen → geolocate → style switcher', () => {
        const topRightControls = mapAddControlMock.mock.calls
          .filter((call) => call[1] === 'top-right')
          .map((call) => call[0])

        const indexOf = (predicate) => topRightControls.findIndex(predicate)
        const geocoderIndex = indexOf((control) => control === wrapper.vm.geocoder)
        const pinToolIndex = indexOf(
          (control) => control.onAdd && control.onAdd().className.includes('map-event-pin-tool'),
        )
        const navigationIndex = indexOf(
          (control) => control === mapboxgl.NavigationControl.mock.instances[0],
        )
        const fullscreenIndex = indexOf(
          (control) => control === mapboxgl.FullscreenControl.mock.instances[0],
        )
        const geolocateIndex = indexOf(
          (control) => control === mapboxgl.GeolocateControl.mock.instances[0],
        )
        const styleSwitcherIndex = indexOf(
          (control) => control.onAdd && control.onAdd().className.includes('map-style-switcher'),
        )

        // Each found (not -1), then strictly ascending — the actual visual
        // top-to-bottom order in the corner (mapbox-gl stacks same-corner
        // controls in add order).
        expect(geocoderIndex).toBeGreaterThanOrEqual(0)
        expect(pinToolIndex).toBeGreaterThan(geocoderIndex)
        expect(navigationIndex).toBeGreaterThan(pinToolIndex)
        expect(fullscreenIndex).toBeGreaterThan(navigationIndex)
        expect(geolocateIndex).toBeGreaterThan(fullscreenIndex)
        expect(styleSwitcherIndex).toBeGreaterThan(geolocateIndex)
      })

      describe('event pin tool control', () => {
        let container, toggle

        beforeEach(() => {
          const pinToolCall = mapAddControlMock.mock.calls.find(
            (call) =>
              call[1] === 'top-right' &&
              call[0].onAdd &&
              call[0].onAdd().className.includes('map-event-pin-tool'),
          )
          container = pinToolCall[0].onAdd()
          toggle = container.querySelector('.map-event-pin-tool-toggle')
        })

        it('adds the tool, starting disarmed', () => {
          expect(toggle).toBeTruthy()
          expect(toggle.getAttribute('aria-pressed')).toBe('false')
          expect(toggle.classList.contains('map-event-pin-tool-toggle--active')).toBe(false)
        })

        it('arms on click and disarms again on a second click', () => {
          toggle.click()
          expect(toggle.getAttribute('aria-pressed')).toBe('true')
          expect(toggle.classList.contains('map-event-pin-tool-toggle--active')).toBe(true)

          toggle.click()
          expect(toggle.getAttribute('aria-pressed')).toBe('false')
          expect(toggle.classList.contains('map-event-pin-tool-toggle--active')).toBe(false)
        })
      })

      describe('map click while the event pin tool is armed', () => {
        // The generic (layer-less) 'click' registration — distinct from the
        // existing 3-arg map.on('click', 'markers', handler) used for the
        // popup, which shares the same event name.
        const getGenericClickHandler = () =>
          mapOnMock.mock.calls.find((call) => call[0] === 'click' && call.length === 2)[1]

        const armPinTool = () => {
          const pinToolCall = mapAddControlMock.mock.calls.find(
            (call) =>
              call[1] === 'top-right' &&
              call[0].onAdd &&
              call[0].onAdd().className.includes('map-event-pin-tool'),
          )
          const container = pinToolCall[0].onAdd()
          container.querySelector('.map-event-pin-tool-toggle').click()
        }

        it('does nothing while disarmed', () => {
          getGenericClickHandler()({ lngLat: { lat: 52.5, lng: 13.4 } })
          expect(mocks.$router.push).not.toHaveBeenCalled()
        })

        it('navigates to event creation with the resolved location, and disarms itself', async () => {
          mocks.$apollo.query.mockResolvedValueOnce({
            data: {
              queryLocations: [
                { id: 'poi.1', place_name: 'Alexanderplatz, Berlin', lat: 52.52, lng: 13.41 },
              ],
            },
          })
          armPinTool()

          await getGenericClickHandler()({ lngLat: { lat: 52.5, lng: 13.4 } })

          expect(mocks.$router.push).toHaveBeenCalledWith({
            path: '/post/create/event',
            query: {
              lat: 52.5,
              lng: 13.4,
              locationName: 'Alexanderplatz, Berlin',
              locationId: 'poi.1',
            },
          })
        })

        it('still navigates with just the coordinates when reverse-geocoding finds no match', async () => {
          mocks.$apollo.query.mockResolvedValueOnce({ data: { queryLocations: [] } })
          armPinTool()

          await getGenericClickHandler()({ lngLat: { lat: 52.5, lng: 13.4 } })

          expect(mocks.$router.push).toHaveBeenCalledWith({
            path: '/post/create/event',
            query: { lat: 52.5, lng: 13.4 },
          })
        })

        it('still navigates with just the coordinates, and toasts, when reverse-geocoding fails', async () => {
          mocks.$apollo.query.mockRejectedValueOnce(new Error('Network error'))
          armPinTool()

          await getGenericClickHandler()({ lngLat: { lat: 52.5, lng: 13.4 } })

          expect(mocks.$toast.error).toHaveBeenCalledWith('Network error')
          expect(mocks.$router.push).toHaveBeenCalledWith({
            path: '/post/create/event',
            query: { lat: 52.5, lng: 13.4 },
          })
        })

        it('does not place an event when the click lands on an existing marker, leaving the tool armed for the next click', async () => {
          mocks.$apollo.query.mockResolvedValueOnce({ data: { queryLocations: [] } })
          armPinTool()

          mapQueryRenderedFeaturesMock.mockReturnValueOnce([{ properties: { type: 'user' } }])
          getGenericClickHandler()({
            point: { x: 1, y: 2 },
            lngLat: { lat: 52.5, lng: 13.4 },
          })
          expect(mocks.$router.push).not.toHaveBeenCalled()

          // Still armed — an empty spot now should place the event.
          await getGenericClickHandler()({ lngLat: { lat: 10, lng: 20 } })
          expect(mocks.$router.push).toHaveBeenCalledWith({
            path: '/post/create/event',
            query: { lat: 10, lng: 20 },
          })
        })

        it('places the event normally when the markers layer does not exist yet (e.g. mid style switch)', async () => {
          mapMock.getLayer.mockReturnValueOnce(false)
          mocks.$apollo.query.mockResolvedValueOnce({ data: { queryLocations: [] } })
          armPinTool()

          await getGenericClickHandler()({ lngLat: { lat: 52.5, lng: 13.4 } })

          expect(mocks.$router.push).toHaveBeenCalledWith({
            path: '/post/create/event',
            query: { lat: 52.5, lng: 13.4 },
          })
        })
      })

      it('creates popup', () => {
        expect(mapboxgl.Popup).toHaveBeenCalledWith({
          closeButton: false,
          closeOnClick: true,
          maxWidth: '320px',
        })
      })

      it('calls loadMarkersIconsAndAddMarkers', () => {
        expect(mapLoadImageMock).toHaveBeenCalled()
      })

      describe('style.load event', () => {
        it('reloads marker icons', () => {
          mapLoadImageMock.mockClear()
          mapAddImageMock.mockClear()
          onEventMocks['style.load']()
          expect(mapLoadImageMock).toHaveBeenCalledTimes(4)
        })

        it('re-adds source and layer after style change when markers exist', async () => {
          // Prepare marker data so addMarkersOnCheckPrepared adds source/layer
          await wrapper.setData({
            users: otherUsers,
            groups,
            posts,
            currentUserCoordinates: null,
            currentUserLocation: null,
          })
          wrapper.vm.markers.isGeoJSON = true
          wrapper.vm.markers.isSourceAndLayerAdded = true

          mapAddSourceMock.mockClear()
          mapAddLayerMock.mockClear()

          onEventMocks['style.load']()

          // loadMarkersIconsAndAddMarkers uses Promise.all().then(), which now
          // (since the isGeoJSON reset below) also re-triggers the isPreparedForMarkers
          // watcher's own async flush — a single $nextTick() isn't enough anymore.
          await flushPromises()

          // After style.load, isSourceAndLayerAdded is reset and icons reload,
          // then addMarkersOnCheckPrepared re-adds source and layer
          expect(wrapper.vm.markers.isSourceAndLayerAdded).toBe(true)
          expect(mapAddSourceMock).toHaveBeenCalledWith('markers', expect.any(Object))
          expect(mapAddLayerMock).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'markers', type: 'symbol' }),
          )
        })

        it('rebuilds markers.geoJSON with current data instead of re-adding the layer with stale data', async () => {
          await wrapper.setData({
            users: otherUsers,
            groups,
            posts,
            currentUserCoordinates: null,
            currentUserLocation: null,
          })
          // Simulates a completed initial build, same as the test above —
          // isPreparedForMarkers requires !isGeoJSON, so without resetting it
          // in style.load, addMarkersOnCheckPrepared() would never call
          // buildMarkersGeoJSON() again after this point.
          wrapper.vm.markers.isGeoJSON = true
          wrapper.vm.markers.isSourceAndLayerAdded = true
          const buildSpy = jest.spyOn(wrapper.vm, 'buildMarkersGeoJSON')

          onEventMocks['style.load']()
          await flushPromises()

          expect(buildSpy).toHaveBeenCalled()
          expect(wrapper.vm.markers.isGeoJSON).toBe(true)
        })
      })

      describe('style switcher control', () => {
        let container

        beforeEach(() => {
          const styleSwitcherCall = mapAddControlMock.mock.calls.find(
            (call) =>
              call[1] === 'top-right' &&
              call[0].onAdd &&
              call[0].onAdd().className.includes('map-style-switcher'),
          )
          container = styleSwitcherCall[0].onAdd()
        })

        it('creates container with correct class', () => {
          expect(container.className).toBe('mapboxgl-ctrl map-style-switcher')
        })

        it('has a toggle button', () => {
          const toggle = container.querySelector('.map-style-switcher-toggle')
          expect(toggle).toBeTruthy()
          expect(toggle.querySelector('svg')).toBeTruthy()
        })

        it('has a popover with 5 style buttons', () => {
          const buttons = container.querySelectorAll('.map-style-popover-btn')
          expect(buttons.length).toBe(5)
        })

        it('marks active style', () => {
          const active = container.querySelector('.map-style-popover-btn--active')
          expect(active).toBeTruthy()
        })

        it('toggle opens popover', () => {
          const toggle = container.querySelector('.map-style-switcher-toggle')
          const popover = container.querySelector('.map-style-popover')
          toggle.click()
          expect(popover.classList.contains('map-style-popover--open')).toBe(true)
        })

        it('toggle closes popover on second click', () => {
          const toggle = container.querySelector('.map-style-switcher-toggle')
          const popover = container.querySelector('.map-style-popover')
          toggle.click()
          toggle.click()
          expect(popover.classList.contains('map-style-popover--open')).toBe(false)
        })

        it('clicking on map closes popover', () => {
          const popover = container.querySelector('.map-style-popover')
          popover.classList.add('map-style-popover--open')
          containerClickHandlers.forEach((handler) => handler())
          expect(popover.classList.contains('map-style-popover--open')).toBe(false)
        })

        it('keeps the tiles when the theme switches and the brand has one style for both', async () => {
          wrapper.vm.dark = true
          await wrapper.vm.$nextTick()
          // Vanilla: outdoors in the light and in the dark theme.
          expect(wrapper.vm.mapOptions.style).toBe(wrapper.vm.availableStyles.outdoors.url)
        })

        it("moves the active mark along when the theme switches to the brand's other tiles", async () => {
          setBranding(
            defineBranding({
              map: { defaultStyle: { light: 'outdoors', dark: 'navigation-night' } },
            }),
          )
          try {
            const buttons = container.querySelectorAll('.map-style-popover-btn')
            wrapper.vm.dark = true
            await wrapper.vm.$nextTick()
            // v-mapbox's watcher on mapOptions.style does the map.setStyle — no call of our own.
            expect(wrapper.vm.mapOptions.style).toBe(
              wrapper.vm.availableStyles['navigation-night'].url,
            )
            expect(mapSetStyleMock).not.toHaveBeenCalled()
            expect(buttons[1].classList.contains('map-style-popover-btn--active')).toBe(true)
            expect(buttons[1].getAttribute('aria-selected')).toBe('true')
            expect(buttons[0].classList.contains('map-style-popover-btn--active')).toBe(false)
            expect(buttons[0].getAttribute('aria-selected')).toBe('false')
          } finally {
            setBranding(undefined)
          }
        })

        it('clicking style button sets correct style and closes popover', () => {
          const buttons = container.querySelectorAll('.map-style-popover-btn')
          const popover = container.querySelector('.map-style-popover')
          popover.classList.add('map-style-popover--open')
          // Click "streets" button (index 2)
          buttons[2].click()
          expect(mapSetStyleMock).not.toHaveBeenCalled()
          expect(wrapper.vm.mapOptions.style).toBe(wrapper.vm.availableStyles.streets.url)
          expect(wrapper.vm.activeStyle).toBe(wrapper.vm.availableStyles.streets.url)
          expect(popover.classList.contains('map-style-popover--open')).toBe(false)
          expect(buttons[2].classList.contains('map-style-popover-btn--active')).toBe(true)
          // Previous active button should no longer be active
          expect(buttons[0].classList.contains('map-style-popover-btn--active')).toBe(false)
        })
      })

      describe('mouseenter event', () => {
        const features = [
          {
            geometry: { coordinates: [10.0, 53.55] },
            properties: {
              type: 'user',
              slug: 'bob',
              id: 'u2',
              name: 'Bob',
              locationName: 'Hamburg',
              description: 'Builder',
            },
          },
        ]

        const getPopupDOM = () => mapboxgl.__popupInstance.setDOMContent.mock.calls[0][0]

        // The popup opens after the same 500ms hover delay as the rest of
        // the network's name/avatar popovers (see the 'mouseenter' handler
        // in onMapLoad) — every test below has to advance past it.
        beforeEach(() => {
          jest.useFakeTimers()
        })

        afterEach(() => {
          jest.useRealTimers()
        })

        it('shows popup when features found', () => {
          mapQueryRenderedFeaturesMock.mockReturnValueOnce(features)
          onEventMocks.mouseenter({
            point: { x: 100, y: 200 },
            lngLat: { lng: 10.0, lat: 53.55 },
          })
          jest.advanceTimersByTime(500)
          expect(mapboxgl.__popupInstance.setLngLat).toHaveBeenCalled()
          expect(mapboxgl.__popupInstance.setDOMContent).toHaveBeenCalled()
          expect(mapboxgl.__popupInstance.addTo).toHaveBeenCalledWith(mapMock)
        })

        it('does not show popup when no features', () => {
          mapQueryRenderedFeaturesMock.mockReturnValueOnce([])
          onEventMocks.mouseenter({
            point: { x: 100, y: 200 },
            lngLat: { lng: 10.0, lat: 53.55 },
          })
          jest.advanceTimersByTime(500)
          expect(mapboxgl.__popupInstance.setLngLat).not.toHaveBeenCalled()
        })

        it('does not show the popup before the hover delay has elapsed', () => {
          mapQueryRenderedFeaturesMock.mockReturnValueOnce(features)
          onEventMocks.mouseenter({
            point: { x: 100, y: 200 },
            lngLat: { lng: 10.0, lat: 53.55 },
          })
          jest.advanceTimersByTime(499)
          expect(mapboxgl.__popupInstance.setLngLat).not.toHaveBeenCalled()
        })

        it('cancels the pending popup if the mouse leaves before the delay elapses', () => {
          mapQueryRenderedFeaturesMock.mockReturnValueOnce(features)
          onEventMocks.mouseenter({
            point: { x: 100, y: 200 },
            lngLat: { lng: 10.0, lat: 53.55 },
          })
          onEventMocks.mouseleave()
          jest.advanceTimersByTime(500)
          expect(mapboxgl.__popupInstance.setLngLat).not.toHaveBeenCalled()
        })

        it('sets the pointer cursor immediately, without waiting for the delay', () => {
          mapQueryRenderedFeaturesMock.mockReturnValueOnce(features)
          onEventMocks.mouseenter({
            point: { x: 100, y: 200 },
            lngLat: { lng: 10.0, lat: 53.55 },
          })
          expect(mapMock.getCanvas().style.cursor).toBe('pointer')
        })

        it('mounts a UserAvatarPopover with the feature id and a userLink to the profile', () => {
          mapQueryRenderedFeaturesMock.mockReturnValueOnce(features)
          onEventMocks.mouseenter({
            point: { x: 100, y: 200 },
            lngLat: { lng: 10.0, lat: 53.55 },
          })
          jest.advanceTimersByTime(500)
          const [instance] = wrapper.vm.popupComponentInstances
          expect(instance.$options.name).toBe('UserAvatarPopover')
          expect(instance.userId).toBe('u2')
          // userLink makes the whole card a nuxt-link (see UserAvatarPopover's
          // canNavigate) — the map has no separate "open profile" button, the
          // card itself is the link. The click-through-to-router behavior
          // itself is covered by UserAvatarPopover's own spec.
          expect(instance.userLink).toEqual({ path: '/profile/u2/bob' })
        })

        it('destroys previously mounted popover instances before mounting new ones', () => {
          mapQueryRenderedFeaturesMock.mockReturnValueOnce(features)
          onEventMocks.mouseenter({
            point: { x: 100, y: 200 },
            lngLat: { lng: 10.0, lat: 53.55 },
          })
          jest.advanceTimersByTime(500)
          const [firstInstance] = wrapper.vm.popupComponentInstances
          const destroySpy = jest.spyOn(firstInstance, '$destroy')
          mapQueryRenderedFeaturesMock.mockReturnValueOnce(features)
          onEventMocks.mouseenter({
            point: { x: 100, y: 200 },
            lngLat: { lng: 10.0, lat: 53.55 },
          })
          jest.advanceTimersByTime(500)
          expect(destroySpy).toHaveBeenCalled()
        })

        it('destroys mounted popover instances when the popup fires its own close event', () => {
          mapQueryRenderedFeaturesMock.mockReturnValueOnce(features)
          onEventMocks.mouseenter({
            point: { x: 100, y: 200 },
            lngLat: { lng: 10.0, lat: 53.55 },
          })
          jest.advanceTimersByTime(500)
          const [instance] = wrapper.vm.popupComponentInstances
          const destroySpy = jest.spyOn(instance, '$destroy')
          const closeHandler = mapboxgl.__popupInstance.on.mock.calls.find(
            (call) => call[0] === 'close',
          )[1]
          closeHandler()
          expect(destroySpy).toHaveBeenCalled()
          expect(wrapper.vm.popupComponentInstances).toEqual([])
        })

        it('popup shows multiple features separated by hr, one popover instance each', () => {
          const multiFeatures = [
            ...features,
            {
              geometry: { coordinates: [10.0, 53.55] },
              properties: {
                type: 'group',
                slug: 'journalism',
                id: 'g1',
                name: 'Journalism',
                locationName: 'Hamburg',
                description: '',
              },
            },
          ]
          mapQueryRenderedFeaturesMock.mockReturnValueOnce(multiFeatures)
          onEventMocks.mouseenter({
            point: { x: 100, y: 200 },
            lngLat: { lng: 10.0, lat: 53.55 },
          })
          jest.advanceTimersByTime(500)
          const dom = getPopupDOM()
          expect(dom.querySelectorAll('hr').length).toBe(1)
          const instances = wrapper.vm.popupComponentInstances
          expect(instances.map((instance) => instance.$options.name)).toEqual([
            'UserAvatarPopover',
            'GroupAvatarPopover',
          ])
          expect(instances[1].groupId).toBe('g1')
          expect(instances[1].groupLink).toEqual({ path: '/groups/g1/journalism' })
        })

        it('removes existing popup before showing new one', () => {
          mapboxgl.__popupInstance.isOpen.mockReturnValueOnce(true)
          mapQueryRenderedFeaturesMock.mockReturnValueOnce(features)
          onEventMocks.mouseenter({
            point: { x: 100, y: 200 },
            lngLat: { lng: 10.0, lat: 53.55 },
          })
          jest.advanceTimersByTime(500)
          expect(mapboxgl.__popupInstance.remove).toHaveBeenCalled()
        })

        it('adjusts coordinates for wrapped map', () => {
          const wrappedFeatures = [
            {
              geometry: { coordinates: [370.0, 53.55] },
              properties: {
                type: 'user',
                slug: 'bob',
                id: 'u2',
                name: 'Bob',
                locationName: 'Hamburg',
                description: '',
              },
            },
          ]
          mapQueryRenderedFeaturesMock.mockReturnValueOnce(wrappedFeatures)
          onEventMocks.mouseenter({
            point: { x: 100, y: 200 },
            lngLat: { lng: 10.0, lat: 53.55 },
          })
          jest.advanceTimersByTime(500)
          const coords = mapboxgl.__popupInstance.setLngLat.mock.calls[0][0]
          expect(coords[0]).toBe(10.0)
        })

        describe('scroll mask', () => {
          it('sets an initial mask on the popup container once it opens', () => {
            mapQueryRenderedFeaturesMock.mockReturnValueOnce(features)
            onEventMocks.mouseenter({
              point: { x: 100, y: 200 },
              lngLat: { lng: 10.0, lat: 53.55 },
            })
            jest.advanceTimersByTime(500)
            const dom = getPopupDOM()
            expect(dom.style.maskImage).toBe(
              'linear-gradient(to bottom, transparent, black 0px, black calc(100% - 0px), transparent)',
            )
            expect(dom.style.webkitMaskImage).toBe(dom.style.maskImage)
          })

          it('updates the mask once the popup container is scrolled', () => {
            mapQueryRenderedFeaturesMock.mockReturnValueOnce(features)
            onEventMocks.mouseenter({
              point: { x: 100, y: 200 },
              lngLat: { lng: 10.0, lat: 53.55 },
            })
            jest.advanceTimersByTime(500)
            const dom = getPopupDOM()
            Object.defineProperty(dom, 'scrollHeight', { value: 300, configurable: true })
            Object.defineProperty(dom, 'clientHeight', { value: 100, configurable: true })

            dom.dispatchEvent(new Event('scroll'))

            expect(dom.style.maskImage).toBe(
              'linear-gradient(to bottom, transparent, black 0px, black calc(100% - 56px), transparent)',
            )
          })

          it('fades only the top edge when scrolled to the bottom', () => {
            wrapper.vm.popupHasScrollableContent = true
            const container = document.createElement('div')
            container.scrollTop = 200
            Object.defineProperty(container, 'clientHeight', { value: 100, configurable: true })
            Object.defineProperty(container, 'scrollHeight', { value: 300, configurable: true })

            wrapper.vm.updatePopupScrollMask(container)

            expect(container.style.maskImage).toBe(
              'linear-gradient(to bottom, transparent, black 56px, black calc(100% - 0px), transparent)',
            )
          })

          it('fades both edges when scrolled somewhere in the middle', () => {
            wrapper.vm.popupHasScrollableContent = true
            const container = document.createElement('div')
            container.scrollTop = 100
            Object.defineProperty(container, 'clientHeight', { value: 100, configurable: true })
            Object.defineProperty(container, 'scrollHeight', { value: 300, configurable: true })

            wrapper.vm.updatePopupScrollMask(container)

            expect(container.style.maskImage).toBe(
              'linear-gradient(to bottom, transparent, black 56px, black calc(100% - 56px), transparent)',
            )
          })

          it('never sets a mask for an event-only popup, so its ribbon can still poke out past overflow: visible', () => {
            const eventFeatures = [
              {
                geometry: { coordinates: [10.0, 53.55] },
                properties: { type: 'event', slug: 'kindergeburtstag', id: 'e1' },
              },
            ]
            mapQueryRenderedFeaturesMock.mockReturnValueOnce(eventFeatures)
            onEventMocks.mouseenter({
              point: { x: 100, y: 200 },
              lngLat: { lng: 10.0, lat: 53.55 },
            })
            jest.advanceTimersByTime(500)
            const dom = getPopupDOM()
            // Even if something were to call it directly with metrics that
            // would otherwise produce a fade.
            Object.defineProperty(dom, 'scrollHeight', { value: 300, configurable: true })
            Object.defineProperty(dom, 'clientHeight', { value: 100, configurable: true })

            wrapper.vm.updatePopupScrollMask(dom)

            expect(dom.style.maskImage).toBe('')
            expect(dom.style.webkitMaskImage).toBe('')
          })
        })

        describe('is-scrolling class (reveals the scrollbar, see markPopupScrolling)', () => {
          it('adds is-scrolling while the popup container is scrolled', () => {
            mapQueryRenderedFeaturesMock.mockReturnValueOnce(features)
            onEventMocks.mouseenter({
              point: { x: 100, y: 200 },
              lngLat: { lng: 10.0, lat: 53.55 },
            })
            jest.advanceTimersByTime(500)
            const dom = getPopupDOM()

            dom.dispatchEvent(new Event('scroll'))

            expect(dom.classList.contains('is-scrolling')).toBe(true)
          })

          it('removes is-scrolling again 800ms after the last scroll event', () => {
            mapQueryRenderedFeaturesMock.mockReturnValueOnce(features)
            onEventMocks.mouseenter({
              point: { x: 100, y: 200 },
              lngLat: { lng: 10.0, lat: 53.55 },
            })
            jest.advanceTimersByTime(500)
            const dom = getPopupDOM()

            dom.dispatchEvent(new Event('scroll'))
            jest.advanceTimersByTime(800)

            expect(dom.classList.contains('is-scrolling')).toBe(false)
          })
        })
      })

      describe('lazy-loading cards beyond the initial batch', () => {
        // One more than INITIAL_POPUP_BATCH_SIZE, so exactly one placeholder
        // is left over.
        const manyFeatures = Array.from({ length: 9 }, (_, i) => ({
          geometry: { coordinates: [10.0, 53.55] },
          properties: {
            type: 'user',
            slug: `user-${i}`,
            id: `u${i}`,
            name: `User ${i}`,
            locationName: 'Hamburg',
            description: '',
          },
        }))

        let OriginalIO
        let observeMock
        let unobserveMock
        let disconnectMock
        let ioCallback
        let ioOptions

        beforeEach(() => {
          jest.useFakeTimers()
          OriginalIO = global.IntersectionObserver
          observeMock = jest.fn()
          unobserveMock = jest.fn()
          disconnectMock = jest.fn()
          global.IntersectionObserver = jest.fn(function (callback, options) {
            ioCallback = callback
            ioOptions = options
            this.observe = observeMock
            this.unobserve = unobserveMock
            this.disconnect = disconnectMock
          })
        })

        afterEach(() => {
          jest.useRealTimers()
          global.IntersectionObserver = OriginalIO
        })

        const openManyFeaturesPopup = () => {
          mapQueryRenderedFeaturesMock.mockReturnValueOnce(manyFeatures)
          onEventMocks.mouseenter({
            point: { x: 100, y: 200 },
            lngLat: { lng: 10.0, lat: 53.55 },
          })
          jest.advanceTimersByTime(500)
        }

        it('mounts only the initial batch immediately, leaving the rest as observed placeholders', () => {
          openManyFeaturesPopup()

          expect(wrapper.vm.popupComponentInstances).toHaveLength(8)
          expect(global.IntersectionObserver).toHaveBeenCalledTimes(1)
          expect(ioOptions.root).toBeInstanceOf(HTMLElement)
          expect(observeMock).toHaveBeenCalledTimes(1)
        })

        it('mounts a placeholder once it intersects, and stops observing it', () => {
          openManyFeaturesPopup()
          const [placeholderEl] = observeMock.mock.calls[0]

          ioCallback([{ target: placeholderEl, isIntersecting: true }])

          expect(wrapper.vm.popupComponentInstances).toHaveLength(9)
          expect(unobserveMock).toHaveBeenCalledWith(placeholderEl)
        })

        it('ignores entries that have not intersected yet', () => {
          openManyFeaturesPopup()
          const [placeholderEl] = observeMock.mock.calls[0]

          ioCallback([{ target: placeholderEl, isIntersecting: false }])

          expect(wrapper.vm.popupComponentInstances).toHaveLength(8)
          expect(unobserveMock).not.toHaveBeenCalled()
        })

        it('disconnects the observer once the popup is closed/replaced', () => {
          openManyFeaturesPopup()

          const closeHandler = mapboxgl.__popupInstance.on.mock.calls.find(
            (call) => call[0] === 'close',
          )[1]
          closeHandler()

          expect(disconnectMock).toHaveBeenCalled()
        })

        it('mounts every card immediately when IntersectionObserver is not supported', () => {
          delete global.IntersectionObserver
          openManyFeaturesPopup()

          expect(wrapper.vm.popupComponentInstances).toHaveLength(9)
        })
      })

      describe('mouseleave event', () => {
        it('resets cursor style', () => {
          mapMock.getCanvas().style.cursor = 'pointer'
          onEventMocks.mouseleave()
          expect(mapMock.getCanvas().style.cursor).toBe('')
        })
      })

      describe('click event on markers', () => {
        const features = [
          {
            geometry: { coordinates: [10.0, 53.55] },
            properties: {
              type: 'user',
              slug: 'bob',
              id: 'u2',
              name: 'Bob',
              locationName: 'Hamburg',
              description: '',
            },
          },
        ]

        it('shows popup and stops propagation', () => {
          const stopPropagation = jest.fn()
          mapQueryRenderedFeaturesMock.mockReturnValueOnce(features)
          onEventMocks.click({
            point: { x: 100, y: 200 },
            lngLat: { lng: 10.0, lat: 53.55 },
            originalEvent: { stopPropagation },
          })
          expect(mapboxgl.__popupInstance.setLngLat).toHaveBeenCalled()
          expect(stopPropagation).toHaveBeenCalled()
        })

        it('does nothing when no features found', () => {
          mapQueryRenderedFeaturesMock.mockReturnValueOnce([])
          onEventMocks.click({
            point: { x: 100, y: 200 },
            lngLat: { lng: 10.0, lat: 53.55 },
            originalEvent: { stopPropagation: jest.fn() },
          })
          expect(mapboxgl.__popupInstance.setLngLat).not.toHaveBeenCalled()
        })

        it('clears a still-pending hover-triggered popup, so it does not also fire (and remount) after a click', () => {
          jest.useFakeTimers()
          mapQueryRenderedFeaturesMock.mockReturnValue(features)
          // A mouse can trigger mouseenter's 500ms delayed showPopup() and
          // then click the same marker before that delay elapses.
          onEventMocks.mouseenter({ point: { x: 100, y: 200 }, lngLat: { lng: 10.0, lat: 53.55 } })

          onEventMocks.click({
            point: { x: 100, y: 200 },
            lngLat: { lng: 10.0, lat: 53.55 },
            originalEvent: { stopPropagation: jest.fn() },
          })
          mapboxgl.__popupInstance.setDOMContent.mockClear()

          jest.advanceTimersByTime(500)

          expect(mapboxgl.__popupInstance.setDOMContent).not.toHaveBeenCalled()
          jest.useRealTimers()
        })
      })

      describe('popup content for different marker types', () => {
        beforeEach(() => {
          jest.useFakeTimers()
        })

        afterEach(() => {
          jest.useRealTimers()
        })

        it('mounts a MapEventPopover with the feature id for event type', () => {
          const eventFeatures = [
            {
              geometry: { coordinates: [9.17, 48.78] },
              properties: {
                type: 'event',
                slug: 'party',
                id: 'e1',
                name: 'Party',
                locationName: 'Stuttgart',
                description: '',
              },
            },
          ]
          mapQueryRenderedFeaturesMock.mockReturnValueOnce(eventFeatures)
          onEventMocks.mouseenter({
            point: { x: 100, y: 200 },
            lngLat: { lng: 9.17, lat: 48.78 },
          })
          jest.advanceTimersByTime(500)
          const [instance] = wrapper.vm.popupComponentInstances
          expect(instance.$options.name).toBe('MapEventPopover')
          expect(instance.postId).toBe('e1')
        })

        it('mounts a UserAvatarPopover for theUser type, same as user type', () => {
          const userFeatures = [
            {
              geometry: { coordinates: [13.38, 52.52] },
              properties: {
                type: 'theUser',
                slug: 'peter',
                id: 'u1',
                name: 'Peter',
                locationName: 'Berlin',
                description: '',
              },
            },
          ]
          mapQueryRenderedFeaturesMock.mockReturnValueOnce(userFeatures)
          onEventMocks.mouseenter({
            point: { x: 100, y: 200 },
            lngLat: { lng: 13.38, lat: 52.52 },
          })
          jest.advanceTimersByTime(500)
          const [instance] = wrapper.vm.popupComponentInstances
          expect(instance.$options.name).toBe('UserAvatarPopover')
          expect(instance.userId).toBe('u1')
          expect(instance.userLink).toEqual({ path: '/profile/u1/peter' })
        })
      })

      describe('loadMarkersIconsAndAddMarkers', () => {
        it('loads all 4 marker icon images', () => {
          expect(mapLoadImageMock).toHaveBeenCalledTimes(4)
          expect(mapLoadImageMock).toHaveBeenCalledWith(
            'img/mapbox/marker-icons/mapbox-marker-icon-20px-orange.png',
            expect.any(Function),
          )
        })

        it('adds images to map', () => {
          expect(mapAddImageMock).toHaveBeenCalledTimes(4)
          expect(mapAddImageMock).toHaveBeenCalledWith('marker-orange', 'image-data')
          expect(mapAddImageMock).toHaveBeenCalledWith('marker-green', 'image-data')
        })

        it('does not add an image twice when two runs overlap', () => {
          mapAddImageMock.mockClear()
          mapHasImageMock.mockReturnValue(true)
          wrapper.vm.loadMarkersIconsAndAddMarkers()
          mapHasImageMock.mockReturnValue(false)
          expect(mapAddImageMock).not.toHaveBeenCalled()
        })

        it('sets isImagesLoaded to true', () => {
          expect(wrapper.vm.markers.isImagesLoaded).toBe(true)
        })

        it('calls language to set label layers', () => {
          expect(mapSetLayoutPropertyMock).toHaveBeenCalledWith('some-label', 'text-field', [
            'get',
            'name',
          ])
        })

        it('does not set layout on non-label layers', () => {
          expect(mapSetLayoutPropertyMock).not.toHaveBeenCalledWith(
            'water-fill',
            expect.anything(),
            expect.anything(),
          )
        })
      })

      describe('setStyle', () => {
        it('sets activeStyle, which the map follows through mapOptions.style', () => {
          wrapper.vm.setStyle('mapbox://styles/mapbox/dark-v10')
          expect(mapSetStyleMock).not.toHaveBeenCalled()
          expect(wrapper.vm.mapOptions.style).toBe('mapbox://styles/mapbox/dark-v10')
          expect(wrapper.vm.activeStyle).toBe('mapbox://styles/mapbox/dark-v10')
        })
      })

      describe('addMarkersOnCheckPrepared with data', () => {
        beforeEach(async () => {
          await wrapper.setData({
            users: otherUsers,
            groups,
            posts,
            currentUserCoordinates: [13.38333, 52.51667],
            currentUserLocation: userLocation,
          })
          wrapper.vm.addMarkersOnCheckPrepared()
        })

        it('creates geoJSON features for users', () => {
          const userFeatures = wrapper.vm.markers.geoJSON.filter(
            (f) => f.properties.type === 'user',
          )
          expect(userFeatures.length).toBe(2)
        })

        it('excludes current user from user features', () => {
          const currentUserFeature = wrapper.vm.markers.geoJSON.find(
            (f) => f.properties.type === 'user' && f.properties.id === 'u1',
          )
          expect(currentUserFeature).toBeUndefined()
        })

        it('creates geoJSON feature for current user', () => {
          const theUserFeature = wrapper.vm.markers.geoJSON.find(
            (f) => f.properties.type === 'theUser',
          )
          expect(theUserFeature).toBeTruthy()
          expect(theUserFeature.properties.iconRotate).toBe(45.0)
          expect(theUserFeature.properties.locationName).toBe('Berlin')
        })

        it('creates geoJSON features for groups', () => {
          const groupFeatures = wrapper.vm.markers.geoJSON.filter(
            (f) => f.properties.type === 'group',
          )
          expect(groupFeatures.length).toBe(1)
          expect(groupFeatures[0].properties.locationName).toBe('Hamburg')
        })

        it('creates geoJSON features for events', () => {
          const eventFeatures = wrapper.vm.markers.geoJSON.filter(
            (f) => f.properties.type === 'event',
          )
          expect(eventFeatures.length).toBe(1)
          expect(eventFeatures[0].properties.locationName).toBe('Stuttgart')
        })

        it("prefers the post's own precise lat/lng pin over eventLocation's (shared, less exact) coordinates", async () => {
          const preciseEventPost = {
            ...posts[0],
            id: 'e3',
            lat: 48.7758,
            lng: 9.1829,
            // Deliberately different from lat/lng above — proves the precise
            // pin wins over eventLocation, not just that both happen to agree.
            eventLocation: { id: 'loc4', name: 'Stuttgart', lng: 9.17702, lat: 48.78232 },
          }
          await wrapper.setData({ posts: [preciseEventPost] })
          const eventFeatures = wrapper.vm
            .buildMarkersGeoJSON()
            .filter((f) => f.properties.type === 'event')
          expect(eventFeatures[0].geometry.coordinates).toEqual([9.1829, 48.7758])
          // The address label still comes from eventLocation even though its
          // coordinates were not used for the pin.
          expect(eventFeatures[0].properties.locationName).toBe('Stuttgart')
        })

        it("falls back to eventLocation's coordinates for events saved before Post had its own lat/lng", () => {
          // posts[0] (the default fixture) has no lat/lng of its own, only
          // eventLocation — this is the pre-fix, already-existing shape.
          const eventFeatures = wrapper.vm.markers.geoJSON.filter(
            (f) => f.properties.type === 'event',
          )
          expect(eventFeatures[0].geometry.coordinates).toEqual([9.17702, 48.78232])
        })

        it('skips an event whose eventLocation has no numeric coordinates, instead of pushing [null, null]', async () => {
          const incompleteLocationPost = {
            ...posts[0],
            id: 'e2',
            eventLocation: { id: 'loc5', name: 'Somewhere', lng: null, lat: null },
          }
          await wrapper.setData({ posts: [posts[0], incompleteLocationPost] })
          const eventFeatures = wrapper.vm
            .buildMarkersGeoJSON()
            .filter((f) => f.properties.type === 'event')
          expect(eventFeatures.map((f) => f.properties.id)).toEqual(['e1'])
        })

        it('skips a user whose location has no numeric coordinates, instead of pushing [null, null]', async () => {
          const incompleteLocationUser = {
            id: 'u4',
            slug: 'nobody',
            name: 'Nobody',
            about: null,
            location: { id: 'loc6', name: 'Somewhere', lng: null, lat: null },
          }
          await wrapper.setData({ users: [...otherUsers, incompleteLocationUser] })
          const userFeatures = wrapper.vm
            .buildMarkersGeoJSON()
            .filter((f) => f.properties.type === 'user')
          expect(userFeatures.map((f) => f.properties.id)).toEqual(otherUsers.map((u) => u.id))
        })

        it('skips a group whose location has no numeric coordinates, instead of pushing [null, null]', async () => {
          const incompleteLocationGroup = {
            id: 'g2',
            slug: 'no-location',
            name: 'No Location Group',
            about: null,
            location: { id: 'loc7', name: 'Somewhere', lng: null, lat: null },
          }
          await wrapper.setData({ groups: [...groups, incompleteLocationGroup] })
          const groupFeatures = wrapper.vm
            .buildMarkersGeoJSON()
            .filter((f) => f.properties.type === 'group')
          expect(groupFeatures.map((f) => f.properties.id)).toEqual(groups.map((g) => g.id))
        })

        it('adds source and layer to map', () => {
          expect(mapAddSourceMock).toHaveBeenCalledWith(
            'markers',
            expect.objectContaining({ type: 'geojson' }),
          )
          expect(mapAddLayerMock).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'markers', type: 'symbol' }),
          )
        })

        it('renders past events paler via icon-opacity, from the --opacity-soft token (falls back to 0.7 in jsdom, where the token is unset)', () => {
          const [layerArg] = mapAddLayerMock.mock.calls[0]
          expect(layerArg.paint['icon-opacity']).toEqual([
            'case',
            ['boolean', ['get', 'isPast'], false],
            0.7,
            1,
          ])
        })

        it('applies a marker-type filter showing every type once the layer is added', () => {
          expect(mapSetFilterMock).toHaveBeenCalledWith('markers', [
            'in',
            ['get', 'type'],
            ['literal', ['theUser', 'user', 'group', 'event']],
          ])
        })

        it('calls flyTo', () => {
          expect(mapFlyToMock).toHaveBeenCalledWith({
            center: [13.38333, 52.51667],
            zoom: 10,
          })
        })

        it('sets isGeoJSON and isSourceAndLayerAdded to true', () => {
          expect(wrapper.vm.markers.isGeoJSON).toBe(true)
          expect(wrapper.vm.markers.isSourceAndLayerAdded).toBe(true)
        })

        describe('coordinate nudging for overlapping markers', () => {
          it('nudges markers of different types at same coordinates', () => {
            // User Bob and Group are both at Hamburg (10.0, 53.55)
            const bobFeature = wrapper.vm.markers.geoJSON.find((f) => f.properties.id === 'u2')
            const groupFeature = wrapper.vm.markers.geoJSON.find((f) => f.properties.id === 'g1')
            // They should have different lng coordinates after nudging
            expect(bobFeature.geometry.coordinates[0]).not.toBe(
              groupFeature.geometry.coordinates[0],
            )
            // But same lat
            expect(bobFeature.geometry.coordinates[1]).toBe(groupFeature.geometry.coordinates[1])
          })

          it('does not nudge markers of the same type at the same location', async () => {
            // Reset geoJSON and flags to re-run with custom data
            wrapper.vm.markers.geoJSON = []
            wrapper.vm.markers.isGeoJSON = false
            wrapper.vm.markers.isSourceAndLayerAdded = true
            wrapper.vm.markers.isFlyToCenter = true

            const sameLocationUsers = [
              {
                id: 'u10',
                slug: 'alice',
                name: 'Alice',
                about: null,
                location: { id: 'loc2', name: 'Hamburg', lng: 10.0, lat: 53.55 },
              },
              {
                id: 'u11',
                slug: 'charlie',
                name: 'Charlie',
                about: null,
                location: { id: 'loc2', name: 'Hamburg', lng: 10.0, lat: 53.55 },
              },
            ]
            await wrapper.setData({
              users: sameLocationUsers,
              groups: [],
              posts: [],
              currentUserCoordinates: null,
              currentUserLocation: null,
            })
            wrapper.vm.addMarkersOnCheckPrepared()

            const userFeatures = wrapper.vm.markers.geoJSON.filter(
              (f) => f.properties.type === 'user',
            )
            expect(userFeatures.length).toBe(2)
            // Same type at same location — coordinates must remain identical
            expect(userFeatures[0].geometry.coordinates[0]).toBe(
              userFeatures[1].geometry.coordinates[0],
            )
            expect(userFeatures[0].geometry.coordinates[1]).toBe(
              userFeatures[1].geometry.coordinates[1],
            )
          })
        })
      })

      describe('addMarkersOnCheckPrepared without current user coordinates', () => {
        beforeEach(async () => {
          await wrapper.setData({
            users: otherUsers,
            groups,
            posts,
            currentUserCoordinates: null,
            currentUserLocation: null,
          })
          wrapper.vm.addMarkersOnCheckPrepared()
        })

        it('does not create theUser feature', () => {
          const theUserFeature = wrapper.vm.markers.geoJSON.find(
            (f) => f.properties.type === 'theUser',
          )
          expect(theUserFeature).toBeUndefined()
        })

        it('flies to default center', () => {
          expect(mapFlyToMock).toHaveBeenCalledWith({
            center: [10.452764, 51.165707],
            zoom: 4,
          })
        })
      })

      describe('mapFlyToCenter', () => {
        it('calls map.flyTo', () => {
          mapFlyToMock.mockClear()
          wrapper.vm.mapFlyToCenter()
          expect(mapFlyToMock).toHaveBeenCalled()
        })
      })
    })

    describe('openInitialEventPopup', () => {
      const eventFeature = {
        geometry: { coordinates: [9.17702, 48.78232] },
        properties: {
          type: 'event',
          slug: 'kindergeburtstag',
          id: 'e1',
          name: 'Kindergeburtstag',
          locationName: 'Stuttgart',
          description: 'Fun event',
        },
      }

      it('does nothing without an initialEventId', () => {
        wrapper.vm.markers.geoJSON = [eventFeature]
        wrapper.vm.openInitialEventPopup()
        expect(mapboxgl.__popupInstance.setLngLat).not.toHaveBeenCalled()
      })

      it('does nothing when no event matches the deep-linked id', () => {
        mocks.$route = { path: '/map', query: { eventId: 'does-not-exist' } }
        const w = createWrapper()
        w.vm.markers.geoJSON = [eventFeature]
        w.vm.openInitialEventPopup()
        expect(mapboxgl.__popupInstance.setLngLat).not.toHaveBeenCalled()
      })

      it('opens the popup for the matching event feature', () => {
        mocks.$route = { path: '/map', query: { eventId: 'e1' } }
        const w = createWrapper()
        w.vm.onMapLoad({ map: mapMock })
        w.vm.markers.geoJSON = [eventFeature]
        w.vm.openInitialEventPopup()
        expect(mapboxgl.__popupInstance.setLngLat).toHaveBeenCalledWith([9.17702, 48.78232])
        expect(mapboxgl.__popupInstance.setDOMContent).toHaveBeenCalled()
        expect(mapboxgl.__popupInstance.addTo).toHaveBeenCalledWith(mapMock)
      })

      it('is triggered once markers are added and the map has flown to center', async () => {
        mocks.$route = { path: '/map', query: { eventId: 'e1' } }
        const w = createWrapper()
        w.vm.onMapLoad({ map: mapMock })
        w.vm.markers.isImagesLoaded = true
        await w.setData({
          users: otherUsers,
          groups,
          posts,
          currentUserCoordinates: [13.38333, 52.51667],
          currentUserLocation: userLocation,
        })
        w.vm.addMarkersOnCheckPrepared()
        expect(mapboxgl.__popupInstance.setLngLat).toHaveBeenCalledWith([9.17702, 48.78232])
      })

      it('retries via refreshMarkersData once a cache response without the event is followed by a network response that includes it', () => {
        mocks.$route = { path: '/map', query: { eventId: 'e1' } }
        const w = createWrapper()
        w.vm.onMapLoad({ map: mapMock })
        w.vm.markers.isSourceAndLayerAdded = true
        const buildSpy = jest.spyOn(w.vm, 'buildMarkersGeoJSON')

        // First (cache) response doesn't include the deep-linked event yet.
        buildSpy.mockReturnValueOnce([])
        w.vm.refreshMarkersData()
        expect(mapboxgl.__popupInstance.setLngLat).not.toHaveBeenCalled()
        expect(w.vm.initialEventId).toBe('e1')

        // Later (network) response now includes it.
        buildSpy.mockReturnValueOnce([eventFeature])
        w.vm.refreshMarkersData()
        expect(mapboxgl.__popupInstance.setLngLat).toHaveBeenCalledWith([9.17702, 48.78232])
        expect(w.vm.initialEventId).toBeNull()
      })
    })

    describe('openInitialGroupPopup', () => {
      const groupFeature = {
        geometry: { coordinates: [10.0, 53.55] },
        properties: {
          type: 'group',
          slug: 'journalism',
          id: 'g1',
          name: 'Journalism',
          locationName: 'Hamburg',
          description: '',
        },
      }

      it('does nothing without an initialGroupId', () => {
        wrapper.vm.markers.geoJSON = [groupFeature]
        wrapper.vm.openInitialGroupPopup()
        expect(mapboxgl.__popupInstance.setLngLat).not.toHaveBeenCalled()
      })

      it('does nothing when no group matches the deep-linked id', () => {
        mocks.$route = { path: '/map', query: { groupId: 'does-not-exist' } }
        const w = createWrapper()
        w.vm.markers.geoJSON = [groupFeature]
        w.vm.openInitialGroupPopup()
        expect(mapboxgl.__popupInstance.setLngLat).not.toHaveBeenCalled()
      })

      it('opens the popup for the matching group feature', () => {
        mocks.$route = { path: '/map', query: { groupId: 'g1' } }
        const w = createWrapper()
        w.vm.onMapLoad({ map: mapMock })
        w.vm.markers.geoJSON = [groupFeature]
        w.vm.openInitialGroupPopup()
        expect(mapboxgl.__popupInstance.setLngLat).toHaveBeenCalledWith([10.0, 53.55])
        expect(mapboxgl.__popupInstance.setDOMContent).toHaveBeenCalled()
        expect(mapboxgl.__popupInstance.addTo).toHaveBeenCalledWith(mapMock)
      })
    })

    describe('openInitialUserPopup', () => {
      const userFeature = {
        geometry: { coordinates: [13.4, 52.5] },
        properties: {
          type: 'user',
          slug: 'jenny-rostock',
          id: 'u1',
          name: 'Jenny Rostock',
          locationName: 'Berlin',
          description: '',
        },
      }
      const theUserFeature = {
        ...userFeature,
        properties: { ...userFeature.properties, type: 'theUser', id: 'u2' },
      }

      it('does nothing without an initialUserId', () => {
        wrapper.vm.markers.geoJSON = [userFeature]
        wrapper.vm.openInitialUserPopup()
        expect(mapboxgl.__popupInstance.setLngLat).not.toHaveBeenCalled()
      })

      it('does nothing when no user matches the deep-linked id', () => {
        mocks.$route = { path: '/map', query: { userId: 'does-not-exist' } }
        const w = createWrapper()
        w.vm.markers.geoJSON = [userFeature]
        w.vm.openInitialUserPopup()
        expect(mapboxgl.__popupInstance.setLngLat).not.toHaveBeenCalled()
      })

      it('opens the popup for a matching "user" feature (someone else\'s profile)', () => {
        mocks.$route = { path: '/map', query: { userId: 'u1' } }
        const w = createWrapper()
        w.vm.onMapLoad({ map: mapMock })
        w.vm.markers.geoJSON = [userFeature]
        w.vm.openInitialUserPopup()
        expect(mapboxgl.__popupInstance.setLngLat).toHaveBeenCalledWith([13.4, 52.5])
        expect(mapboxgl.__popupInstance.setDOMContent).toHaveBeenCalled()
        expect(mapboxgl.__popupInstance.addTo).toHaveBeenCalledWith(mapMock)
      })

      it('opens the popup for a matching "theUser" feature (own profile)', () => {
        mocks.$route = { path: '/map', query: { userId: 'u2' } }
        const w = createWrapper()
        w.vm.onMapLoad({ map: mapMock })
        w.vm.markers.geoJSON = [theUserFeature]
        w.vm.openInitialUserPopup()
        expect(mapboxgl.__popupInstance.setLngLat).toHaveBeenCalledWith([13.4, 52.5])
      })
    })

    describe('syncPopupWithCurrentData (e.g. toggling "show past events")', () => {
      const eventFeature = {
        geometry: { coordinates: [9.17702, 48.78232] },
        properties: {
          type: 'event',
          slug: 'kindergeburtstag',
          id: 'e1',
          name: 'Kindergeburtstag',
          locationName: 'Stuttgart',
          description: 'Fun event',
        },
      }

      let buildSpy

      beforeEach(() => {
        wrapper.vm.onMapLoad({ map: mapMock })
        wrapper.vm.markers.isSourceAndLayerAdded = true
        buildSpy = jest.spyOn(wrapper.vm, 'buildMarkersGeoJSON')
        buildSpy.mockReturnValueOnce([eventFeature])
        wrapper.vm.refreshMarkersData()
        wrapper.vm.showPopup([eventFeature], { lng: 9.17702, lat: 48.78232 })
      })

      it('closes the open popup once its feature is missing from a refresh (e.g. an event no longer matching the past-events filter)', () => {
        buildSpy.mockReturnValueOnce([])
        wrapper.vm.refreshMarkersData()

        expect(mapboxgl.__popupInstance.remove).toHaveBeenCalled()
      })

      it('leaves the open popup alone when its feature is still present after a refresh', () => {
        buildSpy.mockReturnValueOnce([eventFeature])
        wrapper.vm.refreshMarkersData()

        expect(mapboxgl.__popupInstance.remove).not.toHaveBeenCalled()
      })

      it('reopens the popup once its feature reappears in a later refresh', () => {
        buildSpy.mockReturnValueOnce([])
        wrapper.vm.refreshMarkersData()

        buildSpy.mockReturnValueOnce([eventFeature])
        wrapper.vm.refreshMarkersData()

        expect(mapboxgl.__popupInstance.setDOMContent).toHaveBeenCalled()
        expect(mapboxgl.__popupInstance.addTo).toHaveBeenCalledWith(mapMock)
      })

      it('does not reopen anything while the feature is still missing', () => {
        buildSpy.mockReturnValueOnce([])
        wrapper.vm.refreshMarkersData()
        mapboxgl.__popupInstance.setDOMContent.mockClear()
        mapboxgl.__popupInstance.addTo.mockClear()

        buildSpy.mockReturnValueOnce([])
        wrapper.vm.refreshMarkersData()

        expect(mapboxgl.__popupInstance.setDOMContent).not.toHaveBeenCalled()
      })

      it('does not reopen the popup if its feature reappears while its marker type is hidden', () => {
        buildSpy.mockReturnValueOnce([])
        wrapper.vm.refreshMarkersData()
        wrapper.vm.toggleMarkerTypeVisibility('event')
        mapboxgl.__popupInstance.setDOMContent.mockClear()
        mapboxgl.__popupInstance.addTo.mockClear()

        buildSpy.mockReturnValueOnce([eventFeature])
        wrapper.vm.refreshMarkersData()

        expect(mapboxgl.__popupInstance.setDOMContent).not.toHaveBeenCalled()
      })
    })

    describe('getUserLocation', () => {
      it('returns location when user has one', async () => {
        mocks.$apollo.query.mockResolvedValueOnce({
          data: { User: [{ location: userLocation }] },
        })
        const result = await wrapper.vm.getUserLocation('u1')
        expect(result).toEqual(userLocation)
      })

      it('returns null when user has no location', async () => {
        mocks.$apollo.query.mockResolvedValueOnce({
          data: { User: [{ location: null }] },
        })
        const result = await wrapper.vm.getUserLocation('u1')
        expect(result).toBeNull()
      })

      it('returns null when no user found', async () => {
        mocks.$apollo.query.mockResolvedValueOnce({
          data: { User: [] },
        })
        const result = await wrapper.vm.getUserLocation('u1')
        expect(result).toBeNull()
      })

      it('shows toast error on failure', async () => {
        mocks.$apollo.query.mockRejectedValueOnce(new Error('Network error'))
        const result = await wrapper.vm.getUserLocation('u1')
        expect(result).toBeNull()
        expect(mocks.$toast.error).toHaveBeenCalledWith('Network error')
      })
    })

    describe('getCoordinates', () => {
      it('returns [lng, lat] array', () => {
        expect(wrapper.vm.getCoordinates({ lng: 10.0, lat: 53.55 })).toEqual([10.0, 53.55])
      })
    })

    describe('isPreparedForMarkers watcher', () => {
      it('calls addMarkersOnCheckPrepared when ready', async () => {
        const spy = jest.spyOn(wrapper.vm, 'addMarkersOnCheckPrepared')
        wrapper.vm.onMapLoad({ map: mapMock })
        await wrapper.setData({
          users: otherUsers,
          groups,
          posts,
        })
        await wrapper.vm.$nextTick()
        expect(spy).toHaveBeenCalled()
      })
    })

    describe('mounted with user location', () => {
      it('sets currentUserCoordinates from location', async () => {
        mocks.$apollo.query.mockResolvedValue({
          data: { User: [{ location: userLocation }] },
        })
        const w = createWrapper()
        await w.vm.$nextTick()
        await w.vm.$nextTick()
        expect(w.vm.currentUserCoordinates).toEqual([13.38333, 52.51667])
      })
    })

    describe('apollo mapData', () => {
      it('query returns mapQuery', () => {
        const queryFn = wrapper.vm.$options.apollo.mapData.query.bind(wrapper.vm)
        expect(queryFn()).toBeTruthy()
      })

      it('variables returns correct filter', () => {
        const variablesFn = wrapper.vm.$options.apollo.mapData.variables.bind(wrapper.vm)
        const vars = variablesFn()
        expect(vars.userFilter).toEqual({ hasLocation: true })
        expect(vars.groupHasLocation).toBe(true)
        expect(vars.postFilter.postType_in).toEqual(['Event'])
        expect(vars.postFilter.hasLocation).toBe(true)
        expect(vars.postFilter.eventStart_gte).toBeInstanceOf(Date)
      })

      it('asks for groups while they are switched on', () => {
        const variablesFn = wrapper.vm.$options.apollo.mapData.variables.bind(wrapper.vm)
        expect(variablesFn().withGroups).toBe(true)
      })

      // The server refuses Group while groups are off, and during server-side rendering that
      // refusal failed the whole map page.
      it('leaves groups out of the query while they are switched off', () => {
        mocks.$policy = { get: () => false }
        const w = createWrapper()
        const variablesFn = w.vm.$options.apollo.mapData.variables.bind(w.vm)
        expect(variablesFn().withGroups).toBe(false)
      })

      it('includes Group only under the withGroups variable', () => {
        const queryFn = wrapper.vm.$options.apollo.mapData.query.bind(wrapper.vm)
        expect(print(queryFn())).toMatch(
          /Group\(hasLocation: \$groupHasLocation\) @include\(if: \$withGroups\)/,
        )
      })

      it('update treats a missing Group as an empty list, so markers still get drawn', () => {
        const updateFn = wrapper.vm.$options.apollo.mapData.update.bind(wrapper.vm)
        updateFn({ User: otherUsers, Post: posts })
        expect(wrapper.vm.groups).toEqual([])
      })

      it('variables omits eventStart_gte when showPastEvents is true', () => {
        mocks.$route = { path: '/map', query: { showPastEvents: '1' } }
        const w = createWrapper()
        const variablesFn = w.vm.$options.apollo.mapData.variables.bind(w.vm)
        const vars = variablesFn()
        expect(vars.postFilter.eventStart_gte).toBeUndefined()
      })

      it('update sets users, groups, posts and calls addMarkersOnCheckPrepared', () => {
        const spy = jest.spyOn(wrapper.vm, 'addMarkersOnCheckPrepared')
        const updateFn = wrapper.vm.$options.apollo.mapData.update.bind(wrapper.vm)
        updateFn({ User: otherUsers, Group: groups, Post: posts })
        expect(wrapper.vm.users).toBe(otherUsers)
        expect(wrapper.vm.groups).toBe(groups)
        expect(wrapper.vm.posts).toBe(posts)
        expect(spy).toHaveBeenCalled()
      })

      it('update refreshes the existing source instead of re-adding it once already added', () => {
        wrapper.vm.onMapLoad({ map: mapMock })
        wrapper.vm.markers.isSourceAndLayerAdded = true
        const spy = jest.spyOn(wrapper.vm, 'refreshMarkersData')
        const addSpy = jest.spyOn(wrapper.vm, 'addMarkersOnCheckPrepared')
        const updateFn = wrapper.vm.$options.apollo.mapData.update.bind(wrapper.vm)
        updateFn({ User: otherUsers, Group: groups, Post: posts })
        expect(spy).toHaveBeenCalled()
        expect(addSpy).not.toHaveBeenCalled()
      })

      it('detaches the resize handler of the removed map when the Mapbox notice replaces it', async () => {
        wrapper.vm.onMapLoad({ map: mapMock })
        const registered = wrapper.vm.geocoderCollapseHandler
        const removeSpy = jest.spyOn(window, 'removeEventListener')
        await wrapper.setData({ mapboxBlocked: true })
        expect(registered).toEqual(expect.any(Function))
        expect(removeSpy).toHaveBeenCalledWith('resize', registered)
        expect(wrapper.vm.geocoderCollapseHandler).toBeNull()
        removeSpy.mockRestore()
      })

      it('lets the style switcher come off the map that Mapbox hands in after the Mapbox notice replaced it', async () => {
        wrapper.vm.onMapLoad({ map: mapMock })
        const styleSwitcher = mapAddControlMock.mock.calls
          .map((call) => call[0])
          .find(
            (control) => control.onAdd && control.onAdd().className.includes('map-style-switcher'),
          )
        styleSwitcher.onAdd()
        await wrapper.setData({ mapboxBlocked: true })
        expect(wrapper.vm.map).toBeNull()

        const removeEventListener = jest.fn()
        const removedMap = { getContainer: () => ({ removeEventListener }) }
        expect(() => styleSwitcher.onRemove(removedMap)).not.toThrow()
        expect(removeEventListener).toHaveBeenCalledWith('click', expect.any(Function))
      })

      it('still navigates when the Mapbox notice replaces the map during the location lookup', async () => {
        wrapper.vm.onMapLoad({ map: mapMock })
        let resolveQuery
        mocks.$apollo.query.mockReturnValueOnce(
          new Promise((resolve) => {
            resolveQuery = resolve
          }),
        )
        const pending = wrapper.vm.placeEventAtCoordinates({ lat: 1, lng: 2 })

        await wrapper.setData({ mapboxBlocked: true })
        expect(wrapper.vm.map).toBeNull()

        resolveQuery({ data: { queryLocations: [] } })
        await expect(pending).resolves.toBeUndefined()
        expect(mocks.$router.push).toHaveBeenCalledWith(
          expect.objectContaining({ path: '/post/create/event' }),
        )
      })

      it('says the pin could not be looked up, not that a place was not saved, and still opens the form', async () => {
        wrapper.vm.onMapLoad({ map: mapMock })
        mocks.$apollo.query.mockRejectedValueOnce({
          graphQLErrors: [{ extensions: { errorCode: 'LOCATION_SERVICE_UNREACHABLE' } }],
        })
        await wrapper.vm.placeEventAtCoordinates({ lat: 1, lng: 2 })

        expect(mocks.$toast.error).toHaveBeenCalledWith('location.lookupUnreachable')
        expect(mocks.$router.push).toHaveBeenCalledWith(
          expect.objectContaining({ path: '/post/create/event' }),
        )
      })

      describe('when the Mapbox check fails after the map is up', () => {
        beforeEach(async () => {
          wrapper.vm.onMapLoad({ map: mapMock })
          wrapper.vm.markers.isSourceAndLayerAdded = true
          await wrapper.setData({ mapboxBlocked: true })
        })

        it('lets go of the removed map and its marker state', () => {
          expect(wrapper.vm.map).toBeNull()
          expect(wrapper.vm.markers.isSourceAndLayerAdded).toBe(false)
          expect(wrapper.vm.markers.isGeoJSON).toBe(false)
        })

        it('keeps a late apollo result from touching the map, but still takes the data', () => {
          const refreshSpy = jest.spyOn(wrapper.vm, 'refreshMarkersData')
          const addSpy = jest.spyOn(wrapper.vm, 'addMarkersOnCheckPrepared')
          const updateFn = wrapper.vm.$options.apollo.mapData.update.bind(wrapper.vm)
          expect(() => updateFn({ User: otherUsers, Group: groups, Post: posts })).not.toThrow()
          expect(refreshSpy).not.toHaveBeenCalled()
          expect(addSpy).not.toHaveBeenCalled()
          expect(wrapper.vm.users).toBe(otherUsers)
        })
      })

      it('rebuilds the source/layer instead of crashing when refreshMarkersData runs mid-style-switch', async () => {
        // mapbox-gl clears every source/layer synchronously on setStyle(), before
        // the new style's own 'style.load' has rebuilt them — isSourceAndLayerAdded
        // can still read stale-true in that window, so getSource('markers') can
        // legitimately return nothing even though the flag says otherwise.
        wrapper.vm.onMapLoad({ map: mapMock })
        await wrapper.setData({ users: otherUsers, groups, posts })
        wrapper.vm.markers.isSourceAndLayerAdded = true
        mapGetSourceMock.mockReturnValueOnce(undefined)

        wrapper.vm.refreshMarkersData()
        await flushPromises() // flush loadMarkersIconsAndAddMarkers()'s Promise.all().then()

        expect(mapSetDataMock).not.toHaveBeenCalled()
        expect(mapAddSourceMock).toHaveBeenCalledWith('markers', expect.any(Object))
        expect(wrapper.vm.markers.isSourceAndLayerAdded).toBe(true)
      })
    })

    describe('showPastEvents', () => {
      it('defaults to false without a query param', () => {
        expect(wrapper.vm.showPastEvents).toBe(false)
      })

      it('is enabled by the ?showPastEvents=1 deep-link query param', () => {
        mocks.$route = { path: '/map', query: { showPastEvents: '1' } }
        const w = createWrapper()
        expect(w.vm.showPastEvents).toBe(true)
      })

      it('reflects showPastEvents=1 via aria-pressed on the toggle', () => {
        mocks.$route = { path: '/map', query: { showPastEvents: '1' } }
        const w = createWrapper()
        expect(w.find('.map-legend-past-events-toggle').attributes('aria-pressed')).toBe('true')
      })

      it('labels the toggle with the action it performs, not its current state', () => {
        expect(wrapper.find('.map-legend-past-events-toggle').attributes('aria-label')).toBe(
          'map.legend.showPastEvents',
        )

        mocks.$route = { path: '/map', query: { showPastEvents: '1' } }
        const w = createWrapper()
        expect(w.find('.map-legend-past-events-toggle').attributes('aria-label')).toBe(
          'map.legend.hidePastEvents',
        )
      })

      it('adds showPastEvents=1 to the route on click, keeping other query params', async () => {
        mocks.$route = { path: '/map', query: { lat: '52.5' } }
        const w = createWrapper()
        await w.find('.map-legend-past-events-toggle').trigger('click')
        expect(mocks.$router.replace).toHaveBeenCalledWith({
          path: '/map',
          query: { lat: '52.5', showPastEvents: '1' },
        })
      })

      it('removes showPastEvents from the route on click when already enabled', async () => {
        mocks.$route = { path: '/map', query: { lat: '52.5', showPastEvents: '1' } }
        const w = createWrapper()
        await w.find('.map-legend-past-events-toggle').trigger('click')
        expect(mocks.$router.replace).toHaveBeenCalledWith({
          path: '/map',
          query: { lat: '52.5' },
        })
      })
    })

    describe('marker type visibility toggle', () => {
      it('renders a visibility toggle for each marker type', () => {
        const toggles = wrapper.findAll('.map-legend-visibility-toggle')
        expect(toggles.length).toBe(4)
      })

      it('toggles a type in and out of hiddenMarkerTypes', () => {
        expect(wrapper.vm.isMarkerTypeHidden('user')).toBe(false)
        wrapper.vm.toggleMarkerTypeVisibility('user')
        expect(wrapper.vm.isMarkerTypeHidden('user')).toBe(true)
        wrapper.vm.toggleMarkerTypeVisibility('user')
        expect(wrapper.vm.isMarkerTypeHidden('user')).toBe(false)
      })

      it('reflects the hidden state via aria-pressed and toggles it on click', async () => {
        // Marker order in the legend matches markers.types: theUser, user, group, event.
        const userToggle = wrapper.findAll('.map-legend-visibility-toggle').at(1)
        expect(userToggle.attributes('aria-pressed')).toBe('true')

        await userToggle.trigger('click')

        expect(userToggle.attributes('aria-pressed')).toBe('false')
        expect(wrapper.vm.isMarkerTypeHidden('user')).toBe(true)
      })

      it('does not touch the map filter before the layer has been added', async () => {
        wrapper.vm.toggleMarkerTypeVisibility('group')
        await wrapper.vm.$nextTick()
        expect(mapSetFilterMock).not.toHaveBeenCalled()
      })

      it('applies a mapbox layer filter excluding hidden types once the layer exists', async () => {
        wrapper.vm.onMapLoad({ map: mapMock })
        wrapper.vm.markers.isSourceAndLayerAdded = true

        wrapper.vm.toggleMarkerTypeVisibility('group')
        await wrapper.vm.$nextTick()

        expect(mapSetFilterMock).toHaveBeenCalledWith('markers', [
          'in',
          ['get', 'type'],
          ['literal', ['theUser', 'user', 'event']],
        ])
      })

      describe('open popup vs. hiding its own marker type', () => {
        const userFeature = {
          geometry: { coordinates: [10.0, 53.55] },
          properties: { type: 'user', slug: 'bob', id: 'u2', name: 'Bob' },
        }

        beforeEach(() => {
          wrapper.vm.onMapLoad({ map: mapMock })
          wrapper.vm.markers.isSourceAndLayerAdded = true
          // Reopening now also re-resolves the feature against current
          // data (see findCurrentFeature()) — it has to actually be there.
          wrapper.vm.markers.geoJSON = [userFeature]
          wrapper.vm.showPopup([userFeature], { lng: 10.0, lat: 53.55 })
          mapboxgl.__popupInstance.setDOMContent.mockClear()
          mapboxgl.__popupInstance.addTo.mockClear()
        })

        it('closes the open popup when its marker type is hidden', async () => {
          wrapper.vm.toggleMarkerTypeVisibility('user')
          await wrapper.vm.$nextTick()

          expect(mapboxgl.__popupInstance.remove).toHaveBeenCalled()
        })

        it('leaves the open popup alone when a different marker type is hidden', async () => {
          wrapper.vm.toggleMarkerTypeVisibility('group')
          await wrapper.vm.$nextTick()

          expect(mapboxgl.__popupInstance.remove).not.toHaveBeenCalled()
        })

        it('reopens the popup once its marker type becomes visible again', async () => {
          wrapper.vm.toggleMarkerTypeVisibility('user')
          await wrapper.vm.$nextTick()

          wrapper.vm.toggleMarkerTypeVisibility('user')
          await wrapper.vm.$nextTick()

          expect(mapboxgl.__popupInstance.setDOMContent).toHaveBeenCalled()
          expect(mapboxgl.__popupInstance.addTo).toHaveBeenCalledWith(mapMock)
        })

        it('does not reopen the popup if its feature no longer exists in the current data', async () => {
          wrapper.vm.toggleMarkerTypeVisibility('user')
          await wrapper.vm.$nextTick()
          wrapper.vm.markers.geoJSON = []

          wrapper.vm.toggleMarkerTypeVisibility('user')
          await wrapper.vm.$nextTick()

          expect(mapboxgl.__popupInstance.setDOMContent).not.toHaveBeenCalled()
        })

        it('does not reopen a popup that was never auto-closed', async () => {
          wrapper.vm.toggleMarkerTypeVisibility('user')
          await wrapper.vm.$nextTick()
          wrapper.vm.toggleMarkerTypeVisibility('user')
          await wrapper.vm.$nextTick()
          mapboxgl.__popupInstance.setDOMContent.mockClear()
          mapboxgl.__popupInstance.addTo.mockClear()

          // Toggling the same type again now (hide, then show) shouldn't
          // reopen anything a second time — it was already reopened and
          // consumed above.
          wrapper.vm.toggleMarkerTypeVisibility('group')
          await wrapper.vm.$nextTick()
          wrapper.vm.toggleMarkerTypeVisibility('group')
          await wrapper.vm.$nextTick()

          expect(mapboxgl.__popupInstance.setDOMContent).not.toHaveBeenCalled()
        })
      })
    })

    describe('buildMarkersGeoJSON isPast flag', () => {
      // Frozen at midday on the test day (rather than the real current time)
      // so the smallest offsets below (e.g. -1h/-3h) can't drift across a
      // local midnight boundary and break the "still today" assertions —
      // isEventPast() reads the real system clock internally, so the freeze
      // has to cover it too, not just this helper.
      beforeEach(() => {
        const noon = new Date()
        noon.setHours(12, 0, 0, 0)
        jest.useFakeTimers()
        jest.setSystemTime(noon)
      })

      afterEach(() => {
        jest.useRealTimers()
      })

      const hoursFromNow = (h) => new Date(Date.now() + h * 60 * 60 * 1000).toISOString()

      it('marks events with both eventStart and eventEnd in the past as isPast', async () => {
        const pastPost = { ...posts[0], eventStart: hoursFromNow(-48), eventEnd: hoursFromNow(-24) }
        await wrapper.setData({ users: [], groups: [], posts: [pastPost] })
        const geoJSON = wrapper.vm.buildMarkersGeoJSON()
        expect(geoJSON.find((f) => f.properties.type === 'event').properties.isPast).toBe(true)
      })

      it('does not mark a still-running event (eventStart past, eventEnd future) as isPast', async () => {
        // Mirrors the backend's filterEventDates(): an event stays "current"
        // while either boundary is still ahead.
        const ongoingPost = { ...posts[0], eventStart: hoursFromNow(-1), eventEnd: hoursFromNow(1) }
        await wrapper.setData({ users: [], groups: [], posts: [ongoingPost] })
        const geoJSON = wrapper.vm.buildMarkersGeoJSON()
        expect(geoJSON.find((f) => f.properties.type === 'event').properties.isPast).toBe(false)
      })

      it('does not mark an event as isPast while still within the day its eventEnd falls on', async () => {
        // eventEnd already passed as an exact instant, but the event stays
        // "current" through the rest of that calendar day — same grace
        // period as an event with no eventEnd at all.
        const endedTodayPost = {
          ...posts[0],
          eventStart: hoursFromNow(-3),
          eventEnd: hoursFromNow(-1),
        }
        await wrapper.setData({ users: [], groups: [], posts: [endedTodayPost] })
        const geoJSON = wrapper.vm.buildMarkersGeoJSON()
        expect(geoJSON.find((f) => f.properties.type === 'event').properties.isPast).toBe(false)
      })

      it('does not mark future events as isPast', async () => {
        const futurePost = { ...posts[0], eventStart: hoursFromNow(24), eventEnd: hoursFromNow(48) }
        await wrapper.setData({ users: [], groups: [], posts: [futurePost] })
        const geoJSON = wrapper.vm.buildMarkersGeoJSON()
        expect(geoJSON.find((f) => f.properties.type === 'event').properties.isPast).toBe(false)
      })

      it('does not mark dateless events as isPast', async () => {
        const datelessPost = { ...posts[0], eventStart: undefined, eventEnd: undefined }
        await wrapper.setData({ users: [], groups: [], posts: [datelessPost] })
        const geoJSON = wrapper.vm.buildMarkersGeoJSON()
        expect(geoJSON.find((f) => f.properties.type === 'event').properties.isPast).toBe(false)
      })

      it('does not mark an event without eventEnd as isPast while still within its start day', async () => {
        // No eventEnd was ever given (legacy posts) — assumed to run through
        // the rest of the day it started, mirroring the backend fallback.
        const noEndTodayPost = { ...posts[0], eventStart: hoursFromNow(-1), eventEnd: null }
        await wrapper.setData({ users: [], groups: [], posts: [noEndTodayPost] })
        const geoJSON = wrapper.vm.buildMarkersGeoJSON()
        expect(geoJSON.find((f) => f.properties.type === 'event').properties.isPast).toBe(false)
      })

      it('marks an event without eventEnd as isPast once its start day has fully elapsed', async () => {
        const noEndOldPost = { ...posts[0], eventStart: hoursFromNow(-30), eventEnd: null }
        await wrapper.setData({ users: [], groups: [], posts: [noEndOldPost] })
        const geoJSON = wrapper.vm.buildMarkersGeoJSON()
        expect(geoJSON.find((f) => f.properties.type === 'event').properties.isPast).toBe(true)
      })
    })

    describe('beforeDestroy', () => {
      it('removes resize listeners', () => {
        wrapper.vm.onMapLoad({ map: mapMock })
        const spy = jest.spyOn(window, 'removeEventListener')
        const geocoderHandler = wrapper.vm.geocoderCollapseHandler
        wrapper.destroy()
        expect(spy).toHaveBeenCalledWith('resize', wrapper.vm.updateMapPosition)
        expect(spy).toHaveBeenCalledWith('resize', geocoderHandler)
        spy.mockRestore()
      })

      it('removes the open popup and destroys its mounted components, so a route change does not leak them', () => {
        wrapper.vm.onMapLoad({ map: mapMock })
        const destroySpy = jest.spyOn(wrapper.vm, 'destroyPopupComponents')

        wrapper.destroy()

        expect(mapboxgl.__popupInstance.remove).toHaveBeenCalled()
        expect(destroySpy).toHaveBeenCalled()
      })

      it('clears a pending popupScrollTimer', () => {
        jest.useFakeTimers()
        const clearSpy = jest.spyOn(global, 'clearTimeout')
        wrapper.vm.onMapLoad({ map: mapMock })
        wrapper.vm.popupScrollTimer = setTimeout(() => {}, 800)

        wrapper.destroy()

        expect(clearSpy).toHaveBeenCalledWith(wrapper.vm.popupScrollTimer)
        clearSpy.mockRestore()
        jest.useRealTimers()
      })
    })
  })
})
