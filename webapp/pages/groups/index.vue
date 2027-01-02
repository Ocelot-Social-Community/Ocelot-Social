<template>
  <div>
    <div class="ds-my-small">
      <tab-navigation
        :tabs="tabOptions"
        :activeTab="tabActive"
        :aria-label="$t('group.tabsLabel')"
        panel-id="groups-panel"
        @switch-tab="handleTab"
      />
    </div>
    <div class="ds-my-large"></div>
    <!-- what the open tab shows -->
    <div
      id="groups-panel"
      role="tabpanel"
      :aria-labelledby="tabId('groups-panel', tabActive)"
      class="ds-mb-large"
    >
      <!-- create group -->
      <div class="ds-mb-large ds-space-centered">
        <os-button
          :as="canCreateAnyGroup ? 'nuxt-link' : 'button'"
          :to="{ name: 'groups-create' }"
          :class="{ 'permission-denied': !canCreateAnyGroup }"
          :aria-disabled="!canCreateAnyGroup"
          class="group-add-button"
          variant="primary"
          appearance="filled"
          circle
          size="xl"
          :aria-label="$t('group.createNewGroup.tooltip')"
          v-os-tooltip="{
            content: canCreateAnyGroup
              ? $t('group.createNewGroup.tooltip')
              : $t('permissions.deniedHint'),
            placement: 'left',
          }"
        >
          <template #icon>
            <os-icon :icon="icons.plus" />
          </template>
        </os-button>
      </div>
      <!-- group list -->
      <group-list :groups="myGroups" />
      <!-- Its spinner is also the one for the first groups. Not on the server, which renders the
           list it has, so hydrating finds no spinner there (#6442). -->
      <client-only>
        <post-list-more
          v-if="hasMore"
          :key="listGeneration"
          spinner-class="ds-mt-large"
          :message="$t('postList.loadMoreEntriesFailed')"
          @infinite="showMoreGroups"
        />
      </client-only>
    </div>
  </div>
</template>

<script>
import { OsButton, OsIcon } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'
import GroupList from '~/components/Group/GroupList'
import { groupQuery, groupCountQuery } from '~/graphql/groups.js'
import TabNavigation from '~/components/_new/generic/TabNavigation/TabNavigation'
import { tabId } from '~/components/_new/generic/TabNavigation/tabIds'
import PostListMore from '~/components/PostList/PostListMore'
import {
  deferUntilFirstPage,
  fetchMorePage,
  noteFirstPage,
  noteFirstPageFailed,
} from '~/components/utils/UpdateQuery'

const tabToFilterMapping = (tab) => {
  return {
    myGroups: { isMember: true },
    allGroups: {},
  }[tab]
}

export default {
  name: 'Groups',
  middleware: ['groupsEnabled'],
  components: {
    OsButton,
    OsIcon,
    GroupList,
    TabNavigation,
    PostListMore,
  },
  created() {
    this.icons = iconRegistry
  },
  data() {
    return {
      Group: [],
      groupFilter: { isMember: true },
      tabActive: 'myGroups',
      pageSize: 12,
      // Of the last page that is there.
      offset: 0,
      hasMore: true,
      // Counted up whenever the list starts anew: its loader and its pages belong to one list.
      listGeneration: 0,
      myGroupsCount: 0,
      allGroupsCount: 0,
    }
  },
  methods: {
    tabId,
    // Another tab is another list, which the query reads by its changed variables.
    handleTab(tab) {
      if (this.tabActive !== tab) {
        this.tabActive = tab
        this.groupFilter = tabToFilterMapping(tab)
        this.listGeneration += 1
        this.offset = 0
        this.Group = []
        this.hasMore = true
      }
    },
    showMoreGroups($state) {
      const { Group: query } = this.$apollo.queries
      const retry = () => this.showMoreGroups($state)
      if (deferUntilFirstPage(this, query, { retry, $state, pageKey: 'Group' })) return
      this.offset += this.pageSize
      fetchMorePage(this, query, {
        variables: { ...this.groupFilter, first: this.pageSize, offset: this.offset },
        $state,
        pageKey: 'Group',
      })
    },
  },
  computed: {
    // The create-group entry point is open if the user may create at least one group
    // type (flat group.create_* rights mirror the backend shield).
    canCreateAnyGroup() {
      return ['public', 'closed', 'hidden'].some((type) => this.$can(`group.create_${type}`))
    },
    myGroups() {
      return this.Group ? this.Group : []
    },
    tabOptions() {
      return [
        {
          type: 'myGroups',
          title: this.$t('group.myGroups'),
          count: this.myGroupsCount,
          disabled: this.myGroupsCount === 0,
        },
        {
          type: 'allGroups',
          title: this.$t('group.allGroups'),
          count: this.allGroupsCount,
          disabled: this.allGroupsCount === 0,
        },
      ]
    },
  },
  apollo: {
    Group: {
      query() {
        return groupQuery(this.$i18n)
      },
      variables() {
        return {
          ...this.groupFilter,
          first: this.pageSize,
          offset: 0,
        }
      },
      result(result) {
        noteFirstPage(this, result, 'Group')
      },
      // A failed first page: its loader, waiting for it, offers to try again.
      error(error) {
        noteFirstPageFailed(this, error)
        this.$toastBackendError(error)
      },
      fetchPolicy: 'cache-and-network',
    },
    MyGroupsCount: {
      query() {
        return groupCountQuery()
      },
      variables() {
        return {
          isMember: true,
        }
      },
      update({ GroupCount }) {
        this.myGroupsCount = GroupCount
      },
      fetchPolicy: 'cache-and-network',
    },
    AllGroupsCount: {
      query() {
        return groupCountQuery()
      },
      update({ GroupCount }) {
        this.allGroupsCount = GroupCount
      },
      fetchPolicy: 'cache-and-network',
    },
  },
}
</script>

<style>
.group-add-button.os-button {
  box-shadow: var(--box-shadow-x-large);
}
</style>
