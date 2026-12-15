// What makes this robot the Sentinel: its paint, its forms, its states and its tour.
// The framework reads these; change them here, not in the framework.

// One material per role. `glow` is how hard a light role shines.
export const ROLES = {
  // `wear` is how scuffed the metal is: 0 factory fresh (the clean look Karl chose), 1 scratched plate
  // `flake`, `brush`, `cast` and `pearl` are the fine finish, see paint.js
  armor: { rough: 0.38, metal: 0.72, env: 1.25, wear: 0, coat: 1, coatRough: 0.1, flake: 0.26, pearl: 0.6 },
  armor2: { rough: 0.42, metal: 0.65, env: 1.15, wear: 0, coat: 0.7, coatRough: 0.18, flake: 0.2, pearl: 0.5 },
  frame: { rough: 0.5, metal: 0.85, env: 0.9, wear: 0, cast: 0.2 },
  trim: { rough: 0.24, metal: 1, env: 1.4, wear: 0, brush: 0.09, pearl: 0.3 },
  mark: { rough: 0.45, metal: 0.3 },
  visor: { rough: 0.12, metal: 0.9, color: '#04070b' },
  glow: { glow: 1.5 },
  edge: { glow: 0.55 }, // the thin line on each wing blade: a hint, not a neon tube,
  core: { glow: 2.2 }, // the visor (the reactor orb has its own shader, see core.js)
  thrust: { glow: 0.6 },
};

// Colour lines: robot paint schemes. Obsidian is the locked design; the others repaint the same robot.
// Each is armour, second armour, frame, trim, light, marker.
const line = (id, name, armor, armor2, frame, trim, glow, mark) => ({
  id, name, swatch: [armor, armor2, glow], roles: { armor, armor2, frame, trim, glow, edge: glow, core: glow, thrust: glow, mark },
});
export const LINES = [
  line('obsidian', 'Obsidian', '#1d1e22', '#5b6069', '#0b0c0e', '#a87b45', '#35d9f8', '#d8222b'),
  line('vanguard', 'Vanguard', '#b0151b', '#1c3f9e', '#14161b', '#c9ced6', '#8fe6ff', '#f2c230'),
  line('hornet', 'Hornet', '#e2a90c', '#1a1b1e', '#0d0d0f', '#8d939c', '#59d8ff', '#d8222b'),
  line('warlord', 'Warlord', '#3d2c66', '#1b1a24', '#0c0b11', '#a3a8b3', '#b85cff', '#ff3b3b'),
  line('medic', 'Rescue', '#d9dde2', '#b01c22', '#20242b', '#8a929c', '#35d8ff', '#e8312a'),
  line('ranger', 'Ranger', '#48582b', '#8a7a52', '#141610', '#b08d4a', '#ffb03a', '#f04a1c'),
  line('titan', 'Titanium', '#8b939c', '#454a52', '#17191d', '#c58a3c', '#ff8a2a', '#1f6fe0'),
  line('stealth', 'Stealth', '#101114', '#27292e', '#08080a', '#3c4047', '#ff2a2a', '#ff2a2a'),
];

// Booster flames. `color` is the body of the flame, `core` its white-hot heart and `tip` the colour it
// burns out to at the far end (left out, the flame keeps one colour). 'auto' follows the paint line's light.
export const FLAMES = [
  { id: 'auto', name: 'Match paint' },
  { id: 'plasma', name: 'Plasma', color: '#2fd4ff', core: '#f2feff' },
  { id: 'afterburner', name: 'Afterburner', color: '#3f7dff', core: '#fff6e6', tip: '#ff7a1c' },
  { id: 'inferno', name: 'Inferno', color: '#ff6412', core: '#fff1c9', tip: '#ff2a12' },
  { id: 'solar', name: 'Solar', color: '#ffc02e', core: '#fffbe8' },
  { id: 'ion', name: 'Ion', color: '#8f5bff', core: '#f3eaff', tip: '#3fa9ff' },
  { id: 'aurora', name: 'Aurora', color: '#2affc3', core: '#f0fff8', tip: '#b45cff' },
  { id: 'viridian', name: 'Viridian', color: '#39f26b', core: '#f2ffe6' },
  { id: 'crimson', name: 'Crimson', color: '#ff2440', core: '#ffe9e2' },
].map((f) => ({ ...f, swatch: f.color ? [f.color, f.tip || f.color, f.core] : null }));

