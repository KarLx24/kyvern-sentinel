// The Blender-built Sentinel (models/sentinel.glb, made by tools/build_sentinel.py).
//
// The file keeps Blender's joints as named nodes (pelvis, thigh_L, knee_L ...). This turns each
// joint into a rig part, so the Blender model gets everything the coded one has: click to open,
// teardown, forms, folding wings, walking and colour lines.
import * as THREE from 'three';
import { SECTIONS, attachWings } from './model.js';

const HEIGHT = 3.67; // how tall he stands on the page, crest to sole
const HEAD = 0.85; // the Halo helmet is drawn big; this shrinks the whole head (and halo) toward the neck
// His build: the Blender armour is heavy, so each part is trimmed. Numbers scale a part's own shell
// [across, along, front-to-back] (one number = across and front-to-back); `span` and `hips` pull the
// shoulder and hip joints in, `legs` and `arms` lengthen the limbs. Athletic, not skinny: the chest,
// shoulders and forearms stay big, the hips go narrow, the waist stays straight.
const BUILD = {
  chest: [0.94, 1, 0.86], abdomen: 0.84, pelvis: 0.8, core: 0.92, prow: 0.9,
  shoulder: 0.9, pauldron: 0.88, upperarm: 0.84, forearm: 0.9, hand: 0.95,
  thigh: 0.8, knee: 0.82, boot: 0.9,
  // the Drake's limb armour sits on the limb's own joint, so it takes the same trim as the limb
  dshoulder: 0.88, darm: 0.84, dgreave: 0.9, dclaw: 0.95, dhaunch: 0.8, dshin: 0.82, dtoe: 0.9,
  span: 0.95, hips: 0.82, legs: 1.06, arms: 1.04,
};

// Blender material name -> paint role, so colour lines repaint him.
const ROLE = {
  'Armour black': 'armor', 'Armour gunmetal': 'armor2', 'Wing blade': 'armor2', 'Frame steel': 'frame',
  Bronze: 'trim', 'Marker red': 'mark', 'Seam cyan': 'glow', Core: 'core', 'Visor glass': 'visor',
};

