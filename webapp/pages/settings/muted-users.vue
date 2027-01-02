<template>
  <div>
    <div class="ds-mb-large">
      <os-card>
        <h2 class="title">{{ $t('settings.muted-users.name') }}</h2>
        <p class="ds-text">
          {{ $t('settings.muted-users.explanation.intro') }}
        </p>
        <ul class="ds-list">
          <li class="ds-list-item">
            {{ $t('settings.muted-users.explanation.your-perspective') }}
          </li>
          <li class="ds-list-item">
            {{ $t('settings.muted-users.explanation.search') }}
          </li>
        </ul>
      </os-card>
    </div>
    <os-card v-if="mutedUsers && mutedUsers.length">
      <div class="ds-table-wrap">
        <table class="ds-table ds-table-condensed ds-table-bordered">
          <thead>
            <tr>
              <th class="ds-table-head-col" aria-hidden="true"></th>
              <th scope="col" class="ds-table-head-col">
                {{ $t('settings.muted-users.columns.name') }}
              </th>
              <th scope="col" class="ds-table-head-col">
                {{ $t('settings.muted-users.columns.slug') }}
              </th>
              <th scope="col" class="ds-table-head-col">
                {{ $t('settings.muted-users.columns.unmute') }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="user in mutedUsers" :key="user.id">
              <td class="ds-table-col">
                <nuxt-link
                  :to="{
                    name: 'profile-id-slug',
                    params: { id: user.id, slug: user.slug },
                  }"
                >
                  <avatar-image :profile="user" size="small" />
                </nuxt-link>
              </td>
              <td class="ds-table-col">
                <nuxt-link
                  :to="{
                    name: 'profile-id-slug',
                    params: { id: user.id, slug: user.slug },
                  }"
                >
                  <b>{{ user.name | truncate(20) }}</b>
                </nuxt-link>
              </td>
              <td class="ds-table-col">
                <nuxt-link
                  :to="{
                    name: 'profile-id-slug',
                    params: { id: user.id, slug: user.slug },
                  }"
                >
                  <b>{{ user.slug | truncate(20) }}</b>
                </nuxt-link>
              </td>
              <td class="ds-table-col">
                <os-button
                  data-test="unmute-btn"
                  variant="primary"
                  appearance="outline"
                  circle
                  size="sm"
                  :loading="unmutingUserId === user.id"
                  :aria-label="$t('settings.muted-users.columns.unmute')"
                  @click="unmuteUser(user)"
                >
                  <template #icon><os-icon :icon="icons.userPlus" /></template>
                </os-button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </os-card>
    <os-card v-else>
      <div class="ds-mb-large">
        <os-empty-state appearance="outline" :message="$t('settings.muted-users.empty')" />
      </div>
      <div class="ds-mb-large">
        <p class="ds-text ds-text-center">
          {{ $t('settings.muted-users.how-to') }}
        </p>
      </div>
    </os-card>
  </div>
</template>

<script>
import { OsButton, OsCard, OsEmptyState, OsIcon } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'
import { mutedUsers, unmuteUser } from '~/graphql/settings/MutedUsers'
import AvatarImage from '~/components/_new/generic/AvatarImage/AvatarImage'
import scrollToContent from './scroll-to-content.js'

export default {
  mixins: [scrollToContent],
  components: {
    OsEmptyState,
    OsButton,
    OsCard,
    OsIcon,
    AvatarImage,
  },
  created() {
    this.icons = iconRegistry
  },
  data() {
    return {
      mutedUsers: [],
      unmutingUserId: null,
    }
  },
  apollo: {
    mutedUsers: { query: mutedUsers, fetchPolicy: 'cache-and-network' },
  },
  methods: {
    async unmuteUser(user) {
      this.unmutingUserId = user.id
      try {
        await this.$apollo.mutate({
          mutation: unmuteUser(),
          variables: { id: user.id },
        })
        this.$apollo.queries.mutedUsers.refetch()
        const { name } = user
        this.$toast.success(this.$t('settings.muted-users.unmuted', { name }))
      } catch (error) {
        this.$toastBackendError(error)
      } finally {
        this.unmutingUserId = null
      }
    },
  },
}
</script>
