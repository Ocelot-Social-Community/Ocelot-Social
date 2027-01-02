<template>
  <div class="admin-users">
    <os-card>
      <h2 class="title">{{ $t('admin.users.name') }}</h2>
      <!-- eslint-disable-next-line ocelot/unsaved-changes-guards -- only a search -->
      <form v-if="canSearch" @submit.prevent="onSubmit" novalidate>
        <div class="ds-flex ds-flex-gap-small">
          <!-- Input grows to fill so the search button sits flush right, aligning with
               the badge edit-button column in the results table below. -->
          <div style="flex: 1 1 auto; min-width: 0">
            <ocelot-input
              model="query"
              :placeholder="$t('admin.users.form.placeholder')"
              icon="search"
            />
          </div>
          <div style="flex: 0 0 30px; width: 30px">
            <os-button
              variant="primary"
              appearance="filled"
              circle
              type="submit"
              :loading="$apollo.loading"
              :aria-label="$t('actions.search')"
            >
              <template #icon><os-icon :icon="icons.search" /></template>
            </os-button>
          </div>
        </div>
      </form>
    </os-card>
    <os-card v-if="User && User.length">
      <div class="ds-table-wrap">
        <table class="ds-table ds-table-condensed ds-table-bordered">
          <thead>
            <tr>
              <th scope="col" class="ds-table-head-col">
                {{ $t('admin.users.table.columns.number') }}
              </th>
              <th scope="col" class="ds-table-head-col">
                {{ $t('admin.users.table.columns.name') }}
              </th>
              <th v-if="canSeeEmail" scope="col" class="ds-table-head-col">
                {{ $t('admin.users.table.columns.email') }}
              </th>
              <th scope="col" class="ds-table-head-col">
                {{ $t('admin.users.table.columns.slug') }}
              </th>
              <th scope="col" class="ds-table-head-col">
                {{ $t('admin.users.table.columns.createdAt') }}
              </th>
              <th
                scope="col"
                class="ds-table-head-col ds-table-head-col-right"
                :aria-label="$t('admin.users.table.columns.contributions')"
              >
                🖉
              </th>
              <th
                v-if="canSeeCommentsCount"
                scope="col"
                class="ds-table-head-col ds-table-head-col-right"
                :aria-label="$t('admin.users.table.columns.comments')"
              >
                🗨
              </th>
              <th
                scope="col"
                class="ds-table-head-col ds-table-head-col-right"
                :aria-label="$t('admin.users.table.columns.shouted')"
              >
                ❤
              </th>
              <th
                v-if="canManageRoles"
                scope="col"
                class="ds-table-head-col ds-table-head-col-right"
              >
                {{ $t('admin.users.table.columns.role') }}
              </th>
              <th
                v-if="$policy.get('badgesEnabled') && canManageBadges"
                scope="col"
                class="ds-table-head-col ds-table-head-col-right"
              >
                {{ $t('admin.users.table.columns.badges') }}
              </th>
              <th
                v-if="canDisableUsers"
                scope="col"
                class="ds-table-head-col ds-table-head-col-right"
              >
                {{ $t('admin.users.table.columns.status') }}
              </th>
              <th
                v-if="canDeleteUsers"
                scope="col"
                class="ds-table-head-col ds-table-head-col-right"
              >
                {{ $t('admin.users.table.columns.delete') }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="user in User" :key="user.id">
              <td class="ds-table-col">{{ user.index + 1 }}.</td>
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
              <td v-if="canSeeEmail" class="ds-table-col">
                <a :href="`mailto:${user.email}`">
                  <b>{{ user.email }}</b>
                </a>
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
                {{ user.createdAt | dateTime }}
              </td>
              <td class="ds-table-col ds-table-col-right">{{ user.contributionsCount }}</td>
              <td v-if="canSeeCommentsCount" class="ds-table-col ds-table-col-right">
                {{ user.commentsCount }}
              </td>
              <td class="ds-table-col ds-table-col-right">{{ user.shoutedCount }}</td>
              <td v-if="canManageRoles" class="ds-table-col ds-table-col-right">
                <select
                  v-if="canEditRole(user)"
                  class="user-role-select"
                  :value="user.roleName"
                  :data-test="`user-role-select-${user.id}`"
                  @change="setRole(user, $event)"
                >
                  <option v-for="rn in roleOptionsFor(user)" :key="rn" :value="rn">
                    {{ networkRoleLabel(rn) }}
                  </option>
                </select>
                <span v-else class="ds-text">{{ networkRoleLabel(user.roleName) }}</span>
              </td>
              <td
                v-if="$policy.get('badgesEnabled') && canManageBadges"
                class="ds-table-col ds-table-col-right"
              >
                <os-button
                  as="nuxt-link"
                  :to="{
                    name: badgeRouteName,
                    params: { id: user.id },
                  }"
                  variant="primary"
                  appearance="filled"
                  circle
                  :aria-label="$t('actions.edit')"
                >
                  <template #icon><os-icon :icon="icons.pencil" /></template>
                </os-button>
              </td>
              <td v-if="canDisableUsers" class="ds-table-col ds-table-col-right">
                <os-button
                  v-if="user.outrankedByCurrentUser"
                  :variant="user.disabled ? 'primary' : 'danger'"
                  appearance="ghost"
                  circle
                  :data-test="`user-disable-${user.id}`"
                  :aria-label="
                    user.disabled
                      ? $t('admin.users.disable.enableLabel')
                      : $t('admin.users.disable.disableLabel')
                  "
                  @click="toggleDisableUser(user)"
                >
                  <template #icon>
                    <os-icon :icon="user.disabled ? icons.eye : icons.ban" />
                  </template>
                </os-button>
              </td>
              <td v-if="canDeleteUsers" class="ds-table-col ds-table-col-right">
                <os-button
                  v-if="user.outrankedByCurrentUser"
                  variant="danger"
                  appearance="ghost"
                  circle
                  :data-test="`user-delete-${user.id}`"
                  :aria-label="$t('admin.users.delete.title')"
                  @click="confirmDeleteUser(user)"
                >
                  <template #icon><os-icon :icon="icons.trash" /></template>
                </os-button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <pagination-buttons :hasNext="hasNext" :hasPrevious="hasPrevious" @next="next" @back="back" />
    </os-card>
    <os-card v-else>
      <os-empty-state appearance="outline" :message="$t('admin.users.empty')" />
    </os-card>

    <confirm-modal
      v-if="showConfirmModal"
      :modalData="confirmModalData"
      @close="showConfirmModal = false"
    />
  </div>
