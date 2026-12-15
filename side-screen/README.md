# Side screen Sentinel

`kxsentinel.js` is the walking Sentinel on the PC's side screen (the Kyvern UI page `kyvern-ui/web/side/index.html`).
It loads the same `models/sentinel.glb` as this site (copied there as `side/sentinel.glb`) and draws him on a transparent layer.

It is kept here so each change is versioned. It is not used by the Sentinel page itself.

To install: copy `kxsentinel.js` into `kyvern-ui/web/side/` (back up the old one first), bump `kxsentinel.js?v=` in that folder's
`index.html`, and reload the side screen. When the model changes, copy `models/sentinel.glb` too and bump `MODEL ?v=` in the script.

2026-12-13: wings off, boosters on his back inside armour housings (same shapes as `src/sentinel/arsenal.js`, pack `armour`), drawn in code.