// Forms. Joint angles are degrees [x, y, z] on top of the model's rest pose. Left and right use
// the same numbers because the right side is a mirror of the left.
//   grid  0..1  the light-line look: armour goes dark and its edges light up (no form uses it now)
//   fly   0..1  he flies a patrol circuit on his own
//   beast 0..1  he is the Drake: on all fours, his own neck, head and tail out
const pair = (name, v) => ({ [`${name}_l`]: v, [`${name}_r`]: v });
// where the boosters ride as the Drake, in his chest's frame: in close and back along his spine
const DRAKE_BACK = [0.13, -0.5, -0.2];
export const FORMS = {
  sentinel: {
    label: 'Sentinel',
    caption: 'Robot form, standing watch',
    joints: { ...pair('shoulder', [4, 0, 9]), ...pair('forearm', [-16, 0, -3]), ...pair('thigh', [-2, 0, 7]), ...pair('knee', [5, 0, 0]), ...pair('boot', [-3, 0, -7]) },
    params: { fanTop: 24, fanBottom: -76, thrust: 0.15, wingBeat: 0.4, grid: 0, fly: 0, beast: 0, run: 0 },
  },
  drake: {
    label: 'Drake',
    caption: 'Beast form: a wingless wyvern on all fours, boosters on his back',
    // Kyvern is one letter from wyvern. Karl's pick (design A, 2026-12-14): four legs, a level back,
    // a tall S-neck and the crest head. His arms are the front legs, his legs fold into haunches,
    // his chest slides forward over the spine section so his body is long, the helm folds away and
    // the neck and head rise from his collar, the tail runs out from the back of his hips, and the
    // boosters open out on his shoulders where wings would be (he has boosters, not wings).
    // The Blender model's Drake parts are modelled in this pose (tools/drake_build.py prints the
    // angles), so the neck, head and tail need no turn of their own.
    // `tilt` lays the whole body forward about the hips and `height` lowers the hips to his stance.
    tilt: [99.9, 0, 0],
    height: -0.72,
    // Karl (2026-12-15): the spinning kick tears him apart part by part in mid air, and he is
    // complete as the Drake the moment he lands; quick, not a long float. So the change bursts
    // like the jet's: each part is thrown clear in turn as the kick goes out, flies to its place
    // on the Drake while he falls, and locks in as his feet hit the ground. Under two seconds.
    duration: 1.9,
    burst: 0.7,
    crack: [0.18, 0.22, 0.8], // the whole body cracks open only as the kick goes out
    // He drops into a crouch, springs up, pulls his knee in and snaps out a spinning kick as he
    // turns once round in the air. A real jump of 1.7 m is about 1.2 s in the air.
    //   air      [from, to] the part of the change he is off the ground for, and `rise` how high (m)
    //   chamber  [in, held from, held to, out] the knee pulled in before the kick, and its pose
    //   kick     the same four times for the kick itself; `pose` is the joint turns it adds (degrees),
    //            `lean` how far the whole body leans back, and `spin` [from, to] when he turns round
    //   airBack, riseBack   the jump for the change back to the robot
    leap: {
      air: [0.12, 0.76], rise: 1.7,
      chamber: [0.12, 0.18, 0.22, 0.27],
      kick: [0.22, 0.27, 0.34, 0.46], lean: -30, spin: [0.13, 0.52],
      airBack: [0.1, 0.66], riseBack: 1.4,
      tuck: {
        thigh_r: [-112, 0, -6], knee_r: [128, 0, 0], boot_r: [-10, 0, 0],
        thigh_l: [-48, 0, 6], knee_l: [100, 0, 0], boot_l: [-36, 0, 0],
        abdomen: [10, 0, 0], chest: [6, 0, 0],
        shoulder_l: [-58, 0, 16], forearm_l: [-112, 0, 0], shoulder_r: [-34, 0, 18], forearm_r: [-118, 0, 0],
      },
      pose: {
        thigh_r: [-104, 0, -10], knee_r: [3, 0, 0], boot_r: [22, 0, 0],
        thigh_l: [-66, 0, 10], knee_l: [132, 0, 0], boot_l: [-40, 0, 0],
        abdomen: [-12, 14, 0], chest: [-8, 12, 0], helm: [14, -16, 0],
        shoulder_l: [-64, 0, 22], forearm_l: [-104, 0, 0], shoulder_r: [44, 0, 30], forearm_r: [-38, 0, 0],
      },
    },
    joints: {
      abdomen: [-6, 0, 0], chest: [-8, 0, 0],
      ...pair('shoulder', [-91.9, 0, 0]), ...pair('forearm', [22, 0, 0]), ...pair('hand', [58, 0, 0]),
      ...pair('thigh', [-147.9, 0, 0]), ...pair('knee', [100, 0, 0]), ...pair('boot', [-52, 0, 0]),
    },
    // the boosters (and the missile racks in them) ride on his back, between his shoulder blades
    move: { chest: [0, 0.84, 0], booster: DRAKE_BACK },
    scale: { helm: 0, spine: 1, neck1: 1, neck2: 1, drakehead: 1, drakejaw: 1, drakegun: 1, tail1: 1, tail2: 1, tail3: 1, dshoulder: 1, darm: 1, dgreave: 1, dclaw: 1, dhaunch: 1, dshin: 1, dtoe: 1 },
    // he changes in the middle of the kick (Karl: "transforming mid kick"): the body starts to
    // fold while the leg is still out and he is still turning, the neck and head come out on the
    // way down, and the tail whips out as he lands
    // part by part, as the kick goes out: helm and arms first, then the body and legs, then the
    // neck and boosters, the head and tail last; every part locks in by the landing (air ends 0.76)
    steps: [
      [0.24, 0.46, ['helm']],
      [0.25, 0.7, ['shoulder', 'pauldron', 'upperarm', 'forearm', 'hand', 'dshoulder', 'darm', 'dgreave', 'dclaw']],
      [0.28, 0.72, ['body', 'pelvis', 'abdomen', 'chest', 'core', 'spine', 'thigh', 'knee', 'boot', 'dhaunch', 'dshin', 'dtoe']],
      [0.31, 0.73, ['neck1', 'neck2', 'booster']],
      [0.34, 0.75, ['drakehead', 'drakejaw', 'drakegun', 'tail1']],
      [0.37, 0.76, ['tail2', 'tail3']],
    ],
    params: { fanTop: 24, fanBottom: -76, thrust: 0.15, wingBeat: 0.4, grid: 0, fly: 0, beast: 1, run: 0 },
  },
  vehicle: {
    label: 'Fighter jet',
    caption: 'Vehicle form: he comes apart and rebuilds himself as a fighter jet with ignition boosters',
    // Every part lets go, flies to its place on the jet and locks in. The spine lies flat with the
    // chest forward and the reactor on top; the prow comes out of the chest as the nose and canopy;
    // the legs close up side by side as the twin engines, with the soles as exhausts and the engine
    // pods' fins as the twin tails; the shoulders and upper arms are the intakes beside the cockpit;
    // the forearms hang under the wings as missiles; the wing fans sweep back flat as the wings.
    // The shoulder armour folds away into the body.
    // `place` is where each part's middle goes (x out to the left, y up, z forward, from the hips).
    // It is slow on purpose (11 s) so every step reads: he rises and cracks open, then one group at
    // a time flies clear with its pieces opened up, swings to its new place and locks in with a flash.
    height: 2.4,
    duration: 11,
    burst: 0.9,
    place: {
      pelvis: { at: [0, 0, -0.55], turn: [['x', -90], ['y', 180]] },
      prow: { at: [0, 0.02, 1.25] },
      thigh: { at: [0.3, -0.06, -1.0], turn: [['x', 90]] },
      knee: { at: [0.3, -0.06, -1.86], turn: [['x', 90]] },
      boot: { at: [0.3, 0.0, -2.45], turn: [['x', 90], ['z', 180]] },
      shoulder: { at: [0.46, -0.08, 0.25], turn: [['x', -90]] },
      upperarm: { at: [0.48, -0.1, 0.55], turn: [['x', -90]] },
      forearm: { at: [1.0, -0.2, -1.45], turn: [['x', -90]] },
      nacelle: { at: [0.3, 0.06, -1.45] },
      wingdrive: { at: [0.62, 0.0, -0.85], turn: [['x', -80]] },
      booster: { at: [0.74, 0.17, -1.32], turn: [['x', 90]] },
    },
    scale: { helm: 0, hand: 0, pauldron: 0, prow: 1, nacelle: 1 },
    // the order the parts fly in: the spine turns first, the legs and arms follow, the nose
    // comes out of the chest, and the wings sweep back last
    steps: [
      [0.0, 0.3, ['body']],
      [0.06, 0.2, ['helm', 'hand']],
      [0.1, 0.34, ['pelvis', 'abdomen', 'chest', 'core']],
      [0.26, 0.48, ['thigh', 'knee', 'boot']],
      [0.36, 0.56, ['shoulder', 'pauldron', 'upperarm', 'forearm']],
      [0.46, 0.64, ['nacelle']],
      [0.56, 0.76, ['prow']],
      [0.6, 0.86, ['booster']],
      [0.68, 0.94, ['wingdrive', 'blades']],
    ],
    params: { fanTop: 34, fanBottom: 50, thrust: 6, wingBeat: 0.05, grid: 0, fly: 1, beast: 0, run: 0 },
  },
  // The running form (Karl, 2026-12-15): the Drake flat out at a gallop, laps round the pad, so
  // you see his body and all four legs working. Same parts and stance as the Drake, a little
  // longer in the leg and lower in the neck; the gallop itself is the Walker's (motion.js).
  courser: {
    label: 'Courser',
    caption: 'Running form: the Drake flat out at the gallop, laps round the pad',
    get leap() {
      return FORMS.drake.leap;
    },
    get tilt() {
      return FORMS.drake.tilt;
    },
    height: -0.62,
    duration: 1.9,
    burst: 0.7,
    get crack() {
      return FORMS.drake.crack;
    },
    get joints() {
      return { ...FORMS.drake.joints, ...pair('knee', [88, 0, 0]), ...pair('boot', [-44, 0, 0]), neck1: [10, 0, 0], neck2: [-4, 0, 0], drakehead: [-6, 0, 0] };
    },
    get move() {
      return FORMS.drake.move;
    },
    get scale() {
      return FORMS.drake.scale;
    },
    get steps() {
      return FORMS.drake.steps;
    },
    params: { fanTop: 24, fanBottom: -76, thrust: 0.15, wingBeat: 0.4, grid: 0, fly: 0, beast: 1, run: 1 },
  },
};