</template>

<script>
import { OsButton, OsCard, OsEmptyState, OsIcon } from '@ocelot-social/ui'
import { iconRegistry } from '~/utils/iconRegistry'
import { mapGetters } from 'vuex'
import ConfirmModal from '~/components/Modal/ConfirmModal'
import PaginationButtons from '~/components/_new/generic/PaginationButtons/PaginationButtons'
import { adminUserQuery, deleteUserMutation, disableUserMutation } from '~/graphql/User'
import { rolesQuery, setUserRoleMutation } from '~/graphql/admin/Roles'
import formValidation from '~/mixins/formValidation'
import networkRoleLabel from '~/mixins/networkRoleLabel'
import OcelotInput from '~/components/OcelotInput/OcelotInput.vue'

// Shared user-administration list, used by both the admin area (/admin/users) and the
// moderation area (/moderation/users). The badge button links to `badgeRouteName` so
// each area routes to its own badge-detail page. Columns gate per permission:
// - email   → user.email.readAny  (field-gated server-side; query omits it without the right)
// - role    → role.manage         (field-gated; query omits roleName, rolesQuery skipped)
// - comments → user.delete.any | user.disable | badge.manage (field-gated; query omits it)
// - badges  → badge.manage
// - status  → user.disable        (reversible disable/enable toggle; moderation-grade)
// - delete  → user.delete.any     (irreversible; administration-grade)
// A default moderator holds badge.manage + user.disable; delete is admin-only.

// The rights the backend opens the role/free-text search to (resolvers/users.ts,
// USER_ADMIN_SEARCH_NOT_PERMITTED otherwise). The list itself is open to more — a viewer
// holding only user.disable reaches it through the moderation area.
const SEARCH_PERMISSIONS = ['role.manage', 'badge.manage', 'user.delete.any', 'user.email.readAny']

