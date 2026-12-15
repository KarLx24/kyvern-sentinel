// Forms: named whole-body poses. Changing form blends every joint from one pose to the next
// while the parts briefly come apart and lock back in.
//
// A form is { label, joints: { partId: [x, y, z] degrees }, tilt: [x, y, z] degrees,
//             height: hover height, params: { any numbers the model wants blended },
//             move: { partId: [x, y, z] } how far a part slides, in the robot's own axes at rest
//                   (x to his left, y up, z forward); a right-side part takes x mirrored,
//             scale: { partId: s } to shrink a part away (0) into the body,
//             steps: [[from, to, [partId prefixes]]] the order parts change in, as fractions of
//                   the change; listed in the robot-to-form direction and played backwards on the way back,
//             duration: seconds the change takes,
//             place: { partId: { at: [x, y, z], turn: [[axis, degrees], ...] } } puts a part anywhere:
//                   its centre goes to `at` (robot axes at rest, measured from the hips) and it is
//                   turned from how it stands by the listed turns, in order, about the robot's own
//                   axes ('x', 'y' or 'z'). A right-side part takes its left twin's place, mirrored.
//                   The joints and slides that put it there are worked out once, here,
//             burst: how far every part flies apart in the middle of the change (0..1) }.
//
// A part made with `stowed: true` is folded away (scale 0) in every form that does not give it a scale.
import * as THREE from 'three';

const D = Math.PI / 180;
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const euler = new THREE.Euler();
const qAdd = new THREE.Quaternion();

function toQuat(deg) {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler((deg?.[0] || 0) * D, (deg?.[1] || 0) * D, (deg?.[2] || 0) * D));
}

export class Forms {
  constructor(rig, forms, first) {
    this.rig = rig;
    this.forms = forms;
    this.current = first;
    this.from = first;
    this.t = 1;
    this.duration = 2.2;
    this.params = { ...(forms[first].params || {}) };
    this.height = forms[first].height || 0;
    this.add = new Map(); // per-frame extra rotation per part, radians [x, y, z]
    this.cache = {};
    // a slide given in robot axes is turned into each part's own frame once, at rest
    rig.root.updateMatrixWorld(true);
    const toLocal = new Map();
    const tiltInv = new THREE.Matrix4().copy(rig.tilt.matrixWorld).invert();
    for (const [pid, part] of rig.parts) {
      const m = new THREE.Matrix4().multiplyMatrices(tiltInv, part.pivot.parent.matrixWorld);
      toLocal.set(pid, new THREE.Matrix3().setFromMatrix4(m).invert());
    }
    const rest = this.restFrames(tiltInv);
    for (const [id, f] of Object.entries(forms)) {
      const joints = {};
      const move = {};
      const scale = {};
      for (const [pid, part] of rig.parts) {
        joints[pid] = toQuat(f.joints?.[pid]);
        const v = f.move?.[pid] || f.move?.[pid.replace(/_[lr]$/, '')];
        move[pid] = v ? new THREE.Vector3(/_r$/.test(pid) ? -v[0] : v[0], v[1], v[2]).applyMatrix3(toLocal.get(pid)) : new THREE.Vector3();
        scale[pid] = f.scale?.[pid] ?? f.scale?.[pid.replace(/_[lr]$/, '')] ?? (part.stowed ? 0 : 1);
      }
      if (f.place) this.solvePlace(f.place, rest, joints, move);
      this.cache[id] = { joints, move, scale, tilt: toQuat(f.tilt) };
    }
    this.v = new THREE.Vector3();
    this.locks = []; // parts that just locked into place this frame (a bursting form); the page reads and clears it
  }

