# Kyv · Kyvern Sentinel

A working 3D model of Kyv, the Sentinel (SN-01), the winged robot form of Kyvern, Karl Salvador's local AI companion.

Live: https://kyvern.sentinel.arklonlabs.com

![Kyvern Sentinel](docs/preview.jpg)

## What you can do on the page

- **Click a part** and it comes apart to show the pieces it is made of. The camera does not move when you click.
- **Sections** on the left open one group of parts (helm, core, torso, shoulders, arms, legs, boots, wings). **Teardown** takes every part apart; click it again for every piece.
- **Form**: Sentinel (robot), Drake (his beast form, a wingless wyvern on four legs: he gets there with a jump and a spinning kick, changing in the air and landing on all fours; his arms are the front legs, his legs the haunches, his chest slides forward over a spine section so his body is long, the helm folds away and a two-joint neck rises with the crest head and its hinged jaw, a three-joint tail runs out with a bronze blade, and the boosters sit on his shoulders where wings would be; he trots on all four legs) and Fighter jet (he comes apart and rebuilds himself as a jet with two ignition boosters and flies a patrol route on his own, leaving vapour trails off his wing tips and nozzles, then flies back and lands). He lets go of his parts and locks them back as he changes.
- **Wings**: Spread or Folded. Folded tucks them away behind his back. Spreading is staged: the arm swings up, then the blades slide out and fan open from the top.
- **Colour line**: Obsidian is the locked design. Changing line sweeps the new paint across him.
- **State**: Guard, Scan (head sweep with the visor beam), Combat (guard up, wings flared), Overdrive (reactor at full, wings beating), Onslaught (rocket racks up, guns, rockets and flares firing) and Standby (powered down, wings stowed). In Fighter jet form each state flies its own route: Guard a figure of eight, Scan search lanes, Combat crossing legs with barrel rolls, Overdrive long dashes with the ignition boosters lit and a speed boost on every leg, Onslaught attack runs with every launcher firing. As the Drake each state is his own: Guard prowls round the pad, Scan puts his nose down and sweeps an eye beam, Combat crouches to pounce and snaps, Overdrive rears up and roars with the boosters lit, Onslaught breathes plasma with the rocket racks up on his back, and Standby lies down with his tail curled.
- **Walk**: W A S D or the arrow keys (a touch pad shows on phones). In Fighter jet form the same keys fly him: W/S speed, A/D turn, E/Q climb and dive, Shift lights the boosters and gives a speed boost, H hands the controls back to him. There is no edge to the sky. Drag to look round him while he flies, and double-click for the chase view again.
- **Sound**: every action has its own sound effect (transformation, each part locking in, states, boosters, sonic boom, turbines, footsteps, wings, teardown, colour change, menu clicks). The switch is top right, or press M. Sound starts after your first click, as browsers require, and your choice is remembered.
- **Tour**: the Tour button takes him apart one part at a time, from the outside in. Each step shows a card saying what the part does and what it is made of, with Back, Pause and Next; the last step is every part apart, then he is rebuilt. Drag to turn, scroll to zoom, double-click to reset.

## Run it

No build step. Serve the folder and open it:

```
npm start        # python3 -m http.server 8080, then open http://localhost:8080
npm test         # checks the parts tree, teardown, forms, wings and tour
```

It has to be served (not opened as a file) because it uses JavaScript modules. three.js is included in `vendor/`, so it works offline.

Address options: `?line=vanguard`, `?form=vehicle` (or `drake`), `?state=combat`, `?wings=folded`, `?hud=0` (robot only, for the side screen), `?quality=1|2|3`, `?compact=0` (draw every small mesh on its own, the slow way, to compare), `?kit=wings|jet|boosters` (how the wings and the ignition boosters share the model, see `KITS` in `src/sentinel/config.js`), `?sound=0` (no sound; the `?hud=0` robot is silent unless `?sound=1`). `?side=1` is the side screen: no menus, nothing behind him (the page under the frame shows through, only his shadow stays), one fixed wide view for a low strip, and he runs his own show on a loop (walks, changes to the Drake and prowls, gallops as the Courser, takes himself apart and rebuilds); the show is `SIDE.plan` in `src/main.js`. Use it with `&sound=0`.

## Driving him from Kyvern

The page exposes `window.sentinel`:

```js
sentinel.setState('combat')     // guard | scan | combat | overdrive | onslaught | standby (the old idle, listening, thinking, speaking still work)
sentinel.setWings(false)        // fold; true spreads
sentinel.setForm('vehicle')     // sentinel | drake | vehicle
sentinel.setLine('cobalt')
sentinel.open('legs')           // a section, 'teardown' or 'overview'
sentinel.openPart('thigh_l')
sentinel.powerUp()
sentinel.setSound(false)        // mute; true turns the sound effects back on
sentinel.sound.play('lock')     // fire any effect in sounds/ by name
```

The boosters and weapons announce what they do as `sentinel:fx` events on `window` (`detail.type`: `ignite`, `catch`, `boost`, `deploy`, `rocket`, `explode`, `fire-start`, `fire-stop`), for sound or anything else that wants to follow them.

From another frame: `frame.contentWindow.postMessage({ sentinel: ['setState', 'scan'] }, '*')`.

## How it is put together

See [docs/FRAMEWORK.md](docs/FRAMEWORK.md). In short: `src/framework/` is a small robot framework that knows nothing about the Sentinel, and `src/sentinel/` is the Sentinel built on it (26 parts split joint by joint, each made of named pieces).

### Where the robot comes from

The robot on the page is the Blender model. `tools/build_sentinel.py` builds him in Blender, `tools/export_glb.py` writes him out as `models/sentinel.glb`, and `src/sentinel/blender.js` turns each Blender joint into a part, so he keeps the teardown, forms, folding wings, walking and colour lines. To change his shape, edit the Blender script and export again (the steps are at the top of `tools/export_glb.py`). The Drake's own parts (spine section, neck, head and jaw, tail) are in `tools/drake_build.py`, modelled in the Drake's pose and folded away in the file; `python3 tools/drake_preview.py -- --view three` renders him as the Drake in Blender.

The first robot, written in code, is still in `src/sentinel/model.js`. Add `?model=coded` to the address to see it. The page also falls back to it if the model file fails to load.

The earlier living render is kept at [`/portrait/`](portrait/).

## Credits

Design and direction: Karl Salvador. Built with Claude. The page layout follows Karl's Bitsy BT-8; all code and the model here are written for the Sentinel. 3D rendering: [three.js](https://threejs.org) (MIT, in `vendor/three`).

### Sound

The effects in `sounds/` were generated with ElevenLabs sound effects, then trimmed, levelled and made loop-safe by `tools/build_sounds.py` (about 1 MB in all, downloaded only after the first click and never for a muted visitor). `src/framework/sound.js` is the player; `src/sentinel/audio.js` decides which sound goes with which action by watching the page state each frame. A new state gets a sound by adding `sounds/state_<id>.mp3` and listing it in `sounds/manifest.json`.
