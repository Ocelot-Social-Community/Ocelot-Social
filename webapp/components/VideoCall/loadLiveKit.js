// The LiveKit client library, loaded when a call is about to be joined.
//
// The end-to-end stack runs no LiveKit server (cypress/e2e/videoCall/README.md). Under Cypress
// only, a test may put a stand-in for the library on the window (cypress/support/fakeLiveKit.js)
// to have a call run in the real page; anywhere else the real library is loaded.
export const loadLiveKit = () =>
  (typeof window !== 'undefined' && window.Cypress && window.__fakeLiveKit) ||
  import('livekit-client')
