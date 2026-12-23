<template>
  <div>
    <div class="ds-my-small">
      <h1 class="ds-heading ds-heading-h1">
        {{ heading }}
      </h1>
      <h2 class="ds-heading ds-heading-h2 post-in-line">
        {{ $t('contribution.postIn') }}
        <span class="post-in-select-wrapper">
          <span class="post-in-trigger" aria-hidden="true">
            <os-icon
              v-if="selectedGroup"
              class="post-in-trigger-icon"
              data-test="post-in-trigger-icon"
              :icon="icons.group"
            />
            <span class="post-in-link" data-test="post-in-link">{{ contextName }}</span>
            <span class="post-in-caret-icon">▾</span>
          </span>
          <select
            ref="postInSelect"
            class="post-in-select-overlay"
            data-test="post-in-select"
            :value="draft.groupId || ''"
            :aria-label="$t('contribution.postIn')"
            @change="onSelectChange($event)"
          >
            <option value="">{{ $t('contribution.postInPersonalProfile') }}</option>
            <option v-for="g in myGroups" :key="g.id" :value="g.id">
              {{ $t('contribution.postInGroupOption', { name: g.name }) }}
            </option>
          </select>
        </span>
      </h2>
    </div>
    <div class="ds-my-large"></div>
    <div class="ds-flex ds-flex-gap-small post-create-layout">
      <div class="post-create-layout__sidebar">
        <os-menu :routes="routes" link-tag="router-link">
          <os-menu-item
            @click.prevent="switchPostType($event, item)"
            slot="menuitem"
            slot-scope="item"
            :route="item.route"
          >
            {{ item.route.name }}
          </os-menu-item>
        </os-menu>
      </div>
      <div class="post-create-layout__main">
        <transition name="slide-up" appear>
          <contribution-form
            :group="selectedGroup"
            :post-type="type === 'event' ? 'Event' : 'Article'"
            :externalFormData="draft"
            :cancel-to="cancelReturnPath"
            @has-unsaved-changes-change="onContributionFormUnsavedChangesChange"
          />
        </transition>
      </div>
    </div>
    <confirm-modal
      v-if="showLeaveConfirmModal"
      :modalData="leaveConfirmModalData"
      @close="showLeaveConfirmModal = false"
    />
  </div>
</template>

<script>
import Vue from 'vue'
import { OsIcon, OsMenu, OsMenuItem } from '@ocelot-social/ui'
import { mapGetters } from 'vuex'
import { iconRegistry } from '~/utils/iconRegistry'
import { myGroupsForPostCreation } from '~/graphql/groups'
import ContributionForm from '~/components/ContributionForm/ContributionForm'
import ConfirmModal from '~/components/Modal/ConfirmModal'
import confirmLeaveIfUnsavedChanges from '~/mixins/confirmLeaveIfUnsavedChanges'
import { UNSAVED_CHANGES } from '~/mixins/blockReloadWhileUnsaved'
import { registerReloadBlocker } from '~/utils/reloadGuard'

const buildEmptyDraft = () => ({
  title: '',
  content: '',
  image: null,
  imageAspectRatio: null,
  imageType: null,
  imageBlurred: false,
  imageUpload: null,
  categoryIds: [],
  eventStart: null,
  eventEnd: null,
  eventLocation: '',
  eventLocationName: '',
  eventVenue: '',
  eventIsOnline: false,
  groupId: null,
})

// Module-level draft cache. Nuxt remounts this page when the :type param
// changes, which would normally wipe the draft. Hoisting it to module scope
// lets the same object survive the remount. It is reset in destroyed once the
// user has really left /post/create/* (see leftTheFlow).
//
// SSR NOTE: this module lives inside the Node.js process that serves all
// requests. Caching across requests on the server would leak draft state
// between users — so on the server we always hand out a fresh draft.
// The client-side shared instance only gets populated the first time
// acquireDraft() runs in the browser.
let sharedDraft = null

