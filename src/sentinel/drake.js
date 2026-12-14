// The Drake: Kyv's beast form, a wingless wyvern on all fours. Kyvern is one letter from wyvern.
//
// Most of the Drake is the robot himself: his arms are the front legs, his legs fold into
// haunches, and his boosters ride on his shoulders where wings would be. The parts made here are
// the ones a robot does not have: a spine section that lets his waist stretch, a neck in two
// joints, the horned head, and a tail in three joints. They are real rig parts, folded away
// (stowed) inside his chest and hips until the Drake form brings them out, and they open up in a
// teardown like every other part (the neck and head with the Helm section, the rest with the Torso). Call addDrake() before the forms are made.
import * as THREE from 'three';
import { mesh, box, disc, plate, group } from '../framework/shapes.js';

// A plate cut from a side-on outline: points are [forward, up], `width` is how far it runs across.
function slab(pts, width, mat, x = 0, bevel = 0.012) {
  const g = plate(pts, width, Math.min(bevel, width / 2.2));
  g.rotateY(-Math.PI / 2);
  return mesh(g, mat, [x, 0, 0]);
}
const both = (pts, width, mat, x, bevel) => [slab(pts, width, mat, x, bevel), slab(pts, width, mat, -x, bevel)];

// One joint of neck or tail, built standing up from its hinge: a frame core, a shell that tapers
// from [w0, d0] to [w1, d1] over `len`, a bronze fin down its back and a light line on each side.
function segment(m, len, [w0, d0], [w1, d1], shell, finH = 0.16) {
  const out = {};
  out.core = mesh(box(w0 * 0.55, len, d0 * 0.55, 0.02), m.frame, [0, len / 2, 0]);
  out.shell = group([
    slab([[-d0 / 2, len * 0.1], [d0 / 2, len * 0.06], [d1 / 2, len * 0.94], [-d1 / 2, len * 0.9]], w0 * 0.82, shell, 0, 0.02),
    ...both([[-d0 * 0.36, len * 0.16], [d0 * 0.36, len * 0.14], [d1 * 0.36, len * 0.86], [-d1 * 0.36, len * 0.84]], 0.03, shell === m.armor ? m.armor2 : m.armor, w0 * 0.43, 0.008),
    ...both([[-0.012, len * 0.3], [0.012, len * 0.3], [0.012, len * 0.7], [-0.012, len * 0.7]], 0.012, m.glow, w0 * 0.452, 0.002),
  ]);
  out.fin = finH > 0 ? slab([[-d0 / 2 + 0.02, len * 0.2], [-d0 / 2 - finH, len * 0.62], [-d1 / 2 + 0.02, len * 0.88]], 0.035, m.trim, 0, 0.008) : null;
  out.joint = group([mesh(disc(d0 * 0.3, w0 * 1.04, 'x', 24), m.trim), mesh(disc(d0 * 0.17, w0 * 1.1, 'x', 16), m.frame)]);
  return out;
}

