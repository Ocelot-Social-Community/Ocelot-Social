<template>
  <os-card>
    <h2 class="title">{{ $t('admin.policy.title') }}</h2>
    <p class="description">{{ $t('admin.policy.description') }}</p>
    <p v-if="lastChange" class="last-changed" data-test="policy-last-changed">
      {{
        $t('admin.policy.lastUpdated', {
          timestamp: formatTimestamp(lastChange.timestamp),
          actor: lastChange.actor,
        })
      }}
    </p>

    <!-- Concurrent-edit conflict: a setting changed on the server while this admin has
         unsaved edits. The draft is kept (their work is never silently lost); the diverged
         rows are highlighted with the incoming server value. Load = discard mine, take the
         server's; Keep = keep editing (my save will overwrite). -->
    <conflict-banner
      v-if="hasConflict"
      class="policy-conflict"
      :message="$t('admin.policy.conflict.message')"
      :load-label="$t('admin.policy.conflict.load')"
      :keep-label="$t('admin.policy.conflict.keep')"
      data-test="policy-conflict"
      @load="loadServerVersion"
      @keep="dismissConflict"
    />

    <form @submit.prevent="save" novalidate>
      <fieldset
        v-for="group in groups"
        :key="group.id"
        class="policy-group"
        :data-test="`policy-group-${group.id}`"
      >
        <legend class="policy-group__title">
          {{ $t(`admin.config.category.${group.id}`) }}
        </legend>

        <div
          v-for="key in group.keys"
          :key="key"
          :id="key"
          class="policy-row"
          :class="{
            'policy-row--conflict': conflict[key],
            'policy-row--unavailable': isUnavailable(key),
            'policy-row--highlight': highlightedKey === key,
          }"
        >
          <input
            v-if="isNumberKey(key)"
            :id="`policy-${key}`"
            type="number"
            min="0"
            step="1"
            class="policy-row__number"
            v-model.number="form[key]"
            :disabled="isUnavailable(key)"
            :data-test="`policy-${key}`"
          />
          <input
            v-else
            :id="`policy-${key}`"
            type="checkbox"
            class="policy-row__checkbox"
            v-model="form[key]"
            :disabled="isUnavailable(key)"
            :data-test="`policy-${key}`"
          />
          <label :for="`policy-${key}`" class="policy-row__label">
            <span class="policy-row__name">
              {{ $t(`admin.policy.keys.${key}`) }}
              <span
                v-if="defaults[key] !== undefined"
                class="policy-row__current"
                :data-test="`policy-default-${key}`"
              >
                {{ $t('admin.policy.defaultValue', { value: String(defaults[key]) }) }}
              </span>
            </span>
            <span class="policy-row__description">
              {{ $t(`admin.policy.descriptions.${key}`) }}
            </span>
            <span
              v-if="isUnavailable(key)"
              class="policy-row__env"
              :data-test="`policy-env-${key}`"
            >
              <template v-if="unmetPolicyDeps(key).length">
                {{ $t('admin.policy.policyUnavailable') }}
                <nuxt-link
                  :to="`/admin/policy#${unmetPolicyDeps(key)[0]}`"
                  class="policy-row__env-link"
                >
                  {{ $t(`admin.policy.keys.${unmetPolicyDeps(key)[0]}`) }}
                </nuxt-link>
              </template>
              <template v-else>
                {{ $t('admin.policy.envUnavailable') }}
                <nuxt-link :to="`/admin/config#${key}`" class="policy-row__env-link">
                  {{ $t('admin.policy.envLink') }}
                </nuxt-link>
              </template>
            </span>
            <span
              v-if="conflict[key]"
              class="policy-row__conflict"
              :data-test="`policy-conflict-${key}`"
            >
              {{ $t('admin.policy.conflict.serverValue', { value: String(snapshot[key]) }) }}
            </span>
          </label>
        </div>
      </fieldset>

      <div class="actions">
        <os-button
          type="submit"
          variant="primary"
          appearance="filled"
          :disabled="!isDirty || saving"
          data-test="policy-save"
        >
          {{ $t('admin.policy.save') }}
        </os-button>
        <os-button
          type="button"
          variant="primary"
          appearance="ghost"
          @click="resetAllToDefault"
          :disabled="!resetHasEffect || saving"
          data-test="policy-reset"
        >
          {{ $t('admin.policy.reset') }}
        </os-button>
      </div>
    </form>
    <confirm-modal
      v-if="showLeaveConfirmModal"
      :modalData="leaveConfirmModalData"
      @close="showLeaveConfirmModal = false"
    />
  </os-card>
