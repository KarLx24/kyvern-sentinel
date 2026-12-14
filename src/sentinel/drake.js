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
// in Scan, the neck breathes, the jaw opens when he burns, and the tail sways.
//   k      0..1 how far he is the Drake
//   look   { x, y } -1..1 where he is looking     sweep  -1..1 the Scan sweep
//   burn   0..1 boosters or weapons lit           gait   0..1 how hard he is walking
export function animateDrake(drake, forms, { k, time, look, sweep, burn, gait, sway }) {
  if (!drake) return;
  drake.jaw.rotation.x = k * (0.05 + 0.04 * Math.sin(time * 1.3) + 0.42 * burn);
  if (k < 0.01) return;
  const breath = Math.sin(time * 1.25);
  forms.nudge('neck1', k * (breath * 0.015 * sway - 0.1 * burn), k * (look.x * 0.22 + sweep * 0.3), 0);
  forms.nudge('neck2', k * (breath * 0.012 * sway), k * (look.x * 0.26 + sweep * 0.35), 0);
  forms.nudge('drakehead', k * (look.y * 0.22 - 0.12 * burn), k * (look.x * 0.3 + sweep * 0.4), 0);
  for (let i = 0; i < 3; i++) {
    const w = Math.sin(time * (1.1 + gait * 3) - i * 0.9);
    forms.nudge(`tail${i + 1}`, k * 0.03 * Math.sin(time * 0.7 - i) * sway, 0, k * w * (0.1 + 0.05 * i) * (0.6 + 0.4 * sway + gait));
  }
}