export function addDrake(rig, m) {
  // the Blender model brings its own (tools/drake_build.py): a spine section, a two-joint neck,
  // the crest head with its jaw on a joint of its own, and a three-joint tail
  if (rig.get('neck1')) return { jawPart: 'drakejaw', head: rig.get('drakehead'), tails: [1, 2, 3].map((i) => rig.get(`tail${i}`)) };
  rig.root.updateMatrixWorld(true);
  const at = new THREE.Matrix4();
  // a new part whose hinge sits at a point in the robot's own space, as he stands at rest
  const make = (def, x, y, z) => {
    const part = rig.part({ section: 'torso', ...def, stowed: true, at: [0, 0, 0] });
    const holder = new THREE.Group();
    const into = part.pivot.parent;
    into.updateMatrixWorld(true);
    at.copy(into.matrixWorld).invert().multiply(new THREE.Matrix4().makeTranslation(x, y, z)).decompose(holder.position, holder.quaternion, holder.scale);
    into.add(holder);
    holder.add(part.pivot);
    holder.updateMatrixWorld(true);
    return part;
  };
  const fill = (part, seg, names) => {
    part.add(names.shell, seg.shell, [0, 0, 0.3]);
    if (seg.fin) part.add(names.fin, seg.fin, [0, 0, -0.35]);
    part.add(names.joint, group([seg.joint, seg.core]), [0, -0.25, 0]);
  };
  const chestAt = rig.get('chest').pivot.getWorldPosition(new THREE.Vector3());
  const helmAt = rig.get('helm').pivot.getWorldPosition(new THREE.Vector3());
  const pelvisBox = new THREE.Box3().setFromObject(rig.get('pelvis').body);

  // ---- spine: the section his waist stretches over ------------------------------------------
  const spine = make({ id: 'spine', parent: 'abdomen', label: 'Spine section', explode: [0, 0.1, -0.4], note: 'Extra waist plates. They slide out between his abdomen and chest so his body can stretch long.' }, chestAt.x, chestAt.y - 0.06, chestAt.z);
  spine.add('Spine column', mesh(box(0.2, 0.56, 0.16, 0.02), m.frame, [0, 0.26, 0]), [0, 0, 0.2]);
  for (let i = 0; i < 3; i++) {
    const rib = group([
      mesh(box(0.37 - i * 0.012, 0.13, 0.27, 0.03), i % 2 ? m.armor : m.armor2),
      ...[1, -1].map((s) => mesh(box(0.012, 0.03, 0.14, 0.004), m.glow, [s * (0.186 - i * 0.006), 0, 0])),
      slab([[-0.12, -0.05], [-0.27, 0.04], [-0.12, 0.06]], 0.035, m.trim, 0, 0.008),
    ], [0, 0.06 + i * 0.17, 0]);
    spine.add(`Spine plate ${i + 1}`, rib, [0, 0, -0.3]);
  }

  // ---- neck: two joints, rising from where his head sits -------------------------------------
  const NL = 0.56;
  const neck1 = make({ id: 'neck1', section: 'helm', parent: 'chest', label: 'Neck, lower', explode: [0, 0.3, 0.2], note: 'Lower neck joint. It lifts out of his collar when the helm folds away.' }, helmAt.x, helmAt.y - 0.02, helmAt.z);
  fill(neck1, segment(m, NL, [0.27, 0.3], [0.23, 0.26], m.armor), { shell: 'Neck shell', fin: 'Neck fin', joint: 'Neck joint' });
  const neck2 = make({ id: 'neck2', section: 'helm', parent: 'neck1', label: 'Neck, upper', explode: [0, 0.3, 0.2], note: 'Upper neck joint. It carries the head and lets it look round.' }, helmAt.x, helmAt.y - 0.02 + NL, helmAt.z);
  fill(neck2, segment(m, NL, [0.23, 0.26], [0.2, 0.22], m.armor2), { shell: 'Neck shell', fin: 'Neck fin', joint: 'Neck joint' });

  // ---- head: long skull under the Warden brow, visor band, swept horns, a jaw that opens -------
  const head = make({ id: 'drakehead', section: 'helm', parent: 'neck2', label: 'Drake head', explode: [0, 0.35, 0.45], note: 'His beast head: the Warden brow and visor on a long skull, swept bronze horns and a hinged jaw.' }, helmAt.x, helmAt.y - 0.02 + NL * 2, helmAt.z);
  const S = 0.68; // the head was drawn at 1.2 m long; this is its size on him
  const sc = (pts) => pts.map(([z, y]) => [z * S, y * S]);
  const skull = group([
    slab(sc([[-0.08, 0.24], [0.34, 0.26], [0.94, 0.0], [1.08, -0.18], [0.42, -0.26], [-0.06, -0.22]]), 0.46 * S, m.armor2, 0, 0.03),
    slab(sc([[0.82, 0.0], [1.12, -0.14], [1.14, -0.24], [0.87, -0.2]]), 0.3 * S, m.armor, 0, 0.014),
    ...both(sc([[-0.02, 0.0], [0.34, -0.02], [0.42, -0.24], [0.02, -0.3]]), 0.05, m.armor, 0.25 * S, 0.01),
    ...both(sc([[0.08, -0.14], [0.32, -0.14], [0.32, -0.18], [0.08, -0.18]]), 0.012, m.mark, 0.285 * S, 0.002),
    mesh(disc(0.085, 0.4 * S, 'x', 20), m.trim, [0, -0.02 * S, 0.0]),
  ]);
  head.add('Skull', skull, [0, 0.05, 0.3]);
  head.add('Brow', slab(sc([[-0.04, 0.28], [0.36, 0.3], [0.78, 0.12], [0.32, 0.18]]), 0.5 * S, m.trim, 0, 0.012), [0, 0.35, 0.15]);
  head.add('Visor', slab(sc([[0.32, 0.16], [0.76, 0.03], [0.76, -0.06], [0.32, 0.03]]), 0.49 * S, m.glow, 0, 0.006), [0, 0.1, 0.4]);
  head.add('Nose blade', slab(sc([[0.92, 0.02], [1.04, 0.14], [1.1, -0.08]]), 0.06, m.trim, 0, 0.008), [0, 0.2, 0.4]);
  for (const s of [1, -1]) {
    const horns = group([
      slab(sc([[-0.02, 0.22], [-0.66, 0.5], [-0.46, 0.32], [0.06, 0.08]]), 0.06, m.trim, s * 0.2 * S, 0.012),
      slab(sc([[-0.04, 0.0], [-0.46, 0.0], [-0.02, -0.14]]), 0.045, m.armor2, s * 0.24 * S, 0.01),
    ]);
    head.add(`Horns ${s > 0 ? 'L' : 'R'}`, horns, [s * 0.25, 0.2, -0.3]);
  }
  // the jaw hangs from a hinge at the back of the skull
  const hinge = [0, -0.25 * S, 0.1 * S];
  const jaw = group([
    slab(sc([[-0.04, 0.01], [0.9, -0.01], [0.8, -0.15], [0.06, -0.21]]), 0.36 * S, m.armor, 0, 0.02),
    ...both(sc([[0.3, 0.0], [0.86, -0.01], [0.84, -0.05], [0.3, -0.05]]), 0.012, m.glow, 0.182 * S, 0.002),
    ...[0, 1, 2, 3].flatMap((i) => both(sc([[0.42 + i * 0.12, 0.0], [0.47 + i * 0.12, 0.07], [0.52 + i * 0.12, 0.0]]), 0.022, m.trim, 0.14 * S, 0.004)),
  ], hinge);
  jaw.userData.live = true; // it opens and shuts, so it is never welded into the head (see compact.js)
  head.add('Jaw', jaw, [0, -0.35, 0.2]);

  // ---- tail: three joints from the back of his hips, built hanging down, with a bladed tip ----
  const TL = 0.6;
  const tailAt = [0, pelvisBox.min.y + 0.1, pelvisBox.min.z + 0.1];
  const sizes = [[0.3, 0.3], [0.25, 0.25], [0.19, 0.19], [0.12, 0.12]];
  const tails = [];
  for (let i = 0; i < 3; i++) {
    const part = make({ id: `tail${i + 1}`, parent: i ? `tail${i}` : 'pelvis', label: ['Tail, root', 'Tail, middle', 'Tail, tip'][i], explode: [0, -0.3, -0.15], note: ['The heavy first joint of his tail. It balances the weight of the neck and head.', 'Middle tail joint.', 'Last tail joint, ending in a bronze blade.'][i] }, tailAt[0], tailAt[1] - TL * i, tailAt[2]);
    const seg = segment(m, TL, sizes[i], sizes[i + 1], i % 2 ? m.armor2 : m.armor, 0.2 - i * 0.04);
    // built standing up; turned over so it hangs, keeping its fin on his back side
    for (const key of ['shell', 'fin', 'joint', 'core']) {
      if (!seg[key]) continue;
      seg[key] = group([seg[key]]);
      seg[key].rotation.z = Math.PI;
    }
    fill(part, seg, { shell: 'Tail shell', fin: 'Tail fin', joint: 'Tail joint' });
    if (i === 2) part.add('Tail blade', slab([[-0.07, -TL + 0.06], [-0.26, -TL - 0.12], [-0.02, -TL - 0.56], [0.2, -TL - 0.1], [0.06, -TL + 0.06]], 0.04, m.trim, 0, 0.01), [0, -0.4, 0]);
    tails.push(part);
  }
  return { jaw, head, tails };
}

