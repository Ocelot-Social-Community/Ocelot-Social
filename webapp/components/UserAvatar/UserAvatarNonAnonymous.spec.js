import { shallowMount } from '@vue/test-utils'
import Vuex from 'vuex'
import UserAvatarNonAnonymous from './UserAvatarNonAnonymous.vue'

const localVue = global.localVue

const user = { id: 'u1', name: 'Jane Doe', slug: 'jane-doe' }
const group = { id: 'g1', name: 'Test Group', slug: 'test-group' }

const makeStore = (authUser = {}) =>
  new Vuex.Store({
    getters: {
      'auth/user': () => authUser,
    },
  })

const makeApolloMock = (resolveOrReject = 'resolve') => {
  const fn = jest.fn()
  if (resolveOrReject === 'resolve') {
    fn.mockResolvedValue({ data: {} })
  } else {
    fn.mockRejectedValue(new Error('Apollo error'))
  }
  return fn
}

// Renders both slots, as an open OsDropdown would, and keeps the props it got.
const OsDropdownStub = {
  name: 'OsDropdown',
  props: { delay: [Number, Object], beforeOpen: Function, placement: String, offset: Number },
  template: `<div>
    <slot :toggleMenu="() => {}" :closeMenu="() => {}" :hoverListeners="{}" :isOpen="true" />
    <slot name="content" :isOpen="true" />
  </div>`,
}

const Wrapper = ({ apolloQuery = makeApolloMock(), groupProp = null, authUser = {} } = {}) =>
  shallowMount(UserAvatarNonAnonymous, {
    localVue,
    store: makeStore(authUser),
    propsData: { user, group: groupProp },
    mocks: {
      $t: jest.fn((t) => t),
      $i18n: { locale: jest.fn(() => 'en') },
      $apollo: { query: apolloQuery },
    },
    stubs: { NuxtLink: true, OsDropdown: OsDropdownStub },
  })

describe('UserAvatarNonAnonymous', () => {
  describe('mounted()', () => {
    it('pre-fetches group data when group has an id', () => {
      const apolloQuery = makeApolloMock()
      Wrapper({ apolloQuery, groupProp: group })
      expect(apolloQuery).toHaveBeenCalledWith(expect.objectContaining({ variables: { id: 'g1' } }))
    })

    it('does not query when group prop is absent', () => {
      const apolloQuery = makeApolloMock()
      Wrapper({ apolloQuery, groupProp: null })
      expect(apolloQuery).not.toHaveBeenCalled()
    })
  })

  describe('groupLink computed', () => {
    it('returns null when group has no id', () => {
      const wrapper = Wrapper({ groupProp: { name: 'No ID' } })
      expect(wrapper.vm.groupLink).toBeNull()
    })

    it('returns route object when group has id and slug', () => {
      const wrapper = Wrapper({ groupProp: group })
      expect(wrapper.vm.groupLink).toEqual({
        name: 'groups-id-slug',
        params: { id: 'g1', slug: 'test-group' },
      })
    })
  })

  describe('loading before it opens', () => {
    const dropdowns = (wrapper) => wrapper.findAllComponents(OsDropdownStub)

    it('gives the user dropdown the delay and the loading of the user', async () => {
      const apolloQuery = makeApolloMock()
      const wrapper = Wrapper({ apolloQuery })
      const userDropdown = dropdowns(wrapper).at(0)

      expect(userDropdown.props('delay')).toEqual({ open: 500, close: 300 })
      await userDropdown.props('beforeOpen')()
      expect(apolloQuery).toHaveBeenCalledWith(expect.objectContaining({ variables: { id: 'u1' } }))
    })

    it('gives the group dropdown the loading of the group', async () => {
      const apolloQuery = makeApolloMock()
      const wrapper = Wrapper({ apolloQuery, groupProp: group })
      apolloQuery.mockClear()

      await dropdowns(wrapper).at(1).props('beforeOpen')()
      expect(apolloQuery).toHaveBeenCalledWith(expect.objectContaining({ variables: { id: 'g1' } }))
    })

    it('fails along with the query, so it does not open', async () => {
      const apolloQuery = makeApolloMock('reject')
      const wrapper = Wrapper({ apolloQuery })

      await expect(dropdowns(wrapper).at(0).props('beforeOpen')()).rejects.toThrow('Apollo error')
    })
  })

  describe('dateTime slot', () => {
    const mountWithSlot = (dateTimeProp) =>
      shallowMount(UserAvatarNonAnonymous, {
        localVue,
        store: makeStore(),
        propsData: { user, group: null, dateTime: dateTimeProp },
        mocks: {
          $t: jest.fn((t) => t),
          $i18n: { locale: jest.fn(() => 'en') },
          $apollo: { query: makeApolloMock() },
        },
        stubs: { NuxtLink: true, OsDropdown: OsDropdownStub },
        slots: { dateTime: '<span class="edit-hint">edited</span>' },
      })

    it('renders slot content when dateTime prop is provided', () => {
      const wrapper = mountWithSlot('2024-01-01T00:00:00Z')
      expect(wrapper.find('.edit-hint').exists()).toBe(true)
    })

    it('does not render slot content when dateTime prop is absent', () => {
      const wrapper = mountWithSlot(null)
      expect(wrapper.find('.edit-hint').exists()).toBe(false)
    })
  })
})
