// Kyvern Sentinel: wires the framework (stage, rig, paint, forms, motion, tour, HUD)
// to the Sentinel model and config, and exposes window.sentinel so Kyvern can drive him.
import { buildForge } from './sentinel/forge.js';
import * as THREE from 'three';
import { Stage } from './framework/stage.js';
import { Rig } from './framework/rig.js';
import { Paint } from './framework/paint.js';
import { Forms } from './framework/forms.js';
import { Walker, Behaviour } from './framework/motion.js';
import { Tour } from './framework/tour.js';
import { Hud } from './framework/hud.js';
import { loadPartModels } from './framework/partmodels.js';
import { buildSentinel, SECTIONS } from './sentinel/model.js';
import { loadBlenderSentinel, buildFromBlender, blenderForms, useBakedShading } from './sentinel/blender.js';
import { buildEffects } from './sentinel/effects.js';
import { buildCore } from './sentinel/core.js';
import { buildArsenal, addBoosters, BOOSTER_SECTION } from './sentinel/arsenal.js';
import { addDrake, animateDrake, DrakeActor } from './sentinel/drake.js';
import { compactRig } from './framework/compact.js';
import { buildAudio } from './sentinel/audio.js';
import { ROLES, LINES, FORMS, STATES, STATE_ALIAS, TOUR, TOUR_SECONDS, SPEC, ROUTES, KITS, PACKS, FLAMES, formsForKit } from './sentinel/config.js';

const query = new URLSearchParams(location.search);
const pick = (key, table, fallback) => (table[query.get(key)] ? query.get(key) : fallback);
const SPEEDS = [0.25, 0.5, 1, 2];
const METERS = [
  { id: 'core', label: 'Reactor output', unit: 'MW', wave: true },
  { id: 'temp', label: 'Core temperature', unit: 'K' },
  { id: 'servo', label: 'Servo load', unit: '%', bars: true },
  { id: 'hyd', label: 'Hydraulic pressure', unit: 'bar' },
  { id: 'thrust', label: 'Thrust', unit: 'kN' },
  { id: 'span', label: 'Wing span', unit: 'm' },
  { id: 'alt', label: 'Altitude', unit: 'm' },
  { id: 'speed', label: 'Airspeed', unit: 'km/h' },
  { id: 'cell', label: 'Reserve cell', unit: '%' },
];

const canvas = document.getElementById('gl');
// ?side=1 is the side screen: no menus, nothing behind him (the page under the frame shows through),
// a fixed wide view, and he puts on his own show (see sideDirector)
const side = query.get('side') === '1';
if (side) document.documentElement.classList.add('side');
// `?scene=studio` is the bare studio, `?scene=city` the old skyline; otherwise he stands in the Forge Bay
const scene = side ? 'studio' : query.get('scene') || 'forge';
const stage = new Stage(canvas, { clear: side, theme: { backdrop: scene === 'city' ? 'city' : 'studio' } });
const forge = scene === 'forge' ? buildForge(stage) : null;
const rig = new Rig();
const firstLine = LINES.some((l) => l.id === query.get('line')) ? query.get('line') : LINES[0].id;
const paint = new Paint(ROLES, LINES, firstLine);
// The Blender-built model is the default. ?model=coded shows the one drawn in code, and the
// page falls back to it if the model file cannot be loaded.
const gltf = query.get('model') === 'coded' ? null : await loadBlenderSentinel('./models/sentinel.glb').catch((err) => (console.warn('Blender model did not load, using the coded Sentinel', err), null));
const model = gltf ? buildFromBlender(rig, paint.mats, gltf) : buildSentinel(rig, paint.mats);
// how the wings and the ignition boosters share the model: ?kit=wings | jet | boosters (see config)
const kit = KITS[query.get('kit')] || KITS.default;
const pack = PACKS[query.get('pack')]?.scale ? PACKS[query.get('pack')] : PACKS[PACKS.default]; // how they sit on his back: ?pack=classic | tucked | armour
addBoosters(rig, paint.mats, kit, pack); // real parts, so they must exist before the forms measure him
const drake = addDrake(rig, paint.mats); // the Drake form's own neck, head and tail, stowed until he is the Drake
const winged = kit !== 'boosters';
if (!winged) Object.assign(METERS.find((x) => x.id === 'span'), { label: 'Booster burn', unit: '%' });
const sections = [...SECTIONS.filter((s) => winged || s.id !== 'wings'), BOOSTER_SECTION];
// the beast forms: the Drake and the Courser (the Drake at the gallop)
const isBeast = (id) => (FORMS[id]?.params?.beast || 0) > 0.5;
const forms = new Forms(rig, formsForKit(gltf ? blenderForms(FORMS) : FORMS, kit, pack), pick('form', FORMS, 'sentinel'));
const walker = new Walker(rig, forms);
const behaviour = new Behaviour(forms);
stage.scene.add(rig.root);
const effects = buildEffects({ rig, stage, paint, forms, behaviour, kit });
const reactor = buildCore({ rig, paint });
const flameOf = (id) => FLAMES.find((f) => f.id === id) || FLAMES[0];
const arsenal = buildArsenal({ rig, stage, paint, forms, effects, kit, flame: flameOf(query.get('flame')) }); // ?flame=plasma | afterburner | inferno ...
// vapour trails off the jet's wing tips and booster nozzles
for (const tip of arsenal.tips || []) effects.addTrail(tip, 0.022, 1);
for (const p of arsenal.pods) effects.addTrail(p.flame, 0.045, 0.6);
// the Drake's own moves: rearing to roar, bites, plasma breath, the eye beam, dust as he walks
const actor = new DrakeActor({ rig, forms, effects, arsenal, stage, paint });
if (gltf) useBakedShading(paint.mats, stage.scene);
// Weld each part's still meshes into one mesh per material while the part is closed: about a
// sixth of the draw calls. Left out: the boosters, wing blades and core (they move their own
// pieces), and the reactor and its rings. ?compact=0 turns it off.
if (query.get('compact') !== '0') compactRig(rig, { skip: /^(booster|blades|core)(_|$)/, keep: /^(Orbit ring|Reactor)/ });

const app = {
  state: pick('state', STATES, STATE_ALIAS[query.get('state')] || 'guard'),
  speed: 1,
  section: 'overview', // what the left list shows as open
  openPart: null,
  teardownLevel: 0,
  caption: null,
  wings: query.get('wings') !== 'folded',
  tourStep: null, // the step of the guided disassembly being shown
};
let tourWait = false; // the tour was asked for while he was a jet: it starts once he is back on his feet
if (!winged) delete app.wings; // no feathered wings: nothing to spread, fold or play a wing sound for
let wingVel = 0; // how fast the wings are moving, so they ease in and out and can turn round mid-way
let homing = false; // true while he flies himself back to the pad
let cine = null; // the camera move while he transforms
let wasBursting = false; // was a full transformation playing last frame
let kicked = false; // the kick has snapped out (so its sparks fire once)
let leapWas = 0; // where he was in the Drake's jump last frame (0 before take-off, 1 after landing)
let runK = 0; // 0..1 how hard the Courser is running his laps
let runGoal = 0;
let wasRunning = false;
const runCam = { az: null, el: null, own: null }; // the view the user chose while he runs (null: the page's own)
let camFree = false; // the user took the camera in the vehicle form: no chase view or camera move until the next form change
// the user drove him on foot (Sentinel or Drake): the camera rides behind him, as the jet's chase
// view does when you fly it, until H, a double-click with the camera in place, or a form change
let drive = false;
let wing = 0; // 0 folded away, 1 spread. Starts folded so he opens them as the page loads.
// flying on his own: which route he is on, which point he is heading for, and his speed boosts
const pilot = { route: null, leg: 0, turning: false, sinceBurst: 9, pending: -1, shift: false };
function speedBurst() {
  walker.kick = 1;
  pilot.sinceBurst = 0;
  arsenal.burst(walker.heading);
}

