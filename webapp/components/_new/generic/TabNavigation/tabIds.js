// The id of a tab in a TabNavigation, from the id of the panel it controls: the panel names
// itself by the open tab (`aria-labelledby`), so the page and TabNavigation build it alike.
export const tabId = (panelId, type) => `${panelId}-tab-${type}`