// Mirrors ContributionForm's own hasUnsavedChanges across the remount that
// switching the article/event type causes (see switchPostType) — that
// remount destroys and recreates ContributionForm, wiping its
// dirtyFields/locationChangedByUser/imageChangedByUser (plain instance
// data), even though sharedDraft's actual content survives untouched.
// Without this, "edit a field → switch type → try to leave" would silently
// discard the draft: hasUnsavedChanges() below would read false from the
// fresh instance, confirmLeaveIfUnsavedChanges wouldn't ask, and
// leaving would clear sharedDraft right along with it. Kept in
// sync via ContributionForm's own has-unsaved-changes-change event (see the
// template) — switching type on its own does NOT set this directly (unlike
// pages/post/edit/_id.vue's identical switch): nothing is saved yet here,
// so the type alone doesn't carry that same weight, only what's actually
// typed does. Reset alongside sharedDraft itself below and in
// __resetSharedDraftForTests. Observable, as the reload guard watches it: a
// reload held back for the draft happens once it is saved or undone.
const sharedDraftState = Vue.observable({ isDirty: false })

// The draft holds back a reload through a blocker of its own, registered once
// per store and never removed: a blocker of the page instance (or of
// ContributionForm) is gone between the old and the new page of a type switch
// — the page transition is out-in — and a reload waiting for the draft would
// happen right in that gap. Blocking only while sharedDraftState.isDirty, it
// is free again once the draft is saved or discarded.
const storesBlockedForDraft = new WeakSet()
const blockReloadForDraft = (store) => {
  if (!store || storesBlockedForDraft.has(store)) return
  storesBlockedForDraft.add(store)
  registerReloadBlocker(store, UNSAVED_CHANGES, { isBlocking: () => sharedDraftState.isDirty })
}

const acquireDraft = () => {
  if (process.server) return buildEmptyDraft()
  if (!sharedDraft) sharedDraft = buildEmptyDraft()
  return sharedDraft
}

export const __resetSharedDraftForTests = () => {
  sharedDraft = null
  sharedDraftState.isDirty = false
}

// Where "Cancel" should return to — captured once on genuine arrival via
// beforeRouteEnter below. Module-level for the same reason as sharedDraft:
// switching the article/event type mid-flow does a real route navigation
// (see switchPostType), which Nuxt remounts this page for, and
// beforeRouteEnter does not re-fire for that (same matched route, only the
// :type param changes) — a plain data() value would be wiped by the
// remount. Reset in destroyed when actually leaving the flow.
let cancelReturnPath = null

export const __resetCancelReturnPathForTests = () => {
  cancelReturnPath = null
}

const leftTheFlow = (route) => !route?.path?.startsWith('/post/create/')