// Joints in build order. `pivot` moves the joint to where the part really hinges (Blender units).
const CENTRE = [
  { id: 'pelvis', node: 'pelvis', label: 'Pelvis', section: 'torso', explode: [0, 0, 0], note: 'Hip block. Both legs and the waist hang from it.' },
  { id: 'abdomen', node: 'abdomen', parent: 'pelvis', label: 'Abdomen', section: 'torso', explode: [0, 0.26, 0], note: 'Waist joint with sliding plates.' },
  { id: 'chest', node: 'chest', parent: 'abdomen', label: 'Chest', section: 'torso', explode: [0, 0.3, 0], note: 'Rib cage, pectoral plates and the back pack.' },
  { id: 'core', node: 'core', parent: 'chest', label: 'Core', section: 'core', explode: [0, 0, 0.7], note: 'Reactor. Its light changes with what Kyvern is doing.' },
  { id: 'prow', node: 'prow', parent: 'chest', label: 'Prow', section: 'torso', explode: [0, 0, 0.6], stowed: true, note: 'Jet nose: hull, canopy, canards and chines. Folded inside the chest until he transforms.' },
  { id: 'helm', node: 'helm', parent: 'chest', label: 'Helm', section: 'helm', explode: [0, 0.45, 0], note: 'Head. Camera-aperture eyes under bronze brows, a light-line mouth, crown plates over a light seam, temple vents, wheel ears and a rear lens.' },
  // the Drake's own parts (tools/drake_build.py): folded away until the Drake form brings them out.
  // They are modelled in the Drake's pose, so his form turns the robot's joints and leaves these at rest.
  { id: 'spine', node: 'drake_spine', parent: 'abdomen', label: 'Spine section', section: 'torso', stowed: true, explode: [0, 0.1, -0.5], note: 'Three armoured collars that slide out between his waist and chest, so the Drake has a long body.' },
  { id: 'neck1', node: 'drake_neck1', parent: 'chest', label: 'Neck, lower', section: 'helm', stowed: true, explode: [0, 0.3, 0.2], note: 'Three neck collars and the collar ring. They rise out of his chest when the helm folds away.' },
  { id: 'neck2', node: 'drake_neck2', parent: 'neck1', label: 'Neck, upper', section: 'helm', stowed: true, explode: [0, 0.3, 0.2], note: 'Two neck collars. They carry the head and let it look round.' },
  { id: 'drakehead', node: 'drake_head', parent: 'neck2', label: 'Drake head', section: 'helm', stowed: true, explode: [0, 0.35, 0.45], note: 'Crest head: eyes sunk under a heavy brow, a cheekbone ledge, stepped muzzle plates, nostril vents, swept horns and a bronze crest.' },
  { id: 'drakejaw', node: 'drake_jaw', parent: 'drakehead', label: 'Drake jaw', section: 'helm', stowed: true, explode: [0, -0.3, 0.3], note: 'Lower jaw on its own hinge: bronze teeth, side guards and a chin guard.' },
  { id: 'tail1', node: 'drake_tail1', parent: 'pelvis', label: 'Tail, root', section: 'torso', stowed: true, explode: [0, -0.3, -0.15], note: 'The heavy first three tail collars. They balance the weight of the neck and head.' },
  { id: 'tail2', node: 'drake_tail2', parent: 'tail1', label: 'Tail, middle', section: 'torso', stowed: true, explode: [0, -0.3, -0.15], note: 'Three middle tail collars.' },
  { id: 'tail3', node: 'drake_tail3', parent: 'tail2', label: 'Tail, tip', section: 'torso', stowed: true, explode: [0, -0.3, -0.15], note: 'The last two collars and the tail burner: a bronze collar and a flared bell that burns all the time.' },
  { id: 'drakegun', node: 'drake_gun', parent: 'drakehead', label: 'Mouth gun', section: 'helm', stowed: true, explode: [0, 0.2, 0.5], note: 'A flame gun folded inside his skull: vented shroud, fins and a bronze muzzle. It slides out between his jaws in Onslaught and breathes fire.' },
];
const SIDE = [
  { id: 'shoulder', parent: 'chest', label: 'Shoulder', section: 'shoulders', explode: [0.5, 0.12, 0], note: 'Ball joint that carries the arm.' },
  { id: 'pauldron', parent: 'shoulder', label: 'Pauldron', section: 'shoulders', explode: [0.3, 0.32, 0], note: 'Shoulder armour over the joint.' },
  { id: 'upperarm', parent: 'shoulder', label: 'Upper arm', section: 'arms', explode: [0.12, -0.28, 0], note: 'Shells over the arm bone.' },
  { id: 'forearm', parent: 'upperarm', label: 'Forearm', section: 'arms', explode: [0.05, -0.3, 0], note: 'Elbow joint and gauntlet.' },
  { id: 'hand', parent: 'forearm', label: 'Hand', section: 'arms', explode: [0, -0.26, 0], note: 'Wrist and four-finger hand.' },
  { id: 'thigh', parent: 'pelvis', label: 'Thigh', section: 'legs', explode: [0.24, -0.34, 0], note: 'Hip joint in bronze, armour front and back.' },
  { id: 'knee', parent: 'thigh', label: 'Knee and shin', section: 'legs', explode: [0, -0.34, 0], note: 'Knee drum, shin shell with the bronze V, pistons behind.' },
  { id: 'boot', parent: 'knee', label: 'Boot', section: 'boots', explode: [0, -0.3, 0], note: 'Striker foot: a low wedge that splits into two bronze-edged toe blades, with a raked heel spur and a light line down each side.' },
  { id: 'nacelle', parent: 'pelvis', label: 'Engine pod', section: 'legs', explode: [0.4, 0, 0], stowed: true, note: 'Jet engine nacelle: shell, intake ring and tail fin. Folded away at the hip until he transforms.' },
  // the Drake's limb armour: rounded sleeves, shoulder domes, paws and talons (tools/drake_build.py)
  { id: 'dshoulder', node: 'drake_shoulder', parent: 'pauldron', label: 'Drake shoulder guard', section: 'shoulders', stowed: true, explode: [0.3, 0.3, 0], note: 'A domed guard over the shoulder block, for the Drake.' },
  { id: 'darm', node: 'drake_arm', parent: 'upperarm', label: 'Drake foreleg sleeve', section: 'arms', stowed: true, explode: [0.15, -0.2, 0], note: 'Lapped armour bands round the upper foreleg, open at the back so the mechanism shows.' },
  { id: 'dgreave', node: 'drake_greave', parent: 'forearm', label: 'Drake foreleg greave', section: 'arms', stowed: true, explode: [0.15, -0.2, 0], note: 'Rounded greave over the lower foreleg, with a raised rib and a light line.' },
  { id: 'dclaw', node: 'drake_claw', parent: 'hand', label: 'Drake forepaw', section: 'arms', stowed: true, explode: [0, -0.25, 0.1], note: 'A rounded paw over the fist: three curved talons, a dew claw and tendon ridges.' },
  { id: 'dhaunch', node: 'drake_haunch', parent: 'thigh', label: 'Drake haunch', section: 'legs', stowed: true, explode: [0.2, -0.2, 0], note: 'Rounded armour bands over the haunch.' },
  { id: 'dshin', node: 'drake_shin', parent: 'knee', label: 'Drake hind shin', section: 'legs', stowed: true, explode: [0.2, -0.2, 0], note: 'Lapped bands down the hind shin.' },
  { id: 'dtoe', node: 'drake_toe', parent: 'boot', label: 'Drake hind foot', section: 'boots', stowed: true, explode: [0, -0.25, 0.1], note: 'A rounded toe cap with three talons.' },
  { id: 'wingdrive', parent: 'chest', label: 'Wing drive', section: 'wings', explode: [0.4, 0.35, -0.45], pivot: [0.26, 0.42, 0.42], note: 'Arm and bronze spar that carry the fan, with four rotors.' },
];
const MINOR = /^(bolt|marker|seam|housing lug|.* bolt|.* pin|.* light)$/i;
// the loader turns Blender's "Bolt.015" into "Bolt015"; drop the copy number either way
const base = (name) => name.replace(/[._]?\d{3}$/, '').replace(/_/g, ' ');