// Patrol routes for the jet, as [x, z, extra height] points round the pad, flown in order and
// round again. He steers for each point in turn, so he flies real legs and turns, not one circle.
const star = (r, alt) => [0, 2, 4, 1, 3].map((i, n) => [Math.sin((i * Math.PI * 2) / 5) * r, Math.cos((i * Math.PI * 2) / 5) * r, alt[n % alt.length]]);
export const ROUTES = {
  // a figure of eight with a climb over one loop and a dip over the other
  eight: [[14, 14, 0.6], [0, 30, 1.8], [-14, 14, 0.6], [14, -14, -0.4], [0, -30, -0.8], [-14, -14, -0.4]],
  // back and forth over the ground in lanes, the way a search is flown
  search: [[-26, -20, 1.6], [26, -20, 1.6], [26, -7, 1.6], [-26, -7, 1.6], [-26, 7, 1.6], [26, 7, 1.6], [26, 20, 1.6], [-26, 20, 1.6]],
  // short hard legs that cross over each other
  dogfight: [[18, 10, -0.6], [-12, 22, 1.5], [-20, -8, -0.8], [10, -20, 2.2], [24, -4, 0], [-6, 4, 3], [-22, 16, -0.4], [4, -26, 1]],
  // long straight dashes across the whole sky: a five-point star, 70 m to a side
  dash: star(40, [1, 3.5, 0.5, 4.5, 2]),
  // attack runs: in low over the pad, pull up and away, come round again
  strafe: [[0, 34, 0.2], [0, -4, -1.1], [-22, -30, 3.2], [-34, 6, 1.2], [0, 34, 0.2], [4, -4, -1.1], [24, -30, 3.6], [34, 8, 1]],
  // a wide lazy oval, low and slow
  glide: [[20, 0, -1.5], [14, 16, -1.5], [-14, 16, -1.5], [-20, 0, -1.5], [-14, -16, -1.5], [14, -16, -1.5]],
};

