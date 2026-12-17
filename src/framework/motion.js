// Motion: walking under control, and the small idle movements that keep the robot alive.
// Both only add rotation on top of the current form (forms.nudge), so they work in any form.

const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
// A leg's lift over one stride: 1 at x = 0, easing to 0 either side with no corner in it. (The
// plain max(0, cos x) stops dead where the foot lands, which reads as a jerk on every step.)
const pulse = (x) => {
  const u = 0.5 + 0.5 * Math.cos(x);
  return u * u * u;
};
const KEYS = {
  KeyW: ['fwd', 1], ArrowUp: ['fwd', 1], KeyS: ['fwd', -1], ArrowDown: ['fwd', -1],
  KeyA: ['turn', 1], ArrowLeft: ['turn', 1], KeyD: ['turn', -1], ArrowRight: ['turn', -1],
  // flying: climb and dive; any form: turbo boosters
  KeyE: ['climb', 1], Space: ['climb', 1], KeyQ: ['climb', -1], KeyC: ['climb', -1],
  ShiftLeft: ['boost', 1], ShiftRight: ['boost', 1],
};
const CEILING = 9; // how high above his cruising height he can climb, in metres

export class Walker {
  constructor(rig, forms, opts = {}) {
    this.rig = rig;
    this.forms = forms;
    this.range = opts.range || 24;
    this.held = new Set();
    this.pad = { fwd: 0, turn: 0, climb: 0, boost: 0 };
    this.auto = { fwd: 0, turn: 0, boost: 0, alt: null }; // set by the page when he flies on his own; never counts as the user taking control
    this.fwd = 0;
    this.turn = 0;
    this.heading = 0;
    this.phase = 0;
    this.gait = 0; // 0 standing, 1 full stride
    this.bank = { pitch: 0, roll: 0 };
    this.speed = 0;
    this.alt = 0; // extra height while flying, from climbing and diving
    this.climbRate = 0;
    this.boost = 0; // 0..1, how hard the turbo boosters are firing
    this.kick = 0; // a speed boost in the air: set to 1 by the page, fades by itself
    this.pilot = false; // true once the user flies him: he stops flying his own circuit
    this.quad = false; // set by the page: he walks on all fours (the Drake)
    this.onStart = null;
    window.addEventListener('keydown', (e) => {
      if (!KEYS[e.code] || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      this.held.add(e.code);
      e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.held.delete(e.code));
    window.addEventListener('blur', () => this.held.clear());
  }

  get moving() {
    return Math.abs(this.fwd) > 0.05 || Math.abs(this.turn) > 0.05;
  }

  update(dt, flying) {
    const want = { fwd: this.pad.fwd, turn: this.pad.turn, climb: this.pad.climb, boost: this.pad.boost };
    for (const code of this.held) {
      const [axis, v] = KEYS[code];
      want[axis] += v;
    }
    let fwd = Math.max(-1, Math.min(1, want.fwd));
    let turn = Math.max(-1, Math.min(1, want.turn));
    const climb = flying ? Math.max(-1, Math.min(1, want.climb)) : 0;
    if ((fwd || turn || climb) && !this.steering && this.onStart) this.onStart();
    this.steering = !!(fwd || turn || climb); // true while the user is driving
    if (this.steering && flying) this.pilot = true; // he is yours until the next form change
    if (!flying) this.pilot = false;
    if (!this.steering) {
      fwd = this.auto.fwd;
      turn = this.auto.turn;
    }
    // a jet never stops in the air: flown by hand it cruises on, W speeds up and S slows down
    if (flying && this.pilot) fwd = 0.65 + 0.35 * Math.max(-1.3, fwd);
    const boostGoal = Math.max(want.boost > 0 ? 1 : 0, flying ? this.auto.boost : 0);
    this.boost = damp(this.boost, boostGoal, want.boost > 0 ? 5 : 2.5, dt);
    this.climbRate = damp(this.climbRate, climb, 4, dt);
    const altBefore = this.alt;
    this.alt = flying ? Math.max(-1.6, Math.min(CEILING, this.alt + this.climbRate * 3.2 * (1 + this.boost) * dt)) : damp(this.alt, 0, 3, dt);
    // flying on his own, he eases to the height the state asks for
    if (flying && !this.pilot && !climb && this.auto.alt != null) this.alt = damp(this.alt, this.auto.alt, 0.8, dt);
    // how fast he is really rising or sinking, so his nose follows it whoever is flying
    this.vz = damp(this.vz || 0, flying && dt > 0 ? (this.alt - altBefore) / dt : 0, 4, dt);
    this.fwd = damp(this.fwd, fwd, 6, dt);
    this.turn = damp(this.turn, turn, 7, dt);

    const root = this.rig.root;
    // the turbo boosters: two and a half times the speed in the air, a sprint on foot
    this.kick = flying ? damp(this.kick, 0, 0.9, dt) : 0;
    // the gallop (the Courser) eases in with speed. Flat out it covers about 9 m a second, over
    // twice his own length: a beast his size at a real run, not a jog
    this.gal = damp(this.gal || 0, this.gallop && !flying ? Math.min(1, Math.abs(fwd) * 1.2) : 0, 2.2, dt);
    // on two legs the boosters turn the walk into a run; at the gallop he is already near his limit
    const push = flying ? 1.5 : 1.6 * (1 - 0.8 * this.gal);
    const pace = (flying ? 5.2 : fwd < 0 ? 1.0 : 1.7) * (1 + this.boost * push) * (1 + this.kick * 1.3) * (1 + GALLOP * this.gal);
    this.heading += this.turn * (flying ? 1.3 : 1.7) * dt;
    this.speed = this.fwd * pace;
    root.position.x += Math.sin(this.heading) * this.speed * dt;
    root.position.z += Math.cos(this.heading) * this.speed * dt;
    const r = Math.hypot(root.position.x, root.position.z);
    // on foot he stays near the pad; in the air there is no edge, so he never slides round one
    if (!flying && r > this.range) root.position.multiplyScalar(this.range / r);
    root.rotation.y = this.heading;

    const walking = !flying && this.moving;
    this.gait = damp(this.gait, walking ? Math.max(Math.abs(this.fwd), Math.abs(this.turn) * 0.6) : 0, 6, dt);
    // a gallop takes long bounds: fewer, longer strides for the ground covered (a little over 2 a
    // second flat out); a run on two legs lengthens the stride too, so the legs never blur
    const run = flying || this.quad ? 0 : this.boost;
    const stride = Math.abs(this.speed) > 0.05 ? this.speed * (3.6 - 2.1 * this.gal) / (1 + 0.5 * run) : this.turn * 3.2;
    if (this.gait > 0.01) this.phase += stride * dt;
    else this.phase = damp(this.phase, Math.round(this.phase / Math.PI) * Math.PI, 8, dt);

    const f = this.forms;
    const g = this.gait;
    const s = Math.sin(this.phase);
    const c = Math.cos(this.phase);
    this.rock = 0;
    if (g > 0.001 && this.quad && this.gal > 0.01) {
      // The gallop. The hind legs strike close together, then the front pair half a stride later;
      // the back flexes (gathered, all four feet under him) and stretches (reaching out front and
      // back) once a stride, his body rocks and rises over each bound, and his tail and neck move
      // with it (drake.js). It blends from the trot as he speeds up, so nothing pops.
      const G = this.gal * g;
      const T = 1 - this.gal;
      for (const [side, k, lead] of [['l', 1, 0], ['r', -1, 0.45]]) {
        // the trot, fading out
        const hipT = -0.42 * s * k * g * T;
        const bendT = 0.9 * pulse(this.phase + (k > 0 ? 0 : Math.PI)) * g * T;
        const swingT = 0.4 * s * k * g * T;
        const liftT = 0.95 * pulse(this.phase + (k > 0 ? Math.PI : 0)) * g * T;
        // the gallop: both hind legs in near step, the fronts half a stride behind them
        const qh = this.phase + lead;
        const qf = this.phase + Math.PI + lead * 0.8;
        const hip = (0.16 - 0.62 * Math.sin(qh)) * G; // reaching well back behind him on the drive
        const bend = 0.85 * pulse(qh) * G;
        const swing = (-0.08 - 0.46 * Math.sin(qf)) * G;
        const lift = 0.95 * pulse(qf) * G;
        f.nudge(`thigh_${side}`, hipT - bendT * 0.35 + hip - bend * 0.4, 0, 0);
        f.nudge(`knee_${side}`, bendT + bend, 0, 0);
        f.nudge(`boot_${side}`, -hipT * 0.5 - bendT * 0.55 - hip * 0.55 - bend * 0.6, 0, 0);
        f.nudge(`shoulder_${side}`, swingT - liftT * 0.3 + swing - lift * 0.35, 0, 0);
        f.nudge(`forearm_${side}`, -liftT - lift, 0, 0);
        f.nudge(`hand_${side}`, liftT * 0.8 + lift * 0.9, 0, 0);
      }
      // the spine: gathered when the hind feet reach forward, stretched as they drive back
      const flex = Math.sin(this.phase + 0.2) * G;
      f.nudge('abdomen', FLEX * flex, 0, 0.06 * s * g * T);
      f.nudge('chest', FLEX * 0.8 * flex + 0.02 * c * c * g * T, 0, -0.08 * s * g * T);
      this.rock = 0.05 * Math.cos(this.phase + 0.2) * G;
    } else if (g > 0.001 && this.quad) {
      // on all fours (the Drake): a trot, each front leg moving with the hind leg on the other side.
      // A leg swings forward while it is lifted; a front leg lifts by folding at the elbow and wrist.
      // His back sways side to side with the stride and his head bobs.
      for (const [side, k] of [['l', 1], ['r', -1]]) {
        const hip = -0.42 * s * k * g;
        const bend = 0.9 * pulse(this.phase + (k > 0 ? 0 : Math.PI)) * g;
        f.nudge(`thigh_${side}`, hip - bend * 0.35, 0, 0);
        f.nudge(`knee_${side}`, bend, 0, 0);
        f.nudge(`boot_${side}`, -hip * 0.5 - bend * 0.55, 0, 0);
        const swing = 0.4 * s * k * g; // in step with the hind leg on the other side
        const lift = 0.95 * pulse(this.phase + (k > 0 ? Math.PI : 0)) * g;
        f.nudge(`shoulder_${side}`, swing - lift * 0.3, 0, 0);
        f.nudge(`forearm_${side}`, -lift, 0, 0);
        f.nudge(`hand_${side}`, lift * 0.8, 0, 0);
      }
      f.nudge('abdomen', 0, 0, 0.06 * s * g);
      f.nudge('chest', 0.02 * c * c * g, 0, -0.08 * s * g);
    } else if (g > 0.001) {
      for (const [side, k] of [['l', 1], ['r', -1]]) {
        // running (the boosters lit): a longer reach, a higher knee, elbows bent and arms pumping
        const hip = -(0.48 + 0.16 * run) * s * k * g;
        const bend = (0.95 + 0.4 * run) * pulse(this.phase + (k > 0 ? 0 : Math.PI)) * g;
        f.nudge(`thigh_${side}`, hip - bend * 0.35, 0, 0);
        f.nudge(`knee_${side}`, bend, 0, 0);
        f.nudge(`boot_${side}`, -hip * 0.5 - bend * 0.55, 0, 0);
        f.nudge(`shoulder_${side}`, (0.34 + 0.3 * run) * s * k * g, 0, 0);
        f.nudge(`forearm_${side}`, -(0.25 + 0.85 * run) * g - 0.2 * pulse(this.phase + (k > 0 ? -1 : 1) * Math.PI / 2) * g, 0, 0);
      }
      f.nudge('abdomen', (0.03 + 0.13 * run) * g, 0.07 * s * g, 0);
      f.nudge('chest', 0, -0.11 * s * g, 0);
      f.nudge('helm', 0, 0.04 * s * g, 0);
    }
    // step bounce, and banking into turns while flying
    // at the gallop he rises over each bound and comes down hard on the hind feet
    const bound = this.gal * g;
    this.bob = (-0.035 + (0.05 + 0.04 * run) * c * c) * g * (1 - bound) + bound * (0.06 + 0.09 * Math.sin(this.phase - 1.1));
    // flying, the whole body banks into turns and dips its nose a little at speed (the page applies
    // it to the tilt group, so it works whatever shape the form is)
    // and pitches up to climb, down to dive
    this.bank = flying ? { pitch: 0.06 * this.fwd - Math.max(-0.5, Math.min(0.5, 0.1 * this.vz)), roll: -0.4 * this.turn * (1 + 0.4 * this.boost) } : { pitch: this.rock, roll: -0.12 * this.turn * this.gal };
  }
}

// Idle life and the states. `state` is one entry of the model's STATES: numbers that set how
// he looks and lights up, plus an optional `pose` of extra joint rotation in degrees.
const NUM = { pulse: 1, level: 1, look: 1, sway: 1, lean: 0, spin: 1, tiltHead: 0, talk: 0, scan: 0, flare: 0, beat: 0, drop: 0, fire: 0, low: 0, lash: 0, snarl: 0, breath: 0, curl: 0, prowl: 0 };
const RAD = Math.PI / 180;
// how far his back bends at the gallop (radians, each of abdomen and chest)
const FLEX = 0.16;
// how much faster than a walk the gallop is: 1.7 m/s x (1 + this) is about 9 m/s
const GALLOP = 4.3;

export class Behaviour {
  constructor(forms) {
    this.forms = forms;
    this.t = 0;
    this.look = { x: 0, y: 0 };
    this.pointer = { x: 0, y: 0, at: -1e9 };
    this.cur = { ...NUM };
    this.pose = new Map(); // joint id -> [x, y, z] degrees, eased toward the state's pose
    this.voice = 0;
    this.surge = 0;
    this.sweep = 0; // where the head is in its scan, -1..1
    window.addEventListener('pointermove', (e) => {
      this.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
      this.pointer.at = performance.now();
    });
  }

  // `beast`: he is on all fours (the Drake), so his body lies along the ground and turning to look
  // is a turn about his chest's own forward axis (z), not its up axis
  update(dt, state, calm = 1, beast = false) {
    this.t += dt;
    const t = this.t;
    const cur = this.cur;
    for (const k of Object.keys(cur)) cur[k] = damp(cur[k], state[k] ?? NUM[k], k === 'beat' || k === 'flare' ? 2.2 : 4, dt);
    this.surge = damp(this.surge, 0, 1.4, dt);
    // `still` (set by the page, 0..1): he holds still while he is taken apart, so the names wired
    // to his parts have steady things to point at
    this.hold = damp(this.hold || 0, this.still || 0, 4, dt);
    const quiet = 1 - 0.92 * this.hold;
    const sway = cur.sway * quiet;

    // the state's pose eases in and out joint by joint; `calm` (flying) switches it off
    const f = this.forms;
    for (const id of Object.keys(state.pose || {})) if (!this.pose.has(id)) this.pose.set(id, [0, 0, 0]);
    for (const [id, v] of this.pose) {
      const goal = state.pose?.[id];
      for (let i = 0; i < 3; i++) v[i] = damp(v[i], (goal ? goal[i] : 0) * (calm >= 1 ? 1 : 0), 3.2, dt);
      if (Math.abs(v[0]) + Math.abs(v[1]) + Math.abs(v[2]) > 0.01) f.nudge(id, v[0] * RAD, v[1] * RAD, v[2] * RAD);
    }

    // look at the pointer; drift on his own when nobody has moved it for a while
    const away = performance.now() - this.pointer.at > 3500;
    const tx = away ? Math.sin(t * 0.31) * 0.5 : this.pointer.x;
    const ty = away ? Math.sin(t * 0.23 + 1) * 0.3 : this.pointer.y;
    this.look.x = damp(this.look.x, tx, 3.5, dt);
    this.look.y = damp(this.look.y, ty, 3.5, dt);
    const w = cur.look * calm * quiet;
    // scanning: the head sweeps slowly from side to side and the chest follows a little
    this.sweep = Math.sin(t * 0.9) * cur.scan * calm * quiet;
    this.voice = cur.talk * (0.5 + 0.5 * Math.sin(t * 9.1) * Math.sin(t * 5.3 + 1) + 0.25 * Math.sin(t * 17));
    f.nudge('helm', this.look.y * 0.22 * w + this.voice * 0.03 + cur.scan * calm * 0.06, this.look.x * 0.5 * w + this.sweep * 0.95, (cur.tiltHead * Math.PI) / 180);
    const yc = this.look.x * 0.08 * w + this.sweep * 0.16;
    const ya = this.look.x * 0.05 * w + this.sweep * 0.08;
    f.nudge('chest', Math.sin(t * 1.25) * 0.012 * sway, beast ? 0 : yc, beast ? -yc * 0.4 : 0);
    f.nudge('abdomen', (cur.lean * Math.PI) / 180 + Math.sin(t * 1.25 + 0.6) * 0.008 * sway, beast ? 0 : ya, beast ? -ya * 0.4 : 0);
    for (const side of ['l', 'r']) {
      f.nudge(`shoulder_${side}`, 0, 0, Math.sin(t * 1.25 + 0.4) * 0.014 * sway);
      f.nudge(`wingdrive_${side}`, 0, 0, Math.sin(t * 0.8) * 0.012 * sway);
    }
    // light levels the model reads
    this.core = cur.level * (0.82 + 0.18 * Math.sin(t * cur.pulse * 2)) + this.voice * 0.5 + this.surge * 1.6;
    this.seam = cur.level * 0.25 + 0.68 + 0.1 * Math.sin(t * cur.pulse * 2 - 1) + this.surge * 0.9 + this.voice * 0.25;
    this.spin = cur.spin;
  }
}
