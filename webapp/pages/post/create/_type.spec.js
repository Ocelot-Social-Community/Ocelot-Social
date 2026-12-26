import Vue from 'vue'
import { mount } from '@vue/test-utils'
import create, { __resetSharedDraftForTests, __resetCancelReturnPathForTests } from './_type.vue'
import Vuex from 'vuex'
import { UNSAVED_CHANGES } from '~/mixins/blockReloadWhileUnsaved'
import confirmLeaveIfUnsavedChanges, {
  LEAVE_CONFIRMED,
} from '~/mixins/confirmLeaveIfUnsavedChanges'
import { reloadBlockers } from '~/utils/reloadGuard'

const localVue = global.localVue

describe('create.vue', () => {
  let wrapper
  let routerReplace
  let mocks

  const makeMocks = ({ type = 'article', query = {}, groupsEnabled = true } = {}) => ({
    $t: jest.fn((key) => key),
    $policy: { get: (key) => key === 'groupsEnabled' && groupsEnabled },
    $route: {
      path: `/post/create/${type}`,
      params: { type },
      query,
    },
    $router: {
      replace: routerReplace,
    },
    $i18n: { locale: () => 'en' },
    $toast: { error: jest.fn(), success: jest.fn() },
  })

  const stubs = {
    ContributionForm: true,
    'os-menu': true,
    'os-menu-item': true,
    'nuxt-link': true,
    'os-button': true,
    'os-icon': true,
  }

  const currentUser = { id: 'u1', name: 'Current User', slug: 'current-user' }

  const store = new Vuex.Store({
    getters: {
      'auth/user': () => currentUser,
    },
  })

  const Wrapper = (customMocks = mocks) => {
    return mount(create, { mocks: customMocks, localVue, stubs, store })
  }

  // The page is left for `path`: by the time it is destroyed, the route is the new one.
  const leaveTo = (page, path) => {
    const route = page.vm.$route
    const previous = route.path
    route.path = path
    page.destroy()
    route.path = previous
  }

  beforeEach(() => {
    routerReplace = jest.fn()
    mocks = makeMocks()
    __resetSharedDraftForTests()
    __resetCancelReturnPathForTests()
  })

  describe('mount', () => {
    it('renders', () => {
      wrapper = Wrapper()
      expect(wrapper.findComponent({ name: 'ContributionForm' }).exists()).toBe(true)
    })

    it('does not strip a preserved groupId from the URL on mount', () => {
      mocks = makeMocks({ query: { groupId: 'g1' } })
      wrapper = Wrapper()
      expect(routerReplace).not.toHaveBeenCalled()
    })

    it('seeds draft.groupId from the URL query on first-time arrival', () => {
      mocks = makeMocks({ query: { groupId: 'g1' } })
      wrapper = Wrapper()
      expect(wrapper.vm.draft.groupId).toBe('g1')
    })

    it('ignores a URL groupId while groups are switched off', () => {
      mocks = makeMocks({ query: { groupId: 'g1' }, groupsEnabled: false })
      wrapper = Wrapper()
      expect(wrapper.vm.draft.groupId).toBe(null)
    })

    it('does not overwrite an existing draft.groupId with a stale URL query', () => {
      mocks = makeMocks()
      const first = Wrapper()
      first.vm.draft.groupId = 'g2'
      first.destroy()
      mocks = makeMocks({ query: { groupId: 'g1' } })
      const second = Wrapper()
      expect(second.vm.draft.groupId).toBe('g2')
    })

    it('seeds draft.eventLocationName from ?lat=&lng=&locationName=&locationId= on first-time arrival', () => {
      mocks = makeMocks({
        type: 'event',
        query: {
          lat: '52.5',
          lng: '13.4',
          locationName: 'Alexanderplatz, Berlin',
          locationId: 'poi.1',
        },
      })
      wrapper = Wrapper()
      expect(wrapper.vm.draft.eventLocationName).toEqual({
        label: 'Alexanderplatz, Berlin',
        value: 'Alexanderplatz, Berlin',
        id: 'poi.1',
        lat: 52.5,
        lng: 13.4,
      })
    })

    it('seeds draft.eventLocationName with an empty label when the map pin tool found no address', () => {
      mocks = makeMocks({ type: 'event', query: { lat: '52.5', lng: '13.4' } })
      wrapper = Wrapper()
      expect(wrapper.vm.draft.eventLocationName).toEqual({
        label: '',
        value: '',
        id: null,
        lat: 52.5,
        lng: 13.4,
      })
    })

    it('does not seed eventLocationName without both lat and lng in the URL', () => {
      mocks = makeMocks({ type: 'event', query: { lat: '52.5' } })
      wrapper = Wrapper()
      expect(wrapper.vm.draft.eventLocationName).toBe('')
    })

    it('does not overwrite an existing draft.eventLocationName with a stale URL query', () => {
      mocks = makeMocks({ type: 'event' })
      const first = Wrapper()
      first.vm.draft.eventLocationName = { label: 'Kept', value: 'Kept', id: null, lat: 1, lng: 1 }
      first.destroy()
      mocks = makeMocks({ type: 'event', query: { lat: '52.5', lng: '13.4' } })
      const second = Wrapper()
      expect(second.vm.draft.eventLocationName).toEqual({
        label: 'Kept',
        value: 'Kept',
        id: null,
        lat: 1,
        lng: 1,
      })
    })

    it('passes the draft into ContributionForm via externalFormData', () => {
      wrapper = Wrapper()
      const form = wrapper.findComponent({ name: 'ContributionForm' })
      expect(form.props('externalFormData')).toBe(wrapper.vm.draft)
    })
  })

  describe('scrolling to the location section on arrival via the map pin tool', () => {
    // A real ContributionForm pulls in LocationPickerMap/mapbox-gl and needs a
    // MAPBOX_TOKEN — this minimal stub renders just enough (the same class
    // ContributionForm puts on its LocationPickerMap wrapper) for
    // scrollIntoView() to have something to find and act on.
    const stubsWithLocationField = {
      ...stubs,
      ContributionForm: { template: '<div class="location-picker-map-field"></div>' },
    }

    let scrollIntoViewSpy

    beforeEach(() => {
      scrollIntoViewSpy = jest.fn()
      Element.prototype.scrollIntoView = scrollIntoViewSpy
    })

    afterEach(() => {
      delete Element.prototype.scrollIntoView
    })

    it('sets seededLocationFromMapPin and scrolls the location section into view', async () => {
      mocks = makeMocks({ type: 'event', query: { lat: '52.5', lng: '13.4' } })
      wrapper = mount(create, { mocks, localVue, stubs: stubsWithLocationField, store })
      expect(wrapper.vm.seededLocationFromMapPin).toBe(true)

      await wrapper.vm.$nextTick()
      await wrapper.vm.$nextTick()

      expect(scrollIntoViewSpy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' })
    })

    it('does not scroll on a normal arrival without ?lat=&lng=', async () => {
      mocks = makeMocks({ type: 'event' })
      wrapper = mount(create, { mocks, localVue, stubs: stubsWithLocationField, store })
      expect(wrapper.vm.seededLocationFromMapPin).toBe(false)

      await wrapper.vm.$nextTick()
      await wrapper.vm.$nextTick()

      expect(scrollIntoViewSpy).not.toHaveBeenCalled()
    })

    it('does not scroll again on a remount that reuses the already-seeded shared draft', async () => {
      mocks = makeMocks({ type: 'event', query: { lat: '52.5', lng: '13.4' } })
      const first = mount(create, { mocks, localVue, stubs: stubsWithLocationField, store })
      await first.vm.$nextTick()
      await first.vm.$nextTick()
      first.destroy()
      scrollIntoViewSpy.mockClear()

      mocks = makeMocks({ type: 'event', query: { lat: '52.5', lng: '13.4' } })
      const second = mount(create, { mocks, localVue, stubs: stubsWithLocationField, store })
      expect(second.vm.seededLocationFromMapPin).toBe(false)

      await second.vm.$nextTick()
      await second.vm.$nextTick()

      expect(scrollIntoViewSpy).not.toHaveBeenCalled()
    })
  })

  describe('post-in selector UI', () => {
    it('renders the personal profile link when no group is selected', () => {
      wrapper = Wrapper()
      const link = wrapper.find('[data-test="post-in-link"]')
      expect(link.exists()).toBe(true)
      expect(link.text()).toBe('Current User')
    })

    it('shows the selected group name when a group is chosen', async () => {
      wrapper = Wrapper()
      wrapper.setData({
        myGroups: [{ id: 'g1', name: 'Some Group', slug: 'some-group' }],
      })
      wrapper.vm.draft.groupId = 'g1'
      await wrapper.vm.$nextTick()
      const link = wrapper.find('[data-test="post-in-link"]')
      expect(link.text()).toBe('Some Group')
    })

    it('shows the group icon in the trigger when a group is selected', async () => {
      wrapper = Wrapper()
      expect(wrapper.find('[data-test="post-in-trigger-icon"]').exists()).toBe(false)
      wrapper.setData({
        myGroups: [{ id: 'g1', name: 'Some Group', slug: 'some-group' }],
      })
      wrapper.vm.draft.groupId = 'g1'
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[data-test="post-in-trigger-icon"]').exists()).toBe(true)
    })

    it('renders a native select overlay with all context options', async () => {
      wrapper = Wrapper()
      wrapper.setData({
        myGroups: [
          { id: 'g1', name: 'One', slug: 'one' },
          { id: 'g2', name: 'Two', slug: 'two' },
        ],
      })
      await wrapper.vm.$nextTick()
      const select = wrapper.find('[data-test="post-in-select"]')
      expect(select.exists()).toBe(true)
      const options = select.findAll('option')
      expect(options).toHaveLength(3)
      expect(options.at(0).attributes('value')).toBe('')
      expect(options.at(1).attributes('value')).toBe('g1')
      expect(options.at(2).attributes('value')).toBe('g2')
    })

    it('does not render a nuxt-link to the profile — the selector is the only entry point', () => {
      wrapper = Wrapper()
      expect(wrapper.findComponent({ name: 'NuxtLink' }).exists()).toBe(false)
    })

    it('reflects the current draft.groupId as the select value', async () => {
      wrapper = Wrapper()
      wrapper.setData({
        myGroups: [{ id: 'g1', name: 'One' }],
      })
      wrapper.vm.draft.groupId = 'g1'
      await wrapper.vm.$nextTick()
      expect(wrapper.find('[data-test="post-in-select"]').element.value).toBe('g1')
    })

    it('clears a stale/unauthorized draft.groupId once myGroups resolves without a match', async () => {
      // Simulates ?groupId=secret — the URL-seeded id, but the user isn't
      // actually a member of that group. When myGroups resolves without
      // the id, the draft must be cleared so the submit can't smuggle it.
      mocks = makeMocks({ type: 'article', query: { groupId: 'secret' } })
      wrapper = Wrapper()
      expect(wrapper.vm.draft.groupId).toBe('secret')
      wrapper.setData({
        myGroups: [{ id: 'g1', name: 'Legit Group One' }],
      })
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.draft.groupId).toBeNull()
      expect(routerReplace).toHaveBeenCalledWith({
        path: '/post/create/article',
        query: {},
      })
    })

    it('keeps draft.groupId when myGroups contains a matching entry', async () => {
      mocks = makeMocks({ type: 'article', query: { groupId: 'g1' } })
      wrapper = Wrapper()
      wrapper.setData({
        myGroups: [{ id: 'g1', name: 'Legit Group One' }],
      })
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.draft.groupId).toBe('g1')
    })

    it('re-syncs the native select value once async myGroups arrive (URL ?groupId=g1 case)', async () => {
      // Simulate arriving with ?groupId=g1 while Apollo has not yet resolved.
      // Initially the <option value="g1"> does not exist, so the native select
      // silently defaults to the first option ("") — we verify the watcher
      // corrects the DOM value once the group option appears.
      mocks = makeMocks({ type: 'article', query: { groupId: 'g1' } })
      wrapper = Wrapper()
      const select = wrapper.find('[data-test="post-in-select"]').element
      expect(select.value).toBe('')
      wrapper.setData({
        myGroups: [{ id: 'g1', name: 'Group One' }],
      })
      await wrapper.vm.$nextTick()
      await wrapper.vm.$nextTick()
      expect(select.value).toBe('g1')
    })
  })

  describe('switchPostType', () => {
    it('navigates to the new type while preserving draft.groupId', () => {
      mocks = makeMocks({ type: 'article', query: { groupId: 'g1' } })
      wrapper = Wrapper()
      wrapper.vm.switchPostType(null, { route: { type: 'event' } })
      expect(routerReplace).toHaveBeenCalledWith({
        path: '/post/create/event',
        query: { groupId: 'g1' },
      })
    })

    it('navigates without groupId when none is selected', () => {
      wrapper = Wrapper()
      wrapper.vm.switchPostType(null, { route: { type: 'event' } })
      expect(routerReplace).toHaveBeenCalledWith({
        path: '/post/create/event',
        query: {},
      })
    })

    it('is a no-op when the new type matches the current one', () => {
      wrapper = Wrapper()
      wrapper.vm.switchPostType(null, { route: { type: 'article' } })
      expect(routerReplace).not.toHaveBeenCalled()
    })

    // Deliberately NOT a change on its own here — unlike
    // pages/post/edit/_id.vue's identical switch (nothing is saved yet in
    // the create flow, so the type alone doesn't carry that same weight).
    // Only what's actually typed afterwards makes it dirty, via dirtyFields
    // etc. mirrored into sharedDraftIsDirty as usual.
    it('does not mark hasUnsavedChanges just from switching type', () => {
      wrapper = Wrapper()
      wrapper.vm.switchPostType(null, { route: { type: 'event' } })
      expect(wrapper.vm.hasUnsavedChanges()).toBe(false)
    })
  })

  describe('draft persistence across page remount', () => {
    it('shares full draft (content + selected group) between two page instances', () => {
      mocks = makeMocks({ type: 'article', query: { groupId: 'g1' } })
      const first = Wrapper()
      first.vm.draft.title = 'Half-written draft'
      first.vm.draft.eventVenue = 'Some venue'
      first.vm.draft.categoryIds = ['cat-1', 'cat-2']
      first.destroy()

      mocks = makeMocks({ type: 'event', query: { groupId: 'g1' } })
      const second = Wrapper()
      expect(second.vm.draft.title).toBe('Half-written draft')
      expect(second.vm.draft.eventVenue).toBe('Some venue')
      expect(second.vm.draft.categoryIds).toEqual(['cat-1', 'cat-2'])
      expect(second.vm.draft.groupId).toBe('g1')
    })

    it('resets the shared draft when leaving the post-create flow', () => {
      wrapper = Wrapper()
      wrapper.vm.draft.title = 'Abandoned draft'
      wrapper.vm.draft.groupId = 'g1'
      leaveTo(wrapper, '/some/other/page')

      const fresh = Wrapper()
      expect(fresh.vm.draft.title).toBe('')
      expect(fresh.vm.draft.groupId).toBeNull()
    })

    it('keeps the shared draft when navigating within the post-create flow', () => {
      wrapper = Wrapper()
      wrapper.vm.draft.title = 'Still editing'
      wrapper.vm.draft.groupId = 'g1'
      leaveTo(wrapper, '/post/create/event')

      const fresh = Wrapper()
      expect(fresh.vm.draft.title).toBe('Still editing')
      expect(fresh.vm.draft.groupId).toBe('g1')
    })

    // A later guard calls leaving off (logging out, while staying in a running video call): the
    // page stays, and so does its draft — a type switch afterwards still has it.
    it('keeps the shared draft when leaving is called off after the page let it go', () => {
      wrapper = Wrapper()
      wrapper.vm.draft.title = 'Still editing'
      wrapper
        .findComponent({ name: 'ContributionForm' })
        .vm.$emit('has-unsaved-changes-change', true)
      const next = jest.fn()
      // Every beforeRouteLeave of the page: the mixin's and, if it has one, its own.
      const hooks = [confirmLeaveIfUnsavedChanges.beforeRouteLeave, create.beforeRouteLeave]
      for (const leave of hooks.filter(Boolean)) {
        leave.call(wrapper.vm, { path: '/logout', params: { [LEAVE_CONFIRMED]: true } }, {}, next)
      }
      expect(next).toHaveBeenCalled()
      leaveTo(wrapper, '/post/create/event')

      const fresh = Wrapper()
      expect(fresh.vm.draft.title).toBe('Still editing')
      expect(fresh.vm.hasUnsavedChanges()).toBe(true)
    })

    // The actual regression this guards against: dirtyFields/
    // locationChangedByUser/imageChangedByUser live on ContributionForm's
    // own instance, not in sharedDraft — switching type remounts
    // ContributionForm (same as the draft-content tests above), which would
    // silently reset them to "nothing changed" even though sharedDraft's
    // actual content survived. Without sharedDraftState mirroring this
    // across the remount, "edit a field → switch type → leave" would
    // discard the draft without ever asking, since
    // confirmLeaveIfUnsavedChanges calls this exact method to decide.
    it('keeps hasUnsavedChanges true across the remount caused by switching type mid-flow', () => {
      const first = Wrapper()
      first.findComponent({ name: 'ContributionForm' }).vm.$emit('has-unsaved-changes-change', true)
      first.destroy()

      const second = Wrapper()
      expect(second.vm.hasUnsavedChanges()).toBe(true)
    })

    // The draft blocks a reload itself: the fresh ContributionForm after a type switch knows
    // nothing of what was typed before it, and between the old page and the new one (an out-in
    // page transition) no page or form is mounted at all.
    it('holds back a reload for the draft across that remount, until it is clean again', () => {
      // A store of its own: the pages the other tests leave mounted block on the shared one.
      const ownStore = new Vuex.Store({ getters: { 'auth/user': () => currentUser } })
      const mountOwn = () => mount(create, { mocks, localVue, stubs, store: ownStore })
      const first = mountOwn()
      first.findComponent({ name: 'ContributionForm' }).vm.$emit('has-unsaved-changes-change', true)
      first.destroy()
      // The gap of the transition: nothing of the page is mounted.
      expect(reloadBlockers(ownStore)).toEqual([UNSAVED_CHANGES])

      const second = mountOwn()
      expect(reloadBlockers(ownStore)).toEqual([UNSAVED_CHANGES])

      second
        .findComponent({ name: 'ContributionForm' })
        .vm.$emit('has-unsaved-changes-change', false)
      expect(reloadBlockers(ownStore)).toEqual([])
      second.destroy()
    })

    it('resets hasUnsavedChanges once the user actually leaves the post-create flow', () => {
      wrapper = Wrapper()
      wrapper
        .findComponent({ name: 'ContributionForm' })
        .vm.$emit('has-unsaved-changes-change', true)
      leaveTo(wrapper, '/some/other/page')

      const fresh = Wrapper()
      expect(fresh.vm.hasUnsavedChanges()).toBe(false)
    })

    it('keeps hasUnsavedChanges true when only navigating within the post-create flow', () => {
      wrapper = Wrapper()
      wrapper
        .findComponent({ name: 'ContributionForm' })
        .vm.$emit('has-unsaved-changes-change', true)
      leaveTo(wrapper, '/post/create/event')

      const fresh = Wrapper()
      expect(fresh.vm.hasUnsavedChanges()).toBe(true)
    })

    it('does not leak draft state across server-side renders', () => {
      // On the server a single Node.js process serves many requests; a
      // module-scoped sharedDraft would leak user A's typed data into user
      // B's initial HTML. acquireDraft() gates on process.server to hand out
      // fresh drafts server-side.
      const first = Wrapper()
      first.vm.draft.title = 'User A was drafting this'
      first.vm.draft.groupId = 'users-a-group'
      first.destroy()

      const original = process.server
      process.server = true
      try {
        const serverRender = Wrapper()
        expect(serverRender.vm.draft.title).toBe('')
        expect(serverRender.vm.draft.groupId).toBeNull()
      } finally {
        process.server = original
      }
    })

    it('preserves event-only fields when switching from article to event and back', () => {
      mocks = makeMocks({ type: 'article' })
      const articleBeforeSwitch = Wrapper()
      articleBeforeSwitch.vm.draft.title = 'Keep me'
      articleBeforeSwitch.vm.draft.eventVenue = 'Berlin HQ'
      articleBeforeSwitch.vm.draft.eventIsOnline = true
      articleBeforeSwitch.destroy()

      mocks = makeMocks({ type: 'event' })
      const asEvent = Wrapper()
      expect(asEvent.vm.draft.eventVenue).toBe('Berlin HQ')
      expect(asEvent.vm.draft.eventIsOnline).toBe(true)
      asEvent.vm.draft.eventStart = '2026-06-01T12:00:00'
      asEvent.destroy()

      mocks = makeMocks({ type: 'article' })
      const backToArticle = Wrapper()
      expect(backToArticle.vm.draft.title).toBe('Keep me')
      expect(backToArticle.vm.draft.eventStart).toBe('2026-06-01T12:00:00')
    })
  })

  describe('cancelReturnPath ("Cancel" target)', () => {
    it('is passed through to ContributionForm as cancel-to', () => {
      const enter = create.beforeRouteEnter
      const next = jest.fn()
      enter({}, { fullPath: '/newsfeed' }, next)
      expect(next).toHaveBeenCalled()

      wrapper = Wrapper()
      expect(wrapper.findComponent({ name: 'ContributionForm' }).props('cancelTo')).toBe(
        '/newsfeed',
      )
    })

    it('falls back to "/" when there is no real referrer (e.g. a fresh direct load)', () => {
      const enter = create.beforeRouteEnter
      const next = jest.fn()
      // Vue Router's own START_LOCATION has no fullPath worth keeping.
      enter({}, {}, next)

      wrapper = Wrapper()
      expect(wrapper.findComponent({ name: 'ContributionForm' }).props('cancelTo')).toBe('/')
    })

    // The actual reason this needs to be module-level rather than plain
    // data() — see cancelReturnPath's own doc comment: switchPostType does a
    // real $router.replace, which remounts this page (same as the draft
    // persistence tests above), but beforeRouteEnter itself does not re-fire
    // for it (same matched route, only :type changes).
    it('survives the remount caused by switching type mid-flow', () => {
      const enter = create.beforeRouteEnter
      enter({}, { fullPath: '/groups/g1/slug' }, jest.fn())

      const first = Wrapper()
      first.destroy()

      const second = Wrapper()
      expect(second.findComponent({ name: 'ContributionForm' }).props('cancelTo')).toBe(
        '/groups/g1/slug',
      )
    })

    it('is cleared once the user actually leaves the post-create flow', () => {
      const enter = create.beforeRouteEnter
      enter({}, { fullPath: '/groups/g1/slug' }, jest.fn())

      wrapper = Wrapper()
      leaveTo(wrapper, '/some/other/page')

      const fresh = Wrapper()
      expect(fresh.findComponent({ name: 'ContributionForm' }).props('cancelTo')).toBeNull()
    })
  })

  describe('onSelectChange', () => {
    it('sets draft.groupId and syncs the URL query when a group is picked', () => {
      wrapper = Wrapper()
      wrapper.vm.onSelectChange({ target: { value: 'g1' } })
      expect(wrapper.vm.draft.groupId).toBe('g1')
      expect(routerReplace).toHaveBeenCalledWith({
        path: '/post/create/article',
        query: { groupId: 'g1' },
      })
    })

    it('clears draft.groupId and strips the URL query when Personal profile is picked', () => {
      mocks = makeMocks({ type: 'article', query: { groupId: 'g1' } })
      wrapper = Wrapper()
      wrapper.vm.onSelectChange({ target: { value: '' } })
      expect(wrapper.vm.draft.groupId).toBeNull()
      expect(routerReplace).toHaveBeenCalledWith({
        path: '/post/create/article',
        query: {},
      })
    })

    it('skips the router replace when the URL already matches', () => {
      mocks = makeMocks({ type: 'article', query: { groupId: 'g1' } })
      wrapper = Wrapper()
      wrapper.vm.onSelectChange({ target: { value: 'g1' } })
      expect(routerReplace).not.toHaveBeenCalled()
    })
  })

  describe('selectedGroup', () => {
    // Mutate draft.groupId directly instead of spreading into a new object:
    // the page relies on the module-scoped `sharedDraft` staying the same
    // reference across remounts. A spread would break that contract silently.
    it('resolves to the matching group from myGroups', async () => {
      wrapper = Wrapper()
      wrapper.setData({
        myGroups: [
          { id: 'g1', name: 'Group One' },
          { id: 'g2', name: 'Group Two' },
        ],
      })
      wrapper.vm.draft.groupId = 'g2'
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.selectedGroup).toEqual({ id: 'g2', name: 'Group Two' })
    })

    it('is null when draft.groupId is not set', () => {
      wrapper = Wrapper()
      expect(wrapper.vm.selectedGroup).toBeNull()
    })

    it('is null when draft.groupId does not match any known group', async () => {
      wrapper = Wrapper()
      wrapper.setData({
        myGroups: [{ id: 'g1', name: 'Group One' }],
      })
      wrapper.vm.draft.groupId = 'g-unknown'
      await wrapper.vm.$nextTick()
      expect(wrapper.vm.selectedGroup).toBeNull()
    })
  })

  describe('groups switched off while a draft names a group', () => {
    it('drops the group from a draft that survived a remount, and from the URL', () => {
      const first = Wrapper()
      first.vm.draft.groupId = 'g1'
      first.destroy()
      routerReplace.mockClear()

      mocks = makeMocks({ query: { groupId: 'g1' }, groupsEnabled: false })
      wrapper = Wrapper()

      expect(wrapper.vm.draft.groupId).toBe(null)
      expect(routerReplace).toHaveBeenCalledWith({ path: '/post/create/article', query: {} })
    })

    it('drops it when groups are switched off live', async () => {
      const policy = Vue.observable({ groupsEnabled: true })
      mocks = makeMocks({ query: { groupId: 'g1' } })
      mocks.$policy = { get: (key) => key === 'groupsEnabled' && policy.groupsEnabled }
      wrapper = Wrapper()
      expect(wrapper.vm.draft.groupId).toBe('g1')

      policy.groupsEnabled = false
      await wrapper.vm.$nextTick()

      expect(wrapper.vm.draft.groupId).toBe(null)
      expect(routerReplace).toHaveBeenCalledWith({ path: '/post/create/article', query: {} })
    })
  })

  describe('apollo myGroups', () => {
    const { skip } = create.apollo.myGroups

    // The server refuses Group while groups are off, and during server-side rendering that
    // refusal failed every /post/create page.
    it('skips the query while groups are switched off', () => {
      expect(skip.call({ groupsEnabled: false })).toBe(true)
    })

    it('runs the query while groups are switched on', () => {
      expect(skip.call({ groupsEnabled: true })).toBe(false)
    })
  })
})