export async function loadBlenderSentinel(url) {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/libs/meshopt_decoder.module.js'),
  ]);
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
}

export function buildFromBlender(rig, mats, gltf) {
  for (const s of SECTIONS) rig.section(s);
  // Blender builds him at his own size; scale him to the page and put the hips where they land.
  const src = new THREE.Group();
  src.add(gltf.scene);
  // measured on the robot alone: the Drake's folded-away parts stand outside him at rest
  const drakeNodes = [];
  gltf.scene.traverse((o) => /^drake_/.test(o.name) && !/^drake_/.test(o.parent?.name || '') && drakeNodes.push(o));
  const homes = drakeNodes.map((o) => [o, o.parent]);
  for (const o of drakeNodes) o.removeFromParent();
  src.scale.setScalar(HEIGHT / new THREE.Box3().setFromObject(gltf.scene).getSize(new THREE.Vector3()).y);
  for (const [o, p] of homes) p.add(o);
  src.updateMatrixWorld(true);
  rig.tilt.position.set(0, gltf.scene.getObjectByName('pelvis').getWorldPosition(new THREE.Vector3()).y, 0);
  rig.root.updateMatrixWorld(true);

  const nodes = {};
  gltf.scene.traverse((o) => (nodes[o.name] = o));
  const m4 = new THREE.Matrix4();
  const box = new THREE.Box3();
  const handles = { feathers: [], orbit: [], reactor: new THREE.Object3D() };

  // Make a rig part whose joint sits exactly where `world` says, whatever its parent is doing.
  const makePart = (def, world) => {
    const part = rig.part({ ...def, at: [0, 0, 0] });
    const holder = new THREE.Group();
    const into = part.pivot.parent;
    into.updateMatrixWorld(true);
    m4.copy(into.matrixWorld).invert().multiply(world).decompose(holder.position, holder.quaternion, holder.scale);
    into.add(holder);
    holder.add(part.pivot);
    holder.updateMatrixWorld(true);
    return part;
  };

  // Move a joint's meshes into the part as named pieces. Bolts, markers and seam lights
  // ride with the nearest plate so they never float off on their own.
  const fill = (part, meshes) => {
    const groups = new Map();
    const centre = (o, out) => box.setFromObject(o).getCenter(out);
    const majors = meshes.filter((o) => !MINOR.test(base(o.name)));
    for (const o of majors) {
      const name = base(o.name);
      if (!groups.has(name)) {
        const g = new THREE.Group();
        part.body.add(g);
        g.updateMatrixWorld(true);
        groups.set(name, g);
      }
    }
    const spots = majors.map((o) => ({ g: groups.get(base(o.name)), c: centre(o, new THREE.Vector3()) }));
    const c = new THREE.Vector3();
    for (const o of meshes) {
      let g = groups.get(base(o.name));
      if (!g) {
        centre(o, c);
        g = spots.reduce((best, s) => (s.c.distanceToSquared(c) < best.d ? { d: s.c.distanceToSquared(c), g: s.g } : best), { d: Infinity, g: null }).g;
      }
      const role = ROLE[o.material && o.material.name];
      if (role) o.material = mats[role];
      g.attach(o);
    }
    // each piece travels away from the middle of its part when the part is opened
    const mid = part.body.worldToLocal(box.setFromObject(part.body).getCenter(new THREE.Vector3()));
    for (const [name, g] of groups) {
      const dir = part.body.worldToLocal(centre(g, new THREE.Vector3())).sub(mid);
      const len = dir.length();
      part.add(name, g, len > 0.03 ? dir.multiplyScalar((0.42 + Math.min(0.3, len)) / len) : [0, 0, 0]);
    }
  };
  const meshesOf = (node) => node.children.filter((o) => o.isMesh);

  for (const def of CENTRE) fill(makePart(def, nodes[def.node].matrixWorld), meshesOf(nodes[def.node]));

  for (const side of ['l', 'r']) {
    const S = side.toUpperCase();
    for (const d of SIDE) {
      const node = nodes[`${d.node || d.id}_${S}`];
      if (!node) continue; // an older model without this part
      const world = new THREE.Matrix4().copy(node.matrixWorld);
      if (d.pivot) world.multiply(m4.makeTranslation(d.pivot[0], d.pivot[2], -d.pivot[1])); // Blender xyz -> page x, z, -y
      const parent = CENTRE.some((c) => c.id === d.parent) ? d.parent : `${d.parent}_${side}`;
      fill(makePart({ ...d, id: `${d.id}_${side}`, label: `${d.label} ${S}`, parent }, world), meshesOf(node));
    }
    // the nine blades share one pivot at the rotor; each stays its own piece so it can fan
    const first = nodes[`blade_${S}_1`];
    const world = new THREE.Matrix4().copy(first.parent.matrixWorld).multiply(m4.makeTranslation(first.position.x, first.position.y, first.position.z));
    const blades = makePart({ id: `blades_${side}`, parent: `wingdrive_${side}`, label: `Wing blades ${S}`, section: 'wings', explode: [0.4, -0.08, -0.1], note: 'Nine blades on one pivot. Each has its own edge light.' }, world);
    const set = [];
    for (let i = 1; nodes[`blade_${S}_${i}`]; i++) {
      const blade = nodes[`blade_${S}_${i}`];
      blade.traverse((o) => {
        const role = o.isMesh && ROLE[o.material.name];
        if (role) o.material = mats[role];
      });
      blades.body.attach(blade);
      const a = blade.rotation.z;
      blades.add(`Blade ${i}`, blade, [Math.cos(a) * 0.45, Math.sin(a) * 0.45, -i * 0.025]);
      set.push(blade);
    }
    handles.feathers.push(set);
  }

  // The page spins the rings and pulses the reactor by setting their transform, and the file
  // keeps its own scale on each mesh, so each one gets a wrapper to animate instead.
  const wrap = (o) => {
    const g = new THREE.Group();
    g.position.copy(o.position);
    o.parent.add(g);
    o.position.set(0, 0, 0);
    g.add(o);
    return g;
  };
  const found = [];
  rig.root.traverse((o) => o.isMesh && /^(Orbit ring|Reactor$)/.test(o.name) && found.push(o));
  for (const o of found) {
    if (o.name === 'Reactor') handles.reactor = wrap(o);
    else handles.orbit.push(wrap(o));
  }
  // Remember where every point sat in the rest pose, in Blender's units, for the wear marks.
  const rest = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const unscale = new THREE.Matrix4().copy(src.matrixWorld).invert();
  rig.root.updateMatrixWorld(true);
  rig.root.traverse((o) => {
    if (!o.isMesh || o.geometry.getAttribute('aRest')) return;
    const pos = o.geometry.getAttribute('position');
    const out = new Float32Array(pos.count * 3);
    rest.multiplyMatrices(unscale, o.matrixWorld);
    for (let i = 0; i < pos.count; i++) v.fromBufferAttribute(pos, i).applyMatrix4(rest).toArray(out, i * 3);
    o.geometry.setAttribute('aRest', new THREE.BufferAttribute(out, 3));
  });
  // a smaller head: scaled about the neck joint, so it stays seated on the collar
  const head = rig.get('helm').body;
  head.scale.setScalar(HEAD);
  head.position.y += 0.03; // keep the neck showing above the collar
  applyBuild(rig, BUILD);
  handles.hip = rig.tilt.position.y;
  return attachWings(handles);
}

