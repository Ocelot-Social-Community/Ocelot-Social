<template>
  <infinite-scroll-list
    :title="$t('group.membersListTitle')"
    :count="membersCount || null"
    :nobody-message="nobodyMessage"
    :empty="!hasMembers || !allowedToSee"
    :loading="loadingInitial || loadingMore"
    :has-more="allowedToSee && !allLoaded"
    :show-filter="showFilter"
    :filter-placeholder="$t('common.filter')"
    :subtitle="subtitle"
    @load-more="onLoadMore"
    @filter-change="onFilterChange"
    @scrolling-change="onScrollingChange"
  >
    <div
      v-for="(section, idx) in sectionsWithMembers"
      :key="section.key"
      :data-test="`group-member-section-${section.key}`"
    >
      <p class="role-label" :class="{ 'role-label--not-first': idx > 0 }">
        {{ section.label }}
      </p>
      <ul class="member-list">
        <li
          v-for="member in section.members"
          :key="member.id"
          class="member-item"
          :data-test="`group-member-${member.slug}`"
        >
          <user-avatar
            :user="member"
            :show-popover="popoverEnabled"
            :hover-delay="800"
            class="member-item__teaser"
          />
        </li>
      </ul>
    </div>
  </infinite-scroll-list>
</template>

<script>
import UserAvatar from '~/components/UserAvatar/UserAvatar'
import InfiniteScrollList from './InfiniteScrollList.vue'
import { groupMembersQuery } from '~/graphql/groups'
import { OWNER_GROUP_ROLE, PENDING_GROUP_ROLE, USUAL_GROUP_ROLE } from '~/constants/groups'
import { groupRoleLabel } from '~/utils/groupRights'

const PAGE_SIZE = 25

// The sections that have a heading of their own, in the order they read. `admin` is matched by
// name rather than named as a constant: it is an ordinary, editable role now, so a group may
// relabel, rename or drop it — this list says "if a role by that name is here, head it", not
// "these are the roles".
const ROLE_SECTIONS = [
  { key: OWNER_GROUP_ROLE, roles: [OWNER_GROUP_ROLE] },
  { key: 'admin', roles: ['admin'] },
  // Members and applicants together, under a heading of their own rather than a role's name.
  {
    key: 'members',
    roles: [USUAL_GROUP_ROLE, PENDING_GROUP_ROLE],
    labelKey: 'group.roles.members',
  },
]

const SECTIONED_ROLES = new Set(ROLE_SECTIONS.flatMap((section) => section.roles))