// Kits: how the wings and the ignition boosters share the model.
//   wings     he keeps his wings in every form; the jet adds the boosters
//   jet       the jet swaps the feathered wings for boosters on short swept wings
//   boosters  no feathered wings at all: boosters on the robot's back and on the jet
export const KITS = { wings: 'wings', jet: 'jet', boosters: 'boosters', a: 'wings', b: 'jet', c: 'boosters', default: 'boosters' };
// Packs: how the boosters sit on the robot's back (the jet is the same for all of them).
//   scale   their size on his back (the jet uses 0.82)
//   gap     how far their centre line stands off his back, drop how far below the middle of his chest,
//   spread  how far each side of the spine (a share of the chest's width)
//   fold    the tail fins fold flat and the intake spike draws in while they ride on his back
//   shroud  each one sits inside an armour housing, so it reads as part of his back until it lights
export const PACKS = {
  classic: { scale: 0.6, gap: 0.13, drop: 0.3, spread: 0.3 },
  tucked: { scale: 0.44, gap: 0.085, drop: 0.2, spread: 0.26, fold: 1 },
  armour: { scale: 0.44, gap: -0.075, drop: 0.2, spread: 0.26, fold: 1, shroud: 1 },
  default: 'armour',
};
export function formsForKit(forms, kit, pack = PACKS[PACKS.default]) {
  // the boosters are a little smaller on his back than on the jet, so they stay below his head;
  // without the boosters kit they are stowed (not there) until he is a jet
  const out = {};
  for (const [id, f] of Object.entries(forms)) {
    const scale = { ...f.scale };
    if (kit === 'boosters') scale.booster = id === 'vehicle' ? 0.82 : f.params?.beast > 0.5 ? 0.6 : pack.scale;
    else if (id === 'vehicle') scale.booster = 0.82;
    if (kit === 'boosters' || (kit === 'jet' && id === 'vehicle')) scale.wingdrive = 0;
    out[id] = { ...f, scale };
  }
  return out;
}

