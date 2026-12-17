<template>
  <os-card>
    <h2 class="title">{{ $t('admin.roles.title') }}</h2>
    <p class="description">{{ $t('admin.roles.description') }}</p>

    <!-- Role switcher: one pill per role, plus an add button that turns into a
         name input. Only the active role's permissions are shown below. -->
    <!-- Role switcher: one pill per role, plus an add button that turns into a
         name input. Only the active role's permissions are shown below. -->
    <role-tabs
      :roles="orderedRoles"
      :active-name="activeRoleName"
      :label-for="(role) => networkRoleLabel(role.name)"
      :badge-for="isFixedRole"
      :badge-title="$t('admin.roles.protected')"
      :drafted-for="isDirty"
      :drafted-title="$t('actions.unsavedChanges.title')"
      :label="$t('admin.roles.title')"
      @select="setActive"
      @hover="hoveredRoleName = $event"
    >
      <template #extra>
        <!-- Add a role: the + button morphs into a name input -->
        <!-- Ghost, like the page's other secondary actions — it is not a role, so it does not
             look like one of the tabs beside it — and primary like them, so it hovers the same
             green rather than the dark grey of the default variant. -->
        <os-button
          v-if="!creating"
          variant="primary"
          size="sm"
          appearance="ghost"
          class="role-tab--add"
          :title="$t('admin.roles.create')"
          :aria-label="$t('admin.roles.create')"
          data-test="role-add"
          @click="startCreate"
        >
          <os-icon :icon="icons.plus" />
        </os-button>
        <span v-else class="role-tab role-tab--input" data-test="role-create">
          <input
            ref="newRoleInput"
            v-model="newRole.name"
            type="text"
            class="role-tab__input"
            :placeholder="$t('admin.roles.nameLabel')"
            :aria-label="$t('admin.roles.create')"
            data-test="new-role-name"
            @keyup.enter="createRole"
            @keyup.esc="cancelCreate"
          />
          <button
            type="button"
            class="role-tab__confirm"
            :disabled="!newRole.name || saving"
            :aria-label="$t('admin.roles.create')"
            data-test="new-role-create"
            @click="createRole"
          >
            <os-icon :icon="icons.check" />
          </button>
          <button
            type="button"
            class="role-tab__cancel"
            :aria-label="$t('actions.cancel')"
            @click="cancelCreate"
          >
            <os-icon :icon="icons.close" />
          </button>
        </span>
      </template>
    </role-tabs>

    <!-- Active role -->
    <section v-if="activeRole" class="role" :data-test="`role-${activeRole.name}`">
      <header class="role__header">
        <h3 class="role__name">
          <template v-if="!renaming">
            <span class="role__label">{{ $t('admin.roles.roleLabel') }}:</span>
            {{ networkRoleLabel(activeRole.name) }}
            <button
              v-if="canRename(activeRole)"
              type="button"
              class="role__rename"
              :title="$t('admin.roles.rename')"
              :aria-label="$t('admin.roles.rename')"
              data-test="role-rename"
              @click="startRename"
            >
              ✎
            </button>
            <span v-if="activeRole.protected" class="role__badge">
              {{ $t('admin.roles.protected') }}
            </span>
          </template>
          <span v-else class="role-tab role-tab--input" data-test="role-rename-edit">
            <input
              ref="renameInput"
              v-model="renameValue"
              type="text"
              class="role-tab__input"
              :placeholder="$t('admin.roles.nameLabel')"
              :aria-label="$t('admin.roles.rename')"
              data-test="rename-role-name"
              @keyup.enter="renameRole"
              @keyup.esc="cancelRename"
            />
            <button
              type="button"
              class="role-tab__confirm"
              :disabled="!renameValue.trim() || renameValue.trim() === activeRole.name || saving"
              :aria-label="$t('admin.roles.rename')"
              data-test="rename-role-confirm"
              @click="renameRole"
            >
              <os-icon :icon="icons.check" />
            </button>
            <button
              type="button"
              class="role-tab__cancel"
              :aria-label="$t('actions.cancel')"
              @click="cancelRename"
            >
              <os-icon :icon="icons.close" />
            </button>
          </span>
        </h3>
        <nuxt-link
          class="role__members"
          :to="{ name: 'admin-users', query: { q: `role:${activeRole.name}` } }"
          :data-test="`role-${activeRole.name}-members`"
        >
          {{ $t('admin.roles.members', { count: activeRole.memberCount || 0 }) }}
        </nuxt-link>
      </header>

      <template v-if="forms[activeRole.name]">
        <p v-if="activeRole.protected" class="role__protected-note">
          {{ $t('admin.roles.allPermissions') }}
        </p>

        <!-- Concurrent-edit conflict: another admin changed this role while the current
             admin has unsaved edits. The draft is kept (their work is never silently lost);
             the diverged rows are highlighted below. Load = discard mine, take the server's;
             Keep = keep editing (my save will overwrite). -->
        <conflict-banner
          v-if="conflicts[activeRole.name]"
          class="role__conflict"
          :message="$t('admin.roles.conflict.message')"
          :load-label="$t('admin.roles.conflict.load')"
          :keep-label="$t('admin.roles.conflict.keep')"
          :data-test="`role-${activeRole.name}-conflict`"
          @load="loadServerVersion(activeRole.name)"
          @keep="dismissConflict(activeRole.name)"
        />

        <!-- Two-column masonry on desktop (>=1024px) for a compact overview; each
             group stays intact (break-inside: avoid). Single column on mobile. -->
        <permission-matrix
          :permissions="permissionCatalog"
          :granted="grantedPermissions"
          :drafted="draftedRights"
          :drafted-title="$t('actions.unsavedChanges.title')"
          :diff="matrixDiff"
          :group-label="groupLabel"
          :disabled-for="(permission) => !mayToggle(activeRole, permission)"
          :hint-for="(permission) => permissionHint(activeRole, permission)"
          :note-for="
            (permission) =>
              permission.available === false ? $t('admin.roles.permUnavailable') : null
          "
          :description-for="permLabel"
          :test-prefix="`role-${activeRole.name}-perm-`"
          @toggle="setPermission"
        >
          <template #note="{ permission }">
            <nuxt-link
              v-if="permission.gatedBy && $can('policy.manage')"
              :to="`/admin/policy#${permission.gatedBy}`"
              class="perm-gate-link"
              :data-test="`perm-gate-link-${permission.key}`"
            >
              {{ $t('admin.roles.permUnavailableLink') }}
            </nuxt-link>
          </template>
        </permission-matrix>

        <div class="role__actions">
          <!-- Always visible; disabled (with a hint) where the action does not apply. -->
          <span class="role__action" :title="saveHint(activeRole)">
            <os-button
              variant="primary"
              appearance="filled"
              :disabled="saveDisabled(activeRole)"
              :data-test="`role-${activeRole.name}-save`"
              @click="saveRole(activeRole)"
            >
              {{ $t('admin.roles.save') }}
            </os-button>
          </span>
          <!-- Back to the saved rights: the draft is rebuilt from the server set, as the conflict
               banner's "load" does. Only when there is something to discard. -->
          <span class="role__action">
            <os-button
              appearance="outline"
              :disabled="!isDirty(activeRole) || saving"
              :data-test="`role-${activeRole.name}-discard`"
              @click="discardChanges(activeRole)"
            >
              {{ $t('admin.roles.discard') }}
            </os-button>
          </span>
          <span class="role__action" :title="deleteHint(activeRole)">
            <os-button
              variant="danger"
              appearance="ghost"
              :disabled="!canDelete(activeRole) || saving"
              :data-test="`role-${activeRole.name}-delete`"
              @click="removeRole(activeRole)"
            >
              {{ $t('admin.roles.delete') }}
            </os-button>
          </span>
        </div>
      </template>
    </section>

    <!-- Soft warnings around role.manage: an admin about to strip it from their own role
         (a self-lockout, recoverable only by an owner), or about to give it to a role (its
         holders shape every role but owner freely). Not hard blocks — the owner role is the
         real failsafe. -->
    <confirm-modal
      v-if="showConfirmModal"
      :modalData="confirmModalData"
      @close="showConfirmModal = false"
    />
    <confirm-modal
      v-if="showLeaveConfirmModal"
      :modalData="leaveConfirmModalData"
      @close="showLeaveConfirmModal = false"
    />
  </os-card>
