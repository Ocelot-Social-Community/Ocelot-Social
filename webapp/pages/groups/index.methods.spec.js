// Unit tests for the methods/computed properties of pages/groups/index.vue —
// faster than mount-driven tests. The list itself, with its tabs and pages, is tested against
// vue-apollo in index.endless.spec.js.
import Groups from './index.vue'

const { computed } = Groups
const apollo = Groups.apollo

describe('pages/groups/index.vue — computed', () => {
  describe('tabOptions', () => {
    it('builds 2 tabs with their counts and disabled state', () => {
      const ctx = {
        myGroupsCount: 0,
        allGroupsCount: 7,
        $t: (k) => k,
      }
      const result = computed.tabOptions.call(ctx)
      expect(result).toHaveLength(2)
      expect(result[0]).toMatchObject({ type: 'myGroups', count: 0, disabled: true })
      expect(result[1]).toMatchObject({ type: 'allGroups', count: 7, disabled: false })
    })
  })

  describe('myGroups', () => {
    it('returns the Group list when populated', () => {
      expect(computed.myGroups.call({ Group: [{ id: 'g1' }] })).toEqual([{ id: 'g1' }])
    })

    it('returns [] when Group is null/undefined', () => {
      expect(computed.myGroups.call({ Group: null })).toEqual([])
    })
  })
})

describe('pages/groups/index.vue — apollo definitions', () => {
  describe('Group query', () => {
    it('query() is callable and returns a document', () => {
      expect(apollo.Group.query.call({ $i18n: { locale: () => 'en' } })).toBeDefined()
    })
  })

  describe('MyGroupsCount query', () => {
    it('variables always include isMember=true', () => {
      expect(apollo.MyGroupsCount.variables.call({})).toEqual({ isMember: true })
    })

    it('update writes the count into myGroupsCount', () => {
      const ctx = { myGroupsCount: 0 }
      apollo.MyGroupsCount.update.call(ctx, { GroupCount: 9 })
      expect(ctx.myGroupsCount).toBe(9)
    })
  })

  describe('AllGroupsCount query', () => {
    it('update writes the count into allGroupsCount', () => {
      const ctx = { allGroupsCount: 0 }
      apollo.AllGroupsCount.update.call(ctx, { GroupCount: 22 })
      expect(ctx.allGroupsCount).toBe(22)
    })
  })
})
