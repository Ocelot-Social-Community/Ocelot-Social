import { tabId } from './tabIds'

describe('tabId', () => {
  it('is the panel id, "tab" and the type', () => {
    expect(tabId('groups-panel', 'myGroups')).toBe('groups-panel-tab-myGroups')
  })
})