// ---- HUD -------------------------------------------------------------------------------
const hud = new Hud(
  document.getElementById('hud'),
  {
    name: 'Kyv',
    mark: './kyv.svg',
    code: 'KYVERN SENTINEL · SN-01',
    banner: 'K Y V · S N - 0 1',
    credit: 'Kyv · Kyvern Sentinel SN-01 · design and direction by Karl Salvador · built with Claude · <a href="./portrait/">portrait render</a>',
    sections,
    forms: FORMS,
    lines: LINES,
    flames: FLAMES,
    states: STATES,
    spec: SPEC,
    meters: METERS,
    speeds: SPEEDS,
  },
  {
    tourAll: () => (tour.active || tourWait ? tourStop() : tourStart()),
    tour: (what) => (what === 'prev' ? tour.prev() : what === 'toggle' ? tour.toggle() : tour.next()),
    section: (id) => api.open(id === app.section && id !== 'teardown' ? 'overview' : id),
    form: (id) => api.setForm(id),
    line: (id) => api.setLine(id),
    flame: (id) => api.setFlame(id),
    state: (id) => api.setState(id),
    wings: (open) => api.setWings(open),
    zoom: (d) => hud.setZoom(stage.setZoom(stage.zoom * (d > 0 ? 1.15 : 1 / 1.15))),
    speed: (s) => {
      app.speed = s;
      hud.setSpeed(s);
    },
    home: () => stage.home(),
    pad: (axis, v) => (walker.pad[axis] = v),
    insets: (top, bottom, left) => stage.setInsets(top, bottom, left),
  },
);
if (query.get('hud') === '0') document.body.classList.add('bare');
if (!winged) hud.menuButtons.wings.b.style.display = 'none'; // no feathered wings to spread or fold

// ---- the public controls (also used by the HUD) ---------------------------------------------
const api = {
  // 'overview', 'teardown', a section id or a part id
  open(id) {
    tourStop();
    openThing(id);
  },
  openPart(id) {
    tourStop();
    showPart(id);
  },
  close() {
    api.open('overview');
  },
  teardown(level = 1) {
    tourStop();
    showTeardown(level > 1 ? 2 : 1);
  },
  setForm(id) {
    if (!FORMS[id]) return;
    if (tour.active) tourStop(); // he is put back together before he changes
    if (forms.set(id)) {
      camFree = false;
      drive = false;
      runCam.az = runCam.el = runCam.own = null;
      rig.closeAll();
      setOpen('overview', null);
      behaviour.surge = 1;
      if (id !== 'vehicle' && !side) homing = true; // fly back to the pad and land (on the side screen he changes where he stands)
      if (forms.from === 'vehicle') {
        // he may be a long way out. The floor is the same everywhere, so slide the whole view back
        // by whole floor plates: nothing is seen to move, and the pad is close again to land on
        const sx = Math.round(rig.root.position.x / 30) * 30;
        const sz = Math.round(rig.root.position.z / 30) * 30;
        for (const v of [rig.root.position, stage.camera.position, stage.controls.target]) {
          v.x -= sx;
          v.z -= sz;
        }
      }
      pilot.route = null;
      const homeAz = Math.atan2(stage.homeDir.x, stage.homeDir.z);
      const homeEl = Math.asin(stage.homeDir.y);
      if ((FORMS[id].burst != null || FORMS[forms.from].burst != null) && !isBeast(id) && !isBeast(forms.from)) {
        // a full transformation: the camera comes in a little and circles him slowly while it plays
        const off = new THREE.Vector3().subVectors(stage.camera.position, stage.controls.target);
        const az = Math.atan2(off.x, off.z);
        const el = Math.asin(Math.min(1, Math.max(-1, off.y / off.length())));
        const toHome = Math.atan2(Math.sin(homeAz - az), Math.cos(homeAz - az));
        cine = id === 'vehicle' ? { az, turn: 1.15, el, el2: 0.4, zoom: 1.75 } : { az, turn: toHome, el, el2: homeEl, zoom: 1.6 };
      } else if (isBeast(id) && isBeast(forms.from)) {
        // Drake to Courser and back: no jump, he just gathers himself up or settles, quickly,
        // and the camera swings round to his side to watch him run (or back to his front quarter)
        forms.duration = 1.1;
        forms.calm = true; // no bursting apart between his two beast forms
        const off = new THREE.Vector3().subVectors(stage.camera.position, stage.controls.target);
        const az = Math.atan2(off.x, off.z);
        const el = Math.asin(Math.min(1, Math.max(-1, off.y / off.length())));
        const goal = id === 'courser' ? walker.heading + 1.35 : homeAz + 0.75;
        cine = { az, turn: Math.atan2(Math.sin(goal - az), Math.cos(goal - az)), el, el2: 0.12, zoom: 1.1 };
      } else if (isBeast(id) || isBeast(forms.from)) {
        // the leap is filmed, not watched from a tripod: the camera comes in and swings round him
        // as he spins, and ends on the Drake's front quarter (or the robot's front, going back)
        const off = new THREE.Vector3().subVectors(stage.camera.position, stage.controls.target);
        const az = Math.atan2(off.x, off.z);
        const el = Math.asin(Math.min(1, Math.max(-1, off.y / off.length())));
        const goal = isBeast(id) ? homeAz + 0.75 : homeAz;
        cine = { az, turn: Math.atan2(Math.sin(goal - az), Math.cos(goal - az)) - (isBeast(id) ? Math.PI * 0.6 : 0), el, el2: isBeast(id) ? 0.12 : homeEl, zoom: 1.38 };
      }
      else if (id !== 'vehicle') stage.view(homeAz, homeEl); // every other form is seen from the front
    }
    hud.setForm(id);
  },
  setLine(id) {
    if (paint.set(id)) hud.setLine(id, paint.line().roles.glow);
  },
  // the colour his boosters burn: an id from FLAMES ('auto' follows the paint line)
  setFlame(id) {
    const f = flameOf(id);
    app.flame = f.id;
    arsenal.setFlame(f);
    hud.setFlame(f.id);
  },
  setState(id) {
    id = STATE_ALIAS[id] || id;
    if (!STATES[id]) return;
    if (id !== app.state && STATES[id].jet?.burst && forms.current === 'vehicle' && !forms.busy) pilot.pending = 0.6; // the boosters catch, then he surges
    app.state = id;
    hud.setState(id);
  },
  // the guided disassembly: no argument plays it from the start, a part name ('helm', 'booster',
  // 'all') jumps to that step, and 'next', 'prev', 'toggle' and 'stop' drive it
  tour(id) {
    if (id === 'stop') tourStop();
    else if (id === 'next' || id === 'prev' || id === 'toggle') tour[id]();
    else if (id) {
      if (!tour.active) tour.steps = tourSteps();
      tour.play(id);
    }
    else tourStart();
  },
  // true spreads the wings, false folds them away behind his back
  setWings(open) {
    if (!winged) return;
    app.wings = !!open;
    hud.setWings(app.wings);
    if (app.wings) behaviour.surge = Math.max(behaviour.surge, 0.6);
  },
  powerUp() {
    behaviour.surge = 1;
  },
  // true plays the sound effects, false mutes them (the visitor's choice is remembered)
  setSound(on) {
    audio.setMuted(!on);
  },
  walk(fwd = 0, turn = 0) {
    walker.pad.fwd = fwd;
    walker.pad.turn = turn;
  },
  get parts() {
    return [...rig.parts.keys()];
  },
  // advance n frames of dt seconds by hand (used with ?manual=1 to record clips)
  step(dt = 1 / 30, n = 1) {
    for (let i = 0; i < n; i++) tick(dt);
  },
  rig,
  forms,
  stage,
};
window.sentinel = api;
if (side) Object.defineProperty(api, 'side', { get: () => SIDE }); // for checks: side.step picks where he is in his programme

// the maker's signature, for anyone who opens the console
console.log('%c◆ KYV %c Kyvern Sentinel SN-01 · built by Karl Salvador · Arklon Labs', 'color:#7fe3f0;font:700 14px sans-serif', 'color:#d9a441;font:12px sans-serif');

// Kyvern's own UI can drive him from another frame: postMessage({ sentinel: ['setState', 'thinking'] })
window.addEventListener('message', (e) => {
  const call = e.data && e.data.sentinel;
  if (Array.isArray(call) && typeof api[call[0]] === 'function' && call[0] !== 'rig') api[call[0]](...call.slice(1));
});

function setOpen(section, part) {
  app.section = section;
  app.openPart = part;
  hud.setSection(section);
  if (part) {
    const s = rig.sections.get(part.section);
    hud.showPart({ label: part.label, note: part.note, sectionLabel: s ? s.label : '', pieces: part.subs.map((x) => x.name) });
  } else hud.showPart(null);
}

