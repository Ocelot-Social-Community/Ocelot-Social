const CALL_PHASES = ['connecting', 'in-call']

/**
 * Whether a video call is connecting or running in this tab: what a reload, closing the tab or
 * leaving the site would end. The one notion of "a call is running" that everything asking it
 * shares (#10353, #10354, #10478). The pre-join step and a failed connect hold nothing to lose.
 */
export const callInProgress = (store) => CALL_PHASES.includes(store.getters['videoCall/phase'])
