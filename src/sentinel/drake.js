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
import { burnFlame } from './arsenal.js';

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
  if (rig.get('neck1')) return { jawPart: 'drakejaw', head: rig.get('drakehead'), gun: rig.get('drakegun'), tails: [1, 2, 3].map((i) => rig.get(`tail${i}`)) };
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
//   lash   0..1 the tail swings wide (combat)    low    0..1 head held down (standby, stalking)
//   run    0..1 galloping: neck reaches forward, the tail streams out behind as a counterweight
//   stride the gait's phase (radians), so the neck and tail move with the gallop
//   gun    0..1 the mouth gun out (Onslaught): the jaw opens to a set gape and the gun drops into it
export function animateDrake(drake, forms, { k, time, look, sweep, burn, gait, sway, roar = 0, lash = 0, low = 0, run = 0, stride = 0, gun = 0 }) {
  if (!drake) return;
  let open = 0.05 + 0.04 * Math.sin(time * 1.3) + 0.42 * burn + 0.6 * roar;
  open += (GUN.gape + 0.03 * Math.sin(time * 2.1) - open) * gun; // a steady gape, wide enough to show the gun
  if (drake.jawPart) forms.nudge(drake.jawPart, k * open, 0, 0);
  else drake.jaw.rotation.x = k * open;
  // The gun (Karl: literally inside his mouth, not on the snout). It lies folded in the skull, and
  // when it comes out it tips down by half the jaw's angle and drops into the gap, so it sits in
  // the middle of the open mouth, between the upper teeth and the lower jaw, and slides forward
  // to just behind the front teeth.
  if (drake.gun) {
    const half = (k * open * gun) / 2;
    forms.nudge('drakegun', half, 0, 0);
    const c = Math.cos(half), s = Math.sin(half);
    const fwd = GUN.slide * gun, down = GUN.drop * gun;
    // forward is +y and down (toward the jaw) is +z in the head's frame, both turned by `half`
    drake.gun.offset.set(0, fwd * c - down * s, fwd * s + down * c);
  }
  if (k < 0.01) return;
  const breath = Math.sin(time * 1.25);
  const calm = 1 - run;
  const turn = (look.x * 0.22 + sweep * 0.3) * calm;
  // at the gallop the neck reaches out level and pumps with the stride, the head stays steady
  const pump = run * Math.cos(stride) * 0.07;
  forms.nudge('neck1', k * (breath * 0.015 * sway - 0.1 * burn - 0.1 * roar + 0.22 * low + 0.5 * run + pump), 0, -k * turn);
  forms.nudge('neck2', k * (breath * 0.012 * sway - 0.05 * roar + 0.12 * low - 0.06 * run - pump * 0.6), 0, -k * (look.x * 0.26 + sweep * 0.35) * calm);
  forms.nudge('drakehead', k * (-look.y * 0.16 * calm - 0.08 * burn - 0.12 * roar + 0.1 * low - 0.3 * run - pump * 0.5), 0, -k * (look.x * 0.3 + sweep * 0.4) * calm);
  // The tail is heavy (Karl: slow, heavy movement, no shaking). One slow wave runs down it, each
  // joint a beat behind the one before, and it lingers at the end of each swing before it comes
  // back, as a weight would. In combat the sweeps get wider, not faster; walking adds a little.
  const rate = 0.75 + 0.35 * gait * calm + 0.1 * lash;
  for (let i = 0; i < 3; i++) {
    const x = Math.sin(time * rate - i * 0.85);
    const w = Math.sign(x) * Math.pow(Math.abs(x), 0.7);
    const lift = 0.03 * Math.sin(time * rate * 0.5 - i) * sway - 0.05 * lash;
    // at the gallop it streams straight back and rises and falls with the stride
    const gallop = run * (-0.08 + 0.06 * Math.sin(stride - 1.2 - i * 0.6));
    forms.nudge(`tail${i + 1}`, k * (lift * calm + gallop), 0, k * w * (0.11 + 0.06 * i) * (0.55 + 0.35 * sway + 0.4 * gait + 1.1 * lash) * (1 - 0.8 * run));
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
    // the burner in the tip of his tail: it never goes out, and burns in the flame colour picked
    this.burner = null;
    // fire breath (Onslaught): a long flame out of the gun that slides out of his mouth
    this.breath = burnFlame();
    this.breath.visible = false;
    stage.scene.add(this.breath);
    this.gunOut = 0;
    this.gunAt = new THREE.Vector3();
    this.flick = 0;
  }

  // The tail burner: a nozzle flame on the end of the last tail joint, pointing on down the tail.
  // It rides on the joint, so it folds away with the tail and comes out with it.
  fitTail() {
    const t2 = this.rig.get('tail2');
    const t3 = this.rig.get('tail3');
    if (!t3 || !t2) return null;
    this.rig.root.updateMatrixWorld(true);
    const a = new THREE.Vector3().setFromMatrixPosition(t2.pivot.matrixWorld);
    const b = new THREE.Vector3().setFromMatrixPosition(t3.pivot.matrixWorld);
    // the burner's axis in the joint's own frame: the model's (tools/drake_build.py prints it),
    // or for the coded model the line from the middle tail joint on through this one
    const inv = t3.pivot.matrixWorld.clone().invert();
    const ldir = (this.rig.get('drakegun') ? BURNER.dir.clone() : b.clone().sub(a).normalize().transformDirection(inv)).normalize();
    // the end of the tail: the points furthest along that axis, averaged, so the flame sits in
    // the middle of the bell
    const p = new THREE.Vector3();
    const pts = [];
    let best = -Infinity;
    t3.body.updateWorldMatrix(true, true);
    t3.body.traverse((o) => {
      if (!o.isMesh) return;
      const pos = o.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv);
        const d = p.dot(ldir);
        if (d > best - 0.03) {
          if (d > best) best = d;
          pts.push(p.clone());
        }
      }
    });
    const rim = pts.filter((q) => q.dot(ldir) > best - 0.03);
    const at = rim.reduce((s2, q) => s2.add(q), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, rim.length));
    const g = new THREE.Group();
    g.position.copy(at);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), ldir);
    const outer = burnFlame();
    const inner = burnFlame();
    inner.material.uniforms.uWhite.value = 1.4;
    outer.material.uniforms.uWhite.value = 0.35;
    g.add(outer, inner);
    t3.pivot.add(g);
    return { g, outer, inner, scale: Math.max(0.5, t3.pivot.scale.x) };
  }

  // the tail burner and the breath, every frame, whatever he is doing; colours from the flame picker
  burn(dt, time, k, cur) {
    const fl = this.arsenal?.flame;
    const t3 = this.rig.get('tail3');
    const out = t3 && t3.pivot.visible && t3.pivot.scale.x > 0.2;
    if (out && !this.burner) this.burner = this.fitTail();
    if (!this.burner) return;
    const { outer, inner } = this.burner;
    // a steady burn that breathes slowly, a little hotter in a fight, low and blue-dim in standby
    const level = (0.55 + 0.1 * Math.sin(time * 2.3) + 0.04 * Math.sin(time * 13.7)) * (1 + 0.5 * cur.lash + 0.6 * cur.breath + 0.4 * cur.beat) * (1 - 0.55 * cur.curl);
    const s = Math.max(1e-3, k);
    outer.scale.set(0.12 * s, 0.12 * s, (0.75 + 0.25 * level) * s);
    inner.scale.set(0.055 * s, 0.055 * s, (0.4 + 0.12 * level) * s);
    for (const [m, p] of [[outer, 0.75], [inner, 1]]) {
      const u = m.material.uniforms;
      if (fl) {
        u.uColor.value.copy(fl.body);
        u.uTip.value.copy(fl.tip);
        u.uCore.value.copy(fl.core);
      }
      u.uTime.value = time;
      u.uPower.value = level * p * Math.min(1, k * 1.5);
      u.uHot.value = 0.3 + 0.4 * cur.lash;
    }
    outer.visible = inner.visible = k > 0.05;
    // the odd spark off the end
    this.flick += dt * (2 + 6 * cur.lash);
    if (this.flick > 1 && k > 0.5 && this.arsenal?.glow && fl) {
      this.flick = 0;
      outer.getWorldPosition(this.v);
      this.w.set(0, 0, -1).transformDirection(outer.matrixWorld);
      this.arsenal.glow.add(this.v, this.w.x * 1.6 + (Math.random() - 0.5), this.w.y * 1.6 + Math.random() * 0.6, this.w.z * 1.6 + (Math.random() - 0.5), Math.random() < 0.4 ? HOT : fl.body, 0.8, 0.05, 0.16, 0.3 + Math.random() * 0.3, -1.5);
    }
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
    this.burn(dt, time, k, cur);
    if (!active) {
      this.rearK = this.roar = this.bite = 0;
      this.clock.rear = this.clock.snap = 0;
      if (this.beam) this.beam.visible = false;
      this.breath.visible = false;
      this.gunOut = 0;
      const gun = this.rig.get('drakegun');
      if (gun) gun.offset.set(0, 0, 0);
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

    // ---- the mouth gun and fire breath (Onslaught) ----
    // A gun slides out of the back of his mouth to the middle of his jaws, and breathes fire in the
    // flame colour picked: a long burning jet, sparks and embers thrown out ahead, heat and light.
    const br = cur.breath * k;
    const gun = this.rig.get('drakegun');
    this.gunOut += ((br > 0.3 ? 1 : 0) - this.gunOut) * (1 - Math.exp(-(br > 0.3 ? 5 : 3) * dt));
    const fl = this.arsenal?.flame;
    const fireC = fl ? fl.body : glowC;
    if (gun) {
      // the gun's own forward line in the head's frame is the head's: the measure's `dir`
      // animateDrake seats it in the mouth (see GUN); this frame's fire comes from where it is
      gun.pivot.updateWorldMatrix(true, false);
      this.gunAt.copy(GUN.muzzle).applyMatrix4(gun.pivot.matrixWorld);
      this.aim.copy(GUN.axis).transformDirection(gun.pivot.matrixWorld); // the fire goes where the barrel points
    } else this.gunAt.copy(this.mouth);
    const fire = br * this.gunOut * (0.82 + 0.18 * Math.sin(time * 9) * Math.sin(time * 4.1));
    this.breath.visible = fire > 0.02;
    if (this.breath.visible) {
      this.breath.position.copy(this.gunAt);
      this.breath.quaternion.setFromUnitVectors(this.v.set(0, 0, -1), this.aim);
      const len = 2.2 + 1.4 * fire;
      this.breath.scale.set(0.05 + 0.03 * fire, 0.05 + 0.03 * fire, len);
      const u = this.breath.material.uniforms;
      if (fl) {
        u.uColor.value.copy(fl.body);
        u.uTip.value.copy(fl.tip);
        u.uCore.value.copy(fl.core);
      }
      u.uTime.value = time;
      u.uPower.value = fire;
      u.uHot.value = 0.8;
      u.uWhite.value = 0.6;
      // the fire rolls on past the jet: hot specks, embers falling and dark smoke above it
      const save = this.mouth.clone();
      this.mouth.copy(this.gunAt);
      for (let i = 0; i < 7; i++) this.puff(this.aim, 7 + Math.random() * 6, fire, fireC, 1.7);
      this.mouth.copy(save);
      if (this.arsenal?.smoke && Math.random() < 0.5) {
        this.v.copy(this.gunAt).addScaledVector(this.aim, len * (0.6 + Math.random() * 0.4));
        this.arsenal.smoke.add(this.v, this.aim.x * 2, 0.9 + Math.random() * 0.6, this.aim.z * 2, SOOT, 0.22 * fire, 0.3, 1.2 + Math.random() * 0.6, 1 + Math.random() * 0.6, 0.4);
      }
      this.light.position.copy(this.gunAt).addScaledVector(this.aim, 1.4);
      this.light.color.copy(fireC);
      this.light.intensity = fire * (4 + Math.random() * 2);
      if (Math.random() < dt * 3) this.effects.kick(this.gunAt, 0.03 * fire, 0);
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

    // ---- curled up asleep (Standby) ----
    // Not sitting: he lies flat, his neck curls round so his head rests beside his flank, and his
    // tail wraps round the front to meet it. He breathes slowly, and the tail burner burns low.
    const c = cur.curl * k;
    if (c > 0.01) {
      const sleep = Math.sin(time * 0.8);
      f.nudge('neck1', 0.06 * c, 0, COIL.neck[0] * c);
      f.nudge('neck2', 0.1 * c, 0, COIL.neck[1] * c);
      f.nudge('drakehead', (0.12 + 0.02 * sleep) * c, 0, COIL.neck[2] * c);
      for (let i = 0; i < 3; i++) f.nudge(`tail${i + 1}`, 0.03 * c, 0, COIL.tail[i] * c);
      f.nudge('abdomen', 0.015 * sleep * c, 0, 0);
      f.nudge('chest', 0.012 * sleep * c, 0, 0);
    }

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
  puff(dir, speed, power, color, grow = 1) {
    const g = this.arsenal?.glow;
    if (!g) return;
    const j = 0.18 * speed;
    const vx = dir.x * speed + (Math.random() - 0.5) * j;
    const vy = dir.y * speed + (Math.random() - 0.5) * j;
    const vz = dir.z * speed + (Math.random() - 0.5) * j;
    const c = Math.random() < 0.35 ? HOT : color;
    g.add(this.mouth, vx, vy, vz, c, 0.9 * power, 0.08, (0.5 + Math.random() * 0.4) * grow, 0.28 + Math.random() * 0.22);
  }
}
// how far each neck and tail joint turns to curl him up (radians, about his up axis)
// the tail burner's axis in the last tail joint's frame, and the mouth gun's slide and muzzle in
// its own frame (glTF axes, from tools/drake_build.py)
const BURNER = { dir: new THREE.Vector3(0.301, -0.89, -0.343) };
// The mouth gun, in its own frame: the barrel's line and its muzzle. In Onslaught the jaw opens to
// `gape` (radians), and the gun tips down by half of that, drops `drop` toward the jaw and slides
// `slide` forward, in head units, so it sits in the open mouth behind the front teeth.
const GUN = { axis: new THREE.Vector3(0, 0.611, 0.109), muzzle: new THREE.Vector3(0, 0.611, 0.109), gape: 0.62, drop: 0.22, slide: 0.18 };
const COIL = { neck: [-0.55, -0.7, -0.55], tail: [0.45, 0.6, 0.7] };
const DUST = new THREE.Color('#6b6f78');
const HOT = new THREE.Color('#f4fbff');
const SOOT = new THREE.Color('#2b2d33');