  // Where every part sits at rest, in the frame of the tilt group: its pivot, the fixed link from
  // its parent's pivot to the group it hangs in, and the middle of its pieces in its own frame.
  restFrames(tiltInv) {
    const out = new Map();
    const box = new THREE.Box3();
    const part0 = new THREE.Matrix4();
    for (const [pid, part] of this.rig.parts) {
      const pivot = new THREE.Matrix4().multiplyMatrices(tiltInv, part.pivot.matrixWorld);
      const hang = new THREE.Matrix4().multiplyMatrices(tiltInv, part.pivot.parent.matrixWorld);
      const parent = part.parent && out.get(part.parent);
      const link = parent ? part0.copy(parent.pivot).invert().multiply(hang).clone() : hang;
      box.makeEmpty();
      part.body.traverse((o) => {
        if (!o.isMesh) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
      });
      const centre = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3()).applyMatrix4(part.pivot.matrixWorld.clone().invert());
      out.set(pid, { pivot, link, centre, home: part.home.clone() });
    }
    return out;
  }

  // Work out the joint turn and slide that put each placed part where the form says, walking
  // from the hips outward so every part knows where its parent ended up.
  solvePlace(place, rest, joints, move) {
    const MX = new THREE.Matrix4().makeScale(-1, 1, 1);
    const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
    const world = new Map();
    const local = new THREE.Matrix4();
    const hang = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    for (const [pid, part] of this.rig.parts) {
      const r = rest.get(pid);
      const parentWorld = part.parent ? world.get(part.parent) : null;
      hang.copy(r.link);
      if (parentWorld) hang.premultiply(parentWorld);
      const right = /_r$/.test(pid);
      const twin = right ? pid.replace(/_r$/, '_l') : pid;
      const spec = place[pid] || place[twin] || place[pid.replace(/_[lr]$/, '')];
      if (spec && rest.get(twin)) {
        const tr = rest.get(twin);
        // turn the part as it stood, then slide it so its middle lands on `at`
        const turn = new THREE.Matrix4();
        for (const [axis, deg] of spec.turn || []) turn.premultiply(new THREE.Matrix4().makeRotationAxis(AX[axis], deg * D));
        const target = new THREE.Matrix4().copy(tr.pivot).setPosition(0, 0, 0).premultiply(turn);
        const c = tr.centre.clone().applyMatrix4(target);
        target.setPosition(spec.at[0] - c.x, spec.at[1] - c.y, spec.at[2] - c.z);
        if (right) target.premultiply(MX);
        local.copy(hang).invert().multiply(target);
        local.decompose(pos, q, sc);
        joints[pid] = q.clone();
        move[pid] = pos.clone().sub(r.home);
      }
      // where this part ends up, for its children
      local.compose(r.home.clone().add(move[pid]), joints[pid], new THREE.Vector3(1, 1, 1));
      world.set(pid, hang.clone().multiply(local));
    }
  }

  // How far along part `id` is, given the overall progress t. A form with `steps` changes its
  // parts one group after another; everything else moves over the whole change.
  local(id, t) {
    return ease(this.localRaw(id, t));
  }

  // The same, before easing: 0 when the part starts to move, 1 when it has arrived.
  localRaw(id, t) {
    const out = this.forms[this.current].steps;
    const back = this.forms[this.from].steps;
    const steps = out || back;
    if (!steps) return t;
    for (const [a, b, ids] of steps) {
      if (!ids.some((p) => id === p || id.startsWith(`${p}_`))) continue;
      const [s, e] = out ? [a, b] : [1 - b, 1 - a];
      return Math.min(1, Math.max(0, (t - s) / (e - s)));
    }
    return t;
  }

  get busy() {
    return this.t < 1;
  }

  set(id) {
    if (!this.forms[id] || (id === this.current && !this.busy)) return false;
    this.from = this.current;
    this.current = id;
    this.t = 0;
    this.duration = this.forms[id].duration || this.forms[this.from].duration || 2.2;
    this.calm = false;
    return true;
  }

  // Extra rotation layered on top of the form this frame (walking, breathing, looking).
  nudge(id, x = 0, y = 0, z = 0) {
    const a = this.add.get(id);
    if (a) {
      a[0] += x;
      a[1] += y;
      a[2] += z;
    } else this.add.set(id, [x, y, z]);
  }

  update(dt, speed = 1) {
    if (this.t < 1) this.t = Math.min(1, this.t + (dt * speed) / this.duration);
    const k = ease(this.t);
    const a = this.cache[this.from];
    const b = this.cache[this.current];
    const fa = this.forms[this.from];
    const fb = this.forms[this.current];

    const bursting = this.calm ? null : fb.burst ?? fa.burst; // `calm`: this change is a plain blend (set by the page)
    const burst = this.t < 1 ? bursting : 0;
    for (const [id, part] of this.rig.parts) {
      const raw = this.t < 1 ? this.localRaw(id, this.t) : 1;
      const kp = ease(raw);
      // a bursting form throws each part well clear just as it starts to move, carries it to its
      // new place while its pieces hang open, and locks it in when it arrives
      part.formBurst = burst ? burst * ease(Math.min(1, raw / 0.28)) * (1 - ease(Math.min(1, Math.max(0, (raw - 0.6) / 0.4)))) : 0;
      if (bursting && part.lastRaw < 0.97 && raw >= 0.97 && b.scale[id] > 0.01) this.locks.push(part);
      part.lastRaw = raw;
      part.pivot.quaternion.slerpQuaternions(a.joints[id], b.joints[id], kp);
      part.formOffset.lerpVectors(a.move[id], b.move[id], kp);
      const sc = a.scale[id] + (b.scale[id] - a.scale[id]) * kp;
      part.pivot.scale.setScalar(Math.max(1e-4, sc));
      part.pivot.visible = sc > 0.002;
      const n = this.add.get(id);
      if (n) part.pivot.quaternion.multiply(qAdd.setFromEuler(euler.set(n[0], n[1], n[2])));
    }
    this.add.clear();

    const kb = this.t < 1 ? this.local('body', this.t) : 1;
    this.rig.tilt.quaternion.slerpQuaternions(a.tilt, b.tilt, kb);
    this.height = (fa.height || 0) + ((fb.height || 0) - (fa.height || 0)) * kb;
    for (const key of Object.keys(fb.params || {})) {
      const x = fa.params?.[key] ?? fb.params[key];
      this.params[key] = x + (fb.params[key] - x) * k;
    }
    // parts let go in the middle of the change and lock back at the end; a form with `burst`
    // first cracks the whole body open a little, then each part flies on its own (above)
    if (this.t >= 1) this.rig.pulse(0);
    else if (bursting) {
      // `crack` [how wide, from, to]: when the whole body cracks open (default all through)
      const f = fb.burst != null ? fb : fa;
      const [w, c0, c1] = f.crack || [0.3, 0, 1];
      const t = ((fb.burst != null ? this.t : 1 - this.t) - c0) / (c1 - c0);
      const crack = t <= 0 || t >= 1 ? 0 : w * ease(Math.min(1, t / 0.1)) * (1 - ease(Math.min(1, Math.max(0, (t - 0.72) / 0.22))));
      this.rig.pulse(crack, crack * 0.7);
    } else this.rig.pulse(Math.sin(Math.PI * this.t) * (fa.steps || fb.steps ? 0.12 : 0.3));
  }
}
