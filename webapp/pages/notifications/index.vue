<template>
  <os-card>
    <div class="ds-flex notifications-page-flex">
      <div class="notifications-layout__title">
        <h3 class="ds-heading ds-heading-h3">{{ $t('notifications.title') }}</h3>
      </div>
      <div style="flex: 0 0 110px; width: 110px">
        <client-only>
          <dropdown-filter @filter="filter" :filterOptions="filterOptions" :selected="selected" />
        </client-only>
      </div>
    </div>
    <div class="ds-mb-large"></div>
    <div class="notifications-header-button" style="flex: 0 0 auto; align-self: center">
      <os-button
        variant="primary"
        appearance="outline"
        :disabled="unreadNotificationsCount === 0"
        data-test="markAllAsRead-button"
        @click="markAllAsRead"
      >
        {{ $t('notifications.markAllAsRead') }}
      </os-button>
    </div>
    <div class="ds-mb-large"></div>
    <!-- No "no notifications" while the first ones are on their way. -->
    <notifications-table
      v-if="hasNotifications || !hasMore"
      @markNotificationAsRead="markNotificationAsRead"
      @toggleNotificationRead="toggleNotificationRead"
      :notifications="notifications"
      :show-read-toggle="true"
    />
    <client-only>
      <post-list-more
        v-if="hasMore"
        :key="listGeneration"
        spinner-class="ds-mt-large"
        :message="$t('postList.loadMoreEntriesFailed')"
        @infinite="showMoreNotifications"
      />
    </client-only>
  </os-card>
</template>

<script>
import gql from 'graphql-tag'
import { OsButton, OsCard } from '@ocelot-social/ui'
import NotificationsTable from '~/components/NotificationsTable/NotificationsTable'
import DropdownFilter from '~/components/DropdownFilter/DropdownFilter'
import PostListMore from '~/components/PostList/PostListMore'
import {
  deferUntilFirstPage,
  fetchMorePage,
  noteFirstPage,
  noteFirstPageFailed,
  refetchFirstPage,
} from '~/components/utils/UpdateQuery'
import { currentEntry, recallPosition, rememberPosition } from '~/utils/listPosition'
import {
  notificationQuery,
  markAsReadMutation,
  markAsUnreadMutation,
  markAllAsReadMutation,
} from '~/graphql/User'

const readState = gql`
  fragment readState on NOTIFIED {
    read
  }
`