// The Drake's own idle life, on top of the form's pose: the head follows the pointer and sweeps
// in Scan, the neck breathes, the jaw opens when he burns or roars, and the tail sways.
// His neck and tail joints keep the axes of his chest and hips, and as the Drake those lie on
// their front: x nods (positive down), z turns him left and right.
//   k      0..1 how far he is the Drake
//   look   { x, y } -1..1 where he is looking     sweep  -1..1 the Scan sweep
//   burn   0..1 boosters or weapons lit           gait   0..1 how hard he is walking
//   roar   0..1 jaw wide, head up                 sway   how much his tail swings
//   lash   0..1 the tail whips hard (combat)      low    0..1 head held down (standby, stalking)
export function animateDrake(drake, forms, { k, time, look, sweep, burn, gait, sway, roar = 0, lash = 0, low = 0 }) {
  if (!drake) return;
  const open = 0.05 + 0.04 * Math.sin(time * 1.3) + 0.42 * burn + 0.6 * roar;
  if (drake.jawPart) forms.nudge(drake.jawPart, k * open, 0, 0);
  else drake.jaw.rotation.x = k * open;
  if (k < 0.01) return;
  const breath = Math.sin(time * 1.25);
  const turn = look.x * 0.22 + sweep * 0.3;
  forms.nudge('neck1', k * (breath * 0.015 * sway - 0.1 * burn - 0.1 * roar + 0.22 * low), 0, -k * turn);
  forms.nudge('neck2', k * (breath * 0.012 * sway - 0.05 * roar + 0.12 * low), 0, -k * (look.x * 0.26 + sweep * 0.35));
  forms.nudge('drakehead', k * (-look.y * 0.16 - 0.08 * burn - 0.12 * roar + 0.1 * low), 0, -k * (look.x * 0.3 + sweep * 0.4));
  for (let i = 0; i < 3; i++) {
    const rate = 1.1 + gait * 3 + lash * 4;
    const w = Math.sin(time * rate - i * 0.9);
    forms.nudge(`tail${i + 1}`, k * (0.03 * Math.sin(time * 0.7 - i) * sway - 0.08 * lash), 0, k * w * (0.1 + 0.05 * i) * (0.6 + 0.4 * sway + gait + 1.4 * lash));
  }
}