</template>

<script>
import { OsButton, OsCard } from '@ocelot-social/ui'
import { mapActions, mapGetters } from 'vuex'
import ConfirmModal from '~/components/Modal/ConfirmModal'
import ConflictBanner from '~/components/ConflictBanner.vue'
import deepLinkHighlight from '~/mixins/deepLinkHighlight'
import confirmLeaveIfUnsavedChanges from '~/mixins/confirmLeaveIfUnsavedChanges'
import blockReloadWhileUnsaved from '~/mixins/blockReloadWhileUnsaved'
import { policyConfigQuery } from '~/graphql/admin/PolicyConfig'

export default {
  components: {
    ConfirmModal,
    ConflictBanner,
    OsButton,
    OsCard,
  },
  // Deep-link highlight (highlightedKey, applyHashHighlight, hash watcher, fade timer) is
  // shared with the config tab. Rows are derived from policyConfig (async), so the highlight
  // is re-applied from the policyConfig watcher below once the rows exist.
  mixins: [deepLinkHighlight, confirmLeaveIfUnsavedChanges, blockReloadWhileUnsaved],
  middleware: ['isAdmin'],
  apollo: {
    // Per-key config layers + env availability. Drives the env-dependency UI: a key
    // whose hard env requirements are unmet is greyed/disabled here and links to the
    // config tab (where the missing env vars are listed).
    policyConfig: {
      query: policyConfigQuery,
      fetchPolicy: 'cache-and-network',
      // A failure of this metadata query must not silently blank the page: surface it, and
      // groups() falls back to the snapshot keys so every value stays visible and editable
      // (with widget type inferred from the value — see isNumberKey).
      error(error) {
        this.$toast.error(this.$t('admin.policy.loadError', { message: this.$backendError(error) }))
      },
    },
  },
  data() {
    return {
      // Editable form values, keyed by policy key. Populated from the viewer-scoped snapshot
      // on mount (via $set — the key set is derived from the backend, not scaffolded here).
      form: {},
      // Snapshot value each form field was last synced from. Lets a live snapshot change
      // tell an untouched field (follow it live) from a locally-edited one (guard it, and
      // flag a conflict if the server moved it too).
      baseline: {},
      // Per-key concurrent-edit conflicts: a field this admin edited was ALSO changed on the
      // server. Cleared by resolving/dismissing the banner; re-raised by the next remote move.
      conflict: {},
      saving: false,
      // Becomes true after the initial mount fetch so the snapshot watcher only
      // reconciles (and refetches the last-change info) for *subsequent* (e.g. remote)
      // changes — the initial snapshot population is handled by the explicit mount sync.
      loaded: false,
      // Per-key config layers + availability from the backend (apollo above).
      policyConfig: [],
    }
  },
  computed: {
    ...mapGetters({
      snapshot: 'policy/snapshot',
      defaults: 'policy/defaults',
      lastChange: 'policy/lastChange',
      // Live policy→policy dependency map + effective-value reader, so a dependent key greys
      // the moment its dependency is toggled off and saved (snapshot updates) — no refetch.
      policyDeps: 'policy/deps',
      effective: 'policy/getEffective',
    }),
    // All policy keys present in the snapshot (the viewer-scoped values, available right
    // after the mount fetch) — drives the form/dirty/save logic, which never waits on the
    // policyConfig query. The rendered rows (groups) and highlight set come from policyConfig
    // instead; the two are expected to align, but the highlight no longer depends on it.
    // Keys managed on a dedicated admin page are not editable in the generic (boolean/integer)
    // policy editor: the `branding` category (activeBranding, a string switch) lives on
    // /admin/branding. activeBranding is also named explicitly as a safety net for the brief
    // window before policyConfig (which carries the category) has loaded.
    hiddenKeys() {
      const fromConfig = this.policyConfig
        .filter((entry) => entry.category === 'branding')
        .map((entry) => entry.key)
      return new Set(['activeBranding', ...fromConfig])
    },
    keys() {
      return Object.keys(this.snapshot).filter((key) => !this.hiddenKeys.has(key))
    },
    // Rows grouped by each key's backend category (policyConfig). policyConfig arrives in the
    // backend's global category display order (categoryRank, from ENV_CATEGORIES), so a Map
    // keyed by category preserves that order — no hand-maintained order/grouping list here. A
    // new key shows up under its schema category automatically, in the backend-defined slot.
    groups() {
      // If the policyConfig metadata query has not loaded (or failed), fall back to a single
      // group of the snapshot keys so a metadata hiccup never blanks the whole policy page —
      // every value stays visible and editable (grouping is degraded, widget type is inferred
      // from the value in isNumberKey). Proper grouping returns once policyConfig loads.
      if (!this.policyConfig.length) {
        return this.keys.length ? [{ id: 'general', keys: this.keys }] : []
      }
      const byCategory = new Map()
      for (const entry of this.policyConfig) {
        if (this.hiddenKeys.has(entry.key)) continue
        const list = byCategory.get(entry.category) ?? []
        list.push(entry.key)
        byCategory.set(entry.category, list)
      }
      return [...byCategory.entries()].map(([id, keys]) => ({ id, keys }))
    },
    isDirty() {
      return this.keys.some((k) => this.form[k] !== this.snapshot[k])
    },
    // Whether "reset to default" would actually change anything: some key's effective value
    // still diverges from its configured default. Mirrors the backend bulk reset (which only
    // resets diverging keys), so the button disables once everything is already at default.
    // If the defaults haven't loaded yet, allow it rather than guess.
    resetHasEffect() {
      if (!this.defaults || Object.keys(this.defaults).length === 0) return true
      return this.keys.some(
        (k) => this.defaults[k] !== undefined && this.snapshot[k] !== this.defaults[k],
      )
    },
    // Any field this admin edited that the server also moved underneath.
    hasConflict() {
      return this.keys.some((k) => this.conflict[k])
    },
    // Per-key config entry keyed for O(1) template lookup (availability, layers).
    configByKey() {
      return Object.fromEntries(this.policyConfig.map((entry) => [entry.key, entry]))
    },
  },
  methods: {
    // Asked by confirmLeaveIfUnsavedChanges and blockReloadWhileUnsaved: a setting was changed and
    // not saved.
    hasUnsavedChanges() {
      return this.isDirty
    },
    ...mapActions({
      fetchPolicy: 'policy/init',
      fetchDefaults: 'policy/fetchDefaults',
      setKey: 'policy/setKey',
      resetKeys: 'policy/resetKeys',
    }),
    formatTimestamp(timestamp) {
      const date = new Date(timestamp)
      return Number.isNaN(date.getTime()) ? timestamp : date.toLocaleString()
    },
    // Integer policies render as a number input (booleans as a checkbox). The type comes
    // from the backend (policyConfig), so there is no separate number-key list to maintain.
    // While that metadata is unavailable (not yet loaded or the query failed), infer the type
    // from the snapshot value (already parsed to boolean/number) so the fallback group still
    // renders the right input.
    isNumberKey(key) {
      const entry = this.configByKey[key]
      if (entry) return entry.type === 'integer'
      return typeof this.snapshot[key] === 'number'
    },
    // The hash keys this tab can highlight (deepLinkHighlight mixin): every RENDERED row,
    // whose element id is the key itself. Derived from policyConfig (the same source the
    // rows are rendered from) rather than the snapshot, so a deep link to any visible row
    // highlights even if the snapshot query's field list drifts from the backend key set
    // (as videoConference once did) — mirrors the config tab, which is single-sourced too.
    highlightableKeys() {
      return this.policyConfig.map((entry) => entry.key)
    },
    // A key is unavailable when a hard requirement is unmet: its env presence (from the
    // backend `available`) OR a policy→policy dependency being off (folded live from the
    // policy store, so it reacts to a toggle immediately without refetching policyConfig).
    // Either way the stored flag has no effect, so the input is disabled and a link to the
    // blocker is shown.
    isUnavailable(key) {
      return this.configByKey[key]?.available === false || this.unmetPolicyDeps(key).length > 0
    },
    // Policy dependencies of a key that are currently OFF (effectively) — these make it
    // unavailable and, unlike an unmet env requirement, link to the depended-on policy row
    // (same tab), not the env config tab. Read live from the store's dep map + effective
    // reader, so re-enabling the dependency un-greys the key without a refetch. Empty for a
    // key blocked only by env (or not blocked at all).
    unmetPolicyDeps(key) {
      return (this.policyDeps[key] ?? []).filter((dep) => this.effective(dep) !== true)
    },
    // Hard sync: adopt the whole server snapshot, reset the baseline to it, and clear all
    // conflicts. Used on mount, reset-to-default, and "load new version" (discard my edits).
    syncFormFromSnapshot() {
      const baseline = {}
      this.keys.forEach((k) => {
        // $set: the form starts empty and its keys come from the backend, so a plain
        // assignment on a new key would not be reactive in Vue 2.
        this.$set(this.form, k, this.snapshot[k])
        baseline[k] = this.snapshot[k]
      })
      this.baseline = baseline
      this.conflict = {}
    },
    // Soft sync on a live snapshot change: per key, an untouched field follows the server
    // (reactive), while a field this admin edited is guarded — and, if the server moved it
    // too, marked as a conflict (keep my value, surface it) instead of being clobbered.
    reconcileWithSnapshot() {
      const conflict = { ...this.conflict }
      this.keys.forEach((k) => {
        const locallyEdited = this.form[k] !== this.baseline[k]
        const serverMoved = this.snapshot[k] !== this.baseline[k]
        if (!locallyEdited) {
          // untouched → follow the server live.
          this.form[k] = this.snapshot[k]
          this.baseline[k] = this.snapshot[k]
          conflict[k] = false
        } else if (serverMoved && this.form[k] !== this.snapshot[k]) {
          // edited here AND the server moved it to a DIFFERENT value → real conflict.
          conflict[k] = true
        } else if (serverMoved) {
          // edited here but the server moved to the SAME value we chose (for a boolean the
          // only possible move) → no real contradiction; adopt it as the baseline so the
          // field settles (not dirty, no banner) rather than flagging a phantom conflict.
          this.baseline[k] = this.snapshot[k]
          conflict[k] = false
        } else {
          // edited here, server still at (or reverted back to) our baseline → just an
          // ordinary unsaved edit, not a conflict. Clear any stale banner, e.g. after a
          // remote change was undone (server bounced away from and back to the baseline).
          conflict[k] = false
        }
      })
      this.conflict = conflict
    },
    // Resolve a conflict by discarding local edits and adopting the server snapshot.
    loadServerVersion() {
      this.syncFormFromSnapshot()
    },
    // Keep editing (keep mine): hide the banner but preserve the draft values. Advance the
    // baseline of the conflicted keys to the acknowledged server value so a later unrelated
    // reconcile does not re-pop the banner; only a genuinely NEW move on a key raises it
    // again. The eventual save overwrites the server value.
    dismissConflict() {
      this.keys.forEach((k) => {
        if (this.conflict[k]) this.baseline[k] = this.snapshot[k]
      })
      this.conflict = {}
    },
    async save() {
      this.saving = true
      try {
        const changes = this.keys
          .filter((k) => this.form[k] !== this.snapshot[k])
          .map((key) => ({ key, value: this.form[key] }))
        for (const { key, value } of changes) {
          // Advance THIS key's baseline right before its write, so the server echo of a
          // SUCCESSFUL write — which can arrive while setKey is still pending — reconciles
          // cleanly instead of looking like a remote conflict.
          const previousBaseline = this.baseline[key]
          this.baseline[key] = value
          try {
            await this.setKey({ key, value })
          } catch (err) {
            // The write did not persist: roll this key's baseline back, else a later snapshot
            // update would mistake the unsaved local value for the baseline and silently
            // overwrite the input. Already-persisted keys keep their advanced baseline.
            this.baseline[key] = previousBaseline
            throw err
          }
          // Persisted → this key is the server's value now, so it is no longer in conflict.
          this.$set(this.conflict, key, false)
        }
        this.$toast.success(this.$t('admin.policy.saveSuccess'))
      } catch (err) {
        this.$toast.error(this.$t('admin.policy.saveError', { message: this.$backendError(err) }))
      } finally {
        this.saving = false
      }
    },
    async resetAllToDefault() {
      this.saving = true
      try {
        // One bulk mutation instead of N sequential resets — the backend resets only the
        // keys that actually diverge and emits a single last-change / broadcast burst.
        await this.resetKeys({ keys: this.keys })
        this.syncFormFromSnapshot()
        this.$toast.success(this.$t('admin.policy.saveSuccess'))
      } catch (err) {
        this.$toast.error(this.$t('admin.policy.saveError', { message: this.$backendError(err) }))
      } finally {
        this.saving = false
      }
    },
  },
  watch: {
    snapshot: {
      handler() {
        // The initial snapshot population (during mount) is handled by the explicit
        // syncFormFromSnapshot() in mounted(); ignore it here so an unset baseline is not
        // mistaken for a pile of local edits.
        if (!this.loaded) return
        // A snapshot change after load means someone (possibly a remote admin, via the
        // subscription) changed a policy. Reconcile per key: untouched fields follow it
        // live, edited fields are guarded and flagged as conflicts if the server moved them.
        this.reconcileWithSnapshot()
        // The broadcast carries no actor/timestamp (Datensparsamkeit), so refetch the admin
        // bundle to keep the "last changed by … at …" line correct. Cheap and page-scoped:
        // only runs while this admin page is open. Fault-tolerant: a failed refresh just
        // leaves the last-changed line stale, never throws.
        this.fetchDefaults().catch(() => undefined)
      },
      deep: true,
    },
    // Rows are derived from policyConfig (async) → (re)apply the deep-link highlight once
    // they're populated, so a deep link that arrived before the rows still scrolls/highlights.
    policyConfig() {
      this.applyHashHighlight()
    },
  },
  async mounted() {
    // Required: the viewer-scoped snapshot drives the form/checkboxes. policy/init
    // swallows its own errors, so this won't reject — the page is usable from it.
    await this.fetchPolicy()
    // Sync (and arm the watcher) IMMEDIATELY, in the same microtask checkpoint the
    // snapshot arrived in — before the optional round-trip below. The rows are rendered
    // from the snapshot keys, so anything awaited between the snapshot landing and this
    // call is a window in which every checkbox renders unchecked and every number input
    // empty, regardless of the stored value. An admin acting inside that window (or an
    // e2e step doing the same) gets their edit silently reverted when the sync finally
    // lands, which also disables the save button again.
    this.syncFormFromSnapshot()
    this.loaded = true
    // Optional admin metadata (configured defaults + last-changed line). A failure
    // here must NOT break the page: degrade gracefully (grey defaults / last-changed
    // line simply won't render) rather than aborting the whole init.
    try {
      await this.fetchDefaults()
    } catch (err) {
      // ignore — snapshot alone is enough to work with
    }
  },
}
</script>