export default {
  components: {
    OsCard,
    OsButton,
    DropdownFilter,
    NotificationsTable,
    PostListMore,
  },
  data() {
    const pageSize = 12
    // Back from a notification, the list starts as far as it was read, in one request.
    const position = recallPosition(this)
    const first = position ? Math.max(position.loaded, pageSize) : pageSize
    return {
      notifications: [],
      notificationRead: position ? position.read : null,
      pageSize,
      first,
      // Of the last page that is there.
      offset: first - pageSize,
      hasMore: true,
      // Counted up whenever the list starts anew: its loader and its pages belong to one list.
      listGeneration: 0,
      // Where to scroll to once the first notifications are there.
      scrollTo: position ? position.scrollY : null,
    }
  },
  mounted() {
    this.historyEntry = currentEntry()
  },
  beforeRouteLeave(to, from, next) {
    rememberPosition(this.historyEntry, {
      read: this.notificationRead,
      loaded: this.notifications.length,
      scrollY: window.pageYOffset,
    })
    next()
  },
  computed: {
    filterOptions() {
      return [
        { label: this.$t('notifications.filterLabel.all'), value: null },
        { label: this.$t('notifications.filterLabel.read'), value: true },
        { label: this.$t('notifications.filterLabel.unread'), value: false },
      ]
    },
    selected() {
      return this.filterOptions.find(({ value }) => value === this.notificationRead).label
    },
    hasNotifications() {
      return this.notifications.length > 0
    },
    // Read or unread meanwhile, a notification stays in a filtered list, so the change can be
    // undone. The server no longer counts it there: its pages start that much earlier.
    noLongerMatching() {
      if (this.notificationRead === null) return 0
      return this.notifications.filter(({ read }) => read !== this.notificationRead).length
    },
    unreadNotificationsCount() {
      const result = this.notifications.reduce((count, notification) => {
        return notification.read ? count : count + 1
      }, 0)
      return result
    },
  },
  methods: {
    filter(option) {
      // The same again changes no variable of the query, which then would not fill the list.
      if (option.value === this.notificationRead) return
      this.notificationRead = option.value
      this.first = this.pageSize
      this.resetList()
    },
    resetList() {
      this.listGeneration += 1
      this.offset = this.first - this.pageSize
      this.notifications = []
      this.hasMore = true
      this.scrollTo = null
    },
    // The list from its start again. Its answer takes its place here too, as one the same as what
    // the cache had reaches no update().
    async refetchList() {
      this.resetList()
      const generation = this.listGeneration
      const query = this.$apollo.queries.notifications
      const page = await refetchFirstPage(this, query, 'notifications')
      if (this.listGeneration !== generation) return
      if (page && !this.hasNotifications) this.notifications = page
    },
    showMoreNotifications($state) {
      const { notifications: query } = this.$apollo.queries
      const retry = () => this.showMoreNotifications($state)
      if (deferUntilFirstPage(this, query, { retry, $state, pageKey: 'notifications' })) return
      this.offset += this.pageSize
      fetchMorePage(this, query, {
        variables: {
          ...this.listVariables(),
          first: this.pageSize,
          offset: this.offset - this.noLongerMatching,
        },
        offset: this.offset,
        $state,
        pageKey: 'notifications',
      })
    },
    listVariables() {
      return { read: this.notificationRead, orderBy: 'updatedAt_desc' }
    },
    async restoreScroll() {
      if (this.scrollTo === null) return
      const top = this.scrollTo
      this.scrollTo = null
      await this.$nextTick()
      window.scrollTo(0, top)
    },
    // A group can have several notifications (someone joined, a role changed). Marking it changes
    // them all, but the server answers with one: the others in the list are updated here.
    updateReadState(resourceId, read) {
      return (cache) =>
        this.notifications
          .filter(({ from }) => from.id === resourceId)
          .forEach(({ id }) =>
            cache.writeFragment({
              id: `NOTIFIED:${id}`,
              fragment: readState,
              data: { __typename: 'NOTIFIED', read },
            }),
          )
    },
    async markNotificationAsRead(notificationSourceId) {
      try {
        await this.$apollo.mutate({
          mutation: markAsReadMutation(this.$i18n),
          variables: { id: notificationSourceId },
          update: this.updateReadState(notificationSourceId, true),
        })
      } catch (error) {
        this.$toastBackendError(error)
      }
    },
    async toggleNotificationRead({ resourceId, read }) {
      try {
        await this.$apollo.mutate({
          mutation: read ? markAsUnreadMutation(this.$i18n) : markAsReadMutation(this.$i18n),
          variables: { id: resourceId },
          update: this.updateReadState(resourceId, !read),
          // The header dropdown, which also drives the counter: a notification unread again is
          // not in its list yet. Not this list: asked again, it would shrink to its first page,
          // and it has the change already, from the answer of the mutation.
          refetchQueries: [
            {
              query: notificationQuery(this.$i18n),
              variables: { read: false, orderBy: 'updatedAt_desc' },
            },
          ],
        })
      } catch (error) {
        this.$toastBackendError(error)
      }
    },
    async markAllAsRead() {
      if (!this.hasNotifications) {
        return
      }

      try {
        await this.$apollo.mutate({
          mutation: markAllAsReadMutation(this.$i18n),
        })
        await this.refetchList()
      } catch (error) {
        this.$toastBackendError(error)
      }
    },
  },
  apollo: {
    notifications: {
      query() {
        return notificationQuery(this.$i18n)
      },
      variables() {
        return { ...this.listVariables(), first: this.first, offset: 0 }
      },
      update({ notifications }) {
        return notifications || []
      },
      result(result) {
        noteFirstPage(this, result, 'notifications')
        if (!result.loading && result.data) this.restoreScroll()
      },
      fetchPolicy: 'cache-and-network',
      error(error) {
        noteFirstPageFailed(this, error)
        this.$toastBackendError(error)
      },
    },
  },
}
</script>
<style>
@media (--vp-desktop-up) {
  .notifications-layout__title {
    flex: 0 0 85%;
    width: 85%;
  }
}
.notifications-page-flex {
  padding: 8px;
  justify-content: space-between;
}

.notifications-header-button {
  text-align: right;
}
</style>