export default {
  mixins: [confirmLeaveIfUnsavedChanges],
  components: {
    ContributionForm,
    ConfirmModal,
    OsIcon,
    OsMenu,
    OsMenuItem,
  },
  data() {
    const draft = acquireDraft()
    // First-time arrival via /post/create/:type?groupId=x — seed the draft.
    // A non-null draft.groupId (from a prior remount) wins to avoid clobbering
    // a user choice with a stale URL parameter.
    // Not while groups are switched off: there is no group to post into then, and nothing
    // (myGroups stays empty) would clear the id again before a submit.
    if (!draft.groupId && this.$route.query.groupId && this.$policy.get('groupsEnabled') === true) {
      draft.groupId = this.$route.query.groupId
    }
    // First-time arrival via the main map's "place a new event here" pin tool
    // (/post/create/event?lat=&lng=&locationName=&locationId=) — seed the
    // draft's eventLocationName as the same { label, value, id, lat, lng }
    // selection-object shape LocationSelect/LocationPickerMap themselves
    // produce, so ContributionForm shows the pin already placed. A truthy
    // draft.eventLocationName (from a prior remount) wins, same reasoning as
    // groupId above.
    // Tracks whether *this* mount performed that seed (not a prior one,
    // e.g. after switching between the article/event tabs) — drives the
    // one-time scroll-to-map in mounted() below, without touching the
    // shared draft itself.
    let seededLocationFromMapPin = false
    if (!draft.eventLocationName) {
      const lat = parseFloat(this.$route.query.lat)
      const lng = parseFloat(this.$route.query.lng)
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        const label = this.$route.query.locationName || ''
        draft.eventLocationName = {
          label,
          value: label,
          id: this.$route.query.locationId || null,
          lat,
          lng,
        }
        seededLocationFromMapPin = true
      }
    }
    return {
      type: this.$route.params.type,
      draft,
      myGroups: [],
      seededLocationFromMapPin,
      cancelReturnPath,
    }
  },
  mounted() {
    blockReloadForDraft(this.$store)
    // Arriving via the main map's "place a new event here" pin tool: bring
    // the (already-filled-in) location section into view so its resolved
    // address/pin is immediately visible to confirm or correct, without
    // requiring a manual scroll past title/content first. The pick-location
    // tool itself is deliberately left disarmed here — same as editing any
    // other event with an already-saved location — so this can't move the
    // pin by accident.
    if (this.seededLocationFromMapPin) {
      this.$nextTick(() => {
        this.$el
          .querySelector('.location-picker-map-field')
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      })
    }
  },
  async asyncData({ route, redirect }) {
    const {
      params: { type },
      query: { groupId },
    } = route
    if (!['article', 'event'].includes(type)) {
      const defaultType = 'article'
      let path = `/post/create/${defaultType}`
      if (groupId) path += `?groupId=${groupId}`
      redirect(path)
    }
  },
  // Only fires on a genuine arrival (a different matched route) — not on
  // switchPostType's own $router.replace between article/event, which
  // updates the :type param of this same route instead. Exactly the
  // distinction cancelReturnPath needs: it must capture where the user
  // actually came from, not get reset to "the create page itself" every
  // time they switch type mid-flow.
  beforeRouteEnter(_to, from, next) {
    cancelReturnPath = from.fullPath || '/'
    next()
  },
  // Not in beforeRouteLeave: a later guard may still call the navigation off (logging out, when
  // the user stays in a running video call), and the page — with its draft — stays then. Once it
  // is destroyed, the route is the one it was left for: a type switch stays in the flow.
  destroyed() {
    if (!leftTheFlow(this.$route)) return
    sharedDraft = null
    sharedDraftState.isDirty = false
    cancelReturnPath = null
  },
  created() {
    this.icons = iconRegistry
  },
  computed: {
    ...mapGetters({
      currentUser: 'auth/user',
    }),
    groupsEnabled() {
      return this.$policy.get('groupsEnabled') === true
    },
    selectedGroup() {
      if (!this.draft.groupId) return null
      return this.myGroups.find((g) => g.id === this.draft.groupId) || null
    },
    contextName() {
      if (this.selectedGroup) return this.selectedGroup.name
      return (
        (this.currentUser && this.currentUser.name) || this.$t('contribution.postInPersonalProfile')
      )
    },
    heading() {
      return this.type !== 'event'
        ? this.$t('post.createNewArticle.title')
        : this.$t('post.createNewEvent.title')
    },
    routes() {
      // Include the current groupId in the target path so router-link's
      // exact-active match (which compares path + query) keeps the sidebar
      // item highlighted when the URL carries ?groupId=…
      const query = this.draft.groupId ? `?groupId=${this.draft.groupId}` : ''
      return [
        {
          name: this.$t('post.article'),
          path: `/post/create/article${query}`,
          type: 'article',
        },
        {
          name: this.$t('post.event'),
          path: `/post/create/event${query}`,
          type: 'event',
        },
      ]
    },
  },
  apollo: {
    myGroups: {
      query() {
        return myGroupsForPostCreation()
      },
      // With groups switched off the server refuses the query — and during server-side
      // rendering that refusal is the whole page failing, not an empty group list.
      skip() {
        return !this.groupsEnabled
      },
      update({ Group }) {
        return Group || []
      },
      error(error) {
        this.$toastBackendError(error)
      },
      fetchPolicy: 'cache-and-network',
    },
  },
  watch: {
    // The draft outlives a remount (switching article/event), and groups can be switched off
    // live in between. myGroups is skipped then, so the check below never runs — and the
    // submit would still send the group id. Immediate, for the remount.
    groupsEnabled: {
      immediate: true,
      handler(enabled) {
        if (enabled || !this.draft.groupId) return
        this.draft.groupId = null
        this.syncUrlQuery()
      },
    },
    myGroups(groups) {
      // 1) Drop stale/unauthorized groupIds. ?groupId=… is accepted blindly
      //    in data() — if the server's list of groups the user is a member
      //    of doesn't include it, clear it so the submit can't smuggle a
      //    foreign group id to the backend. Only acts once the list is
      //    known (length > 0 OR a cached empty response has arrived).
      if (this.draft.groupId && !groups.some((g) => g.id === this.draft.groupId)) {
        this.draft.groupId = null
        this.syncUrlQuery()
      }
      // 2) Native <select> silently falls back to the first option when the
      //    initially bound value has no matching <option> — which happens
      //    for ?groupId=x until Apollo populates myGroups. Re-sync the DOM
      //    value once the options are available so draft.groupId and the
      //    select UI match and @change fires on every subsequent user pick.
      this.$nextTick(() => {
        const el = this.$refs.postInSelect
        if (!el) return
        const expected = this.draft.groupId || ''
        if (el.value !== expected) el.value = expected
      })
    },
  },
  methods: {
    // sharedDraftState.isDirty alone (not OR'd with the live instance below) is
    // deliberate: it's kept in sync with the current instance's own
    // hasUnsavedChanges via the has-unsaved-changes-change event (see the
    // template and sharedDraftState's own doc comment above), including
    // right after mount — so it already reflects a prior instance's state
    // correctly across a type-switch remount, without needing a live ref at
    // all.
    hasUnsavedChanges() {
      return sharedDraftState.isDirty
    },
    onContributionFormUnsavedChangesChange(value) {
      sharedDraftState.isDirty = value
    },
    selectContext(groupId) {
      this.draft.groupId = groupId
      this.syncUrlQuery()
    },
    onSelectChange(event) {
      this.selectContext(event.target.value || null)
    },
    syncUrlQuery() {
      const query = this.draft.groupId ? { groupId: this.draft.groupId } : {}
      if ((this.$route.query.groupId || null) === (this.draft.groupId || null)) return
      this.$router.replace({ path: this.$route.path, query })
    },
    switchPostType(_event, route) {
      const { type: oldType } = this.$route.params
      const newType = route.route.type.toLowerCase()
      if (newType === oldType) return
      // Deliberately NOT marked as a change on its own here (unlike
      // pages/post/edit/_id.vue's identical switch) — nothing is saved yet
      // in the create flow, so switching type by itself doesn't have the
      // same "differs from what you'd lose" weight; it only matters once
      // something is actually typed, which dirtyFields etc. already cover.
      this.type = newType
      const query = this.draft.groupId ? { groupId: this.draft.groupId } : {}
      this.$router.replace({ path: `/post/create/${this.type}`, query })
    },
  },
}
</script>

