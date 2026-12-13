// Kyvern Sentinel on the Lian Li side screen.
// 2026-11-28 Karl: "transfer model to the side screen with animation."
// This is now the Blender-built Sentinel from the Sentinel page (side/sentinel.glb, made by tools/build_sentinel.py in the
// kyvern-sentinel repo), not the block robot that was coded here. Same behaviour as before: he walks in from the left, roams the
// whole strip, turns in 3D, stops to look around, warms his back boosters now and then, and about every 50 s comes apart joint by joint and locks back
// together (Bitsy style). Drawn on a transparent layer over the wallpaper and under the clock + orders column.
// Calm: no flashing, slow core pulse. Pauses when the screen is dark; slower in saver; stands still when locked.
// Off with ?sentinel=0 or side/state.json {"sentinel": false}. The old coded robot is kept as kxsentinel.coded.js: it shows with
// ?sentinel=coded, and by itself if the model file cannot be loaded. Cost: DPR 1, 30 fps, no shadow maps, one draw pass.
// window.KxSentinel.teardown() starts a teardown now.
// 2026-12-13 Karl chose "no wings, boosters instead" for the Sentinel page (2026-12-12) and then the subtle armour-housing boosters (PR 25,
// merged 2026-12-13). Same here now: the feathered wings are hidden and two boosters ride on his back inside faceted armour housings, with
// only the nozzles showing. They are drawn here in code (as on the page), not in sentinel.glb, so the model file did not change.
import * as THREE from '../sentinel/vendor/three.module.min.js';
import { RoomEnvironment } from '../sentinel/vendor/jsm/environments/RoomEnvironment.js';