// States: six things he does. `pose` is extra joint rotation in degrees, blended in and out.
// `jet` is how the state flies in fighter jet form: speed and turn of the circuit, `alt` extra height,
// `weave` a slow S-curve, `jink` sharp side steps and barrel rolls, `boost` the boosters, `thrust` engine glow.
//   scan   head sweeps side to side with the visor beam on      flare  wings open wider
//   beat   wings beat                                          wings  false folds them away
//   fire   every launcher opens and fires: rockets, guns and flares
// In `jet`, `route` names one of ROUTES, and `burst` gives him a speed boost at the start of each straight leg.
// `drake` is how the state plays as the Drake: its own `note`, `pose` (degrees on top of the Drake
// form) and `drop`, and his own moves (see DrakeActor in drake.js):
//   prowl  he paces a slow circle round the pad      low    head held down (0..1)
//   lash   the tail whips hard (0..1)                 snarl  jaw held open (0..1)
//   snap   seconds between bites                      rear   seconds between rearing up to roar
//   breath plasma breath from his jaw (0..1)          curl   tail curled round him (0..1)
const DPAIR = (name, v) => ({ [`${name}_l`]: v, [`${name}_r`]: v });
export const STATES = {
  guard: { label: 'Guard', note: 'Standing watch', pulse: 0.9, level: 1, look: 1, sway: 1,
    jet: { note: 'Flying the patrol route, a figure of eight', speed: 0.8, route: 'eight' },
    drake: { note: 'Prowling round the pad, head up, watching', look: 0, prowl: 1 } },
  scan: { label: 'Scan', note: 'Head sweeps the area, visor beam on', pulse: 2.4, level: 1.2, look: 0, sway: 0.5, scan: 1, pose: { abdomen: [2, 0, 0] },
    jet: { note: 'Search pattern in lanes, sensor beam sweeping the ground', speed: 0.5, route: 'search', weave: 0.25 },
    drake: { note: 'Nose to the ground, head sweeping, eye beam on', look: 0, low: 0.55, pose: { chest: [4, 0, 0] } } },
  combat: {
    label: 'Combat', note: 'Guard up, braced to strike', pulse: 4.5, level: 1.5, look: 0.5, sway: 0.5, flare: 1, drop: 0.07,
    jet: { note: 'Evasive flying: hard jinks, barrel rolls, booster bursts', speed: 1, route: 'dogfight', jink: 1, boost: 0.35 },
    drake: {
      note: 'Crouched to pounce: jaw open, tail lashing, snapping', look: 0, low: 0.3, lash: 1, snarl: 0.3, snap: 2.6, drop: 0.16,
      pose: { abdomen: [3, 0, 0], chest: [6, 0, 0], ...DPAIR('thigh', [-6, 0, 0]), ...DPAIR('knee', [18, 0, 0]), ...DPAIR('boot', [-12, 0, 0]), ...DPAIR('shoulder', [-14, 0, 0]), ...DPAIR('forearm', [-22, 0, 0]), ...DPAIR('hand', [26, 0, 0]) },
    },
    pose: {
      abdomen: [5, 14, 0], chest: [3, 8, 0], helm: [2, -20, 0],
      shoulder_l: [-48, 0, 6], forearm_l: [-88, 0, -10], shoulder_r: [26, 0, 10], forearm_r: [-104, 0, -6],
      thigh_l: [-20, 0, 4], knee_l: [26, 0, 0], boot_l: [-6, 0, 0], thigh_r: [12, 0, 6], knee_r: [10, 0, 0], boot_r: [-20, 0, 0],
    },
  },
  overdrive: {
    label: 'Overdrive', note: 'Reactor at full, back boosters lit', pulse: 7, level: 1.9, look: 0.3, sway: 1.5, spin: 6, beat: 1, flare: 0.5,
    jet: { note: 'Ignition boosters lit: long dashes with a speed boost on every leg', speed: 1, route: 'dash', boost: 1, burst: 1 },
    drake: { note: 'Boosters lit, rearing up to roar', look: 0, rear: 5.5, lash: 0.4 },
    pose: { helm: [-12, 0, 0], chest: [-5, 0, 0], shoulder_l: [8, 0, 26], shoulder_r: [8, 0, 26], forearm_l: [-46, 0, 0], forearm_r: [-46, 0, 0] },
  },
  // Onslaught (Karl's name for it, 2026-12-14). Its id stays `fullthrottle`, the name it was built under.
  fullthrottle: {
    label: 'Onslaught', note: 'Every launcher open: rockets, guns and flares firing', pulse: 9, level: 2.2, look: 0.15, sway: 1.2, spin: 9, flare: 1, beat: 0.25, fire: 1, drop: -0.1,
    jet: { note: 'All engines lit, racks and gun pods out, firing everywhere', speed: 1, route: 'strafe', boost: 1, burst: 1, roll: 1 },
    drake: { note: 'Plasma breath, missile racks up on his back, tail lashing', look: 0, scan: 0.55, breath: 1, lash: 0.7, drop: 0.06, pose: { chest: [3, 0, 0] } },
    pose: {
      helm: [-5, 0, 0], chest: [-4, 0, 0], abdomen: [3, 0, 0],
      shoulder_l: [-76, 0, 12], shoulder_r: [-76, 0, 12], forearm_l: [-16, 0, -4], forearm_r: [-16, 0, -4],
      thigh_l: [-16, 0, 6], knee_l: [22, 0, 0], boot_l: [-6, 0, 0], thigh_r: [10, 0, 7], knee_r: [12, 0, 0], boot_r: [-18, 0, 0],
    },
  },
  standby: {
    label: 'Standby', note: 'Powered down, head bowed', pulse: 0.35, level: 0.3, look: 0, sway: 0.2, wings: false, drop: 0.03,
    jet: { note: 'Engines idling, gliding low and slow', speed: 0.32, route: 'glide', thrust: 0.25 },
    drake: {
      note: 'Curled up asleep: head tucked round to his flank, tail wrapped round, burner low', look: 0, low: 0.5, curl: 1, drop: 0.62,
      pose: { abdomen: [2, 0, 0], chest: [4, 0, 0], ...DPAIR('thigh', [-16, 0, 0]), ...DPAIR('knee', [34, 0, 0]), ...DPAIR('boot', [-20, 0, 0]), ...DPAIR('shoulder', [-34, 0, 0]), ...DPAIR('forearm', [-62, 0, 0]), ...DPAIR('hand', [52, 0, 0]) },
    },
    pose: { helm: [24, 0, 0], chest: [7, 0, 0], abdomen: [6, 0, 0], shoulder_l: [6, 0, -3], shoulder_r: [6, 0, -3], forearm_l: [-6, 0, 0], forearm_r: [-6, 0, 0] },
  },
};
// names Kyvern's own UI used before
export const STATE_ALIAS = { onslaught: 'fullthrottle', idle: 'guard', listening: 'scan', thinking: 'scan', speaking: 'overdrive' };