<style scoped>
.title {
  margin-bottom: var(--space-xx-small);
}
.description {
  margin-bottom: 0;
  color: var(--text-color-soft);
}
.last-changed {
  margin: var(--space-xxx-small) 0 0;
  color: var(--text-color-soft);
  font-size: 0.85em;
  font-style: italic;
}
/*  Consistent gap before the first heading, whether or not the "last changed" */
/*  line is present. */
form {
  margin-top: var(--space-base);
}
.policy-group {
  border: none;
  padding: 0;
  margin: 0 0 var(--space-small) 0;

  /*  Set the heading off with an underline only as wide as the text itself. */
}

.policy-group__title {
  padding: 0 0 var(--space-xxx-small) 0;
  margin-bottom: var(--space-xx-small);
  border-bottom: 1px solid var(--border-color-softer);
  color: var(--text-color-soft);
  font-weight: bold;
  font-size: 0.9em;
  letter-spacing: 0.03em;
  text-transform: uppercase;
}
/*  Outer spacing for the shared conflict banner (its appearance lives in ConflictBanner.vue). */
.policy-conflict {
  margin-top: var(--space-small);
}
.policy-row {
  display: flex;
  align-items: flex-start;
  gap: var(--space-x-small);
  margin: var(--space-xx-small) 0;
  line-height: 1.3;
  border-left: 3px solid transparent;
  padding-left: var(--space-xx-small);
  /*  Keep the row clear of the sticky header when navigated to via #key from the config tab. */
  scroll-margin-top: var(--space-base);
  /*  Animate the deep-link highlight fading back out (applyHashHighlight clears the key */
  /*  after a moment). Only when the user hasn't asked for reduced motion. */
  @media (prefers-reduced-motion: no-preference) {
    transition:
      background-color 0.6s ease,
      border-left-color 0.6s ease;
  }

  /*  Navigated to from the config tab (/admin/policy#<key>) → highlight the target row so */
  /*  the admin sees which policy the config link pointed at. The class is driven from the */
  /*  route hash (see applyHashHighlight) because history-mode pushState navigations don't */
  /*  update :target; the :target rule stays as a fallback for a real full-page load/reload. */

  /*  This field was edited locally AND changed on the server → highlight it. */

  /*  Hard env requirement unmet: the stored flag has no effect, so dim the row and */
  /*  disable its input (the env note + config link explain why). */
}