// The rights that may read User.commentsCount besides the user themselves (the backend's rule in
// permissionsMiddleware.ts). It counts every comment the user wrote, closed groups included —
// what deleting them with their comments deletes — so it is not for everybody.
const COMMENTS_COUNT_PERMISSIONS = ['user.delete.any', 'user.disable', 'badge.manage']

export default {
  mixins: [formValidation, networkRoleLabel],
  components: {
    OsEmptyState,
    ConfirmModal,
    OsButton,
    OsCard,
    OsIcon,
    PaginationButtons,
    OcelotInput,
  },
  props: {
    // Route name of the badge-detail page the per-user badge button links to.
    badgeRouteName: {
      type: String,
      default: 'admin-users-id',
    },
  },
  created() {
    this.icons = iconRegistry
  },
  data() {
    const pageSize = 15
    // Initialize the filter from the URL here (not in created), so the first apollo
    // fetch already carries it — otherwise the list loads unfiltered and then
    // re-fetches filtered (a flash of all users). Reads the ?q=<search> param; the
    // roles page "x members" link points here as ?q=role:<name>.
    //
    // NB: parse inline — `this.parseSearch` reads `allRoleNames`, a vue-apollo
    // property that is not available yet during data() initialization.
    const routeQuery = (this.$route && this.$route.query) || {}
    // A repeated param (?q=a&q=b) arrives as an array; take the last value so
    // query parsing always operates on a string (and never crashes on .trim()).
    const coerceToString = (value) => (Array.isArray(value) ? value[value.length - 1] : value) || ''
    const query = routeQuery.q ? coerceToString(routeQuery.q) : ''
    const tokens = query.trim().split(/\s+/).filter(Boolean)
    let roleName = null
    const terms = []
    for (const token of tokens) {
      const match = /^role:(.+)$/i.exec(token)
      if (match) roleName = match[1]
      else terms.push(token)
    }
    const term = terms.join(' ')
    return {
      offset: 0,
      pageSize,
      first: pageSize,
      User: [],
      hasNext: false,
      searchText: term || null,
      roleFilter: roleName,
      allRoleNames: [],
      unassignableRoleNames: [],
      formData: {
        query,
      },
      // Confirm-modal state for the delete-user action.
      showConfirmModal: false,
      confirmModalData: null,
    }
  },
  computed: {
    hasPrevious() {
      return this.offset > 0
    },
    // The viewer may read other users' email / change roles only with the matching
    // permission; both columns AND their query fields are gated on these (see below).
    canSeeEmail() {
      return this.$can('user.email.readAny')
    },
    canManageRoles() {
      return this.$can('role.manage')
    },
    // The comments column; the admin area is reachable without any of these rights.
    canSeeCommentsCount() {
      return COMMENTS_COUNT_PERMISSIONS.some((permission) => this.$can(permission))
    },
    // Badge column is shown only to badge.manage holders — the list is now also
    // reachable by delete-only moderators, who must not see the badge action.
    canManageBadges() {
      return this.$can('badge.manage')
    },
    // Delete column is shown to user.delete.any holders; the per-row button only where the
    // backend will allow it — on users whose role grants less authority than the viewer's
    // (outrankedByCurrentUser, the act-on hierarchy). That also hides it on one's own row:
    // self-deletion lives in settings.
    canDeleteUsers() {
      return this.$can('user.delete.any')
    },
    // Disable/enable column — shown to user.disable holders. The reversible, moderator-grade
    // counterpart to delete; the per-row button follows the same act-on hierarchy as delete
    // (outrankedByCurrentUser), which also hides it on one's own row.
    canDisableUsers() {
      return this.$can('user.disable')
    },
    // Without one of these the search is refused. Not sending it matters most for a deep link
    // (?q=…): the list is then fetched during server-side rendering, where the refusal is not
    // a toast but the whole page failing with "Server error".
    canSearch() {
      return SEARCH_PERMISSIONS.some((permission) => this.$can(permission))
    },
    // Owners re-role anybody, other owners included (the backend's owner-only path).
    isOwner() {
      return !!this.currentUser && this.currentUser.roleName === 'owner'
    },
    // The roles the viewer may hand out (#10485): they hold the role's rights, and the owner
    // role only an owner — the backend's answer (Role.assignableByCurrentUser).
    assignableRoleNames() {
      return this.allRoleNames.filter((roleName) => !this.unassignableRoleNames.includes(roleName))
    },
    ...mapGetters({
      currentUser: 'auth/user',
    }),
  },
  watch: {
    // A deep-linked role token (?q=role:Owner) is parsed in data() before the known
    // role names have loaded, so its casing can't be
    // resolved yet. Once allRoleNames arrives, snap roleFilter to the canonical
    // casing — the backend matches role names exactly, so without this a wrong-case
    // deep link would return nothing until the form is re-submitted.
    allRoleNames(names) {
      if (!this.roleFilter) return
      const canonical = (names || []).find((r) => r.toLowerCase() === this.roleFilter.toLowerCase())
      if (canonical && canonical !== this.roleFilter) this.roleFilter = canonical
    },
  },
  apollo: {
    User: {
      query() {
        // Omit email/roleName the viewer can't read — a denied field would abort the
        // whole response (apollo default errorPolicy), breaking the list.
        return adminUserQuery({
          withEmail: this.canSeeEmail,
          withRole: this.canManageRoles,
          withCommentsCount: this.canSeeCommentsCount,
        })
      },
      variables() {
        const { offset, first, roleFilter, searchText } = this
        const variables = { first, offset }
        if (!this.canSearch) return variables
        // Role + free text combine; the free text is a substring match across
        // name/slug/about/email (partial e-mail included) — no exact-e-mail case.
        if (roleFilter) variables.roleName = roleFilter
        if (searchText) variables.search = searchText
        return variables
      },
      update({ User }) {
        if (!User) return []
        this.hasNext = User.length >= this.pageSize
        if (User.length <= 0 && this.offset > 0) return this.User // edge case, avoid a blank page
        return User.map((u, i) => Object.assign({}, u, { index: this.offset + i }))
      },
    },
    allRoleNames: {
      query: rolesQuery,
      // The roles query itself is role.manage-gated; skip it for viewers without the
      // right (the role column is hidden for them anyway).
      skip() {
        return !this.canManageRoles
      },
      update({ roles }) {
        return (roles || []).map((role) => role.name)
      },
    },
    // Same query, so read from the cache: which of those roles the viewer may not hand out.
    unassignableRoleNames: {
      query: rolesQuery,
      skip() {
        return !this.canManageRoles
      },
      update({ roles }) {
        return (roles || [])
          .filter((role) => role.assignableByCurrentUser === false)
          .map((role) => role.name)
      },
    },
  },
  methods: {
    back() {
      this.offset = Math.max(this.offset - this.pageSize, 0)
    },
    next() {
      this.offset += this.pageSize
    },
    // The search box is the single source of truth: a `role:<name>` token filters by
    // role, the rest is free text (substring match, partial e-mail included). Both combine.
    onSubmit() {
      this.offset = 0
      this.applyQuery()
      this.syncRoute()
    },
    // Resolve the current search box into role / free-text query state.
    applyQuery() {
      const { roleName, term } = this.parseSearch(this.formData.query)
      this.roleFilter = roleName
      this.searchText = term || null
    },
    // Split the query into an optional `role:<name>` token (resolved against the known
    // role names, case-insensitively) and the remaining free-text term.
    parseSearch(raw) {
      const tokens = (raw || '').trim().split(/\s+/).filter(Boolean)
      let roleName = null
      const terms = []
      for (const token of tokens) {
        const match = /^role:(.+)$/i.exec(token)
        if (match) {
          const known = (this.allRoleNames || []).find(
            (r) => r.toLowerCase() === match[1].toLowerCase(),
          )
          roleName = known || match[1]
        } else {
          terms.push(token)
        }
      }
      return { roleName, term: terms.join(' ') }
    },
    // Persist the search string to the URL (?q=…) so it is shareable and survives
    // reloads; the path stays on the list route, keeping the menu highlight.
    syncRoute() {
      if (!this.$router) return
      const query = { ...this.$route.query }
      const q = (this.formData.query || '').trim()
      if (q) query.q = q
      else delete query.q
      this.$router.replace({ query }).catch(() => {})
    },
    // Whether the current user may change this user's role: not your own role, and
    // only an owner may change an owner (mirrors the backend rule).
    // Only on users the backend lets the viewer re-role (#10485): those their role outranks,
    // or anybody for an owner. Not on one's own row — stepping down is allowed, but a select
    // in a list is no place for it.
    canEditRole(user) {
      if (!this.currentUser || user.id === this.currentUser.id) return false
      return this.isOwner || user.outrankedByCurrentUser === true
    },
    // The roles offered for this user, with the one they hold even where the viewer could not
    // hand it out, so the select shows it instead of silently showing another.
    roleOptionsFor(user) {
      return this.assignableRoleNames.includes(user.roleName) || !user.roleName
        ? this.assignableRoleNames
        : [user.roleName, ...this.assignableRoleNames]
    },
    // Open a confirmation dialog before deleting a user (reuses the shared ConfirmModal,
    // whose confirm button runs the callback). Danger-styled.
    confirmDeleteUser(user) {
      this.confirmModalData = {
        titleIdent: 'admin.users.delete.title',
        messageIdent: 'admin.users.delete.message',
        messageParams: { name: user.name },
        buttons: {
          confirm: {
            danger: true,
            icon: this.icons.trash,
            textIdent: 'admin.users.delete.submit',
            callback: () => this.deleteUser(user),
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
    // Delete the account only (empty `resource` — keeps the user's posts/comments).
    async deleteUser(user) {
      try {
        await this.$apollo.mutate({
          mutation: deleteUserMutation(),
          variables: { id: user.id, resource: [] },
        })
        await this.$apollo.queries.User.refetch()
        this.$toast.success(this.$t('admin.users.delete.success'))
      } catch (error) {
        this.$toast.error(
          this.$t('admin.users.delete.error', { message: this.$backendError(error) }),
        )
        throw error
      }
    },
    // Toggle a user's disabled state (reversible deactivation). No confirm dialog —
    // it is reversible, unlike delete. The backend enforces user.disable + the act-on
    // hierarchy; a forbidden target surfaces as an error toast. Invoked directly from
    // @click (not via the awaiting ConfirmModal like deleteUser), so the error is fully
    // handled here with the toast and NOT re-thrown — a re-throw would only become an
    // unhandled rejection / global-error-handler noise with no consumer.
    async toggleDisableUser(user) {
      const disable = !user.disabled
      try {
        await this.$apollo.mutate({
          mutation: disableUserMutation(),
          variables: { id: user.id, disable },
        })
        await this.$apollo.queries.User.refetch()
        this.$toast.success(
          disable
            ? this.$t('admin.users.disable.disabledSuccess')
            : this.$t('admin.users.disable.enabledSuccess'),
        )
      } catch (error) {
        this.$toast.error(
          this.$t('admin.users.disable.error', { message: this.$backendError(error) }),
        )
      }
    },
    // Set a user's single role (replaces their current one). Owner assignment is
    // enforced owner-only by the backend; a forbidden choice surfaces as a toast.
    setRole(user, event) {
      const roleName = event.target.value
      return this.$apollo
        .mutate({ mutation: setUserRoleMutation, variables: { userId: user.id, roleName } })
        .then(() => this.$apollo.queries.User.refetch())
        .then(() => this.$toast.success(this.$t('admin.users.roleChanged')))
        .catch((error) => {
          // The select is one-way bound to user.roleName; a failed mutation leaves the
          // DOM showing the rejected choice. Reset it to the real role so the UI stays
          // truthful even when no refetch runs (e.g. a network error).
          event.target.value = user.roleName
          this.$toastBackendError(error)
        })
    },
  },
}
</script>

<style>
.admin-users > .os-card:first-child {
  margin-bottom: var(--space-small);
}
.user-role-select {
  font-size: 0.85em;
}
</style>