export default {
  name: 'GroupPageMemberList',
  components: { InfiniteScrollList, UserAvatar },
  props: {
    groupId: { type: String, required: true },
    membersCount: { type: Number, default: null },
    subtitle: { type: String, default: null },
    allowedToSee: { type: Boolean, default: true },
  },
  data() {
    return {
      members: [],
      offset: 0,
      loadingInitial: true,
      loadingMore: false,
      allLoaded: false,
      showFilter: false,
      activeFilter: '',
      isScrolling: false,
      loadingCooldown: false,
      // Counted up whenever the list starts anew (a filter typed, the right gained or lost): an
      // answer for an earlier list is not put in the place of the current one.
      listGeneration: 0,
    }
  },
  created() {
    // The reads of the list, one at a time (see `enqueue`). Not reactive: nothing renders them.
    this._reads = []
    this._readRunning = false
    this._queuedRefresh = null
  },
  computed: {
    hasMembers() {
      return this.members.length > 0
    },
    nobodyMessage() {
      if (!this.allowedToSee) return this.$t('group.membersListTitleNotAllowedSeeingGroupMembers')
      return this.activeFilter.length >= 3 ? this.$t('group.membersListNoFilterResults') : null
    },
    isLoading() {
      return this.loadingInitial || this.loadingMore
    },
    popoverEnabled() {
      return !this.isScrolling && !this.isLoading && !this.loadingCooldown
    },
    // Every role a group invented for itself and at least one member carries. Without these
    // sections such a member would be in no section at all and simply not be listed.
    customRoleSections() {
      const names = this.members.map((m) => m.membershipRole).filter(Boolean)
      return [...new Set(names)]
        .filter((name) => !SECTIONED_ROLES.has(name))
        .sort()
        .map((name) => ({ key: name, roles: [name] }))
    },
    sections() {
      return [...ROLE_SECTIONS, ...this.customRoleSections]
    },
    membersByRole() {
      return this.sections.reduce((acc, section) => {
        acc[section.key] = this.members.filter((m) => section.roles.includes(m.membershipRole))
        return acc
      }, {})
    },
    sectionsWithMembers() {
      return this.sections
        .filter((section) => this.membersByRole[section.key].length > 0)
        .map((section) => ({
          key: section.key,
          // A group's own label is not readable here (Group.roles needs group.role.manage), so
          // the heading is the translation of a known role name and otherwise the name itself.
          label: section.labelKey
            ? this.$t(section.labelKey)
            : groupRoleLabel({ name: section.key }, (key) => this.$t(key)),
          members: this.membersByRole[section.key],
        }))
    },
  },
  watch: {
    // The right can change while the page is open: a network moderator elevates in the group and
    // may read its members from then on, or the elevation ends and they may not (#10506).
    allowedToSee(allowed) {
      if (allowed) {
        this.loadMembers(true)
      } else {
        // Whatever is still being read was asked for with the right: it is not put back, and
        // what was waiting is not read at all.
        this.listGeneration += 1
        this.dropQueuedReads()
        this.loadingInitial = false
        this.loadingMore = false
        this.members = []
        this.offset = 0
        this.allLoaded = false
      }
    },
    isLoading(newVal, oldVal) {
      if (oldVal && !newVal) {
        clearTimeout(this._loadingCooldownTimer)
        this.loadingCooldown = true
        this._loadingCooldownTimer = setTimeout(() => {
          this.loadingCooldown = false
        }, 600)
      }
    },
  },
  async mounted() {
    if (this.allowedToSee) {
      await this.loadMembers(true)
    } else {
      this.loadingInitial = false
    }
  },
  beforeDestroy() {
    clearTimeout(this._loadingCooldownTimer)
    this.listGeneration += 1
    this.dropQueuedReads()
  },
  methods: {
    /** The list from the start (`reset`), or its next page. Settles once it is read. */
    loadMembers(reset) {
      return this.enqueue(reset ? 'reset' : 'page')
    },
    /**
     * Read what is shown again, quietly: the members changed while the page is open (#10483).
     * As many as are loaded, so the list keeps its length and nobody's scroll position jumps;
     * no spinner, the old list stays until the new one is there. Settles once that read is done
     * — also when it had to wait for another — so a caller bundling events (coalescedRefresh)
     * knows what the list it reads already holds.
     */
    refresh() {
      if (!this.allowedToSee) return Promise.resolve()
      return this.enqueue('refresh')
    },
    /**
     * The list is read one read at a time: the first page anew (`reset`), the next page (`page`)
     * or what is shown again (`refresh`). Each one reads the state the one before left — the
     * offset a page starts at, how many a refresh reads — so no answer lands on a list it was not
     * read for, and no read can tell the spinner another one is done.
     *
     * A reset starts the list anew: what waits is for the list before it and is dropped. A refresh
     * or page asked for while one is already waiting is that one.
     */
    enqueue(kind) {
      if (kind === 'refresh' && this._queuedRefresh) return this._queuedRefresh.promise
      const waitingPage = kind === 'page' && this._reads.find((read) => read.kind === 'page')
      if (waitingPage) return waitingPage.promise
      if (kind === 'reset') {
        this.listGeneration += 1
        this.dropQueuedReads()
        this.offset = 0
        this.allLoaded = false
        this.loadingInitial = true
      }
      let resolve
      const promise = new Promise((done) => (resolve = done))
      const read = { kind, promise, resolve }
      if (kind === 'refresh') this._queuedRefresh = read
      this._reads.push(read)
      this.drainReads()
      return promise
    },
    // Waiting reads that will not run: whoever waits for them is let go.
    dropQueuedReads() {
      this._reads.forEach((read) => read.resolve())
      this._reads = []
      this._queuedRefresh = null
    },
    async drainReads() {
      if (this._readRunning) return
      this._readRunning = true
      while (this._reads.length) {
        const read = this._reads.shift()
        if (read === this._queuedRefresh) this._queuedRefresh = null
        try {
          await this.readMembers(read.kind)
        } finally {
          read.resolve()
        }
      }
      this._readRunning = false
    },
    async readMembers(kind) {
      if (!this.allowedToSee) return
      // A page asked for before the list turned out complete (a refresh read it all).
      if (kind === 'page' && this.allLoaded) return
      const generation = this.listGeneration
      const first = kind === 'refresh' ? Math.max(this.members.length, PAGE_SIZE) : PAGE_SIZE
      if (kind === 'page') this.loadingMore = true
      try {
        const { data } = await this.$apollo.query({
          query: groupMembersQuery(),
          variables: {
            id: this.groupId,
            first,
            offset: kind === 'page' ? this.offset : 0,
            nameFilter: this.activeFilter.length >= 3 ? this.activeFilter : undefined,
          },
          fetchPolicy: 'network-only',
        })
        // The list started anew meanwhile (a filter typed, the right lost): not its answer.
        if (generation !== this.listGeneration) return
        const read = (data?.GroupMembers || []).map((d) => ({
          ...d.user,
          membershipRole: d.membership.role,
        }))
        if (kind === 'page') {
          this.members = [...this.members, ...read]
          this.offset += read.length
        } else {
          this.members = read
          this.offset = read.length
        }
        this.allLoaded = read.length < first
      } catch (error) {
        // A refresh is quiet like the rest of it: the list shown stays, the next change asks again.
        if (kind !== 'refresh') this.$toastBackendError(error)
      } finally {
        if (kind === 'page') this.loadingMore = false
        // Only the current list's first read ends its spinner; a newer reset has its own.
        if (kind === 'reset' && generation === this.listGeneration) this.loadingInitial = false
      }
    },
    onLoadMore() {
      if (!this.allowedToSee || this.loadingMore || this.loadingInitial || this.allLoaded) return
      if (this.offset >= PAGE_SIZE) this.showFilter = true
      // Waits for a refresh under way: it replaces the list, so the page is read after it, at
      // the offset it leaves.
      this.loadMembers(false)
    },
    onFilterChange(val) {
      if (!this.allowedToSee) return
      this.activeFilter = val
      this.loadMembers(true)
    },
    onScrollingChange(isScrolling) {
      this.isScrolling = isScrolling
    },
  },
}
</script>

<style scoped>
.role-label {
  font-size: var(--font-size-small);
  color: var(--text-color-soft);
  margin-bottom: var(--space-xx-small);
}

.role-label--not-first {
  margin-top: var(--space-x-small);
}

.member-list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.member-item {
  padding: var(--space-xx-small);
  border-radius: var(--border-radius-base);

  &:hover {
    background-color: var(--background-color-primary-inverse);
  }
}

.member-item__teaser {
  width: 100%;
}
</style>