</template>

<script>
import { OsButton, OsCard, OsIcon } from '@ocelot-social/ui'
import ConfirmModal from '~/components/Modal/ConfirmModal'
import ConflictBanner from '~/components/ConflictBanner.vue'
import PermissionMatrix from '~/components/Permissions/PermissionMatrix'
import RoleTabs from '~/components/Permissions/RoleTabs'
import permissionsChangedSubscription from '~/graphql/PermissionsSubscription'
import { iconRegistry } from '~/utils/iconRegistry'
import { NETWORK_PERMISSIONS, permissionLabel } from '~/utils/permissionLabel'
import { diffBetween, permissionSetOf, samePermissions } from '~/utils/permissionDiff'
import {
  createRoleMutation,
  deleteRoleMutation,
  permissionCatalogQuery,
  renameRoleMutation,
  rolesQuery,
  updateRoleMutation,
} from '~/graphql/admin/Roles.js'
import confirmLeaveIfUnsavedChanges from '~/mixins/confirmLeaveIfUnsavedChanges'
import networkRoleLabel from '~/mixins/networkRoleLabel'
import blockReloadWhileUnsaved from '~/mixins/blockReloadWhileUnsaved'

const emptyPermissionMap = (catalog) =>
  catalog.reduce((map, permission) => ({ ...map, [permission.key]: false }), {})

