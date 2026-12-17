/**
 * What every rights screen says about edits nobody saved yet (#11140): a draft keeps its edit
 * across role tabs, so the tab of a role with one is marked, the rights it changed are marked in
 * the matrix, the leave dialog names those roles, and "Stay" goes back to one of them.
 *
 * The network roles and the group screens (a group's rights, the role templates) keep their
 * drafts in different shapes — the network one with a baseline to notice another admin's save —
 * and each of them once had its own copy of the behaviour above. The copies are where screens
 * drift apart; this is the one copy, over what a page says about its draft:
 *
 *   draftedRoleNames      the roles holding an unsaved edit, in tab order
 *   activeRoleName        the role on screen
 *   draftedRoleLabel(n)   what the dialog calls role `n` — its name as edited, if renamed
 *   openRole(n)           show role `n`
 *   storedRightsOnScreen  the rights of the role on screen as stored
 *   draftRightsOnScreen   the rights of the role on screen as edited
 *
 * and, if it has one, of an unsaved edit that belongs to no role:
 *
 *   unsavedOutsideRoles() whether there is one — e.g. a name typed for a new role. The leave
 *                         dialog then names no role, and "Stay" leaves the screen as it is.
 */
export default {
  computed: {
    /**
     * The rights of the role on screen its draft changed: granted or taken away. A role without
     * a draft has none, which also covers a read-only role whose stored list says nothing.
     */
    draftedRights() {
      if (!this.isRoleDrafted({ name: this.activeRoleName })) return []
      const stored = new Set(this.storedRightsOnScreen)
      const draft = new Set(this.draftRightsOnScreen)
      return [
        ...[...draft].filter((key) => !stored.has(key)),
        ...[...stored].filter((key) => !draft.has(key)),
      ]
    },
  },
  methods: {
    hasUnsavedOutsideRoles() {
      return typeof this.unsavedOutsideRoles === 'function' && this.unsavedOutsideRoles()
    },
    /** Whether the role holds an unsaved edit — what marks its tab. */
    isRoleDrafted(role) {
      return this.draftedRoleNames.includes(role.name)
    },
    // Asked by confirmLeaveIfUnsavedChanges: the roles the leave dialog names, in tab order.
    unsavedChangesIn() {
      if (this.hasUnsavedOutsideRoles()) return []
      return this.draftedRoleNames.map((name) => this.draftedRoleLabel(name))
    },
    // "Stay" in the leave dialog: show a role with unsaved changes, unless one is shown already.
    revealUnsavedChanges() {
      if (this.hasUnsavedOutsideRoles()) return
      const [first] = this.draftedRoleNames
      if (!first || this.isRoleDrafted({ name: this.activeRoleName })) return
      this.openRole(first)
    },
  },
}