function showTeardown(level) {
  app.teardownLevel = level;
  rig.teardown(level);
  setOpen('teardown', null);
}

function openThing(id) {
  if (id === 'overview' || !id) {
    rig.closeAll();
    app.teardownLevel = 0;
    setOpen('overview', null);
    stage.spin = 0;
  } else if (id === 'teardown') {
    // first click: every part apart. Second click: every piece of every part too.
    showTeardown(app.section === 'teardown' && app.teardownLevel === 1 ? 2 : 1);
  } else if (rig.sections.has(id)) {
    rig.openSection(id);
    app.teardownLevel = 0;
    setOpen(id, null);
  } else if (rig.parts.has(id)) showPart(id);
}

// Open one part to show its pieces. (The core is both a section and a part, so this is separate.)
function showPart(id) {
  const p = rig.get(id);
  if (!p) return;
  rig.openPart(id);
  app.teardownLevel = 0;
  setOpen(p.section, p);
  if (id === 'core') behaviour.surge = 1;
}

// ---- tour: he comes apart one part at a time, and each part gets its card ---------------------
// The tour takes apart whatever he is wearing in the form he is in: as the Drake that means his
// neck, head and tail too, and not the helm, which is folded away.
const worn = (p) => forms.cache[forms.current].scale[p.id] > 0.01 && (winged || !/^(wingdrive|blades)_/.test(p.id));
const kindOf = (p) => p.id.replace(/_[lr]$/, '');
function tourSteps() {
  const beast = isBeast(forms.current);
  const all = [...rig.parts.values()].filter(worn);
  const kinds = (t) => t.ids || [t.part];
  const listed = new Set(TOUR.flatMap(kinds));
  // a part the list does not know still comes off, first, described by its own note
  const extra = [...new Set(all.map(kindOf))].filter((k) => !listed.has(k)).map((part) => ({ part }));
  const steps = [];
  for (const t of [...extra, ...TOUR]) {
    const parts = all.filter((p) => kinds(t).includes(kindOf(p)));
    if (!parts.length) continue;
    const s = rig.sections.get(parts[0].section);
    steps.push({
      id: t.part,
      label: t.label || parts[0].label.replace(/ [LR]$/, ''),
      job: (beast && t.drakeJob) || t.job || '',
      note: parts[0].note,
      pieces: parts[0].subs.map((x) => x.name),
      parts,
      view: beast ? t.drakeView || [0.95, 0.16] : t.view || (s && s.view), // the Drake is long: he is shown from his front quarter unless a step says otherwise
      surge: t.surge,
      seconds: TOUR_SECONDS,
    });
  }
  steps.push({ id: 'all', label: 'Every part apart', all: true, parts: all, pieces: [], seconds: 14, view: [0.5, 0.14],
    job: 'Every part he wears, each split at its own joint. Drag to look round him, or tap any part to read about it again.', note: 'Rebuild puts him back together.' });
  return steps;
}
const tour = new Tour(tourSteps(), {
  show(step, i, n, t) {
    const fresh = app.tourStep !== step;
    app.tourStep = step;
    app.teardownLevel = 0;
    // everything up to this step is off him; everything after it is still on (or goes back on)
    const off = new Set();
    for (const s of t.steps.slice(0, i + 1)) for (const p of s.parts) off.add(p);
    for (const p of rig.parts.values()) {
      p.subTarget = 0;
      p.sepTarget = off.has(p) ? 1 : 0;
    }
    if (app.section !== 'overview' || app.openPart) setOpen('overview', null);
    hud.setChapter(step.id);
    hud.showStep({ index: i, total: n, label: step.label, job: step.job, note: step.note, pieces: step.pieces, count: step.all ? 0 : step.parts.length, playing: t.playing });
    app.caption = ['Disassembly', `Step ${i + 1} of ${n} · ${step.label}`];
    if (!fresh) return;
    // the camera turns to face the part. It never zooms in on it.
    if (step.view) stage.view(step.view[0] + walker.heading, step.view[1]);
    stage.spin = step.all ? 0.32 : 0;
    if (step.all) stage.goal = null;
    if (step.surge) behaviour.surge = 1;
    audio.play('panel_open', { gain: 0.7, jitter: 0.06 });
    audio.play('servo', { gain: 0.4, rate: 0.9 });
    // a spark at each joint as it lets go
    if (!step.all) for (const p of step.parts) effects.lock(p.pivot.getWorldPosition(new THREE.Vector3()));
  },
  end() {
    app.tourStep = null;
    app.caption = null;
    hud.setChapter(null);
    stage.spin = 0;
    rig.closeAll();
    setOpen('overview', null);
    stage.home();
    audio.play('assemble', { gain: 0.8 });
  },
  progress: (k) => hud.setProgress(k),
});
function tourStart() {
  if (forms.current === 'vehicle') api.setForm('sentinel'); // never taken apart in the air: he lands and stands up first
  openThing('overview');
  tourWait = true;
  hud.setChapter('wait');
}
function tourStop() {
  if (tourWait) hud.setChapter(null);
  tourWait = false;
  tour.stop();
}
walker.onStart = () => {
  tourStop();
  homing = false;
  if (rig.isOpen()) openThing('overview');
};

