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
      // A refresh asked for while a load was under way, to run once it is done.
      refreshAfterLoad: false,
      // A refresh under way: no page is added to the list until it is in.
      refreshing: false,
      // A page asked for during a refresh, to be loaded once the refresh is in.
      loadMoreAfterRefresh: false,
      // Counted up whenever the list starts anew (a filter typed, the right gained or lost): an answer
      // for an earlier list is not put in the place of the current one.
      listGeneration: 0,
    }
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
        // Whatever is still being read was asked for with the right: it is not put back.
        this.listGeneration += 1
        this.refreshAfterLoad = false
        this.loadMoreAfterRefresh = false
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
  },
  methods: {
    async loadMembers(reset) {
      if (reset) {
        this.listGeneration += 1
        this.offset = 0
        this.allLoaded = false
        this.loadingInitial = true
      } else {
        this.loadingMore = true
      }
      const generation = this.listGeneration
      try {
        const { data } = await this.$apollo.query({
          query: groupMembersQuery(),
          variables: {
            id: this.groupId,
            first: PAGE_SIZE,
            offset: this.offset,
            nameFilter: this.activeFilter.length >= 3 ? this.activeFilter : undefined,
          },
          fetchPolicy: 'network-only',
        })
        if (generation !== this.listGeneration) return
        const newMembers = (data?.GroupMembers || []).map((d) => ({
          ...d.user,
          membershipRole: d.membership.role,
        }))
        this.members = reset ? newMembers : [...this.members, ...newMembers]
        this.offset = reset ? newMembers.length : this.offset + newMembers.length
        this.allLoaded = newMembers.length < PAGE_SIZE
      } catch (error) {
        this.$toastBackendError(error)
      } finally {
        this.loadingInitial = false
        this.loadingMore = false
        if (this.refreshAfterLoad) {
          this.refreshAfterLoad = false
          this.refresh()
        }
      }
    },
    /**
     * Read what is shown again, quietly: the members changed while the page is open (#10483).
     * As many as are loaded, so the list keeps its length and nobody's scroll position jumps;
     * no spinner, the old list stays until the new one is there. A load already under way
     * would put back what it read, so this waits for it.
     */
    async refresh() {
      if (!this.allowedToSee) return
      if (this.loadingInitial || this.loadingMore) {
        this.refreshAfterLoad = true
        return
      }
      const first = Math.max(this.members.length, PAGE_SIZE)
      const generation = this.listGeneration
      this.refreshing = true
      try {
        const { data } = await this.$apollo.query({
          query: groupMembersQuery(),
          variables: {
            id: this.groupId,
            first,
            offset: 0,
            nameFilter: this.activeFilter.length >= 3 ? this.activeFilter : undefined,
          },
          fetchPolicy: 'network-only',
        })
        // A filter typed meanwhile: this answer is for a list no longer shown.
        if (generation !== this.listGeneration) return
        this.members = (data?.GroupMembers || []).map((d) => ({
          ...d.user,
          membershipRole: d.membership.role,
        }))
        this.offset = this.members.length
        this.allLoaded = this.members.length < first
      } catch {
        // Quiet like the rest of it: the list shown stays, the next change asks again.
      } finally {
        this.refreshing = false
        if (this.loadMoreAfterRefresh) {
          this.loadMoreAfterRefresh = false
          this.onLoadMore()
        }
      }
    },
    onLoadMore() {
      if (!this.allowedToSee || this.loadingMore || this.loadingInitial || this.allLoaded) return
      // Not while a refresh is under way: it replaces the list, and a page added meanwhile at
      // the old offset would be lost or doubled. Loaded once the refresh is in — the list at
      // its bottom does not ask again by itself.
      if (this.refreshing) {
        this.loadMoreAfterRefresh = true
        return
      }
      if (this.offset >= PAGE_SIZE) this.showFilter = true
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