// ---- the Drake's own moves ------------------------------------------------------------------
// What each state does as the Drake (STATES[id].drake in config.js), on top of his stance:
// rearing up to roar (Overdrive), snapping bites (Combat), plasma breath (Onslaught), the eye beam
// (Scan), lying down with the tail curled (Standby), and dust under his feet as he walks.
const Z = new THREE.Vector3(0, 0, 1);
const env = (t, a, b, c, d) => (t <= a || t >= d ? 0 : t < b ? smooth((t - a) / (b - a)) : t <= c ? 1 : 1 - smooth((t - c) / (d - c)));
function smooth(x) {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
}

export class DrakeActor {
  constructor({ rig, forms, effects, arsenal, stage, audio, paint }) {
    Object.assign(this, { rig, forms, effects, arsenal, stage, audio, paint });
    this.mouth = new THREE.Vector3();
    this.aim = new THREE.Vector3();
    this.local = null; // where the mouth is, and which way it faces, in the head's own frame
    this.clock = { rear: 0, snap: 0 };
    this.rearK = 0;
    this.roar = 0;
    this.bite = 0;
    this.roared = false;
    this.bit = false;
    this.step = 0;
    this.v = new THREE.Vector3();
    this.w = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    this.box = new THREE.Box3();
    // the eye beam: a fan of light from his eyes down the ground in front of him
    this.beam = effects.fanBeam ? effects.fanBeam(5, 0.3) : null;
    if (this.beam) this.beam.visible = false;
    this.light = new THREE.PointLight('#ffffff', 0, 7, 2);
    stage.scene.add(this.light);
  }