export default {
  mixins: [confirmLeaveIfUnsavedChanges, networkRoleLabel, blockReloadWhileUnsaved],
  components: {
    ConfirmModal,
    ConflictBanner,
    OsButton,
    OsCard,
    OsIcon,
    PermissionMatrix,
    RoleTabs,
  },
  middleware: ['isAdmin'],
  data() {
    return {
      roles: [],
      permissionCatalog: [],
      // Editable drafts keyed by role name, rebuilt whenever roles load.
      forms: {},
      // Concurrent-edit conflicts keyed by role name: true while a locally-edited draft's
      // server set has moved under it (another admin saved). Cleared by resolving or
      // dismissing the banner; re-raised by the next remote change.
      conflicts: {},
      // The single role currently shown.
      activeRoleName: null,
      // The role pill currently hovered, to preview its diff against the active role.
      hoveredRoleName: null,
      // Whether the + button is in name-input mode.
      creating: false,
      newRole: { name: '' },
      // Whether the active role's name is being edited (rename mode), and its draft.
      renaming: false,
      renameValue: '',
      saving: false,
      // Confirm-modal state for the self-lockout warning (see saveRole).
      showConfirmModal: false,
      confirmModalData: null,
    }
  },
  apollo: {
    roles: {
      query: rolesQuery,
      fetchPolicy: 'cache-and-network',
      result() {
        this.buildForms()
      },
    },
    permissionCatalog: {
      query: permissionCatalogQuery,
      // cache-and-network so re-entering this route (admin tabs are separate routes via
      // <nuxt-child/>) always re-resolves `available` against the CURRENT policy/config —
      // otherwise a cache-first read shows a gate's stale state (e.g. apiKey.create still
      // greyed out right after enabling API keys on the policy tab).
      fetchPolicy: 'cache-and-network',
      // Rebuild the forms once the catalog is known — otherwise a roles result that
      // arrives first builds them against an empty catalog (owner would show no
      // checked permissions).
      result() {
        this.buildForms()
      },
    },
    // Live signal that effective permissions may have changed: a role's permission set,
    // a user's role assignment, OR a permission-gating policy toggle (e.g. apiKeysEnabled).
    // Refetch the catalog so its `available` flags and the role sets reflect it without a
    // reload; unsaved edits are preserved by buildForms.
    $subscribe: {
      permissionsChanged: {
        query: permissionsChangedSubscription(),
        result({ data }) {
          this.onPermissionsChanged(data && data.permissionsChanged)
        },
      },
    },
  },
  created() {
    this.icons = iconRegistry
    // Select a default active role from any roles already present (e.g. in tests);
    // the apollo result() re-runs this once roles load.
    this.ensureActive()
  },
  computed: {
    // Display order: lowest-privilege first (the baseline `user` group leads, the
    // protected `owner` failsafe — which has no editable settings — trails). The
    // backend returns roles broadest-first (owner → … → user); reversing reads the
    // hierarchy bottom-up, which is what the admin wants to start from.
    orderedRoles() {
      return [...this.roles].reverse()
    },
    // The roles whose draft differs from the server, in tab order.
    dirtyRoles() {
      return this.orderedRoles.filter((role) => this.isDirty(role))
    },
    // The role object currently selected in the switcher.
    activeRole() {
      return this.roles.find((role) => role.name === this.activeRoleName) || null
    },
    // When hovering another pill, map each permission key to how it differs from the
    // active role: 'added' (hovered role has it, active doesn't) / 'removed' (active
    // has it, hovered doesn't). Empty while hovering nothing or the active role.
    /** The active role's granted keys as a list — the shape the shared matrix reads. */
    grantedPermissions() {
      const form = this.forms[this.activeRoleName]
      if (!form) return []
      return this.permissionCatalog
        .filter((permission) => form.permissions[permission.key])
        .map((permission) => permission.key)
    },
    /**
     * What the rows mark: the hover preview takes precedence, the conflict diff stays up
     * while its banner does.
     */
    /**
     * The rights of the role on screen the draft changes against what is stored — what the
     * matrix marks as unsaved. Asked through isDirty, which already knows the read-only owner.
     */
    draftedRights() {
      const role = this.activeRole
      if (!role || !this.isDirty(role)) return []
      return Object.keys(
        diffBetween(
          this.permissionCatalog,
          this.permissionSetOf(role),
          new Set(this.grantedPermissions),
        ),
      )
    },
    matrixDiff() {
      return { ...this.conflictDiff, ...this.hoverDiff }
    },
    hoverDiff() {
      if (!this.hoveredRoleName || this.hoveredRoleName === this.activeRoleName) return {}
      const hovered = this.roles.find((role) => role.name === this.hoveredRoleName)
      if (!hovered) return {}
      return diffBetween(
        this.permissionCatalog,
        this.permissionSetOf(this.activeRole),
        this.permissionSetOf(hovered),
      )
    },
    // While a conflict banner is up for the active role, which permissions the OTHER admin
    // changed relative to this draft's baseline — 'added' (server now grants it) / 'removed'
    // (server dropped it). These are exactly the keys the current admin's save would revert,
    // so they are highlighted (reusing the hover-diff green/red). Empty when no conflict.
    conflictDiff() {
      const form = this.activeRole && this.forms[this.activeRoleName]
      if (!this.activeRole || !this.conflicts[this.activeRoleName] || !form) return {}
      return diffBetween(
        this.permissionCatalog,
        new Set(form.baseline),
        this.permissionSetOf(this.activeRole),
      )
    },
  },
  methods: {
    // Asked by confirmLeaveIfUnsavedChanges and blockReloadWhileUnsaved: any role whose draft differs
    // from the server — a tab switch keeps drafts, so not only the open one counts — and a name
    // typed for a new role or for a rename that was not confirmed yet.
    hasUnsavedChanges() {
      return this.pendingName() || this.roles.some((role) => this.isDirty(role))
    },
    // A name typed for a new role or for a rename, not confirmed yet.
    pendingName() {
      const namingNewRole = this.creating && this.newRole.name.trim() !== ''
      const renamingRole =
        this.renaming && !!this.activeRole && this.renameValue.trim() !== this.activeRole.name
      return namingNewRole || renamingRole
    },
    // Asked by confirmLeaveIfUnsavedChanges: the roles the leave dialog names, in tab order.
    // None while a name is typed: that is no role's draft, and naming only the roles would
    // leave it out — the general message covers both.
    unsavedChangesIn() {
      if (this.pendingName()) return []
      return this.dirtyRoles.map((role) => this.networkRoleLabel(role.name))
    },
    // "Stay" in the leave dialog: show a role with unsaved changes, unless one is shown already.
    // Not while a name is typed: switching tabs closes the create and rename fields, and "Stay"
    // would throw away exactly what it was chosen to keep.
    revealUnsavedChanges() {
      if (this.pendingName()) return
      if (!this.dirtyRoles.length || (this.activeRole && this.isDirty(this.activeRole))) return
      this.setActive(this.dirtyRoles[0].name)
    },
    // A permissionsChanged signal arrived: a role's permission set, a user's role
    // assignment, a permission-gating policy toggle, OR a rename (here or elsewhere).
    // On a rename, follow the selection to the new name and patch this client's cache
    // BEFORE refetching, so a viewer who had the renamed role selected keeps it (rather
    // than the refetch's stale cache emit dropping it). Then refetch to reconcile.
    onPermissionsChanged(change) {
      if (change && change.previousRoleName) {
        this.followRename(change.previousRoleName, change.roleName)
      }
      this.refreshFromServer()
    },
    // Reflect a rename that happened on this or another client: patch the roles-query
    // cache (so a cache-and-network refetch never re-serves the old name), mirror it in
    // the local list, move the selection if it was on the renamed role, and rebuild the
    // drafts so the role body keeps rendering.
    followRename(oldName, newName) {
      if (!newName || oldName === newName) return
      // If this client has the rename editor open on the very role being renamed, close it:
      // its renameValue is now stale, and confirming would submit it against the (already
      // renamed) role. Checked before the selection moves off oldName below.
      if (this.renaming && this.activeRoleName === oldName) this.cancelRename()
      // Move the selection FIRST. Patching the cache below writes the roles query, which
      // broadcasts SYNCHRONOUSLY to the roles smart-query (→ result → buildForms →
      // ensureActive). If the selection were still the old name at that point, ensureActive
      // would reset it to the first tab (the "jump to front" flash) before we could follow.
      if (this.activeRoleName === oldName) this.activeRoleName = newName
      this.patchRolesCacheRename(this.$apollo?.provider?.defaultClient, oldName, { name: newName })
      this.roles = this.roles.map((role) =>
        role.name === oldName ? { ...role, name: newName } : role,
      )
      // Carry any in-progress (unsaved) draft from the old name to the new one — forms are
      // keyed by role name, so a rename mid-edit would otherwise drop the edits. buildForms
      // then preserves it as dirty (or rebuilds it from the server when it was clean).
      if (this.forms[oldName] && !this.forms[newName]) {
        this.forms = { ...this.forms, [newName]: this.forms[oldName] }
      }
      this.buildForms()
    },
    // Refetch catalog (its `available` flags) + roles after a permissionsChanged signal.
    // Guarded with optional chaining so it is a no-op in environments without live
    // smart queries (e.g. unit mounts).
    refreshFromServer() {
      this.$apollo.queries.permissionCatalog?.refetch()
      this.$apollo.queries.roles?.refetch()
    },
    buildForms() {
      const forms = {}
      const conflicts = {}
      for (const role of this.roles) {
        const existing = this.forms[role.name]
        // Preserve an editable role's draft only when THIS admin has locally edited it, so a
        // live refetch (another admin's change, or a permission-gating policy toggle) does
        // not clobber in-progress work — but an untouched draft DOES refresh to the new
        // server set. `isLocallyEdited` compares against the draft's own build-time baseline
        // (not `role.permissions`, which the refetch has already moved), so a remote change
        // under an unedited form is not mistaken for a local edit (which would leave the
        // checkboxes showing the stale set until a reload). Protected roles → always rebuilt.
        if (!role.protected && existing && this.isLocallyEdited(role.name)) {
          forms[role.name] = existing
          // A conflict is a real disagreement: the server set moved from what this draft was
          // built on AND our draft still differs from that new set. If our edit happens to
          // match what another admin saved, there is nothing to reconcile — no banner. A
          // resolved/dismissed banner only re-raises on a genuinely new move (baseline
          // advanced on dismiss), never on a plain rebuild.
          if (this.serverMovedFromBaseline(role, existing) && this.isDirty(role)) {
            conflicts[role.name] = true
          }
          continue
        }
        const permissions = emptyPermissionMap(this.permissionCatalog)
        // Protected roles (owner) hold the full catalog — shown all-checked, disabled.
        const keys = role.protected ? Object.keys(permissions) : role.permissions
        for (const key of keys) permissions[key] = true
        forms[role.name] = {
          permissions,
          // Snapshot of the server set this draft was built from, so a later refetch can
          // tell a local edit apart from a remote change (see isLocallyEdited).
          baseline: [...keys],
        }
      }
      this.forms = forms
      this.conflicts = conflicts
      this.ensureActive()
    },
    // Whether the current server permission set of `role` differs from the set `form` was
    // built on (its baseline) — i.e. another writer moved it since this draft started.
    serverMovedFromBaseline(role, form) {
      const server = [...role.permissions].sort()
      const baseline = [...(form.baseline || [])].sort()
      return server.length !== baseline.length || server.some((key, i) => key !== baseline[i])
    },
    /** One of the two checkbox writes the form object takes, from the shared matrix. */
    setPermission(key, enabled) {
      const form = this.forms[this.activeRoleName]
      if (!form) return
      this.$set(form.permissions, key, enabled)
    },
    // Resolve a conflict by discarding local edits and rebuilding the draft from the current
    // server set (take theirs). The banner clears; baseline advances to the server set.
    loadServerVersion(name) {
      const role = this.roles.find((r) => r.name === name)
      if (!role) return
      const permissions = emptyPermissionMap(this.permissionCatalog)
      const keys = role.protected ? Object.keys(permissions) : role.permissions
      for (const key of keys) permissions[key] = true
      this.$set(this.forms, name, { permissions, baseline: [...keys] })
      this.$set(this.conflicts, name, false)
    },
    // Throw the draft away: the form shows the role's saved rights again.
    discardChanges(role) {
      this.loadServerVersion(role.name)
    },
    // Keep editing (keep mine): hide the banner but preserve the draft. Advance the draft's
    // baseline to the acknowledged server set so a plain rebuild does not re-pop the banner;
    // only a genuinely NEW remote move raises it again. The eventual save overwrites theirs.
    dismissConflict(name) {
      const form = this.forms[name]
      const role = this.roles.find((r) => r.name === name)
      if (form && role) form.baseline = [...role.permissions]
      this.$set(this.conflicts, name, false)
    },
    // Localized label for a permission group, falling back to the raw group name.
    // vuex-i18n returns the key itself when there is no translation.
    groupLabel(group) {
      const path = `permissions.sections.${group}`
      const label = this.$t(path)
      return label && label !== path ? label : group
    },
    // Localized description for a permission. The catalog key is dotted, so it is
    // sanitised to a flat i18n key; falls back to the catalog's English description
    // (e.g. for a permission added before its translation exists).
    permLabel(permission) {
      return permissionLabel(this.$t.bind(this), NETWORK_PERMISSIONS, permission)
    },
    // The effective permission key set of a role (full catalog for protected roles).
    permissionSetOf(role) {
      return permissionSetOf(role, this.permissionCatalog)
    },
    // Keep a valid role selected: default to the first one shown (lowest-privilege,
    // the baseline `user` group), and re-select after a role is deleted/renamed away.
    ensureActive() {
      if (!this.roles.length) {
        this.activeRoleName = null
        return
      }
      if (!this.roles.some((role) => role.name === this.activeRoleName)) {
        // A previously-selected role vanished from the list. Don't snap to the first tab
        // on a transient stale-cache emit while a refetch is still in flight — the fresh
        // network list may still hold it (e.g. a rename following its new name). Only
        // fall back once loading has settled. The initial (null) selection is immediate.
        if (this.activeRoleName && this.$apollo?.queries?.roles?.loading) return
        this.activeRoleName = this.orderedRoles[0].name
      }
    },
    setActive(name) {
      this.activeRoleName = name
      this.cancelCreate()
      this.cancelRename()
    },
    // Fixed roles: `owner` (protected) and `user` (the baseline everybody holds) are load-bearing
    // by name (owner ⇒ full catalog, user ⇒ the baseline fallback) and cannot be renamed or
    // deleted by anybody — the backend refuses both (MANDATORY_ROLE_NAMES). Only they carry the
    // lock on their tab. A role this viewer may not change is a different matter: its form says
    // so, and a lock there would claim the role is fixed for everybody.
    isFixedRole(role) {
      return Boolean(role.protected) || role.name === 'user'
    },
    canRename(role) {
      return !this.isFixedRole(role) && this.mayChange(role)
    },
    // `role.manage` shapes every role but the protected `owner` freely — its rights included,
    // removing and adding any. The page is only reachable with that right.
    mayChange(role) {
      return !role.protected
    },
    // A right can be switched in any role the viewer may change, when its feature exists.
    mayToggle(role, permission) {
      return this.mayChange(role) && permission.available !== false
    },
    permissionHint(_role, permission) {
      return permission.available === false ? this.$t('admin.roles.permUnavailable') : null
    },
    startRename() {
      this.creating = false
      this.renaming = true
      this.renameValue = this.activeRole.name
      this.$nextTick(() => {
        if (this.$refs.renameInput) this.$refs.renameInput.focus()
      })
    },
    cancelRename() {
      this.renaming = false
      this.renameValue = ''
    },
    // Reflect a rename in the roles-query cache so every subsequent read already carries
    // the new name — the refetch below AND the permissionsChanged-triggered refresh both
    // fetch cache-and-network, so a stale cache emit (still holding the OLD name) would
    // otherwise make ensureActive reset the selection to the first tab.
    patchRolesCacheRename(store, oldName, renamed) {
      if (!renamed) return
      let cached
      try {
        cached = store.readQuery({ query: rolesQuery })
      } catch (e) {
        // The roles query is not in the cache yet — nothing to patch.
        return
      }
      if (!cached) return
      store.writeQuery({
        query: rolesQuery,
        data: {
          roles: cached.roles.map((role) =>
            role.name === oldName ? { ...role, ...renamed } : role,
          ),
        },
      })
    },
    // Rename the active role, keeping its permissions and members. Follow the rename
    // locally (select the new name, patch the cache, rebuild drafts) via the same path as
    // a remote rename, THEN refetch. We deliberately do NOT patch the cache in the mutation
    // `update`: writeQuery there broadcasts to the roles smart-query while the selection is
    // still the old name, which resets it to the first tab (a "jump to front" flash).
    async renameRole() {
      const oldName = this.activeRole.name
      const newName = this.renameValue.trim()
      if (!newName || newName === oldName || this.saving) return
      this.saving = true
      try {
        await this.$apollo.mutate({
          mutation: renameRoleMutation,
          variables: { name: oldName, newName },
        })
        this.followRename(oldName, newName)
        this.cancelRename()
        this.$toast.success(this.$t('admin.roles.renameSuccess'))
      } catch (err) {
        this.$toast.error(this.$t('admin.roles.renameError', { message: this.$backendError(err) }))
        return
      } finally {
        this.saving = false
      }
      // Best-effort reconciliation, OUTSIDE the mutation's try: followRename already updated
      // the UI optimistically, so a refetch hiccup must not surface as a rename error on top
      // of the success toast already shown.
      await this.$apollo.queries.roles.refetch().catch(() => undefined)
    },
    startCreate() {
      this.cancelRename()
      this.creating = true
      this.newRole.name = ''
      this.$nextTick(() => {
        if (this.$refs.newRoleInput) this.$refs.newRoleInput.focus()
      })
    },
    cancelCreate() {
      this.creating = false
      this.newRole.name = ''
    },
    selectedPermissions(permissionMap) {
      return Object.keys(permissionMap).filter((key) => permissionMap[key])
    },
    isDirty(role) {
      const form = this.forms[role.name]
      // A protected role (owner) is read-only: its form shows the whole catalog while the server
      // stores none, so comparing the two would call it changed forever.
      if (!form || role.protected) return false
      return !samePermissions(this.selectedPermissions(form.permissions), role.permissions)
    },
    // Whether the draft differs from the server set it was BUILT from (its baseline),
    // i.e. this admin has toggled something locally. Unlike isDirty (draft vs the current
    // server set), this is stable across a live refetch that moves role.permissions, so it
    // only protects genuine in-progress edits from being rebuilt (see buildForms).
    isLocallyEdited(roleName) {
      const form = this.forms[roleName]
      if (!form || !form.baseline) return false
      return !samePermissions(this.selectedPermissions(form.permissions), form.baseline)
    },
    canDelete(role) {
      // Any empty role but the fixed ones (owner, user), also one above the viewer: deleting takes
      // nobody's rights, and a role with members would orphan them — reassign first. All three
      // enforced by the backend.
      return !role.protected && role.name !== 'user' && (role.memberCount || 0) === 0
    },
    hasMembers(role) {
      return (role.memberCount || 0) > 0
    },
    saveDisabled(role) {
      // Protected roles are read-only; otherwise save only when there are changes.
      return !this.mayChange(role) || !this.isDirty(role) || this.saving
    },
    saveHint(role) {
      return role.protected ? this.$t('admin.roles.protectedHint') : ''
    },
    deleteHint(role) {
      if (this.canDelete(role)) return ''
      // A role that is only undeletable because it still has members gets the
      // specific "reassign first" hint.
      if (!role.protected && role.name !== 'user' && this.hasMembers(role)) {
        return this.$t('admin.roles.cannotDeleteHasMembers')
      }
      return this.$t('admin.roles.cannotDelete')
    },
    // Would saving `role` strip role.manage from the CURRENT user's own role? In the
    // single-role model that locks the actor out of this very page — recoverable only
    // by an owner. The owner role is the hard failsafe (it always holds role.manage,
    // checkboxes disabled), so this is a soft confirm, not a block. Guarded for unit
    // tests where $store/$can are absent.
    wouldLockSelfOut(role) {
      const ownRole = this.$store?.getters?.['auth/user']?.roleName
      if (!ownRole || role.name !== ownRole) return false
      if (typeof this.$can !== 'function' || !this.$can('role.manage')) return false
      return !this.selectedPermissions(this.forms[role.name].permissions).includes('role.manage')
    },
    // Does saving `role` give it role.manage it did not hold? That right shapes every role but
    // `owner` freely — removing rights from roles above its holder included, which then lets
    // them act on those roles' holders. A soft confirm with the risks, like the self-lockout.
    grantsRoleManage(role) {
      if (role.protected || role.permissions.includes('role.manage')) return false
      return this.selectedPermissions(this.forms[role.name].permissions).includes('role.manage')
    },
    confirmSave(role, ident) {
      this.confirmModalData = {
        titleIdent: `admin.roles.${ident}.title`,
        messageIdent: `admin.roles.${ident}.message`,
        messageParams: { role: role.name },
        buttons: {
          confirm: {
            danger: true,
            icon: this.icons.exclamationCircle,
            textIdent: `admin.roles.${ident}.confirm`,
            callback: () => this.performSave(role),
          },
          cancel: {
            icon: this.icons.close,
            textIdent: 'actions.cancel',
            callback: () => {},
          },
        },
      }
      this.showConfirmModal = true
    },
    saveRole(role) {
      if (this.wouldLockSelfOut(role)) {
        this.confirmSave(role, 'selfLockout')
        return undefined
      }
      if (this.grantsRoleManage(role)) {
        this.confirmSave(role, 'grantRoleManage')
        return undefined
      }
      return this.performSave(role)
    },
    async performSave(role) {
      const form = this.forms[role.name]
      this.saving = true
      try {
        const permissions = this.selectedPermissions(form.permissions)
        await this.$apollo.mutate({
          mutation: updateRoleMutation,
          variables: {
            name: role.name,
            permissions,
          },
        })
        // We are now the last writer for this role: advance the draft's baseline to what we
        // saved and clear any conflict, so the imminent refetch rebuilds the draft cleanly
        // (isLocallyEdited → false) instead of mistaking our own save for a remote conflict.
        form.baseline = [...permissions]
        this.$set(this.conflicts, role.name, false)
        await this.$apollo.queries.roles.refetch()
        this.$toast.success(this.$t('admin.roles.saveSuccess'))
      } catch (err) {
        this.$toast.error(this.$t('admin.roles.saveError', { message: this.$backendError(err) }))
      } finally {
        this.saving = false
      }
    },
    async removeRole(role) {
      this.saving = true
      try {
        await this.$apollo.mutate({
          mutation: deleteRoleMutation,
          variables: { name: role.name },
        })
        // The deleted role can no longer be active; fall back in ensureActive().
        if (this.activeRoleName === role.name) this.activeRoleName = null
        await this.$apollo.queries.roles.refetch()
        this.$toast.success(this.$t('admin.roles.deleteSuccess'))
      } catch (err) {
        this.$toast.error(this.$t('admin.roles.deleteError', { message: this.$backendError(err) }))
      } finally {
        this.saving = false
      }
    },
    // Create an empty role from the typed name, then select it so its permissions
    // can be edited and saved.
    async createRole() {
      const name = this.newRole.name.trim()
      if (!name || this.saving) return
      this.saving = true
      try {
        await this.$apollo.mutate({
          mutation: createRoleMutation,
          variables: { name, permissions: [] },
        })
        await this.$apollo.queries.roles.refetch()
        this.activeRoleName = name
        this.cancelCreate()
        this.$toast.success(this.$t('admin.roles.saveSuccess'))
      } catch (err) {
        this.$toast.error(this.$t('admin.roles.saveError', { message: this.$backendError(err) }))
      } finally {
        this.saving = false
      }
    },
  },
}
</script>

