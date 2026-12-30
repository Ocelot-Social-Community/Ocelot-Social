/**
 * Jest mock for @floating-ui/dom, which OsPopover (and with it OsDropdown) of @ocelot-social/ui
 * places its content with.
 *
 * jsdom lays nothing out, so there is nothing to place. The real one asks every ancestor for its
 * computed style and whether it is in the top layer (`:popover-open`, `:modal`, which jsdom's
 * selector engine throws on): in a page-sized test that takes seconds per opening. Here the
 * placing never finishes, so nothing is placed, and nothing is followed.
 */
const middleware = (name) => () => ({ name, fn: () => ({}) })

module.exports = {
  computePosition: () => new Promise(() => {}),
  autoUpdate: (reference, floating, update) => {
    update()
    return () => {}
  },
  arrow: middleware('arrow'),
  flip: middleware('flip'),
  offset: middleware('offset'),
  shift: middleware('shift'),
}