<style scoped>
.ds-heading {
  margin-top: 0;
}

.post-in-line {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: var(--space-x-small);
}

.post-in-trigger {
  font: inherit;
  color: var(--color-primary);
  display: inline-flex;
  /*  Text (.post-in-link) aligns on the text baseline with the surrounding */
  /*  "Veröffentlichen in" prefix; icons use align-self: center so they are */
  /*  vertically centered next to the text instead of floating above it. */
  align-items: baseline;
  gap: var(--space-xx-small);
  pointer-events: none;
  transition: color 0.15s ease;
}

.post-in-trigger-icon,
.post-in-caret-icon {
  align-self: center;
}

.post-in-trigger-icon {
  flex-shrink: 0;
  font-size: 0.9em;
}

.post-in-link {
  color: inherit;
  text-decoration: none;
}

.post-in-caret-icon {
  display: inline-block;
  line-height: 1;
  font-size: 0.8em;
  transform: translateY(-1px);
  transition: color 0.15s ease;
}

.post-in-select-wrapper {
  position: relative;
  display: inline-flex;
  align-items: baseline;
}

.post-in-select-overlay {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
  appearance: none;
  border: 0;
  background: transparent;
  font: inherit;
  /*  Firefox needs a color so options inherit something readable when opened */
  color: var(--text-color-base);
}

/*  Hover + keyboard focus both highlight the trigger via the wrapper. */
/*  :focus-within (not `+ .post-in-trigger`) because the trigger sits before */
/*  the select in DOM order — a sibling combinator would never match. */
.post-in-select-wrapper:hover .post-in-trigger,
.post-in-select-wrapper:focus-within .post-in-trigger {
  color: var(--color-primary-highlight);
}

.post-create-layout__sidebar,
.post-create-layout__main {
  flex: 0 0 100%;
  width: 100%;
}
@media (--vp-tablet-up) {
  .post-create-layout__sidebar {
    flex: 0 0 var(--size-width-form-sidebar);
    width: var(--size-width-form-sidebar);
  }
  .post-create-layout__main {
    flex: 1 0 0;
  }
}
</style>