<style scoped>
.title {
  margin-bottom: var(--space-xx-small);
}
.description {
  margin-bottom: var(--space-base);
  color: var(--text-color-soft);
}

/* The name field the + turns into, sized and framed like the buttons in the row. */
.role-tab--input {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xxx-small);
  height: 26px;
  padding: 0 var(--space-xx-small);
  border: 1px solid var(--border-color-soft);
  border-radius: 5px;
  background: var(--background-color-base);
  font-size: 12px;
}

.role-tab__input {
  border: none;
  outline: none;
  background: transparent;
  font: inherit;
  min-width: 8rem;
}

.role-tab__confirm,
.role-tab__cancel {
  border: none;
  background: transparent;
  cursor: pointer;
  padding: 0 var(--space-xxx-small);
  color: var(--text-color-soft);

  &:hover {
    color: var(--text-color-base);
  }
  &:disabled {
    opacity: 0.4;
    cursor: default;
  }
}
.role {
  padding-top: var(--space-base);
  /*  "Role:" prefix before the name, so a poorly-named role (ra, rb) still reads as the */
  /*  role name. Softer + lighter than the name it labels. */
  /*  Pencil affordance next to the role name; reveals the inline rename input. */
  /*  Outer spacing for the shared conflict banner (its appearance lives in ConflictBanner.vue). */
  /*  Wrapper so the title hint shows even while the button inside is disabled. */
}