  // Find the tip of his jaw and which way it faces, once he has his head out.
  measure() {
    const head = this.rig.get('drakehead');
    const jaw = this.rig.get('drakejaw') || head;
    if (!head || !head.pivot.visible || head.pivot.scale.x < 0.99) return false;
    this.rig.root.updateMatrixWorld(true);
    const fwd = this.w.set(Math.sin(this.rig.root.rotation.y), 0, Math.cos(this.rig.root.rotation.y));
    // the point of his jaw that is furthest forward
    let best = -Infinity;
    const p = new THREE.Vector3();
    jaw.body.traverse((o) => {
      if (!o.isMesh) return;
      const pos = o.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i += 7) {
        p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        const d = p.dot(fwd);
        if (d > best) {
          best = d;
          this.v.copy(p);
        }
      }
    });
    const inv = head.pivot.matrixWorld.clone().invert();
    const at = this.v.clone().applyMatrix4(inv);
    at.addScaledVector(new THREE.Vector3().copy(fwd).transformDirection(inv), -0.1); // just inside the lips
    const dir = fwd.clone().transformDirection(inv);
    this.local = { at, dir };
    return true;
  }

  // ctx: { k (0..1 how far he is the Drake), st (the state as the Drake), cur (behaviour.cur),
  //        walker, active (he is the Drake and not changing), time }
  // Returns { tilt: radians to rear him up by, roar, bite } for the page to apply.
  update(dt, ctx) {
    const { k, st, cur, walker, active, time } = ctx;
    const f = this.forms;
    if (!active) {
      this.rearK = this.roar = this.bite = 0;
      this.clock.rear = this.clock.snap = 0;
      if (this.beam) this.beam.visible = false;
      this.light.intensity = 0;
      if (!this.rig.get('drakehead')?.pivot.visible) this.local = null;
      return { tilt: 0, roar: 0, bite: 0, mouth: null };
    }
    if (!this.local && !this.measure()) return { tilt: 0, roar: 0, bite: 0, mouth: null };
    const head = this.rig.get('drakehead').pivot;
    head.updateWorldMatrix(true, false);
    this.mouth.copy(this.local.at).applyMatrix4(head.matrixWorld);
    this.aim.copy(this.local.dir).transformDirection(head.matrixWorld);
    const glowC = this.paint.mats.glow.emissive;

    // ---- rearing up to roar (Overdrive) ----
    let rear = 0;
    if (st.rear) {
      this.clock.rear += dt;
      const t = this.clock.rear % st.rear;
      rear = env(t, 0.2, 0.75, 2.0, 2.6);
      this.roar = env(t, 0.65, 0.8, 1.9, 2.15);
      if (this.roar > 0.5 && !this.roared) {
        this.roared = true;
        // the roar: rings of force out of his jaw, a flash, a shake and a deep engine howl
        this.q.setFromUnitVectors(Z, this.aim);
        for (let i = 0; i < 3; i++) this.effects.ring(this.v.copy(this.mouth).addScaledVector(this.aim, 0.4 + i * 0.7), 1.2 + i * 0.9, 0.5 + i * 0.12, false, this.q);
        this.effects.kick(this.mouth, 0.14, 1.4);
        this.audio?.play('turbo_ignite', { gain: 0.8, rate: 0.55 });
      }
      if (this.roared && t > 2.55 && rear < 0.05) {
        this.roared = false;
        // front paws back down: a thump and dust
        for (const side of ['l', 'r']) this.dust(this.rig.get(`hand_${side}`), 10);
        this.effects.kick(this.mouth, 0.06, 0);
        this.audio?.play('footstep', { gain: 0.9, rate: 0.8 });
      }
      if (this.roar > 0.05) for (let i = 0; i < 4; i++) this.puff(this.aim, 6, 0.5 * this.roar, glowC);
    } else {
      this.clock.rear = 0;
      this.roar = 0;
      this.roared = false;
    }
    this.rearK = rear;
    if (rear > 0.001) {
      // the body tips back about his hips; his hind legs stay planted and his front paws claw the air
      for (const side of ['l', 'r']) {
        f.nudge(`thigh_${side}`, 0.5 * rear, 0, 0);
        f.nudge(`boot_${side}`, 0.12 * rear, 0, 0);
        f.nudge(`shoulder_${side}`, -0.7 * rear + 0.22 * rear * Math.sin(time * 7 + (side === 'l' ? 0 : 1.6)), 0, 0);
        f.nudge(`forearm_${side}`, -0.8 * rear, 0, 0);
        f.nudge(`hand_${side}`, -0.3 * rear, 0, 0);
      }
      // the neck stays up and the head level as his body tips back, so he roars out, not at the sky
      f.nudge('neck1', 0.32 * rear, 0, 0);
      f.nudge('drakehead', 0.12 * rear, 0, 0);
    }

    // ---- a snapping bite (Combat) ----
    if (st.snap) {
      this.clock.snap += dt;
      const t = this.clock.snap % st.snap;
      const lunge = env(t, 0, 0.16, 0.24, 0.5);
      this.bite = env(t, 0.02, 0.12, 0.16, 0.24);
      f.nudge('neck1', 0.22 * lunge, 0, 0);
      f.nudge('neck2', 0.18 * lunge, 0, 0);
      f.nudge('drakehead', -0.2 * lunge, 0, 0);
      if (t > 0.22 && t < 0.3 && !this.bit) {
        this.bit = true;
        this.effects.spark(this.mouth, 26);
        this.effects.kick(this.mouth, 0.05, 0.8);
        this.audio?.play('lock', { gain: 0.7, rate: 0.7 });
      }
      if (t > 0.4) this.bit = false;
    } else {
      this.clock.snap = 0;
      this.bite = 0;
    }

    // ---- plasma breath (Onslaught) ----
    const br = cur.breath * k;
    if (br > 0.05 && this.arsenal) {
      for (let i = 0; i < 7; i++) this.puff(this.aim, 15, br, glowC);
      this.light.position.copy(this.mouth).addScaledVector(this.aim, 1.2);
      this.light.color.copy(glowC);
      this.light.intensity = br * (2.5 + Math.random() * 1.5);
    } else this.light.intensity = Math.max(0, this.light.intensity - dt * 20);

    // ---- the eye beam (Scan) ----
    if (this.beam) {
      const kb = cur.scan * k * (1 - br);
      this.beam.visible = kb > 0.02;
      if (this.beam.visible) {
        this.beam.position.copy(this.mouth).addScaledVector(this.aim, -0.35);
        this.beam.position.y += 0.18;
        this.q.setFromUnitVectors(Z, this.v.copy(this.aim).setY(0).normalize());
        this.beam.quaternion.copy(this.q);
        const u = this.beam.material.uniforms;
        u.uColor.value.copy(glowC);
        u.uTime.value = time;
        u.uPower.value = kb * 1.3;
      }
    }

    // ---- tail curled round him (Standby) ----
    if (cur.curl > 0.01) for (let i = 0; i < 3; i++) f.nudge(`tail${i + 1}`, 0.06 * cur.curl, 0, (0.28 + 0.12 * i) * cur.curl * k);

    // ---- dust under his feet as he walks ----
    if (walker.gait > 0.15) {
      const n = Math.floor(walker.phase / Math.PI);
      if (n !== this.step) {
        this.step = n;
        const even = n % 2 === 0;
        // a trot: one front paw and the hind foot on the other side land together
        this.dust(this.rig.get(even ? 'hand_l' : 'hand_r'), 4 + walker.boost * 6);
        this.dust(this.rig.get(even ? 'boot_r' : 'boot_l'), 4 + walker.boost * 6);
      }
    }
    return { tilt: -0.46 * rear, roar: this.roar, bite: this.bite, mouth: this.mouth, aim: this.aim };
  }

  // a puff of dust off the ground under a foot
  dust(part, n) {
    if (!part || !this.arsenal?.smoke) return;
    this.box.setFromObject(part.body).getCenter(this.v);
    this.v.y = Math.max(0.05, this.box.min.y + 0.04);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 0.4 + Math.random() * 0.9;
      this.arsenal.smoke.add(this.v, Math.cos(a) * s, 0.15 + Math.random() * 0.3, Math.sin(a) * s, DUST, 0.22, 0.12, 0.55 + Math.random() * 0.3, 0.7 + Math.random() * 0.6, -0.3);
    }
  }

  // plasma out of his jaw: hot specks thrown along `dir`
  puff(dir, speed, power, color) {
    const g = this.arsenal?.glow;
    if (!g) return;
    const j = 0.18 * speed;
    const vx = dir.x * speed + (Math.random() - 0.5) * j;
    const vy = dir.y * speed + (Math.random() - 0.5) * j;
    const vz = dir.z * speed + (Math.random() - 0.5) * j;
    const c = Math.random() < 0.35 ? HOT : color;
    g.add(this.mouth, vx, vy, vz, c, 0.9 * power, 0.08, 0.5 + Math.random() * 0.4, 0.28 + Math.random() * 0.22);
  }
}
const DUST = new THREE.Color('#6b6f78');
const HOT = new THREE.Color('#f4fbff');