// The tour: he comes apart one part at a time, from the outside in, and each part gets a card.
// `part` is a part id without its side (both sides leave together). `job` says what the part does;
// the card also shows the part's own note and its pieces, which come from the model itself.
// `view` is [azimuth, elevation]: the camera turns to it, and never zooms in. Parts the model
// in use does not have are skipped, and any part not listed here is still taken off, first.
// The tour also runs on the Drake. `ids` lets one step take several parts (the tail's three joints);
// `drakeJob` is what the card says about a part when he is the Drake, and `drakeView` where the
// camera goes for it then. Parts he is not wearing in the form he is in are skipped.
export const TOUR = [
  { part: 'tail', ids: ['tail1', 'tail2', 'tail3'], label: 'Tail', view: [2.2, 0.2], drakeView: [2.2, 0.2], job: 'Eight armoured collars in three joints, ending in a burner that never goes out and burns in the flame colour you pick. It runs out from the back of his hips and balances the weight of his neck and head.' },
  { part: 'blades', label: 'Wing blades', view: [2.6, 0.18], job: 'The feathers of his wings. They fan out to fly and stack flat behind his back to stow.' },
  { part: 'wingdrive', label: 'Wing drives', view: [2.6, 0.18], job: 'The powered arms that swing the wings up and hold them against the air.' },
  { part: 'booster', label: 'Ignition boosters', view: [2.6, 0.18], job: 'His main engines. They ride on his back, light up in Overdrive and Onslaught, and fly out to the wing roots when he becomes the jet.', drakeJob: 'His main engines. As the Drake they open out of their armour housings and sit on his shoulders, where wings would be.', drakeView: [2.2, 0.3] },
  { part: 'pauldron', ids: ['pauldron', 'dshoulder'], label: 'Pauldrons', view: [0.75, 0.2], job: 'Shoulder armour. It takes hits meant for the joint underneath and lifts clear when he raises his arms.' },
  { part: 'hand', ids: ['hand', 'dclaw'], label: 'Hands', view: [0.9, 0.08], job: 'What he grips and strikes with. The wrist turns and each finger closes on its own.', drakeJob: 'His front paws. The fists close and take his weight.' },
  { part: 'forearm', ids: ['forearm', 'dgreave'], label: 'Forearms', view: [0.9, 0.08], job: 'The heaviest part of the arm. It bends at the elbow and its gauntlet is his guard in Combat.', drakeJob: 'The lower half of each front leg.' },
  { part: 'upperarm', ids: ['upperarm', 'darm'], label: 'Upper arms', view: [0.9, 0.08], job: 'They carry the forearm and pass the swing of the shoulder down the arm.', drakeJob: 'The upper half of each front leg. As the Drake his arms carry the front of his body.' },
  { part: 'shoulder', label: 'Shoulders', view: [0.75, 0.2], job: 'The joints the arms hang from. They let each arm swing forward, back and out to the side.' },
  { part: 'drakehead', ids: ['drakehead', 'drakejaw', 'drakegun'], label: 'Drake head', view: [0.7, 0.18], drakeView: [0.7, 0.18], job: 'His beast head: eyes sunk under a heavy brow, a cheekbone ledge, stepped muzzle plates, swept horns, a bronze crest, and a jaw on its own hinge that opens when he burns or roars.' },
  { part: 'neck', ids: ['neck1', 'neck2'], label: 'Neck', view: [0.7, 0.18], drakeView: [0.7, 0.18], job: 'Five armoured collars in two joints. They rise out of his collar when the helm folds away, carry the head and let it look round.' },
  { part: 'helm', label: 'Helm', view: [0.45, 0.16], job: 'His head. It holds the eyes and sensors, and turns to follow what he is watching.' },
  { part: 'core', label: 'Core', view: [0.2, 0.08], surge: true, job: 'The reactor that powers everything. Every seam light on his body is fed from here.' },
  { part: 'prow', label: 'Prow', view: [0.2, 0.08], job: 'The nose of the jet, folded inside his chest until he transforms.' },
  { part: 'backunit', label: 'Back unit', view: [2.6, 0.18], job: 'The pack on his back. It vents heat from the core and carries his flight hardware.' },
  { part: 'chest', label: 'Chest', view: [-0.6, 0.12], job: 'The strongest part of his frame. It houses the core, and the head, both arms and the boosters all mount to it.', drakeJob: 'The front of his body. The neck rises from its collar and the boosters ride on its back.' },
  { part: 'spine', label: 'Spine section', view: [-0.6, 0.12], job: 'Three armoured collars that slide out between his chest and abdomen, so the Drake has a long body.' },
  { part: 'abdomen', label: 'Abdomen', view: [-0.6, 0.12], job: 'His waist. It lets him lean and twist, and carries power and coolant between chest and hips.' },
  { part: 'boot', ids: ['boot', 'dtoe'], label: 'Boots', view: [0.7, -0.04], job: 'His feet. They spread his weight on the ground and the ankles keep him level.', drakeJob: 'His hind feet, flat on the ground under the haunches.' },
  { part: 'shin', label: 'Shins', view: [0.55, -0.02], job: 'The lower leg. It takes the shock of every step.' },
  { part: 'knee', ids: ['knee', 'dshin'], label: 'Knees and shins', view: [0.55, -0.02], job: 'The lower leg. The knee bends one way only and the shin takes the shock of every step.', drakeJob: 'The lower hind leg, folded back under him ready to spring.' },
  { part: 'nacelle', label: 'Engine pods', view: [0.55, -0.02], job: 'The jet engine pods, folded away at the hips until he transforms.' },
  { part: 'thigh', ids: ['thigh', 'dhaunch'], label: 'Thighs', view: [0.55, -0.02], job: 'The strongest limbs he has. They swing from the hips and carry his whole weight.', drakeJob: 'The haunches. The thighs swing right forward under his body, so he sits low and can leap.' },
  { part: 'pelvis', label: 'Pelvis', view: [0.5, 0.1], job: 'The last part standing. Both legs and the waist join here, so every step he takes passes through it.', drakeJob: 'The last part standing. The haunches and the tail join here.' },
];
export const TOUR_SECONDS = 6.5; // how long each step holds when the tour plays on its own

// The data plate: what he is. Shown along the top and in the machinery panel.
export const SPEC = {
  top: [['Class', 'Booster guardian'], ['Height', '3.67 m'], ['Mass', '1,840 kg'], ['Boosters', '2 × 140 kN'], ['Reactor', '4.2 MW arc core']],
  machinery: [
    ['Frame', 'Titanium lattice, 14 load joints'],
    ['Armour', 'Layered ceramic steel, 6 to 22 mm'],
    ['Actuators', '34 servo axes, bronze bearings'],
    ['Hydraulics', 'Twin loop, 210 bar'],
    ['Boosters', '2 ignition pods, 12-petal nozzles'],
    ['Thrusters', '4 sole, 76 kN, plus the boosters'],
    ['Sensors', 'Visor array, lidar, 360° proximity'],
    ['Cooling', 'Liquid loop through the back vents'],
  ],
};