.policy-row--highlight,
.policy-row:target {
  border-left-color: var(--color-secondary);
  /*  var(--color-secondary) is a runtime var() now; use color-mix instead of Sass rgba() for the tint. */
  background: color-mix(in srgb, var(--color-secondary) 10%, transparent);
}

.policy-row--conflict {
  border-left-color: var(--color-warning);
  background: color-mix(in srgb, var(--color-warning) 10%, transparent);
}

.policy-row__checkbox {
  margin-top: 0.15em;
  flex-shrink: 0;
}

.policy-row__number {
  width: 4.5em;
  margin-top: -0.1em;
  flex-shrink: 0;
}

.policy-row__label {
  display: flex;
  flex-direction: column;
  cursor: pointer;
}

.policy-row__name {
  font-weight: 600;
}

.policy-row__current {
  margin-left: var(--space-xx-small);
  color: var(--text-color-soft);
  font-family: monospace;
  font-size: 0.8em;
  font-weight: normal;
}

.policy-row__description {
  color: var(--text-color-soft);
  font-size: 0.85em;
  line-height: 1.25;
}

.policy-row__conflict {
  margin-top: 0.15em;
  color: var(--color-warning-highlight);
  font-size: 0.8em;
  font-weight: 600;
}

.policy-row__env {
  color: var(--color-danger);
  font-size: 0.85em;
  line-height: 1.25;
}

.policy-row__env-link {
  white-space: nowrap;
}

.policy-row--unavailable {
  opacity: 0.6;
}
.actions {
  margin-top: var(--space-small);
  display: flex;
  gap: var(--space-small);
}
</style>