.role__header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-small);
  /*  Set the role identity apart from its permission groups with a clear gap, so the */
  /*  (possibly terse, e.g. "ra") role name reads as its own header rather than crowding */
  /*  the first group title. */
  margin-bottom: var(--space-base);
}

.role__name {
  margin: 0;
}

.role__label {
  color: var(--text-color-soft);
  font-weight: normal;
}

.role__badge {
  margin-left: var(--space-xx-small);
  font-size: 0.7em;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-color-soft);
}

.role__rename {
  margin-left: var(--space-xx-small);
  border: none;
  background: transparent;
  cursor: pointer;
  font-size: 0.7em;
  color: var(--text-color-soft);

  &:hover {
    color: var(--color-primary);
  }
}

.role__members {
  color: var(--text-color-soft);
  font-size: 0.85em;
  text-decoration: none;

  &:hover {
    color: var(--color-primary);
    text-decoration: underline;
  }
}

.role__protected-note {
  color: var(--text-color-soft);
  font-style: italic;
}

.role__conflict {
  margin: var(--space-x-small) 0;
}

.role__actions {
  margin-top: var(--space-x-small);
  display: flex;
  gap: var(--space-small);
}

.role__action {
  display: inline-flex;
}

/* The deep-link to the policy tab, inside the shared matrix' gate note. Colour and affordance
   come from the global `a` reset (var(--color-primary), no underline — the app-wide link
   convention, matching the policy tab's env-link); this only keeps it from wrapping
   mid-phrase inside the italic note. */
.perm-gate-link {
  white-space: nowrap;
}
</style>
