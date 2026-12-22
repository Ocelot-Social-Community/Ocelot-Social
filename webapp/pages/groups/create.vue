<template>
  <div>
    <div class="ds-my-small">
      <h1 class="ds-heading ds-heading-h1">{{ $t('group.createNewGroup.title') }}</h1>
    </div>
    <div class="ds-my-large"></div>
    <div class="ds-flex ds-flex-gap-base group-create-layout">
      <div class="group-create-layout__sidebar">
        <os-menu :routes="routes" link-tag="router-link">
          <os-menu-item slot="menuitem" slot-scope="item" :route="item.route">
            {{ item.route.name }}
          </os-menu-item>
        </os-menu>
      </div>
      <div class="group-create-layout__main">
        <os-card>
          <div class="ds-my-large">
            <group-form ref="groupForm" :templates="templates" @createGroup="createGroup" />
          </div>
        </os-card>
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
import { OsCard, OsMenu, OsMenuItem } from '@ocelot-social/ui'
import ConfirmModal from '~/components/Modal/ConfirmModal'
import GroupForm from '~/components/Group/GroupForm'
import { createGroupMutation } from '~/graphql/groups.js'
import { whenNavigationFails } from '~/mixins/blockReloadWhileUnsaved'
import { groupTemplatesQuery } from '~/graphql/groupRoles.js'
import confirmLeaveIfUnsavedChanges from '~/mixins/confirmLeaveIfUnsavedChanges'

export default {
  middleware: ['groupsEnabled'],
  mixins: [confirmLeaveIfUnsavedChanges],
  components: {
    OsCard,
    OsMenu,
    OsMenuItem,
    ConfirmModal,
    GroupForm,
  },
  data() {
    return {
      createGroupData: {},
      // Which presets a new group can start from. Runtime data rather than a list in the
      // client: an operator edits these, and `channel` only exists because one was added.
      templates: [],
    }
  },
  computed: {
    // Modeled on pages/post/create/_type.vue's own left-hand type menu —
    // for now there is only one group-creation flow, so there's nothing to
    // switch between yet (no click handler needed either), but the
    // structure is ready for whichever future group types land here.
    routes() {
      return [
        {
          name: this.$t('group.group'),
          path: '/groups/create',
        },
      ]
    },
  },
  apollo: {
    templates: {
      query() {
        return groupTemplatesQuery()
      },
      update(data) {
        return data.groupTemplates ?? []
      },
    },
  },
  methods: {
    hasUnsavedChanges() {
      return !!this.$refs.groupForm?.hasUnsavedChanges
    },
    async createGroup(value, done) {
      const {
        name,
        about,
        description,
        template,
        actionRadius,
        locationName,
        locationId,
        lat,
        lng,
        categoryIds,
      } = value
      const variables = {
        name,
        about,
        description,
        template,
        actionRadius,
        locationName,
        locationId,
        lat,
        lng,
        categoryIds,
      }
      let responseId, responseSlug
      try {
        await this.$apollo.mutate({
          mutation: createGroupMutation(),
          variables,
          update: (_store, { data }) => {
            const { id: groupId, slug: groupSlug } = data.CreateGroup
            responseId = groupId
            responseSlug = groupSlug
          },
        })
        this.$toast.success(this.$t('group.groupCreated'))
        // Before navigating away — clears GroupForm's own unsaved-changes
        // tracking so beforeRouteLeave (confirmLeaveIfUnsavedChanges) doesn't
        // immediately ask to confirm leaving what was just saved.
        done(true)
        // A failed navigation leaves the form in place: it must not go on holding a reload back.
        whenNavigationFails(
          this.$router.push({
            name: 'groups-id-slug',
            params: { id: responseId, slug: responseSlug },
          }),
          () => this.$refs.groupForm?.releaseReloadHold(),
        )
      } catch (error) {
        this.$toastBackendError(error)
        // With the error: the form puts the place back when the map service could not check it.
        done(false, error)
      }
    },
  },
}
</script>

<style>
.group-create-layout__sidebar,
.group-create-layout__main {
  flex: 0 0 100%;
  width: 100%;
}
@media (--vp-tablet-up) {
  .group-create-layout__sidebar {
    flex: 0 0 200px;
    width: 200px;
  }
  .group-create-layout__main {
    flex: 1 0 0;
  }
}
</style>