// ---- picking: click a part to open it. The camera is never moved by a click. -------------------
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let down = null;
let hovered = null;
function partAt(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, stage.camera);
  const hit = ray.intersectObjects(rig.pickables, false)[0];
  return hit ? hit.object.userData : null;
}
canvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY, t: performance.now() }));
let lastTap = 0; // touch screens: when the last tap landed, to spot a double tap
let lastTouch = 0;
canvas.addEventListener('pointerup', (e) => {
  const touch = e.pointerType === 'touch';
  if (touch) lastTouch = performance.now();
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > (touch ? 12 : 6) || performance.now() - down.t > 500) return;
  if (touch) {
    if (lastTouch - lastTap < 350) lookHome();
    lastTap = lastTouch - lastTap < 350 ? 0 : lastTouch;
  }
  const hit = partAt(e);
  if (tour.active) {
    // in the tour a tap on a part turns to its step and holds there; a tap on nothing does nothing
    if (hit) tour.play(tour.steps.find((s) => !s.all && s.parts.includes(hit.part))?.id);
    return;
  }
  tourStop();
  if (!hit) openThing('overview');
  else if (app.openPart === hit.part) openThing('overview');
  else showPart(hit.part.id);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.buttons || e.pointerType === 'touch') return (hovered = null);
  const hit = partAt(e);
  hovered = hit ? { hit, x: e.clientX, y: e.clientY } : null;
  canvas.style.cursor = hit ? 'pointer' : 'grab';
});
canvas.addEventListener('pointerleave', () => (hovered = null));
// H hands the jet back to him: he picks his route up again from where he is
window.addEventListener('keydown', (e) => {
  if (e.code !== 'KeyH' || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  walker.pilot = false;
  pilot.route = null;
  if (drive) {
    drive = false;
    if (!camFree) stage.home(); // on foot H gives the view back: the front of him
  }
  camFree = false;
});
// in the vehicle form a double-click (or double tap) hands the camera back to the chase view
function lookHome() {
  if ((forms.current === 'vehicle' || drive) && camFree) camFree = false; // back to the chase view
  else if (drive) {
    drive = false; // already behind him: hand the view back to the front
    stage.home();
  }
  else if (forms.current === 'courser') {
    runCam.az = runCam.el = runCam.own = null; // back to the running camera, at its own distance
    stage._zooming = true;
  }
  else stage.home();
}
// a double tap is handled above; some phones also send a dblclick for it, which must not count twice
canvas.addEventListener('dblclick', () => performance.now() - lastTouch > 700 && lookHome());
// dragging or zooming while he transforms or flies frees the camera, so you can look round him
const takeCamera = () => {
  if (forms.current === 'vehicle' || forms.busy || drive) camFree = true;
  else if (forms.current === 'courser') runCam.own = true;
};
stage.controls.addEventListener('start', takeCamera);
// While he runs, the camera follows at an angle measured from the way he is heading. Letting go of
// a drag makes the angle you left it at the new one, so the view you chose travels with him.
stage.controls.addEventListener('end', () => {
  if (forms.current !== 'courser' || forms.busy) return;
  const off = tmp.copy(stage.camera.position).sub(stage.controls.target);
  // the camera eases after him, so on a curve it trails the angle it is given by a fixed amount
  // (his turn rate over the easing rate, 3): add that back, or every touch would slip the view round
  runCam.az = Math.atan2(off.x, off.z) - walker.heading + (walker.turn * 1.7) / 3;
  runCam.el = Math.asin(Math.max(-1, Math.min(1, off.y / (off.length() || 1))));
});
canvas.addEventListener('wheel', takeCamera, { passive: true });

// ---- labels -----------------------------------------------------------------------------
const tmp = new THREE.Vector3();

const corePos = new THREE.Vector3();
// the core throws its own light on his chest, arms and wings
const coreLight = new THREE.PointLight('#ffffff', 0, 3.2, 2);
stage.scene.add(coreLight);
const box = new THREE.Box3();
const scr = { x: 0, y: 0, visible: false };
// Each label is tied to its part: a dot sits on the part's own metal and a leader line runs
// out to the name. Names are pushed apart so two never sit on top of each other.
const meshCache = new Map();
const pins = new Map(); // label key -> { mesh, seen }: the piece its wire ends on
function anchor(key, objects, out) {
  let list = meshCache.get(key);
  if (!list) {
    list = [];
    for (const o of objects) o.traverse((m) => m.isMesh && list.push(m));
    for (const m of list) if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
    meshCache.set(key, list);
  }
  // The wire ends on one piece of the part, chosen once and kept while the name is showing. (It
  // used to be re-chosen every frame as the piece nearest the part's middle; when two pieces were
  // about as near, the wire's end jumped between them.)
  let pin = pins.get(key);
  if (!pin || pin.seen < labelClock - 1) {
    box.makeEmpty();
    for (const o of objects) box.expandByObject(o);
    box.getCenter(out);
    // the centre of a part can be empty air (a ring, a fan of blades): take its nearest piece of metal
    let best = Infinity;
    let mesh = null;
    for (const m of list) {
      const d = tmp2.copy(m.geometry.boundingSphere.center).applyMatrix4(m.matrixWorld).distanceToSquared(out);
      if (d < best) {
        best = d;
        mesh = m;
      }
    }
    pins.set(key, (pin = { mesh }));
  }
  pin.seen = labelClock;
  return pin.mesh ? out.copy(pin.mesh.geometry.boundingSphere.center).applyMatrix4(pin.mesh.matrixWorld) : out;
}
const tmp2 = new THREE.Vector3();
const tmp3 = new THREE.Vector3();
// Labels keep their side and glide to their slot, so they never jump or swap while parts move.
const slots = new Map(); // label key -> { dir, ly }
const colAt = { '-1': null, 1: null }; // where each side's column of names stands
let labelClock = 0;
function labels(dt) {
  const out = [];
  const push = (key, text, v, sub, alpha) => {
    stage.project(v, scr);
    if (scr.visible && alpha > 0.05) out.push({ key, text, ax: scr.x, ay: scr.y, sub, alpha });
  };
  for (const p of rig.parts.values()) {
    if (!winged && /^(wingdrive|blades)_/.test(p.id)) continue; // the feathered wings are not fitted
    if (app.tourStep && !app.tourStep.all && !app.tourStep.parts.includes(p)) continue; // the tour names one part at a time
    if (!p.pivot.visible) continue; // folded away in this form (the jet's nose and engine pods while he stands)
    // the pieces of a part are only named when that one part is open, never in a full teardown
    if (p === app.openPart && p.sub > 0.05) {
      for (const s of p.subs) push(`${p.id}/${s.name}`, s.name, anchor(`${p.id}/${s.name}`, [s.object], tmp), true, Math.min(1, p.sub * 1.4));
    } else if (p.sep > 0.25 && p.sepTarget > 0 && !(app.openPart && p.subTarget > 0)) push(p.id, p.label, anchor(p.id, p.subs.map((s) => s.object), tmp), false, Math.min(1, (p.sep - 0.25) * 2));
  }
  labelClock++;
  if (out.length) {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const wide = W > 900;
    const mid = out.reduce((s, it) => s + it.ax, 0) / out.length;
    for (const it of out) {
      let slot = slots.get(it.key);
      if (!slot || slot.seen < labelClock - 1) slots.set(it.key, (slot = { dir: it.ax < mid ? -1 : 1, ly: null }));
      slot.seen = labelClock;
      it.slot = slot;
      it.dir = slot.dir;
    }
    const top = wide ? 150 : 90;
    const bottom = H - (parseFloat(getComputedStyle(hud.root).getPropertyValue('--dock-h')) || 60) - 70;
    for (const dir of [-1, 1]) {
      // Names keep the order they have. Two parts at about the same height used to trade places
      // from one frame to the next, and their wires crossed and uncrossed; now a pair only swaps
      // once one is clearly below the other.
      const side = out.filter((it) => it.dir === dir).sort((a, b) => (a.slot.ly ?? a.ay) - (b.slot.ly ?? b.ay));
      if (!side.length) {
        colAt[dir] = null;
        continue;
      }
      for (let pass = 0; pass < 3; pass++) for (let i = 0; i + 1 < side.length; i++) if (side[i].ay > side[i + 1].ay + 26) [side[i], side[i + 1]] = [side[i + 1], side[i]];
      // one straight column of names per side, just outside the outermost part on that side
      const edge = dir < 0 ? Math.min(...side.map((it) => it.ax)) : Math.max(...side.map((it) => it.ax));
      const margin = wide ? 330 : Math.min(124, W * 0.3); // room for the longest name on a phone
      // the column stays put unless the parts have moved well away from it
      const colWant = Math.max(margin, Math.min(W - margin, edge + dir * 56));
      if (colAt[dir] == null || Math.abs(colWant - colAt[dir]) > 14) colAt[dir] = colWant;
      const col = colAt[dir];
      const gap = Math.min(22, Math.max(15, (bottom - top) / side.length));
      let last = -Infinity;
      for (const it of side) {
        it.ty = Math.max(it.ay, last + gap);
        last = it.ty;
      }
      const over = side.reduce((s, it) => s + (it.ty - it.ay), 0) / side.length;
      const shift = Math.min(0, bottom - (last - over / 2)) - over / 2;
      const lift = Math.max(0, top - (side[0].ty + shift));
      for (const it of side) {
        const want = it.ty + shift + lift;
        // a name glides to its place, and ignores a wobble of a pixel or two
        if (it.slot.ly == null) it.slot.ly = want;
        else if (Math.abs(want - it.slot.ly) > 1.5) it.slot.ly += (want - it.slot.ly) * (1 - Math.exp(-7 * dt));
        it.slot.lx = it.slot.lx == null ? col : it.slot.lx + (col - it.slot.lx) * (1 - Math.exp(-7 * dt));
        it.ly = it.slot.ly;
        it.lx = it.slot.lx;
      }
    }
  }
  hud.drawLabels(out);
}

// ---- telemetry ----------------------------------------------------------------------------
let battery = 87;
let load = [0.2, 0.2, 0.2, 0.2, 0.2, 0.2];
let cardClock = 0;
let heat = 0.3;
function telemetry(dt) {
  cardClock += dt;
  battery = Math.max(5, battery - dt * (0.004 + forms.params.thrust * 0.01 + walker.gait * 0.01));
  if (cardClock < 0.12) return;
  cardClock = 0;
  const busy = Math.min(1, walker.gait * 0.7 + (forms.busy ? 0.8 : 0) + forms.params.thrust * 0.08 + (rig.isOpen() ? 0.25 : 0) + behaviour.cur.beat * 0.5 + behaviour.cur.flare * 0.2 + Math.abs(wingVel) * 0.8);
  load = load.map((v, i) => v + (0.12 + busy * (0.55 + 0.4 * Math.sin(performance.now() / 300 + i * 1.7)) - v) * 0.35);
  const core = Math.min(2.4, behaviour.core) / 2.4;
  heat += (core - heat) * 0.04; // the core takes a while to heat up and cool down
  const thrust = Math.max(0, effects.thrust - 0.2) / 6;
  const spanDeg = Math.max(0, wingNow.top - wingNow.bottom) * wing;
  const speed = Math.abs(walker.speed) * (forms.height > 0.5 ? 172 : 3.6);
  hud.setMeters({
    core: { value: (core * 4.2 * 1.6).toFixed(1), level: core },
    temp: { value: Math.round(1900 + heat * 2600), level: heat, hot: heat > 0.72 },
    servo: { value: Math.round(busy * 100), bars: load },
    hyd: { value: Math.round(182 + busy * 46 + Math.sin(performance.now() / 900) * 3), level: 0.55 + busy * 0.4 },
    thrust: { value: Math.round(Math.min(1, thrust) * 76), level: thrust },
    span: winged ? { value: (1.3 + 6.1 * Math.min(1, spanDeg / 86) * wing).toFixed(1), level: (spanDeg / 110) * wing } : { value: Math.round(arsenal.power * 100), level: arsenal.power, hot: arsenal.power > 0.85 },
    alt: { value: (Math.max(0, forms.height + walker.alt) * 34 + rig.lift).toFixed(1), level: Math.max(0, forms.height + walker.alt) / 11 }, // the Drake crouches below standing height: still on the ground
    speed: { value: Math.round(speed), level: speed / 900 },
    cell: { value: Math.round(battery), level: battery / 100 },
  });
}

// ---- frame -----------------------------------------------------------------------------
const clock = new THREE.Clock();
const focus = new THREE.Vector3();
const shade = { a: new THREE.Vector3(), b: new THREE.Vector3(), ids: ['boot_l', 'boot_r', 'hand_l', 'hand_r'], feet: [0, 1, 2, 3].map(() => new THREE.Vector3()) };
const wingNow = { top: 0, bottom: 0 };
const bankQ = new THREE.Quaternion();
const lockBox = new THREE.Box3();
const lockAt = new THREE.Vector3();
const bankE = new THREE.Euler();
const glowBase = { glow: ROLES.glow.glow, core: ROLES.core.glow };
let time = 0;
const manual = query.get('manual') === '1'; // frames are advanced by sentinel.step(), for captures
// The Drake's change is a jump, not a bend: where he is in it this frame, or null when he is not
// changing to or from the Drake. `y` is his extra height, `crouch` the wind-up before he springs,
// `kick` how far the flying kick is thrown (0..1) and `u` how far through the air he is (0..1).
const RAD = Math.PI / 180;

// ---- the side screen's show (?side=1) --------------------------------------------------------
// Nobody is at the controls there, so he runs a programme on a loop: he walks the strip, changes
// to the Drake and prowls, gallops its length as the Courser, comes back to the robot, takes
// himself apart and rebuilds. Each line is one step: walk to a random spot, run to one end
// (-1 left, 1 right), change form, change state, turn to face the room, open a view, or wait (seconds).
const SIDE = {
  eye: 2.75, back: 12.1, reach: 9, depth: 1.5,
  plan: [
    ['walk'], ['state', 'scan'], ['pause', 5], ['state', 'guard'], ['walk'], ['pause', 2],
    ['form', 'drake'], ['pause', 1.5], ['walk'], ['state', 'combat'], ['pause', 5], ['state', 'guard'], ['walk'],
    ['form', 'courser'], ['run', 1], ['run', -1], ['run', 1], ['run', -0.2],
    ['form', 'drake'], ['pause', 2], ['walk'],
    ['form', 'sentinel'], ['pause', 2], ['face'], ['open', 'teardown'], ['pause', 8], ['open', 'overview'], ['pause', 3],
    ['walk'], ['state', 'overdrive'], ['pause', 5], ['state', 'guard'], ['pause', 2],
  ],
  step: 0, t: 0, target: null, swept: 1,
};
function sideDirector(dt) {
  const [kind, arg] = SIDE.plan[SIDE.step % SIDE.plan.length];
  const next = () => { SIDE.step++; SIDE.t = 0; SIDE.target = null; };
  walker.auto.fwd = 0;
  walker.auto.turn = 0;
  walker.auto.boost = 0;
  if (forms.busy) return void (SIDE.t = 0); // mid change: he is not steered
  SIDE.t += dt;
  if (kind === 'state') { api.setState(arg); next(); }
  else if (kind === 'open') { api.open(arg); next(); }
  else if (kind === 'pause') { if (SIDE.t > arg) next(); }
  else if (kind === 'face') {
    const front = Math.atan2(Math.sin(-walker.heading), Math.cos(-walker.heading));
    if (Math.abs(front) < 0.06) next();
    else walker.auto.turn = Math.max(-1, Math.min(1, front * 2.2 + Math.sign(front) * 0.15));
  }
  else if (kind === 'form') {
    if (forms.current !== arg) {
      // he turns to face the room before the jump and the kick, so the change is seen from the front
      const front = Math.atan2(Math.sin(-walker.heading), Math.cos(-walker.heading));
      if (isBeast(forms.current) === isBeast(arg) || Math.abs(front) < 0.06) api.setForm(arg);
      else walker.auto.turn = Math.max(-1, Math.min(1, front * 2.2 + Math.sign(front) * 0.15));
    } else if (SIDE.t > 0.5) next();
  } else {
    const p = rig.root.position;
    if (!SIDE.target) {
      let x = kind === 'run' ? arg * SIDE.reach : (Math.random() * 2 - 1) * SIDE.reach;
      if (kind === 'walk' && Math.abs(x - p.x) < 5) x = p.x + (p.x > 0 ? -1 : 1) * (5 + Math.random() * 4);
      SIDE.target = { x: Math.max(-SIDE.reach, Math.min(SIDE.reach, x)), z: kind === 'run' ? 0 : (Math.random() * 2 - 1) * SIDE.depth };
    }
    const dx = SIDE.target.x - p.x, dz = SIDE.target.z - p.z, dist = Math.hypot(dx, dz);
    let d = Math.atan2(dx, dz) - walker.heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    if (dist < (kind === 'run' ? 3 : 0.5) || SIDE.t > 45) return next();
    // he turns toward the spot first, then goes; he slows as he arrives
    walker.auto.turn = Math.max(-1, Math.min(1, d * 2.2));
    walker.auto.fwd = Math.abs(d) > 0.6 ? 0.1 : kind === 'run' ? 1 : Math.min(isBeast(forms.current) ? 0.55 : 0.85, 0.2 + dist * 0.3);
    walker.auto.boost = kind === 'run' ? 1 : 0;
  }
}
const ramp = (x, a, b) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
function leapNow() {
  const L = FORMS.drake && FORMS.drake.leap;
  if (!L || !forms.busy) return null;
  const out = isBeast(forms.current) && forms.from !== 'vehicle' && !isBeast(forms.from);
  const back = isBeast(forms.from) && forms.current !== 'vehicle' && !isBeast(forms.current);
  if (!out && !back) return null;
  const t = forms.t;
  const [a, b] = out ? L.air : L.airBack;
  const u = (t - a) / (b - a);
  const air = u > 0 && u < 1 ? 4 * u * (1 - u) : 0;
  const bump = (w) => ramp(t, w[0], w[1]) * (1 - ramp(t, w[2], w[3]));
  const crouch = out ? ramp(t, 0, a * 0.75) * (1 - ramp(t, a * 0.75, a + 0.02)) : ramp(t, a - 0.1, a - 0.02) * (1 - ramp(t, a - 0.02, a + 0.02));
  const land = ramp(t, b - 0.004, b + 0.02) * (1 - ramp(t, b + 0.02, b + 0.11));
  const chamber = out ? bump(L.chamber) : 0;
  const kick = out ? bump(L.kick) : 0;
  // he turns once round as the kick goes out; the ease starts slow, whips through the kick and settles
  const spin = out ? ramp(t, L.spin[0], L.spin[1]) * Math.PI * 2 : 0;
  return { y: air * (out ? L.rise : L.riseBack) - (out ? 0.34 : 0.1) * crouch - 0.14 * land, crouch: out ? crouch : 0, chamber, kick, spin, u };
}

const audio = buildAudio({ app, forms, walker, behaviour, paint, effects, hud, query, manual });
api.sound = audio;
actor.audio = audio;
// The time step is averaged over the last few frames. A browser's frame times jitter by a few
// milliseconds even at a steady rate, and stepping the motion by the raw number shows as a faint
// stutter in anything moving fast. A real pause (a hitch, a hidden tab) is taken as it is.
let frameDt = 1 / 60;
function frame() {
  const raw = Math.min(0.05, clock.getDelta());
  frameDt = Math.abs(raw - frameDt) > 0.012 ? raw : frameDt + (raw - frameDt) * 0.2;
  tick(frameDt);
  if (!manual) requestAnimationFrame(frame);
}
function tick(real) {
  const dt = real * app.speed;
  time += dt;
  const flying = forms.height > 0.5;
  const st = STATES[app.state];

  // The fighter jet flies a patrol circuit on its own; leaving it, he flies back to the pad and lands
  const cruise = forms.current === 'vehicle' && forms.params.fly > 0.85 ? 1 : 0;
  // until you take the controls; then he goes where you fly him
  // the state sets how he flies it: which route, how fast, and what the boosters do
  const jet = { speed: 0.8, route: 'eight', weave: 0, jink: 0, boost: 0, thrust: 1, burst: 0, roll: 0, ...st.jet };
  const jink = jet.jink ? Math.sign(Math.sin(time * 1.3)) * Math.max(0, Math.abs(Math.sin(time * 1.3)) - 0.55) * 2.6 : 0;
  pilot.sinceBurst += dt;
  let steer = 0;
  let aligned = false;
  if (cruise && !walker.pilot) {
    const route = ROUTES[jet.route] || ROUTES.eight;
    const at = rig.root.position;
    if (pilot.route !== jet.route) {
      // a new route: head for the nearest point that is not right under him
      pilot.route = jet.route;
      let best = Infinity;
      route.forEach(([x, z], i) => {
        const d = Math.hypot(x - at.x, z - at.z);
        if (d > 12 && d < best) {
          best = d;
          pilot.leg = i;
        }
      });
    }
    const pace = Math.max(4, Math.abs(walker.speed));
    const radius = pace / 1.3; // the tightest circle he can turn at this speed
    for (let tries = 0; tries < route.length; tries++) {
      const [x, z] = route[pilot.leg % route.length];
      const d = Math.hypot(x - at.x, z - at.z);
      const off = Math.atan2(Math.sin(Math.atan2(x - at.x, z - at.z) - walker.heading), Math.cos(Math.atan2(x - at.x, z - at.z) - walker.heading));
      // reached, or so close beside him that he would only circle it: on to the next point
      if (d < Math.max(5, pace * 0.6) || (d < radius * 2 && Math.abs(off) > 1.3)) pilot.leg++;
      else break;
    }
    const [tx, tz, talt] = route[pilot.leg % route.length];
    const diff = Math.atan2(Math.sin(Math.atan2(tx - at.x, tz - at.z) - walker.heading), Math.cos(Math.atan2(tx - at.x, tz - at.z) - walker.heading));
    steer = Math.max(-1, Math.min(1, diff * 2.2));
    walker.auto.alt = talt;
    aligned = Math.abs(diff) < 0.16 && Math.hypot(tx - at.x, tz - at.z) > 26;
    // a speed boost as he rolls out of each turn onto a straight leg
    if (Math.abs(diff) > 0.6) pilot.turning = true;
    if (jet.burst && pilot.turning && aligned && pilot.sinceBurst > 2.2 && walker.boost > 0.8) {
      pilot.turning = false;
      speedBurst();
    }
  } else walker.auto.alt = null;
  // flown by hand: Shift gives the same speed boost each time it is pressed
  const shift = walker.pad.boost > 0 || walker.held.has('ShiftLeft') || walker.held.has('ShiftRight');
  if (shift && !pilot.shift && cruise && pilot.sinceBurst > 1) pilot.pending = Math.max(pilot.pending, walker.boost > 0.8 ? 0.01 : 0.55);
  pilot.shift = shift;
  if (pilot.pending > 0) {
    pilot.pending -= dt;
    if (pilot.pending <= 0 && cruise) speedBurst();
  }
  walker.auto.fwd = walker.pilot ? 0 : cruise * jet.speed;
  walker.auto.turn = walker.pilot ? 0 : cruise * Math.max(-1, Math.min(1, steer + jet.weave * Math.sin(time * 0.55) + jet.jink * jink));
  walker.auto.boost = cruise ? jet.boost * (jet.jink ? 0.4 + 0.6 * (Math.sin(time * 0.9) > 0.3) : 1) : 0;
  // as the Drake on Guard he prowls a slow circle round the pad, unless you are looking at his parts
  const asBeast = isBeast(forms.current);
  const prowl = asBeast && !forms.busy && !rig.isOpen() && app.section === 'overview' && !app.tourStep && !homing ? behaviour.cur.prowl : 0;
  if (prowl > 0.02 && !walker.pilot) {
    walker.auto.fwd = 0.36 * prowl;
    walker.auto.turn = 0.13 * prowl;
  }
  // the Courser runs laps round the pad at the gallop, on his own unless you take the controls;
  // in Standby he slows down and stops to sleep
  const running = forms.current === 'courser' && !forms.busy && !rig.isOpen() && app.section === 'overview' && !app.tourStep && !homing && !walker.steering && !walker.pilot;
  runGoal = running && app.state !== 'standby' ? 1 : 0;
  runK += (runGoal - runK) * (1 - Math.exp(-(runGoal ? 1.5 : 1.4) * dt));
  if (runK > 0.01) {
    walker.auto.fwd = Math.max(walker.auto.fwd, runK);
    walker.auto.boost = runK;
    // a wide lap, about 21 m across at full speed: inside the walker's range, and wide enough
    // that he is running, not circling
    walker.auto.turn = 0.5 * runK;
  }
  if (side) {
    sideDirector(dt);
    if ((SIDE.swept += dt) > 0.5) { SIDE.swept = 0; stage.glowsOnClear(); }
    // tell the page that frames him that he is up and drawing, so it can retire its stand-in
    if (!SIDE.told && time > 1 && window.parent !== window) { SIDE.told = true; window.parent.postMessage({ kyv: 'side-ready' }, '*'); }
  }
  walker.quad = asBeast && !forms.busy;
  walker.gallop = forms.current === 'courser' && !forms.busy ? 1 : 0;
  // the camera runs alongside him, a little ahead of his shoulder, low, so the legs are seen working
  if (runK > 0.3 && !camFree && !stage.dragging && !forms.busy) {
    // on an upright phone his length does not fit side on: the camera comes round in front of his
    // shoulder and stands back, so all of him stays in the picture
    const tall = stage.camera.aspect < 0.8;
    // drag or zoom while he runs and the camera keeps the view you chose, still following him
    stage.goal = { az: walker.heading + (runCam.az ?? (tall ? 0.7 : 1.35)), el: runCam.el ?? (tall ? 0.16 : 0.1) };
    if (!runCam.own) stage.setZoom(tall ? 1 : 1.15);
  } else if (runGoal === 0 && wasRunning && !camFree) stage.setZoom(1);
  wasRunning = runK > 0.3;
  // combat and full throttle: a barrel roll every few seconds
  const rollAt = time % 6.5;
  const barrel = cruise && (jet.jink || jet.roll) && !walker.pilot && rollAt < 1.2 ? (1 - Math.cos((Math.PI * rollAt) / 1.2)) * Math.PI : 0;
  if (homing && !cruise) {
    const k = 1 - Math.exp(-1.6 * dt);
    rig.root.position.x -= rig.root.position.x * k;
    rig.root.position.z -= rig.root.position.z * k;
    const turns = Math.round(walker.heading / (Math.PI * 2)) * Math.PI * 2;
    walker.heading += (turns - walker.heading) * k;
    if (Math.hypot(rig.root.position.x, rig.root.position.z) < 0.01 && Math.abs(turns - walker.heading) < 0.01 && !forms.busy) homing = false;
  }
  // on foot, the same chase view as the jet flown by hand: once you walk him with W/A/S/D (as the
  // Sentinel or the Drake) the camera swings in behind him and stays there as he turns
  if (walker.steering && !flying && !forms.busy && (forms.current === 'sentinel' || forms.current === 'drake')) drive = true;
  const chaseOnFoot = drive && !flying && !forms.busy && !rig.isOpen() && !app.tourStep && app.section === 'overview';
  if (chaseOnFoot && !camFree && !stage.dragging) stage.goal = { az: walker.heading + Math.PI, el: asBeast ? 0.24 : 0.18 };
  // chase view while he cruises: behind and above, so the ground and air rush past him
  if (cruise && !camFree && !stage.dragging) {
    // flown by hand the camera sits straight behind him, so you can see where you are going
    if (walker.pilot) stage.goal = { az: walker.heading + Math.PI, el: 0.2 - 0.12 * walker.climbRate };
    else if (!walker.steering) stage.goal = { az: walker.heading + Math.PI - 0.62, el: 0.36 };
  }
  // turbo: the view widens a little as he surges forward
  const fov = 30 + 10 * walker.boost + 9 * walker.kick;
  if (Math.abs(stage.camera.fov - fov) > 0.01) {
    stage.camera.fov = fov;
    stage.camera.updateProjectionMatrix();
  }
  effects.turbo = Math.max(walker.boost, flying ? 0 : behaviour.cur.fire);
  walker.update(dt, flying);
  // as the Drake he keeps his own stance: the states' robot poses are left out, and his neck,
  // head and tail move instead
  // every state has its own Drake version (STATES[id].drake): its pose and moves replace the robot's
  const beast = forms.params.beast || 0;
  const stNow = asBeast && st.drake ? { ...st, ...st.drake, pose: forms.busy ? {} : st.drake.pose || {}, drop: forms.busy ? 0 : st.drake.drop || 0 } : st;
  behaviour.still = rig.isOpen() ? 1 : 0; // taken apart, he holds still
  behaviour.update(dt, stNow, flying ? 0.3 : beast > 0.02 && (forms.busy || !asBeast) ? 0.6 : 1, asBeast && beast > 0.5);
  const act = actor.update(dt, { k: beast, st: stNow, cur: behaviour.cur, walker, active: asBeast && !forms.busy && beast > 0.98, time });
  animateDrake(drake, forms, {
    k: beast, time, look: behaviour.look, sweep: behaviour.sweep, burn: Math.max(walker.boost, behaviour.cur.fire, behaviour.cur.beat), gait: walker.gait, sway: behaviour.cur.sway * (1 - 0.92 * (behaviour.hold || 0)),
    roar: Math.max(act.roar, act.bite * 0.9, behaviour.cur.snarl * 0.5, behaviour.cur.breath * 0.75), lash: behaviour.cur.lash, low: behaviour.cur.low * (1 - act.roar),
    run: (walker.gal || 0) * walker.gait, stride: walker.phase, gun: actor.gunOut,
  });
  const leap = leapNow();
  if (leap) {
    // the wind-up: both knees bend before he springs
    for (const side of ['l', 'r']) {
      forms.nudge(`thigh_${side}`, -0.62 * leap.crouch, 0, 0);
      forms.nudge(`knee_${side}`, 1.25 * leap.crouch, 0, 0);
      forms.nudge(`boot_${side}`, -0.63 * leap.crouch, 0, 0);
      forms.nudge(`shoulder_${side}`, 0.5 * leap.crouch, 0, 0);
    }
    const L = FORMS.drake.leap;
    for (const [k, pose] of [[leap.chamber, L.tuck], [leap.kick, L.pose]]) if (k > 0.001) for (const [id, v] of Object.entries(pose)) forms.nudge(id, v[0] * RAD * k, v[1] * RAD * k, v[2] * RAD * k);
    // sparks off his heel as the kick snaps out
    if (leap.kick > 0.6 && !kicked) effects.lock(rig.get('boot_r').pivot.getWorldPosition(lockAt));
    kicked = leap.kick > 0.6;
    // a shockwave and a thump as he leaves the ground and as he lands
    if (leapWas <= 0 && leap.u > 0) effects.boom(lockAt.set(rig.root.position.x, 0.1, rig.root.position.z), 0.7);
    if (leapWas < 1 && leap.u >= 1) {
      effects.boom(lockAt.set(rig.root.position.x, 0.1, rig.root.position.z), 1.2);
      audio.play('footstep', { gain: 1, rate: 0.7 });
      behaviour.surge = 1;
    }
    leapWas = leap.u;
  } else leapWas = 0;
  forms.update(dt * (leap ? 1 - 0.3 * leap.kick : 1)); // time slows as the kick lands, while the camera keeps moving
  if (tourWait && !forms.busy && !homing) {
    tourWait = false;
    tour.steps = tourSteps(); // for the form he is in now
    tour.playAll();
  }
  tour.update(dt);
  // each part that locks into place during a bursting change gives a seam flash and a spray of sparks
  for (const part of forms.locks) {
    behaviour.surge = Math.max(behaviour.surge, 0.6);
    effects.lock(lockBox.setFromObject(part.body).getCenter(lockAt));
  }
  forms.locks.length = 0;
  // a shockwave when a full transformation starts and when the last part locks in
  const bursting = forms.busy && !forms.calm && (FORMS[forms.current].burst != null || FORMS[forms.from].burst != null);
  // (the beast forms' jump has its own shockwaves, on take-off and landing)
  const leapt = isBeast(forms.current) || isBeast(forms.from);
  if (bursting && !wasBursting && !leapt) effects.boom(model.reactor.getWorldPosition(lockAt), 1);
  if (!forms.busy && wasBursting && !leapt) effects.boom(model.reactor.getWorldPosition(lockAt), 1.3);
  wasBursting = bursting;
  // a slow camera move round him while he transforms, a little closer in, so every step is seen
  if (forms.busy && cine && !camFree && !stage.dragging) {
    const k = forms.t * forms.t * (3 - 2 * forms.t);
    stage.goal = { az: cine.az + cine.turn * k, el: cine.el + (cine.el2 - cine.el) * k };
    stage.setZoom(cine.zoom);
  } else if (cine && (!forms.busy || camFree)) {
    if (!camFree) stage.setZoom(1);
    cine = null;
  }
  if (leap && (leap.kick > 0.001 || leap.spin % (Math.PI * 2) > 0.001)) rig.tilt.quaternion.premultiply(bankQ.setFromEuler(bankE.set(FORMS.drake.leap.lean * RAD * leap.kick, leap.spin, 0, 'YXZ'))); // leaning back into the kick as he turns
  if (act.tilt) rig.tilt.quaternion.premultiply(bankQ.setFromEuler(bankE.set(act.tilt, 0, 0))); // the Drake rears up about his hips
  if (walker.bank.pitch || walker.bank.roll || barrel) rig.tilt.quaternion.premultiply(bankQ.setFromEuler(bankE.set(walker.bank.pitch, 0, walker.bank.roll + barrel)));
  rig.update(dt);

  // the model's own moving pieces
  const p = forms.params;
  // wings: the jet always needs them out; otherwise they follow the Wings switch and the state
  const wingGoal = forms.current === 'vehicle' || (app.wings && st.wings !== false) ? 1 : 0;
  // a critically damped spring: no top-speed clamp and no snap, so the fold starts and lands softly
  const wingRate = 2.6;
  const wingAcc = wingRate * wingRate * (wingGoal - wing) - 2 * wingRate * wingVel;
  wingVel += wingAcc * dt;
  wing = Math.max(0, Math.min(1, wing + wingVel * dt));
  // states add to the fan: combat flares it wider, overdrive beats it
  const calmW = flying ? 0 : 1 - beast;
  const beat = Math.sin(time * 4.6) * behaviour.cur.beat * calmW;
  wingNow.top = p.fanTop + (behaviour.cur.flare * 16 + beat * 10) * calmW;
  wingNow.bottom = p.fanBottom + (behaviour.cur.flare * -6 + beat * 16) * calmW;
  model.wings(wing, wingNow.top, wingNow.bottom, time * 2.2 * p.wingBeat, forms);
  if (behaviour.cur.beat > 0.02) for (const side of ['l', 'r']) forms.nudge(`wingdrive_${side}`, 0, beat * 0.1, beat * 0.2 * wing);
  model.orbit.forEach((r, i) => {
    r.rotation.x += dt * (0.9 + i * 0.5) * behaviour.spin;
    r.rotation.y += dt * (0.6 - i * 0.35) * behaviour.spin;
  });
  model.reactor.scale.setScalar(1 + 0.06 * Math.sin(time * 3) + behaviour.surge * 0.25);
  paint.mats.core.emissiveIntensity = glowBase.core * behaviour.core;
  // the reactor answers to the state, the turbo boosters, the engines and a change of form
  reactor.update(dt, time, { drive: behaviour.core, boost: Math.max(walker.boost, walker.kick || 0, behaviour.cur.fire || 0), thrust: Math.min(1, Math.max(0, paint.mats.thrust.emissiveIntensity - 0.6) / 6), busy: forms.busy });
  paint.mats.glow.emissiveIntensity = glowBase.glow * behaviour.seam;
  effects.thrust = (p.thrust * (0.85 + 0.15 * Math.sin(time * 31)) + Math.abs(walker.fwd) * (flying ? 3 : 0)) * (flying ? jet.thrust : 1) + behaviour.cur.beat * 1.2 + walker.boost * 4 + behaviour.cur.fire * 3;
  // the engine pads glow in the line's own colour; held well under white-out so their shape still reads
  paint.mats.thrust.emissiveIntensity = Math.min(1.1, effects.thrust * 0.3);
  // vapour trails: faint at cruise, thick at speed, in a speed boost and in hard turns
  effects.trail = flying ? p.fly * Math.min(1, 0.3 + Math.abs(walker.speed) / 26 + walker.boost * 0.5 + walker.kick * 0.6 + Math.abs(walker.turn) * 0.35 + (barrel ? 0.4 : 0)) : 0;
  effects.update(dt, time);
  arsenal.update(dt, time, { flying, fly: p.fly, boost: walker.boost, fire: behaviour.cur.fire, overdrive: behaviour.cur.beat, heading: walker.heading, speed: walker.speed, open: rig.isOpen(), mouth: act.mouth, aim: act.aim });

  const hover = flying ? Math.sin(time * 1.6) * 0.06 : 0;
  rig.tilt.position.y = (model.hip || 1.98) + forms.height + (leap ? leap.y : 0) + walker.alt + rig.lift + (walker.bob || 0) + hover - behaviour.cur.drop * (flying ? 0 : 1) + behaviour.cur.beat * calmW * (0.1 + 0.05 * Math.sin(time * 4.6 + 1.2));
  focus.set(rig.root.position.x, 1.95 + (forms.height + walker.alt) * 0.85 + (leap ? leap.y * 0.92 : 0) + rig.lift * 0.7, rig.root.position.z);
  model.reactor.getWorldPosition(corePos);
  coreLight.position.copy(corePos).addScaledVector(tmp.set(0, 0, 1).applyQuaternion(rig.root.quaternion), 0.45);
  coreLight.color.copy(paint.mats.core.emissive);
  coreLight.intensity = 0.3 + 3 * reactor.power;
  paint.shared.uGrid.value = p.grid;
  stage.bloom.strength = 0.16 + 0.3 * p.grid;
  paint.update(real, corePos);
  // a full teardown is taller and wider than the robot, so the camera gives it room.
  // Opening a single part or section never moves the camera.
  stage.reach = 1 + 0.55 * Math.min(1, rig.lift / 1.1) * (app.section === 'teardown' || app.tourStep ? 1 : 0);
  // on foot the camera keeps closer the faster he goes (at a gallop a loose follow leaves him half
  // out of the picture); in the air it trails him, which is what makes the jet look fast
  stage.follow = flying ? 6 : 6 + 2.2 * Math.abs(walker.speed);
  stage.update(real, focus);
  if (side) {
    // the side screen is a wide, low strip: one fixed view of the whole floor he roams, from the
    // front, with room above his head for the jump. The lights and his shadow still follow him.
    stage.camera.position.set(0, SIDE.eye + 0.5, SIDE.back);
    stage.camera.lookAt(0, SIDE.eye, 0);
  }
  forge?.update(time, p.fly || 0);
  // his shadows on the floor, from where his trunk and feet are this frame
  const trunk = rig.get('pelvis').pivot.getWorldPosition(shade.a);
  const fore = rig.get('chest').pivot.getWorldPosition(shade.b);
  const lie = Math.max(p.beast || 0, p.fly || 0);
  const dx = fore.x - trunk.x;
  const dz = fore.z - trunk.z;
  const along = dx * dx + dz * dz > 0.04 ? Math.atan2(dx, dz) : walker.heading;
  trunk.lerp(fore, 0.5);
  shade.ids.forEach((id, i) => {
    const f = rig.get(id).pivot.getWorldPosition(shade.feet[i]);
    // a boot's joint is its ankle, so the shadow sits a little ahead, under the sole
    f.x += Math.sin(along) * 0.18 * (1 - lie);
    f.z += Math.cos(along) * 0.18 * (1 - lie);
    f.w = 1 - (p.fly || 0);
  });
  stage.ground(trunk, along, lie, shade.feet);

  // the line under the data plate
  let caption = app.caption;
  if (!caption) {
    const sec = rig.sections.get(app.section);
    if (forms.busy) caption = ['Transforming', `${FORMS[forms.from].label} to ${FORMS[forms.current].label}`];
    else if (app.openPart) caption = [app.openPart.label, `${app.openPart.note} ${app.openPart.subs.length} pieces.`];
    else if (app.section === 'teardown') caption = ['Teardown', app.teardownLevel > 1 ? 'Every piece of every part spread out' : `All ${shown.length} parts apart, each split at its joint`];
    else if (sec) caption = [sec.label, `${sec.lines.join(' · ')} · ${sec.parts.length} parts`];
    else if (winged && Math.abs(wingVel) > 0.03) caption = ['Wings', wingGoal ? 'Arm swinging up, blades fanning out' : 'Blades stacking, arm stowing behind his back'];
    else if (flying && walker.pilot) caption = [walker.kick > 0.3 ? 'Speed boost' : walker.boost > 0.3 ? 'Turbo' : 'Flying', 'W/S speed · A/D turn · E/Q climb and dive · Shift boost · H hands him back the controls'];
    else if (walker.steering) caption = [walker.boost > 0.3 ? 'Sprinting' : 'Walking', 'Under your control · Shift for the turbo boosters'];
    else if (homing && flying) caption = ['Returning', 'Flying back to the pad'];
    else if (chaseOnFoot && camFree) caption = [`${FORMS[forms.current].label} form`, 'Free camera: drag to look round him · double-click for the chase view'];
    else if (chaseOnFoot) caption = [`${FORMS[forms.current].label} form`, 'Chase view · W/A/S/D to walk him · Shift boost · double-click or H for the front view'];
    else if (cruise && camFree) caption = [`${FORMS[forms.current].label} form`, 'Free camera: drag to look round him · double-click for the chase view'];
    else caption = [`${FORMS[forms.current].label} form`, flying ? `${st.label}: ${jet.note.toLowerCase()} · W/A/S/D to take the controls` : `${FORMS[forms.current].caption} · ${st.label}: ${((asBeast && st.drake?.note) || st.note).toLowerCase()}`];
  }
  hud.setCaption(caption[0], caption[1]);
  hud.setFlying(flying);
  labels(real);
  if (hovered && !walker.moving) hud.setHover(app.openPart === hovered.hit.part ? hovered.hit.sub.name : hovered.hit.part.label, hovered.x, hovered.y);
  else hud.setHover(null);
  telemetry(real);
  audio.update(real);

  // camera shake from the transformation hits: nudge the camera for this frame only
  const sh = effects.shake();
  if (sh > 0.001) {
    tmp.set((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);
    stage.camera.position.add(tmp);
    stage.render(real);
    stage.camera.position.sub(tmp);
  } else stage.render(real);
}

hud.setForm(forms.current);
hud.setSpeed(app.speed);
const shown = [...rig.parts.values()].filter((q) => (winged || !/^(wingdrive|blades)_/.test(q.id)));
hud.setParts(shown.length, shown.reduce((n, q) => n + q.subs.length, 0));
hud.setLine(paint.current, paint.line().roles.glow);
hud.setFlame(flameOf(query.get('flame')).id);
hud.setState(app.state);
hud.setWings(app.wings);
hud.setSection('overview');
if (query.get('quality')) {
  stage.autoQuality = false;
  stage.setQuality(+query.get('quality'));
}
if (query.get('spin')) stage.spin = +query.get('spin') || 0.25;
loadPartModels(rig, './parts/manifest.json');
if (manual) tick(1 / 30);
else requestAnimationFrame(frame);