// Trim every part to BUILD. Children hang off a part's `shift`, not its `body`, so scaling a body
// changes only that shell; the joint holder (pivot.parent) is what moves a joint.
function applyBuild(rig, b) {
  // folded-away parts (the Drake's) are left out of the measure
  const stowed = [...rig.parts.values()].filter((p) => p.stowed);
  const sole = () => {
    for (const p of stowed) p.pivot.scale.setScalar(1e-4);
    rig.root.updateMatrixWorld(true);
    const y = new THREE.Box3().setFromObject(rig.root).min.y;
    for (const p of stowed) p.pivot.scale.setScalar(1);
    rig.root.updateMatrixWorld(true);
    return y;
  };
  const before = sole();
  const L = b.legs || 1;
  const A = b.arms || 1;
  for (const [id, part] of rig.parts) {
    const kind = id.replace(/_[lr]$/, '');
    const k = b[kind];
    if (k != null && part.body) {
      const [x, y, z] = Array.isArray(k) ? k : [k, 1, k];
      part.body.scale.multiply(new THREE.Vector3(x, y, z));
    }
    const joint = part.pivot.parent.position;
    if (kind === 'shoulder' && b.span) joint.x *= b.span;
    if (kind === 'thigh' && b.hips) joint.x *= b.hips;
    if (kind === 'knee' || kind === 'boot') joint.y *= L;
    if (kind === 'thigh' || kind === 'knee' || kind === 'dhaunch' || kind === 'dshin') part.body.scale.y *= L;
    if (kind === 'forearm' || kind === 'hand') joint.multiplyScalar(A);
    if (kind === 'upperarm' || kind === 'forearm' || kind === 'darm' || kind === 'dgreave') part.body.scale.y *= A;
  }
  // longer legs: lift him so his soles stay on the floor
  rig.tilt.position.y += before - sole();
}

// The model file carries a soft contact shadow painted into every point (see tools/export_glb.py).
// Turn it on for the painted metal, and give any mesh that has none a plain white one so
// nothing that shares these materials turns black.
export function useBakedShading(mats, scene) {
  for (const mat of Object.values(mats)) {
    if (mat.userData.glow) continue;
    mat.vertexColors = true;
    mat.needsUpdate = true;
  }
  scene.traverse((o) => {
    if (!o.isMesh || !o.material.vertexColors || o.geometry.getAttribute('color')) return;
    const n = o.geometry.getAttribute('position').count;
    o.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 4).fill(1), 4));
  });
}

// The Blender model already stands in his pose, so "Sentinel" is the rest pose.
export function blenderForms(forms) {
  return { ...forms, sentinel: { ...forms.sentinel, joints: {}, params: { ...forms.sentinel.params, fanTop: 6, fanBottom: -80 } } };
}
