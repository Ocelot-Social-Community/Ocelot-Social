// A full-page reload that waits for something that would be lost by it (#10354): set by
// utils/reloadGuard.js while a requested reload waits, so the page can say so (a running video
// call shows it as a notice).
export const state = () => ({
  pending: false,
})

export const mutations = {
  SET_PENDING(state, pending) {
    state.pending = !!pending
  },
}

export const getters = {
  pending(state) {
    return state.pending
  },
}
