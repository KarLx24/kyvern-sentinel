// Compact: fewer draw calls while a part is closed.
//
// A part is built from many small meshes (plates, bolts, pins, lights) so each piece can travel
// when the part is opened. Closed, that is one draw call per mesh, twice (the picture and the
// shadow), and a robot of 1,400 meshes spends the whole frame on it. So each part also gets a
// "closed" copy: every still mesh of the part welded into one mesh per material. While the part's
// pieces are home the closed copy is drawn and the pieces are hidden; the moment the pieces start
// to spread, the real pieces are drawn again. Clicking still tests the real pieces either way.
//
// A mesh is left alone (always drawn as itself) when it or a group above it is marked
// `userData.live` (something moves it every frame), when `keep` matches its name, or when no other
// mesh in the part shares its material.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const rel = new THREE.Matrix4();

// The model file packs positions and normals into small whole numbers that only make sense with
// the mesh's own scale. Welded meshes share one space, so these are unpacked to plain floats first.
const FLOATED = ['position', 'normal'];
function floated(attr) {
  if (attr.array instanceof Float32Array && !attr.isInterleavedBufferAttribute) return attr;
  const out = new Float32Array(attr.count * attr.itemSize);
  const get = ['getX', 'getY', 'getZ', 'getW'];
  for (let i = 0; i < attr.count; i++) for (let c = 0; c < attr.itemSize; c++) out[i * attr.itemSize + c] = attr[get[c]](i);
  return new THREE.BufferAttribute(out, attr.itemSize);
}

// Flip every triangle, for a mesh that reaches the part mirrored (so it still faces outward).
function flip(geo) {
  const idx = geo.index;
  if (!idx) return false;
  for (let i = 0; i < idx.count; i += 3) {
    const b = idx.getX(i + 1);
    idx.setX(i + 1, idx.getX(i + 2));
    idx.setX(i + 2, b);
  }
  return true;
}

export function compactPart(part, { keep = null } = {}) {
  part.body.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(part.body.matrixWorld).invert();
  const sets = new Map();
  const walk = (o) => {
    if (o.userData.live || !o.visible) return;
    if (o.isMesh) {
      const plain = !o.isInstancedMesh && !o.isSkinnedMesh && !Array.isArray(o.material) && !(keep && keep.test(o.name)) && !o.material.transparent;
      if (plain) {
        const g = o.geometry;
        // only meshes that store the same things the same way can be welded together
        const kind = (k) => (FLOATED.includes(k) ? 'f' : `${g.attributes[k].array.constructor.name}${g.attributes[k].normalized ? 'n' : ''}`);
        const key = `${o.material.uuid}|${Object.keys(g.attributes).sort().map((k) => `${k}${g.attributes[k].itemSize}${kind(k)}`).join(',')}|${g.index ? 'i' : 'n'}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}`;
        if (!sets.has(key)) sets.set(key, []);
        sets.get(key).push(o);
      }
    }
    for (const c of o.children) walk(c);
  };
  for (const s of part.subs) walk(s.object);

  const closed = [];
  const sources = [];
  for (const list of sets.values()) {
    if (list.length < 2) continue;
    const geos = [];
    const used = [];
    for (const o of list) {
      rel.multiplyMatrices(inv, o.matrixWorld);
      const geo = o.geometry.clone();
      geo.morphAttributes = {};
      if (rel.determinant() < 0 && !flip(geo)) {
        geo.dispose();
        continue; // a mirrored mesh with no index: leave it as it is
      }
      for (const k of FLOATED) if (geo.attributes[k]) geo.setAttribute(k, floated(geo.attributes[k]));
      geo.applyMatrix4(rel);
      geos.push(geo);
      used.push(o);
    }
    if (geos.length < 2) {
      geos.forEach((g) => g.dispose());
      continue;
    }
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    const m = new THREE.Mesh(merged, list[0].material);
    m.name = `${part.id}:closed`;
    m.castShadow = list[0].castShadow;
    m.receiveShadow = list[0].receiveShadow;
    m.userData.part = part;
    m.visible = false;
    part.body.add(m);
    closed.push(m);
    sources.push(...used);
  }
  if (!closed.length) return 0;
  part.closedMeshes = closed;
  part.closedSources = sources;
  part.isClosed = false;
  return sources.length - closed.length;
}

// Draw the closed copy (true) or the real pieces (false). Called by the rig every frame; it only
// does anything when the answer changes.
export function setClosed(part, closed) {
  if (!part.closedMeshes || part.isClosed === closed) return;
  part.isClosed = closed;
  for (const m of part.closedMeshes) m.visible = closed;
  for (const o of part.closedSources) o.visible = !closed;
}

// Compact every part of a rig except those `skip` names. Returns how many draw calls it saves.
export function compactRig(rig, { skip = null, keep = null } = {}) {
  let saved = 0;
  for (const part of rig.parts.values()) if (!(skip && skip.test(part.id))) saved += compactPart(part, { keep });
  return saved;
}
