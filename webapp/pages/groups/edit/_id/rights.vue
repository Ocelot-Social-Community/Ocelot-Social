<template>
  <os-card>
    <h2 class="title">{{ $t('group.rights.title') }}</h2>
    <p class="description">{{ $t('group.rights.description') }}</p>

    <!-- The handful of questions a group actually asks itself, as sentences, with what those
         answers MAKE the group above them. Always on screen: the matrix below is an EXPANSION of
         it, not a different page — which is what lets a hovered sentence point at the rows it
         stands for. -->
    <section data-test="rights-simple">
      <group-rights-simple
        :roles="draftedRoles"
        :catalog="catalog"
        :caption="$t('group.rights.resultingType')"
        :disabled="!canEdit"
        :disabled-hint="canManageRoles ? null : $t('group.rights.noRight')"
        :grantable="grantable"
        :hint-for="blockedHint"
        :preview="previewRoles"
        @change="changeRole"
        @highlight="switchHighlight = $event"
      >
        <!--
          The same presets the admin area edits, offered where a group picks one. "Turn this
          into a channel" used to be a button here that silently took two rights off the member
          role; a channel is a template now, so the choice is visible before and recognisable
          after — and hovering one shows what it would change, before anything is replaced.
        -->
        <template #template-control>
          <div :title="$t('group.rights.applyTemplate')">
            <!-- Manual activation: picking one asks to replace every role, and the arrow keys
                 must not raise that dialog on every step. -->
            <os-toggle-group
              :options="templateOptions"
              activation="manual"
              :model-value="currentTemplate"
              :label="$t('admin.groupRoles.templateLabel')"
              @update:modelValue="confirmApplyTemplate"
              @hover="hoveredTemplateName = $event"
            />
          </div>
        </template>
      </group-rights-simple>
    </section>

    <!-- The full matrix, one tab per role, under the sentences rather than instead of them. Both
         edit the same draft, so a tick here shows up above straight away, and a hovered row
         points at the sentence and the state it decides. -->
    <section v-if="advanced" class="advanced" data-test="rights-advanced">
      <h3 class="advanced__title">{{ $t('group.rights.advancedTitle') }}</h3>

      <role-tabs
        :roles="orderedRoles"
        :active-name="activeRoleName"
        :label-for="roleLabel"
        :badge-for="(role) => isSystemGroupRole(role.name)"
        :blocked-for="blockedRole"
        :highlight-for="highlightsRole"
        :drafted-for="isRoleDrafted"
        :badge-title="$t('group.rights.systemRole')"
        @select="activeRoleName = $event"
        @hover="hoveredRoleName = $event"
      />

      <!-- No "add a role" here: a group defining its own roles is parked (#10356), the server
           refuses it, and a button that is refused is worse than no button. The five system
           roles are the whole vocabulary for now. -->

      <template v-if="activeRole">
        <header class="role-header">
          <!-- Also for the owner role: its RIGHTS cannot be edited (it holds the catalog), but
               its name can — "Owner" is what a group calls the person, and some call it
               something else. -->
          <ocelot-input
            id="role-label"
            v-model="draftLabel"
            class="role-label"
            :label="$t('group.rights.labelField')"
            :placeholder="roleLabel({ name: activeRole.name })"
            :disabled="!canEdit"
            data-test="role-label"
          >
            <template #label-append>
              <drafted-mark v-if="labelDrafted" data-test="role-label-drafted" />
            </template>
          </ocelot-input>
          <span v-if="activeRole.memberCount !== null" class="role-members">
            {{ $t('group.rights.members', { count: activeRole.memberCount }) }}
          </span>
          <os-button
            v-if="!activeRole.system && canManageRoles"
            :disabled="saving"
            data-test="role-delete"
            @click="confirmDelete"
          >
            {{ $t('group.rights.deleteRole') }}
          </os-button>
        </header>

        <!-- A role nobody can reach: every right on it is editable and none of it applies to
             anybody. Said here rather than left to the greyed rows, which showed WHAT was
             blocked and never why. -->
        <p v-if="pendingUnreachable" class="role-note" data-test="pending-unreachable">
          {{ $t('group.rights.pendingUnreachable') }}
        </p>

        <!-- The owner role is shown like the network owner: every right ticked, none editable. -->
        <p v-if="activeRole.protected" class="role-note" data-test="owner-note">
          {{ $t('group.rights.ownerHoldsEverything') }}
        </p>

        <permission-matrix
          :permissions="catalog"
          :granted="grantedOnScreen"
          :drafted="draftedRights"
          :diff="hoverDiff"
          :highlight="highlightedRights"
          :group-label="(name) => $t(`permissions.sections.${name}`)"
          :description-for="permLabel"
          :disabled-for="rowDisabled"
          :hint-for="blockedHint"
          :note-for="blockedHint"
          @toggle="toggle"
          @hover="hoveredRight = $event"
        />
        <!-- Back to what is stored, for the role on screen only: the other roles keep their draft.
             Here rather than among the buttons below, which act on every role at once. -->
        <div class="role-actions">
          <os-button
            :disabled="!isRoleDrafted(activeRole) || saving"
            data-test="role-discard"
            @click="discardRole(activeRole.name)"
          >
            {{ $t('group.rights.discardRole') }}
          </os-button>
        </div>
      </template>
    </section>

    <!-- One draft, so one Save: under whatever is unfolded, after everything it writes. -->
    <div class="actions">
      <os-button :disabled="!dirty || !canEdit" data-test="save" @click="requestSave">
        {{ $t('actions.save') }}
      </os-button>
      <os-button :disabled="!dirty || saving" data-test="revert" @click="resetDraft">
        {{ $t('group.rights.discardAll') }}
      </os-button>
      <button
        type="button"
        class="link-button"
        :data-test="advanced ? 'to-simple' : 'to-advanced'"
        @click="advanced = !advanced"
      >
        {{ advanced ? $t('group.rights.hideAdvanced') : $t('group.rights.toAdvanced') }}
      </button>
    </div>
    <confirm-modal
      v-if="templateToApply"
      :modalData="applyTemplateModalData"
      @close="templateToApply = null"
    />
    <!-- A save that changes who may edit this group's roles: said before it is written. -->
    <confirm-modal
      v-if="showRoleManageWarning"
      :modalData="roleManageWarningModalData"
      @close="showRoleManageWarning = false"
    />
    <confirm-modal
      v-if="showLeaveConfirmModal"
      :modalData="leaveConfirmModalData"
      @close="showLeaveConfirmModal = false"
    />
  </os-card>
</template>

<script>
import { OsButton, OsCard, OsToggleGroup } from '@ocelot-social/ui'
import ConfirmModal from '~/components/Modal/ConfirmModal'
import OcelotInput from '~/components/OcelotInput/OcelotInput'
import DraftedMark from '~/components/Permissions/DraftedMark.vue'
import GroupRightsSimple from '~/components/Permissions/GroupRightsSimple'
import PermissionMatrix from '~/components/Permissions/PermissionMatrix'
import RoleTabs from '~/components/Permissions/RoleTabs'

import {
  deleteGroupRoleMutation,
  groupRightsQuery,
  resetGroupRolesMutation,
  updateGroupRoleMutation,
} from '~/graphql/groupRoles.js'
import { USUAL_GROUP_ROLE } from '~/constants/groups'
import { canInGroup } from '~/utils/groupRights'
import groupRightsEditor from '~/mixins/groupRightsEditor'
import confirmLeaveIfUnsavedChanges from '~/mixins/confirmLeaveIfUnsavedChanges'
import blockReloadWhileUnsaved from '~/mixins/blockReloadWhileUnsaved'
import { iconRegistry } from '~/utils/iconRegistry'

// The right to edit this group's roles — whom it goes to, and whom it leaves, is asked about.
const ROLE_MANAGE = 'group.role.manage'

export default {
  mixins: [groupRightsEditor, confirmLeaveIfUnsavedChanges, blockReloadWhileUnsaved],
  components: {
    ConfirmModal,
    GroupRightsSimple,
    DraftedMark,
    OcelotInput,
    OsButton,
    OsCard,
    PermissionMatrix,
    RoleTabs,
    OsToggleGroup,
  },
  props: {
    group: { type: Object, required: true },
  },
  data() {
    return {
      /** The template the group runs on, as this page last knows it. */
      currentTemplate: this.group.template,
      icons: iconRegistry,
      /** The templates on offer, `{ name, roles }`. */
      templates: [],
      // The template the viewer picked, waiting for them to confirm. Replacing every role of a
      // group is too much for a browser confirm box — the same modal that asks about leaving
      // an editor asks about this.
      templateToApply: null,
      showRoleManageWarning: false,
      roles: [],
      myGroupPermissions: [],
      /** The network right each capped group right needs in THIS group, by group right. */
      networkPrerequisites: {},
    }
  },
  computed: {
    /** What this screen edits: the group's own roles. */
    editedRoles() {
      return this.roles
    },
    canManageRoles() {
      return this.myGroupPermissions.includes('group.role.manage')
    },
    /** Whether anything here can be changed right now. */
    canEdit() {
      return this.canManageRoles && !this.saving
    },
    savedMessage() {
      return 'group.rights.saved'
    },
    templateOptions() {
      return this.templates.map((template) => ({
        value: template.name,
        label: this.$t(`group.types.${template.name}`),
        disabled: !this.canEdit,
        attrs: { 'data-test': `template-${template.name}` },
      }))
    },
    /**
     * The roles this save gives `group.role.manage`. Their holders shape every role but the
     * owner's — take rights from the others, change what non-members see — so the save asks first.
     */
    roleManageGrants() {
      return this.changes.filter(
        (change) =>
          !change.protected &&
          change.permissions.includes(ROLE_MANAGE) &&
          !this.storedPermissions(change.name).includes(ROLE_MANAGE),
      )
    },
    /**
     * The viewer's own role, when this save takes `group.role.manage` from it: afterwards they
     * cannot edit the roles any more, and only an owner gives it back. The owner role cannot lose
     * it (it holds the catalog), and a network admin acting here holds it from outside the group.
     */
    roleManageLockout() {
      const own = this.group.myGroupRole?.name
      const change = this.changes.find((candidate) => candidate.name === own)
      if (!change || change.protected) return null
      const loses =
        this.storedPermissions(own).includes(ROLE_MANAGE) &&
        !change.permissions.includes(ROLE_MANAGE)
      return loses ? change : null
    },
    roleManageWarningModalData() {
      const grants = this.roleManageGrants
      const lockout = this.roleManageLockout
      const message = grants.length && lockout ? 'both' : grants.length ? 'grant' : 'lockout'
      return {
        titleIdent: 'group.rights.roleManageWarning.title',
        messageIdent: `group.rights.roleManageWarning.${message}`,
        messageParams: {
          roles: grants.map((role) => this.roleLabel(role)).join(', '),
          own: lockout ? this.roleLabel(lockout) : '',
        },
        buttons: {
          confirm: {
            danger: true,
            icon: this.icons.save,
            textIdent: 'group.rights.roleManageWarning.confirm',
            callback: () => this.save(),
          },
          cancel: { icon: this.icons.close, textIdent: 'actions.cancel', callback: () => {} },
        },
      }
    },
    applyTemplateModalData() {
      const template = this.$t(`group.types.${this.templateToApply}`)
      return {
        titleIdent: 'group.rights.applyTemplate',
        // Said when it is true: the draft is part of what the template replaces.
        messageIdent: this.dirty
          ? 'group.rights.confirmApplyTemplateDiscards'
          : 'group.rights.confirmApplyTemplate',
        messageParams: { template },
        buttons: {
          confirm: {
            danger: true,
            icon: this.icons.save,
            textIdent: 'actions.save',
            callback: () => this.applyTemplate(this.templateToApply),
          },
          cancel: { icon: this.icons.close, textIdent: 'actions.cancel', callback: () => {} },
        },
      }
    },
  },
  watch: {
    // A reload of the group by the parent is the latest word on it.
    'group.template'(template) {
      this.currentTemplate = template
    },
  },
  methods: {
    // Asked by confirmLeaveIfUnsavedChanges and blockReloadWhileUnsaved: the rights draft (both views
    // edit one) holds a change nobody saved.
    hasUnsavedChanges() {
      return this.dirty
    },
    /** The rights a role holds as stored, before this draft. */
    storedPermissions(name) {
      return this.editedRoles.find((role) => role.name === name)?.permissions ?? []
    },
    // Save, unless the save changes who may edit the roles: then ask first (roleManageWarning).
    requestSave() {
      if (this.roleManageGrants.length || this.roleManageLockout) {
        this.showRoleManageWarning = true
        return undefined
      }
      return this.save()
    },
    /**
     * A right can only be handed out by somebody who holds it — the same coverage rule the
     * backend enforces. Showing an ineffective checkbox would promise an effect that the save
     * would then refuse.
     */
    grantable(permission) {
      return !!permission && this.myGroupPermissions.includes(permission.key)
    },
    rowDisabled(permission) {
      return (
        !this.canEdit ||
        this.activeRole?.protected ||
        !this.grantable(permission) ||
        this.isMandatory(permission) ||
        this.isMoot(permission)
      )
    },
    /** The reasons only a GROUP has: a right the network withholds, or a feature switched off. */
    gateHint(permission) {
      if (!permission || this.grantable(permission)) return null
      if (permission.requiresNetworkPermission) {
        // Resolved for this group where the server said so: the catalog's own entry may still
        // carry a placeholder (videoCall.create_<door>), which read as a right nobody has.
        return this.$t('group.rights.blockedByNetwork', {
          permission:
            this.networkPrerequisites[permission.key] ?? permission.requiresNetworkPermission,
        })
      }
      if (permission.gatedBy?.length) {
        return this.$t('group.rights.blockedByFeature', { feature: permission.gatedBy.join(', ') })
      }
      return null
    },
    async storeRole(name, permissions, label) {
      const { data } = await this.$apollo.mutate({
        mutation: updateGroupRoleMutation(),
        variables: { groupId: this.group.id, name, permissions, label },
      })
      return data.updateGroupRole
    },
    mergeRole(role) {
      const index = this.roles.findIndex((candidate) => candidate.name === role.name)
      if (index === -1) {
        this.roles = [...this.roles, role]
      } else {
        this.roles = this.roles.map((candidate) =>
          candidate.name === role.name ? role : candidate,
        )
      }
    },
    /**
     * Picking a template — including the one the group already runs on, which is what "reset to
     * defaults" used to be. Two controls for one act was one too many, and the old one was
     * worse than redundant: it looked the template up by the group's VISIBILITY, so a group
     * whose rights had drifted away from its preset was reset to a different preset than the
     * one it came from.
     *
     * Confirmed, because it replaces every role rather than changing one right — and named in
     * the question, so "I meant the other one" is caught before the roles are gone.
     */
    confirmApplyTemplate(name) {
      this.templateToApply = name
    },
    async applyTemplate(template) {
      this.saving = true
      try {
        const { data } = await this.$apollo.mutate({
          mutation: resetGroupRolesMutation(),
          variables: { groupId: this.group.id, template },
        })
        this.roles = data.resetGroupRoles
        // Held here rather than written into the parent's group: the page owns what it just
        // did, and the parent's next load of the group says it again.
        this.currentTemplate = template
        this.resetDraft()
        this.$toast.success(this.$t('group.rights.saved'))
      } catch (error) {
        this.$toastBackendError(error)
      } finally {
        this.saving = false
      }
    },
    async confirmDelete() {
      if (!this.activeRole || this.activeRole.system) return
      // Members have to land somewhere, or their membership would point at a role that is gone.
      const reassignTo = USUAL_GROUP_ROLE
      if (
        !window.confirm(
          this.$t('group.rights.confirmDelete', {
            role: this.roleLabel(this.activeRole),
            target: this.roleLabel({ name: reassignTo }),
          }),
        )
      ) {
        return
      }
      this.saving = true
      try {
        const { name } = this.activeRole
        await this.$apollo.mutate({
          mutation: deleteGroupRoleMutation(),
          variables: { groupId: this.group.id, name, reassignTo },
        })
        this.roles = this.roles.filter((role) => role.name !== name)
        this.$delete(this.drafts, name)
        this.activeRoleName = USUAL_GROUP_ROLE
      } catch (error) {
        this.$toastBackendError(error)
      } finally {
        this.saving = false
      }
    },
  },
  apollo: {
    rights: {
      query() {
        return groupRightsQuery()
      },
      variables() {
        return { id: this.group.id }
      },
      // Always ask the server when the page is entered. A group's roles carry no id, so the cache
      // keeps them embedded in the group and no save on this page can reach them there: with the
      // default cache-first, re-entering the page showed the roles as they were BEFORE the last
      // save (#10490). The cached answer still arrives first, flagged loading, and is skipped below.
      fetchPolicy: 'cache-and-network',
      // Reading a group's roles needs group.role.manage, and the settings let in a network admin
      // who could only elevate yet. Asked anyway, the server refused, and during server-side
      // rendering that refusal failed the whole page with "Server error". Skipped instead, and
      // reactive: elevating refreshes the group, and only then does the query run (as on the
      // members tab).
      skip() {
        return !canInGroup('group.role.manage', this.group)
      },
      manual: true,
      result({ data, loading }) {
        if (loading || !data) return
        this.catalog = data.groupPermissionCatalog ?? []
        this.templates = data.groupTemplates ?? []
        const group = data.Group?.[0]
        this.roles = group?.roles ?? []
        this.myGroupPermissions = group?.myGroupPermissions ?? []
        this.networkPrerequisites = Object.fromEntries(
          (group?.networkPrerequisites ?? []).map((entry) => [
            entry.key,
            entry.requiresNetworkPermission,
          ]),
        )
        // A refetch (another tab saved, the page re-entered) must not throw away what the user
        // is still editing; the draft follows the server only while it holds nothing of its own.
        if (!this.dirty) this.resetDraft()
      },
    },
  },
}
</script>

<style scoped>
/* The button rows and the matrix are shared components (components/Permissions/*); what is
   left here is this page's own furniture. */
.title {
  margin-bottom: 0;
}
/* Set off from the sentences above it, which stay on screen while it is unfolded. */
.advanced {
  margin-top: var(--space-large);
  padding-top: var(--space-base);
  border-top: 1px solid var(--border-color-softer);
}
.advanced__title {
  margin: 0 0 var(--space-base);
}
.description {
  color: var(--text-color-soft);
  margin-bottom: var(--space-base);
}
.switches {
  list-style: none;
  padding: 0;
  margin: 0 0 var(--space-base);
}
.switch {
  padding: var(--space-xx-small) 0;

  label {
    display: flex;
    gap: var(--space-x-small);
    align-items: baseline;
    cursor: pointer;
  }
}
.switch--disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-small);
  align-items: center;
  margin-top: var(--space-base);
}
.role-create {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-x-small);
  margin-bottom: var(--space-small);
}
.role-header {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-small);
  justify-content: space-between;
  align-items: baseline;
}
.role-members {
  color: var(--text-color-soft);
}
.role-actions {
  margin-top: var(--space-base);
}
.role-note {
  color: var(--text-color-soft);
}
</style>
