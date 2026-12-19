<template>
  <div>
    <add-group-member
      v-if="canInGroup('group.member.role.assign', group)"
      :groupId="group.id"
      :groupMembers="groupMembers"
      :groupRoles="assignableRoles"
      @loadGroupMembers="loadGroupMembers"
    />
    <div class="ds-mb-small"></div>
    <os-card>
      <group-member
        :groupId="group.id"
        :group="group"
        :groupMembers="groupMembers"
        :groupRoles="assignableRoles"
        @loadGroupMembers="loadGroupMembers"
      />
    </os-card>
  </div>
</template>

<script>
import { OsCard } from '@ocelot-social/ui'
import GroupMember from '~/components/Group/GroupMember'
import AddGroupMember from '~/components/Group/AddGroupMember'
import { groupMembersChangedSubscription, groupMembersQuery } from '~/graphql/groups.js'
import { groupRightsQuery } from '~/graphql/groupRoles.js'
import groupRights from '~/mixins/groupRights'
import { NONE_GROUP_ROLE } from '~/constants/groups'
import { coalescedRefresh } from '~/utils/coalescedRefresh'

export default {
  mixins: [groupRights],
  components: {
    OsCard,
    GroupMember,
    AddGroupMember,
  },
  props: {
    group: {
      type: Object,
      required: true,
    },
  },
  data() {
    return {
      roles: [],
    }
  },
  computed: {
    groupMembers() {
      return this.GroupMembers ? this.GroupMembers : []
    },
    // The roles a member can actually be given: everything the group defines except `none`,
    // which is the absence of a membership rather than something to assign.
    // Only while they are readable: ending an elevation takes the right away again, and the
    // definitions read under it must not outlive it.
    assignableRoles() {
      if (!this.canInGroup('group.role.manage', this.group)) return []
      return this.roles.filter((role) => role.name !== NONE_GROUP_ROLE)
    },
  },
  apollo: {
    groupRoles: {
      query() {
        return groupRightsQuery()
      },
      variables() {
        return { id: this.group.id }
      },
      // Reading the definitions needs group.role.manage. Skipped rather than left to fail, and
      // reactive: a network admin who elevates on this page gets the right with the refreshed
      // group, and only then does the query run — once it had failed, nothing asked again, and
      // the picker was stuck with the roles the members happened to carry (no `owner` in an
      // owner-less group, which is exactly where the admin came to appoint one).
      skip() {
        return !this.canInGroup('group.role.manage', this.group)
      },
      manual: true,
      result({ data, loading }) {
        if (loading || !data) return
        this.roles = data.Group?.[0]?.roles ?? []
      },
      error() {
        // Without the definitions the picker falls back to the roles the members already carry,
        // which is all this view needs to render them.
        this.roles = []
      },
    },
    GroupMembers: {
      query() {
        return groupMembersQuery()
      },
      variables() {
        return {
          id: this.group.id,
          first: 999999,
          includePending: true,
        }
      },
      // The tab opens for removing members OR for assigning roles, and neither implies reading
      // the list, which the backend asks for on its own (group.read and group.members.read). A
      // role edited to hold one without the other got a refusal — during server-side rendering
      // the whole page failing with "Server error". Without the list the tab still offers
      // what the viewer may do: adding a member.
      skip() {
        return !(
          this.canInGroup('group.read', this.group) &&
          this.canInGroup('group.members.read', this.group)
        )
      },
      error(error) {
        this.GroupMembers = []
        this.$toastBackendError(error)
      },
      fetchPolicy: 'cache-and-network',
      // The list's own reads — the first one above all, which does not go through the bundling —
      // are told to it: a change arriving meanwhile is read once they are done. Asked again
      // while one is on its way, Apollo would hand back that read's answer, from before the change.
      watchLoading(isLoading) {
        if (isLoading) this._membersRefresh?.begin()
        else this._membersRefresh?.end()
      },
    },
  },
  beforeCreate() {
    // As early as this: vue-apollo starts the list's first read in a global `created` hook, which
    // runs before the page's own `created` — and that read must already be told to the bundling.
    // Nothing of the page is needed here; the group is looked at only when the list is read.
    // Bundled: a wave of joins is one read of the list, not one per join (coalescedRefresh).
    this._membersRefresh = coalescedRefresh(() => this.loadGroupMembers())
  },
  // Another admin, or the member themselves, can change the list while it is open here: a role,
  // a join, a leave, a removal (#10483). The server tells only viewers who may read the list.
  mounted() {
    if (!this.group.id) return
    this._groupMembersSub = this.$apollo
      .subscribe({
        query: groupMembersChangedSubscription(),
        variables: { groupId: this.group.id },
        fetchPolicy: 'no-cache',
      })
      .subscribe({
        next: () => this._membersRefresh.request(),
        error: (err) => {
          // eslint-disable-next-line no-console
          console.error('groupMembersChanged subscription error:', err)
        },
      })
  },
  beforeDestroy() {
    this._groupMembersSub?.unsubscribe()
    this._membersRefresh?.cancel()
  },
  methods: {
    loadGroupMembers() {
      // Skipped while the viewer may not read the list: there is nothing to read again.
      if (this.$apollo.queries.GroupMembers.skip) return undefined
      // Handed back, so a bundled read knows when it is done (coalescedRefresh).
      return this.$apollo.queries.GroupMembers.refetch()
    },
  },
}
</script>