// 2026-12-01 self-heal (Karl's side screen showed the wallpaper, clock and orders but no Sentinel, for at least a day): the page stays open
// for days, and once his drawing layer was gone (model did not load while the server restarted, or the WebGL picture was lost) nothing
// brought him back until the page was reloaded by hand. Now: loading is tried three times; a lost WebGL picture, a not-a-number position,
// a run of drawing errors, or "nothing drawn where he stands" (checked every 10 s) rebuilds him, with a growing wait so it can never spin.
// The last 40 events are kept in localStorage 'kxsentinel.log' (side/kxprobe.html shows them).
const MODEL = 'sentinel.glb?v=9';   // (2026-12-13 boosters: model file unchanged, they are drawn in code below)
//   // 2026-12-05: new Halo face; 2026-12-07: Aperture face; 2026-12-12: Warden face (V visor), then his marks fixed (SN-01, KYVERN, crest), then raised gold lettering, then Striker feet
const coded = () => import('./kxsentinel.coded.js');
const HEAL = { n: 0, last: 0 };
function note(what) {
  try {
    const a = JSON.parse(localStorage.getItem('kxsentinel.log') || '[]');
    a.push(new Date().toISOString().slice(0, 19) + ' ' + what);
    localStorage.setItem('kxsentinel.log', JSON.stringify(a.slice(-40)));
  } catch (e) { /* storage off: fine */ }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function boot() {
  for (let i = 1; i <= 3; i++) {
    try { await start(); if (HEAL.last) note('back (try ' + i + ')'); return; }
    catch (e) {
      console.warn('Sentinel model did not start (try ' + i + ' of 3).', e);
      note('start failed, try ' + i + ': ' + String((e && e.message) || e).slice(0, 120));
      const cv = document.getElementById('kxsentinel');
      if (cv) cv.remove();
      await wait(4000 * i);
    }
  }
  let gl = null;
  try { gl = document.createElement('canvas').getContext('webgl2'); } catch (e) { /* none */ }
  if (!gl) { note('no WebGL right now; trying again in 2 min'); setTimeout(boot, 120000); return; }
  try { const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (e) { /* fine */ }
  try { await coded(); note('model would not load: showing the coded robot'); }
  catch (e) { note('coded robot did not load either; trying again in 1 min'); setTimeout(boot, 60000); }
}

if (/[?&]sentinel=coded/.test(location.search)) coded();
else if (!/[?&]sentinel=0/.test(location.search)) boot();

async function start() {
  const host = document.getElementById('theme') || document.body;
  const cv = document.createElement('canvas');
  cv.id = 'kxsentinel';
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;opacity:0;transition:opacity 1.6s ease';
  const shade = document.getElementById('shade');
  if (shade && shade.parentNode === host) host.insertBefore(cv, shade.nextSibling); else host.appendChild(cv);

  const R = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, powerPreference: 'low-power', premultipliedAlpha: true });
  R.setPixelRatio(1);
  R.setClearColor(0x000000, 0);
  R.toneMapping = THREE.ACESFilmicToneMapping;
  R.toneMappingExposure = 1.0;
  R.outputColorSpace = THREE.SRGBColorSpace;

  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import('../sentinel/vendor/jsm/loaders/GLTFLoader.js'),
    import('../sentinel/vendor/jsm/libs/meshopt_decoder.module.js'),
  ]);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(MODEL);
  // the starship parts (prow, engine pods) stay folded away on the side screen
  gltf.scene.traverse((o) => { if (/^(prow|nacelle)/i.test(o.name)) o.visible = false; });

  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(R);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  const cam = new THREE.PerspectiveCamera(15.5, 4, 0.1, 60);
  cam.position.set(0, 1.12, 9.2);
  cam.lookAt(0, 1.02, 0);

  scene.add(new THREE.HemisphereLight(0x9fb4d8, 0x05060a, 0.25));
  const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(3, 6, 6); scene.add(key);
  const fill = new THREE.DirectionalLight(0x8fd8ff, 0.45); fill.position.set(-4, 2, 6); scene.add(fill);   // cool fill so the black armour keeps its shape
  const rimA = new THREE.DirectionalLight(0x37e8ff, 2.4); rimA.position.set(-6, 4, -2); scene.add(rimA);
  const rimB = new THREE.DirectionalLight(0xff3b4e, 0.8); rimB.position.set(6, 3, -2); scene.add(rimB);

  // ---------- paint: the Obsidian line from the Sentinel page ----------
  const glowMat = (hex, k) => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: hex, emissiveIntensity: k, roughness: 0.4, metalness: 0 });
  const PAINT = {
    'Armour black': () => new THREE.MeshPhysicalMaterial({ color: 0x1d1e22, metalness: 0.72, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 1.3 }),
    'Armour gunmetal': () => new THREE.MeshPhysicalMaterial({ color: 0x5b6069, metalness: 0.65, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.18, envMapIntensity: 1.15 }),
    'Wing blade': () => new THREE.MeshPhysicalMaterial({ color: 0x5b6069, metalness: 0.65, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.18, envMapIntensity: 1.15 }),
    'Frame steel': () => new THREE.MeshStandardMaterial({ color: 0x0b0c0e, metalness: 0.85, roughness: 0.5, envMapIntensity: 0.9 }),
    Bronze: () => new THREE.MeshStandardMaterial({ color: 0xa87b45, metalness: 1, roughness: 0.24, envMapIntensity: 1.4 }),
    'Marker red': () => new THREE.MeshStandardMaterial({ color: 0xd8222b, metalness: 0.3, roughness: 0.45, emissive: 0xd8222b, emissiveIntensity: 0.35 }),
    'Seam cyan': () => glowMat(0x35d9f8, 2.2),
    Core: () => glowMat(0x9fefff, 3),
    'Visor glass': () => new THREE.MeshStandardMaterial({ color: 0x04070b, metalness: 0.9, roughness: 0.12 }),
  };
  const mats = {};   // one material per paint and per "has the baked shading or not"
  const seams = [];
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const name = o.material && o.material.name;
    if (!PAINT[name]) return;
    const col = o.geometry.getAttribute('color');
    const shaded = !!col && !/Seam|Core/.test(name);
    if (shaded && col.itemSize === 4) {   // the fourth value marks panel lines for the Sentinel page; here it would make him see-through
      const rgb = new col.array.constructor(col.count * 3);
      for (let i = 0; i < col.count; i++) { rgb[i * 3] = col.array[i * 4]; rgb[i * 3 + 1] = col.array[i * 4 + 1]; rgb[i * 3 + 2] = col.array[i * 4 + 2]; }
      o.geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3, col.normalized));
    }
    const id = name + (shaded ? '+' : '');
    if (!mats[id]) {
      mats[id] = PAINT[name]();
      mats[id].vertexColors = shaded;   // the model carries a soft contact shadow in its point colours
      if (name === 'Seam cyan') seams.push(mats[id]);
    }
    o.material = mats[id];
    o.frustumCulled = false;
  });

  // ---------- size him: crest about 1.6 units up ----------
  const N = {};
  gltf.scene.traverse((o) => (N[o.name] = o));
  gltf.scene.updateMatrixWorld(true);
  const crest = new THREE.Box3().setFromObject(N.helm).max.y;
  const SC = 1.62 / crest;                       // world units per model unit
  const root = new THREE.Group(); scene.add(root);
  gltf.scene.scale.setScalar(SC);
  root.add(gltf.scene);

  // ---------- joints: each keeps its rest pose; motion is added on top every frame ----------
  const J = {};
  const joint = (id, o) => (J[id] = { o, q0: o.quaternion.clone(), p0: o.position.clone(), e: new THREE.Vector3(), d: new THREE.Vector3() });
  for (const id of ['pelvis', 'abdomen', 'chest', 'core', 'helm']) joint(id, N[id]);
  const SIDES = ['L', 'R'];                     // the right side lives in a mirrored frame, so both sides take the same numbers
  for (const S of SIDES) {
    for (const id of ['shoulder', 'pauldron', 'upperarm', 'forearm', 'hand', 'thigh', 'knee', 'boot']) joint(`${id}_${S}`, N[`${id}_${S}`]);
    N[`wingdrive_${S}`].visible = false;   // 2026-12-13: no wings any more (the parts stay in the file, hidden)
  }

  // ---------- boosters (2026-12-13): two engine pods on his back, each inside a faceted armour housing; only the nozzle shows ----------
  // Same shapes and numbers as the Sentinel page (src/sentinel/arsenal.js, pack "armour"), cut down to what reads at this size.
  // Built in a frame where +z is the booster's nose (up his back) and +y points away from his back.
  function loft(sections) {   // an eight-sided hull through a list of sections { y, w, d, c (chamfer), z }
    const rings = sections.map((q) => {
      const w = q.w / 2, d = q.d / 2, c = Math.min(q.c, w * 0.95, d * 0.95), z = q.z || 0;
      return [[w - c, d], [w, d - c], [w, -d + c], [w - c, -d], [-w + c, -d], [-w, -d + c], [-w, d - c], [-w + c, d]].map(([px, pz]) => new THREE.Vector3(px, q.y, pz + z));
    });
    const out = [], a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
    const tri = (p, q, r, outward) => { n.crossVectors(a.subVectors(q, p), b.subVectors(r, p)); if (n.dot(outward) < 0) out.push(p, r, q); else out.push(p, q, r); };
    const centre = (ring) => ring.reduce((v, p) => v.add(p), new THREE.Vector3()).multiplyScalar(1 / ring.length);
    for (let i = 0; i < rings.length - 1; i++) {
      const lo = rings[i], hi = rings[i + 1], mid = centre(lo).add(centre(hi)).multiplyScalar(0.5);
      for (let k = 0; k < 8; k++) {
        const k2 = (k + 1) % 8;
        const face = new THREE.Vector3().add(lo[k]).add(lo[k2]).add(hi[k]).add(hi[k2]).multiplyScalar(0.25).sub(mid);
        tri(lo[k], lo[k2], hi[k2], face); tri(lo[k], hi[k2], hi[k], face);
      }
    }
    for (const [ring, dir] of [[rings[0], -1], [rings[rings.length - 1], 1]]) {
      const c = centre(ring), up = new THREE.Vector3(0, dir, 0);
      for (let k = 0; k < 8; k++) tri(c, ring[k], ring[(k + 1) % 8], up);
    }
    const g = new THREE.BufferGeometry().setFromPoints(out);   // not indexed: every face keeps its own flat shading
    g.computeVertexNormals();
    return g;
  }
  const bmat = {
    hull: Object.assign(PAINT['Armour black'](), { roughness: 0.62, metalness: 0.55, clearcoat: 0.2, clearcoatRoughness: 0.5 }),   // duller than his armour: big flat faces would mirror the lamps
    second: PAINT['Armour gunmetal'](), trim: PAINT.Bronze(), mark: PAINT['Marker red'](), seam: glowMat(0x35d9f8, 2.2),
    bore: new THREE.MeshStandardMaterial({ color: 0x0a0b0d, metalness: 0.6, roughness: 0.7 }),
    hot: new THREE.MeshStandardMaterial({ color: 0x2b2d33, metalness: 0.85, roughness: 0.42, emissive: 0xff5a14, emissiveIntensity: 0 }),
    throat: new THREE.MeshStandardMaterial({ color: 0x050607, metalness: 0.5, roughness: 0.6, emissive: 0xff7a2a, emissiveIntensity: 0 }),
  };
  seams.push(bmat.seam);
  const bm = (geo, mat, p, r) => { const o = new THREE.Mesh(geo, mat); if (p) o.position.set(p[0], p[1], p[2]); if (r) o.rotation.set(r[0], r[1], r[2]); o.frustumCulled = false; return o; };
  const bbox = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const zring = (r, t) => new THREE.TorusGeometry(r, t, 8, 28);          // a ring around the booster's own axis (z)
  function makeBooster(lean) {
    const g = new THREE.Group();
    const out = 0.215, back = -0.075 / 0.44 + 0.3, d = out + back, zc = -(out - back) / 2;
    const hull = loft([
      { y: -0.6, w: 0.36, d: d * 0.8, c: 0.13, z: zc + d * 0.1 },
      { y: -0.4, w: 0.45, d, c: 0.16, z: zc },
      { y: 0.5, w: 0.47, d, c: 0.17, z: zc },
      { y: 0.74, w: 0.4, d: d * 0.78, c: 0.15, z: zc + d * 0.11 },
      { y: 0.9, w: 0.24, d: d * 0.4, c: 0.08, z: zc + d * 0.3 },
    ]);
    hull.rotateX(Math.PI / 2);
    g.add(bm(hull, bmat.hull));
    g.add(bm(bbox(0.1, 0.03, 0.74), bmat.second, [0, out, 0.06]));                                   // raised spine in the second colour
    for (const z of [0.445, -0.325]) g.add(bm(bbox(0.115, 0.012, 0.03), bmat.trim, [0, out + 0.006, z]));   // bronze end caps
    g.add(bm(bbox(0.07, 0.012, 0.05), bmat.mark, [0, out + 0.012, 0.34]));                           // marker bar
    for (let i = 0; i < 5; i++) g.add(bm(bbox(0.075, 0.012, 0.022), bmat.bore, [0, out + 0.011, 0.16 - i * 0.055], [-0.42, 0, 0]));   // louvres
    g.add(bm(bbox(0.012, 0.012, 0.5), bmat.seam, [lean * 0.15, out - 0.07, 0.06], [0, 0, -lean * Math.PI / 4]));   // light seam down the outboard chamfer
    g.add(bm(zring(0.2, 0.016), bmat.trim, [0, 0, -0.6]));                                           // the collar the nozzle comes out of
    // the nozzle: the only part of the booster itself that shows
    const tube = (r1, r2, z1, z2, mat) => { const m = bm(new THREE.CylinderGeometry(r2, r1, Math.abs(z2 - z1), 24, 1, true), mat, [0, 0, (z1 + z2) / 2], [Math.PI / 2, 0, 0]); m.material.side = THREE.DoubleSide; return m; };
    g.add(tube(0.172, 0.156, -0.6, -0.7, bmat.second));
    g.add(tube(0.14, 0.118, -0.7, -0.98, bmat.hot));                                                 // petals, as one cone at this size
    g.add(bm(zring(0.124, 0.008), bmat.trim, [0, 0, -0.775]));
    g.add(bm(new THREE.CircleGeometry(0.115, 24), bmat.throat, [0, 0, -0.9], [Math.PI, 0, 0]));
    return g;
  }
  // where they sit: one each side of the spine on the chest's own back plate
  root.updateMatrixWorld(true);
  const chestBox = new THREE.Box3(), chestOwn = [];
  (function own(o) {
    for (const c of o.children) {
      if (/^(helm|core|prow|nacelle|shoulder|wingdrive|blade)/i.test(c.name)) continue;   // other joints hang from the chest: not its own shell
      if (c.isMesh) { chestBox.expandByObject(c); chestOwn.push(c); }
      own(c);
    }
  })(N.chest);
  const cMid = chestBox.getCenter(new THREE.Vector3());
  const U = SC * crest / 3.67;                        // the page's numbers are for a robot 3.67 tall
  const BOOST = { scale: 0.44, x: 0.36, y: 2.74, sink: 0.01 };   // booster size, then where: out from the spine and up from the floor, in page units
  const bx = BOOST.x * U, by = BOOST.y * U;
  // his real back surface at that spot (the chest's box reaches further back than the plate the housings sit on)
  const hit = new THREE.Raycaster(new THREE.Vector3(cMid.x + bx, by, chestBox.min.z - 1), new THREE.Vector3(0, 0, 1)).intersectObjects(chestOwn, false)[0];
  const bz = (hit ? hit.point.z : chestBox.min.z + 0.08 * U) + BOOST.sink * U;
  const sideX = { L: Math.sign(N.shoulder_L.getWorldPosition(new THREE.Vector3()).x - cMid.x) || 1 };
  sideX.R = -sideX.L;
  const boosterGlows = [];
  const chestInv = new THREE.Matrix4().copy(N.chest.matrixWorld).invert();
  for (const S of SIDES) {
    const b = makeBooster(1);
    const world = new THREE.Matrix4().compose(
      new THREE.Vector3(cMid.x + bx, by, bz),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), new THREE.Vector3(1, 1, 1).multiplyScalar(BOOST.scale * U));
    if (sideX[S] < 0) world.premultiply(new THREE.Matrix4().makeScale(-1, 1, 1));   // the other one is a mirror
    const holder = new THREE.Group();
    chestInv.clone().multiply(world).decompose(holder.position, holder.quaternion, holder.scale);
    holder.name = `booster_${S}`;
    N.chest.add(holder); holder.add(b);
    joint(`booster_${S}`, holder);
    // a soft warm light under the nozzle when they idle up (no bloom pass here)
    const gl = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xff8a3a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    gl.scale.setScalar(0.5); gl.position.set(0, 0, -1.0); b.add(gl); boosterGlows.push(gl);
  }
  const E = new THREE.Euler(), Q = new THREE.Quaternion();
  function applyPose() {
    for (const id in J) {
      const j = J[id];
      j.o.quaternion.copy(Q.setFromEuler(E.set(j.e.x, j.e.y, j.e.z))).multiply(j.q0);
      j.o.position.copy(j.p0).add(j.d);
      j.e.set(0, 0, 0); j.d.set(0, 0, 0);
    }
  }
  const nudge = (id, x, y, z) => { const e = J[id].e; e.x += x; e.y += y; e.z += z; };

  // the reactor rings spin and the reactor breathes: each gets a wrapper to turn, because the file keeps its own scale on the mesh
  const wrap = (o) => { const g = new THREE.Group(); g.position.copy(o.position); o.parent.add(g); o.position.set(0, 0, 0); g.add(o); return g; };
  const rings = [];
  let reactor = null;
  const found = [];
  // 2026-12-01: the loader turns spaces in part names into underscores ("Orbit ring 1" arrives as "Orbit_ring_1", "Eye light" as "Eye_light"),
  // so the rings never turned and the eyes never got their glow. Both spellings are matched now.
  gltf.scene.traverse((o) => o.isMesh && /^(Orbit[ _]ring|Reactor$)/.test(o.name) && found.push(o));
  for (const o of found) { if (o.name === 'Reactor') reactor = wrap(o); else rings.push(wrap(o)); }

  // soft light sprites over the reactor and the eyes (there is no bloom pass here)
  function glowTex() {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.35, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
  }
  const GT = glowTex();
  function glow(parent, color, size, pos) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GT, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.scale.setScalar(size / SC); s.position.copy(pos); parent.add(s); return s;
  }
  for (const gl of boosterGlows) { gl.material.map = GT; gl.material.needsUpdate = true; }
  const coreGlow = glow(N.core, 0x7ff4ff, 0.36, new THREE.Vector3(0, 0, 0.16));
  // Eye glow: a small soft patch that lies ON the face, just in front of each eye light, and turns with the head. (A camera-facing sprite
  // hung in the air beside the face whenever he turned his head; checked 2026-12-01 on close-ups of 22 frames.) Seen from the front only.
  const eyeGlows = [];
  const eyeLights = [];
  N.helm.traverse((o) => { if (o.isMesh && /^Eye[ _]light/.test(o.name)) eyeLights.push(o); });
  for (const o of eyeLights) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: GT, color: 0x6ff0ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.scale.setScalar(0.045 / SC); m.position.copy(o.position).add(new THREE.Vector3(0, 0, 0.022)); m.frustumCulled = false;
    o.parent.add(m); eyeGlows.push(m);
  }

  // contact shadow
  const sc = document.createElement('canvas'); sc.width = sc.height = 64; const sg = sc.getContext('2d');
  const gr = sg.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.65)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  sg.fillStyle = gr; sg.fillRect(0, 0, 64, 64);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.003; scene.add(shadow);

  const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * t * (t * (t * 6 - 15) + 10); };

  // ---------- teardown / assembly (Bitsy style): every joint has its own flight out and its own slot in the order ----------
  // Offsets are in the model's own units, in each joint's parent frame; +x is outward on both sides.
  const PARTS = []; let tearLen = 0;
  const DUR = 0.9;
  function part(target, at, dx, dy, dz, ax, spin) {
    PARTS.push({ target, at, d: new THREE.Vector3(dx, dy, dz), ax, spin: spin || 0, k: 0 });
    tearLen = Math.max(tearLen, at + DUR);
  }
  // the boosters lift out of his back first (their frame is the chest's, so the outward side is set by hand)
  SIDES.forEach((S, i) => part(J[`booster_${S}`], 0.5 + i * 0.12, sideX[S] * 0.5, 0.25, -0.6, 'y', -0.25 * sideX[S]));
  part(J.helm, 1.45, 0, 0.42, 0.1, 'y', 0.45);
  part(J.core, 1.9, 0, 0, 1.0);
  SIDES.forEach((S, i) => {
    part(J[`hand_${S}`], 2.1 + i * 0.08, 0.1, -0.34, 0.05, 'y', 0.9);
    part(J[`forearm_${S}`], 2.3 + i * 0.08, 0.16, -0.36, 0, 'y', 0.5);
    part(J[`upperarm_${S}`], 2.45 + i * 0.08, 0.2, -0.22, 0);
    part(J[`pauldron_${S}`], 2.55 + i * 0.08, 0.3, 0.3, 0, 'z', -0.25);
    part(J[`shoulder_${S}`], 2.65 + i * 0.08, 0.85, 0.05, 0, 'y', -0.35);
  });
  part(J.chest, 2.95, 0, 0.36, 0);
  part(J.abdomen, 3.15, 0, 0.24, 0);
  SIDES.forEach((S, i) => {
    part(J[`boot_${S}`], 3.35 + i * 0.08, 0.08, -0.34, 0.08, 'y', 0.4);
    part(J[`knee_${S}`], 3.6 + i * 0.08, 0.12, -0.4, 0, 'y', -0.3);
    part(J[`thigh_${S}`], 3.85 + i * 0.08, 0.6, -0.14, 0, 'y', 0.3);
  });
  const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const T = { stage: 'none', t: 0, open: 0, lock: 0, since: 50, hold: 2.6, every: 50 };
  function tearStep(dt, time) {
    if (T.stage === 'none') { T.since += dt; T.lock = Math.max(0, T.lock - dt * 2.5); return; }
    T.t += dt;
    let sum = 0;
    for (const P of PARTS) {
      let k = P.k;
      if (T.stage === 'out') k = THREE.MathUtils.clamp((T.t - P.at) / DUR, 0, 1);
      else if (T.stage === 'in') k = 1 - THREE.MathUtils.clamp((T.t - (tearLen - DUR - P.at)) / DUR, 0, 1);   // reverse order
      if (T.stage === 'in' && P.k > 0 && k === 0) T.lock = 1;                 // a piece just locked: seam pulse
      P.k = k; sum += k;
      const e = ease(k);
      P.target.d.addScaledVector(P.d, e);
      if (P.ax) P.target.e[P.ax] += P.spin * e + (k > 0 ? 0.05 * e * Math.sin(time * 0.9 + P.at * 3) : 0);
    }
    T.open = sum / PARTS.length;
    T.lock = Math.max(0, T.lock - dt * 2.5);
    if (T.stage === 'out' && T.t >= tearLen) { T.stage = 'hold'; T.t = 0; }
    else if (T.stage === 'hold' && T.t >= T.hold) { T.stage = 'in'; T.t = 0; }
    else if (T.stage === 'in' && T.t >= tearLen) { T.stage = 'none'; T.t = 0; T.since = 0; T.open = 0; }
  }

  // ---------- where he may go: the whole strip, a little nearer or further ----------
  function halfWidthAt(z) { const d = cam.position.z - z; return Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * d * cam.aspect; }
  function pickTarget() {
    const z = -2.2 + Math.random() * 3.0;              // -2.2 (far) .. 0.8 (near)
    const hw = halfWidthAt(z) - 0.9;
    let x = (Math.random() * 2 - 1) * hw;
    if (Math.abs(x - root.position.x) < 1.6) x = root.position.x + Math.sign(x - root.position.x || 1) * 2.4;
    return new THREE.Vector3(THREE.MathUtils.clamp(x, -hw, hw), 0, z);
  }

  // ---------- behaviour ----------
  const S = { mode: 'enter', t: 0, phase: 0, speed: 0, gait: 0, target: null, look: 0, flare: 0, flex: 0 };
  root.position.set(-halfWidthAt(0) - 1.2, 0, 0.2);                       // walks in from the left edge
  root.rotation.y = Math.PI / 2;
  S.target = new THREE.Vector3(-halfWidthAt(0) * 0.45, 0, 0.1);
  let phaseName = 'active', pace = 1;

  const STRIDE = 3.6 / (SC * (crest / 3.5));   // leg cycle per unit walked, so the feet do not slide
  const tmp = new THREE.Vector3();
  const damp = (cur, to, rate, dt) => cur + (to - cur) * (1 - Math.exp(-rate * dt));
  function step(dt, time) {
    S.t += dt;
    const tgtYawTo = (v) => Math.atan2(v.x - root.position.x, v.z - root.position.z);
    const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
    if (S.mode === 'enter' || S.mode === 'walk') {
      tmp.copy(S.target).sub(root.position); tmp.y = 0;
      const dist = tmp.length();
      const want = tgtYawTo(S.target), dy = angDiff(want, root.rotation.y);
      root.rotation.y += THREE.MathUtils.clamp(dy, -2.2 * dt, 2.2 * dt);       // turns in place first, then walks
      const facing = Math.abs(dy) < 0.35;
      const vmax = 0.62 * pace;
      const vwant = facing ? Math.min(vmax, dist * 1.1) : 0.08;
      S.speed += (vwant - S.speed) * Math.min(1, dt * 2.5);
      root.position.x += Math.sin(root.rotation.y) * S.speed * dt;
      root.position.z += Math.cos(root.rotation.y) * S.speed * dt;
      if (dist < 0.08) {
        S.mode = 'idle'; S.t = 0; S.idleFor = 2.5 + Math.random() * 4; S.flare = Math.random() < 0.3 ? 1 : 0; S.lookDir = Math.random() < 0.5 ? -1 : 1;
        if (T.since >= T.every && phaseName === 'active') { S.mode = 'tear'; S.flare = 0; }
      }
    } else if (S.mode === 'idle') {
      S.speed += (0 - S.speed) * Math.min(1, dt * 4);
      // turn to face the room now and then, so his front shows
      const face = angDiff(S.t < S.idleFor * 0.6 ? 0 : root.rotation.y, root.rotation.y);
      root.rotation.y += THREE.MathUtils.clamp(face, -1.2 * dt, 1.2 * dt);
      if (S.t > S.idleFor) { S.mode = 'walk'; S.target = pickTarget(); S.flare = 0; }
    } else if (S.mode === 'tear') {
      S.speed += (0 - S.speed) * Math.min(1, dt * 4);
      if (T.stage === 'none' && T.since > 0.5) {                               // face the room first, then come apart
        const face = angDiff(0, root.rotation.y);
        root.rotation.y += THREE.MathUtils.clamp(face, -1.6 * dt, 1.6 * dt);
        if (Math.abs(face) < 0.03 && S.speed < 0.02) { root.rotation.y = 0; T.stage = 'out'; T.t = 0; S.yaw0 = time; }
      } else if (T.stage === 'none') { S.mode = 'walk'; S.target = pickTarget(); S.t = 0; }   // back together: carry on walking
      else root.rotation.y = 0.42 * Math.sin((time - S.yaw0) * 0.55) * ease(Math.min(1, T.open * 1.4));   // slow turn while open, home by the last lock
    }
    tearStep(dt, time);

    // gait: the leg cycle advances with the distance travelled
    S.gait = damp(S.gait, Math.min(1, S.speed / 0.4), 6, dt);
    if (S.gait > 0.02) S.phase += S.speed * STRIDE * dt;
    else S.phase = damp(S.phase, Math.round(S.phase / Math.PI) * Math.PI, 8, dt);
    const g = S.gait, s = Math.sin(S.phase), c = Math.cos(S.phase);
    SIDES.forEach((side, i) => {
      const k = i ? -1 : 1;
      const hip = -0.48 * s * k * g;
      const bend = 0.95 * Math.max(0, c * k) * g;
      nudge(`thigh_${side}`, hip - bend * 0.35, 0, 0);
      nudge(`knee_${side}`, bend, 0, 0);
      nudge(`boot_${side}`, -hip * 0.5 - bend * 0.55, 0, 0);
      nudge(`shoulder_${side}`, 0.34 * s * k * g, 0, Math.sin(time * 1.25 + 0.4) * 0.014);
      nudge(`forearm_${side}`, -0.25 * g - 0.2 * Math.max(0, s * k) * g, 0, 0);
    });
    nudge('abdomen', 0.03 * g + Math.sin(time * 1.25 + 0.6) * 0.008, 0.07 * s * g, 0);
    nudge('chest', Math.sin(time * 1.25) * 0.012, -0.11 * s * g, 0);
    // step bounce, and he lifts off the floor as he opens
    J.pelvis.d.y += ((-0.035 + 0.05 * Math.abs(c)) * g * (crest / 3.5)) + (0.1 / SC) * ease(Math.min(1, T.open * 1.6));
    // head: looks where he walks, looks around when idle
    const lookIdle = S.mode === 'idle' && T.stage === 'none' ? Math.sin(S.t * 0.9) * 0.55 * (S.lookDir || 1) : 0;
    S.look += (lookIdle - S.look) * Math.min(1, dt * 2);
    nudge('helm', -0.03 + 0.03 * Math.sin(time * 0.7), S.look + 0.04 * s * g, 0);
    nudge('chest', 0, S.look * 0.15, 0);
    // boosters: cold while he walks; now and then, standing still, they idle up to a low warm glow and settle again
    const flare = S.mode === 'idle' ? S.flare * smooth(Math.min(1, S.t / 1.6)) * (1 - smooth(Math.max(0, (S.t - S.idleFor + 1.6) / 1.6))) : 0;
    S.flex = damp(S.flex, flare, 1.6, dt);
    const burn = S.flex * (0.85 + 0.15 * Math.sin(time * 2.3));
    bmat.throat.emissiveIntensity = 2.4 * burn;
    bmat.hot.emissiveIntensity = 0.16 * burn;
    for (const gl of boosterGlows) gl.material.opacity = 0.55 * burn;
    applyPose();

    // core, seams and eyes: slow pulse, a soft surge when a piece locks
    const pulse = 0.5 + 0.5 * Math.sin(time * 1.6);
    coreGlow.material.opacity = Math.min(1, 0.5 + 0.3 * pulse + 0.4 * T.lock);
    coreGlow.scale.setScalar((0.32 + 0.06 * pulse) / SC);
    for (const m of seams) m.emissiveIntensity = 1.9 + 0.5 * pulse + 1.6 * T.lock;
    rings.forEach((r, i) => r.rotation.set(time * (0.6 - i * 0.15), time * (0.9 - i * 0.35), i));
    if (reactor) reactor.scale.setScalar(1 + 0.06 * pulse);
    for (const e of eyeGlows) e.material.opacity = 0.55 + 0.25 * pulse;
    shadow.position.x = root.position.x; shadow.position.z = root.position.z;
    shadow.material.opacity = 0.9 * (1 - 0.65 * Math.min(1, T.open * 1.6));
  }

  // ---------- sizing, theme colours, phases ----------
  function resize() {
    const w = cv.clientWidth || innerWidth, h = cv.clientHeight || innerHeight;
    R.setSize(w, h, false); cam.aspect = w / Math.max(1, h); cam.updateProjectionMatrix();
  }
  addEventListener('resize', resize); resize();
  const timers = [];
  function theme() {
    fetch('../theme/state.json?t=' + Date.now(), { cache: 'no-store' }).then((r) => r.json()).then((s) => {
      const p = (s && s.palette) || {};
      if (p.second) rimA.color.set(p.second);
      if (p.accent) rimB.color.set(p.accent);
    }).catch(() => {});
  }
  theme(); timers.push(setInterval(theme, 20000));
  let own = true;
  function ownState() {
    fetch('state.json?t=' + Date.now(), { cache: 'no-store' }).then((r) => r.ok ? r.json() : {}).then((s) => { own = !(s && s.sentinel === false); }).catch(() => {});
  }
  ownState(); timers.push(setInterval(ownState, 5000));

  // ---------- self-heal (2026-12-01): take this copy down and build a new one ----------
  let dead = false, lostAt = 0, blank = 0, errs = 0, checkedAt = 0;
  function heal(why) {
    if (dead) return;
    dead = true;
    console.warn('Sentinel rebuild: ' + why); note('rebuild: ' + why);
    timers.forEach(clearInterval); removeEventListener('resize', resize);
    try { R.dispose(); R.forceContextLoss(); } catch (e) { /* already gone */ }
    cv.remove();
    const t = Date.now();
    HEAL.n = HEAL.last && t - HEAL.last < 600000 ? HEAL.n + 1 : 0; HEAL.last = t;
    setTimeout(boot, Math.min(600000, 3000 * Math.pow(2, HEAL.n)));        // 3 s, then 6, 12 ... at most every 10 min
  }
  cv.addEventListener('webglcontextlost', () => { if (!dead) { lostAt = performance.now(); note('WebGL picture lost'); } });
  cv.addEventListener('webglcontextrestored', () => heal('WebGL picture came back'));
  const spot = new THREE.Vector3(), probe = new Uint8Array(32 * 32 * 4);
  function watch() {
    const gl = R.getContext();
    if (gl.isContextLost()) { if (!lostAt) lostAt = performance.now(); return; }
    if (!Number.isFinite(root.position.x + root.position.z + root.rotation.y)) { heal('his position became not-a-number'); return; }
    if (T.stage !== 'none' || phaseName === 'locked') { blank = 0; return; }     // in pieces, or standing dimmed
    spot.set(root.position.x, 1.0, root.position.z).project(cam);                // his chest, on screen
    if (Math.abs(spot.x) > 0.9) { blank = 0; return; }                           // still walking in from the edge
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    gl.readPixels(Math.round((spot.x + 1) / 2 * w) - 16, Math.round((spot.y + 1) / 2 * h) - 16, 32, 32, gl.RGBA, gl.UNSIGNED_BYTE, probe);
    let seen = 0;
    for (let i = 3; i < probe.length; i += 4) if (probe[i] > 8) seen++;
    blank = seen ? 0 : blank + 1;
    if (blank >= 3) heal('nothing was drawn where he stands, three checks in a row');
  }

  let last = performance.now(), acc = 0, shown = false;
  function frame(now) {
    if (dead) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now; acc += dt;
    if (acc < 1 / 30) return;                                   // 30 fps is plenty for a walk
    const step_dt = Math.min(0.1, acc); acc = 0;
    if (lostAt && now - lostAt > 10000) { heal('WebGL picture lost and not back after 10 s'); return; }
    phaseName = (document.body.className.match(/\b(saver|locked|dark)\b/) || ['active'])[0];
    const visible = own && phaseName !== 'dark' && !document.hidden;
    if (visible !== shown) { shown = visible; cv.style.opacity = visible ? (phaseName === 'locked' ? '0.45' : '1') : '0'; }
    if (!visible) return;
    cv.style.opacity = phaseName === 'locked' ? '0.45' : '1';
    pace = phaseName === 'saver' ? 0.6 : 1;
    try {
      if (phaseName !== 'locked') step(step_dt, now / 1000);
      R.render(scene, cam);
      errs = 0;
      if (now - checkedAt > 10000) { checkedAt = now; watch(); }
    } catch (e) {
      if (++errs === 1) console.warn('Sentinel frame error', e);
      if (errs > 90) heal('drawing kept failing: ' + String((e && e.message) || e).slice(0, 100));
    }
  }
  step(0.001, 0);
  if (!/[?&]manual=1/.test(location.search)) requestAnimationFrame(frame);
  window.KxSentinel = {
    model: 'blender',
    state: () => ({ mode: S.mode, x: root.position.x, z: root.position.z, speed: S.speed, tear: T.stage, open: T.open }),
    teardown: () => { T.since = T.every; },
    // for checks: advance by hand and draw (used with ?manual=1)
    step: (dt, n, t0) => { let t = t0 || (window.KxSentinel._t || 0); for (let i = 0; i < (n || 1); i++) { t += dt; step(dt, t); } window.KxSentinel._t = t; cv.style.transition = 'none'; cv.style.opacity = '1'; R.render(scene, cam); },
    rebuild: (why) => heal(why || 'asked by hand'),             // for checks: take him down and build him again
    _: { root, S, T, cam },
  };
}
