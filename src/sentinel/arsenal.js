// The Sentinel's ignition boosters and weapons.
//
//   Ignition boosters  two big engine pods. On the jet they sit on the wing roots; with the
//                      'boosters' kit they also ride on the robot's back in place of his wings.
//                      They light in steps: the nozzle petals open, the igniter ring sparks, then
//                      the flame catches with a bang and settles into a long burn with shock diamonds.
//   Onslaught          everything he carries comes out: rocket racks rise, gun pods drop, heat fins
//                      slide out of the boosters, and rockets, tracers and flares go everywhere.
//
// Everything here is drawn in code and painted with the robot's own materials, so colour lines
// repaint it. `kit` is how the wings and boosters share the model:
//   'wings'     he keeps his wings in every form, and the jet adds the boosters
//   'jet'       the jet swaps the feathered wings for boosters on short swept wings
//   'boosters'  no feathered wings at all: boosters on the robot's back and on the jet
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mesh, group, box, disc, ring, plate, beam, loft } from '../framework/shapes.js';

const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
const smooth = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const rnd = (a, b) => a + Math.random() * (b - a);
const HOT = new THREE.Color('#fff2d6');
const FIRE = new THREE.Color('#ff7a1c');

// a shape turned on a lathe, lying along z (nose at +z). pts are [radius, along]
function lathe(pts, seg = 36) {
  const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  g.rotateX(Math.PI / 2);
  return g;
}
// a flat fin standing on the z axis: pts are [aft, out], it comes out along +y
function fin(pts, thick = 0.018) {
  const g = plate(pts, thick, 0.004);
  g.rotateY(Math.PI / 2); // aft -> -z, thickness -> x
  return g;
}

// Fuse every still piece of a group that shares a material into one mesh, so a part can carry
// hundreds of bolts, seams and slats and still cost a handful of draw calls.
function bake(g) {
  g.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
  const sets = new Map();
  const gone = [];
  g.traverse((o) => {
    if (!o.isMesh || o.userData.live) return;
    for (let p = o.parent; p && p !== g; p = p.parent) if (p.userData.live) return;
    let geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    if (!geo.attributes.normal) geo.computeVertexNormals();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    if (!sets.has(o.material)) sets.set(o.material, []);
    sets.get(o.material).push(geo);
    gone.push(o);
  });
  for (const o of gone) o.parent.remove(o);
  for (const [mat, geos] of sets) g.add(new THREE.Mesh(mergeGeometries(geos), mat));
  return g;
}
// n things set round the z axis at radius r: make(i) builds one lying on +y
function around(n, r, z, make, start = 0) {
  const out = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const h = new THREE.Group();
    h.rotation.z = start + (i / n) * Math.PI * 2;
    const o = make(i);
    o.position.y += r;
    o.position.z += z;
    h.add(o);
    out.add(h);
  }
  return out;
}

function softDot() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.18, 'rgba(255,255,255,0.62)');
  r.addColorStop(0.45, 'rgba(255,255,255,0.2)');
  r.addColorStop(0.75, 'rgba(255,255,255,0.05)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// Puffs: a pool of soft round specks, each with its own colour, size and life. Used for smoke
// (plain blending) and for fire and glow (additive).
class Puffs {
  constructor(n, additive, dot) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 4);
    this.size = new Float32Array(n);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n).fill(1);
    this.s0 = new Float32Array(n);
    this.s1 = new Float32Array(n);
    this.rgb = new Float32Array(n * 3);
    this.a0 = new Float32Array(n);
    this.grav = new Float32Array(n);
    this.next = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uMap: { value: dot }, uScale: { value: 600 } },
      vertexShader: `attribute vec4 aColor; attribute float aSize; uniform float uScale; varying vec4 vC;
        void main() { vC = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * uScale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D uMap; varying vec4 vC;
        void main() { float a = texture2D(uMap, gl_PointCoord).a * vC.a; if (a < 0.003) discard; gl_FragColor = vec4(vC.rgb, a); }`,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.geo = geo;
  }

  // one speck at `at` moving at `v`, growing from s0 to s1 over `life` seconds
  add(at, vx, vy, vz, color, alpha, s0, s1, life, grav = 0) {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    this.pos.set([at.x, at.y, at.z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.rgb.set([color.r, color.g, color.b], i * 3);
    this.a0[i] = alpha;
    this.s0[i] = s0;
    this.s1[i] = s1;
    this.life[i] = this.max[i] = life;
    this.grav[i] = grav;
  }

  update(dt, scale) {
    this.mat.uniforms.uScale.value = scale;
    const { pos, vel, col, life, max, rgb } = this;
    for (let i = 0; i < this.n; i++) {
      if (life[i] <= 0) {
        if (col[i * 4 + 3] !== 0) col[i * 4 + 3] = this.size[i] = 0;
        continue;
      }
      life[i] -= dt;
      const k = Math.max(0, life[i] / max[i]);
      vel[i * 3 + 1] -= this.grav[i] * dt;
      for (let j = 0; j < 3; j++) {
        vel[i * 3 + j] *= 1 - Math.min(1, 1.4 * dt);
        pos[i * 3 + j] += vel[i * 3 + j] * dt;
      }
      col[i * 4] = rgb[i * 3];
      col[i * 4 + 1] = rgb[i * 3 + 1];
      col[i * 4 + 2] = rgb[i * 3 + 2];
      col[i * 4 + 3] = this.a0[i] * k * Math.min(1, (1 - k) * 12 + 0.25);
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * (1 - k);
    }
    for (const a of Object.values(this.geo.attributes)) a.needsUpdate = true;
  }
}

// An engine flame: a long cone with a white-hot core and shock diamonds standing in it. The body
// burns in uColor, fades to uTip at the far end, and its heart is uCore.
export function burnFlame() {
  const geo = new THREE.ConeGeometry(1, 1, 48, 40, true);
  geo.translate(0, 0.5, 0);
  geo.rotateX(Math.PI); // wide end at the origin, tip at -y
  geo.rotateX(Math.PI / 2); // tip at -z
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color('#35d9f8') },
      uTip: { value: new THREE.Color('#35d9f8') },
      uCore: { value: new THREE.Color('#fff6e6') },
      uTime: { value: 0 },
      uPower: { value: 0 },
      uHot: { value: 0 },
      uWhite: { value: 1 }, // how far the heart of this layer burns out to uCore: low keeps the colour rich
    },
    vertexShader: 'varying float vK; varying float vA; varying vec3 vN; varying vec3 vV; void main() { vK = -position.z; vA = atan(position.y, position.x); vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
    fragmentShader: `uniform vec3 uColor; uniform vec3 uTip; uniform vec3 uCore; uniform float uTime; uniform float uPower; uniform float uHot; uniform float uWhite; varying float vK; varying float vA; varying vec3 vN; varying vec3 vV;
      void main() {
        // vK can stray just past the ends of the cone on an edge-smoothed pixel, and a negative
        // number raised to a power is not a number at all: the glow then spreads that over the whole picture.
        // So every value is clamped before it is raised to a power.
        float k = clamp(vK, 0.0, 1.0);
        float k1 = 1.0 - k;
        float face = pow(clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 1.6);
        float body = pow(k1, 1.35);
        float rings = pow(clamp(abs(sin(k * 22.0 - uTime * 5.0)), 0.0, 1.0), 6.0);
        float diamonds = 0.62 + (0.5 + 1.3 * uHot) * rings * k1;
        float flick = 0.9 + 0.1 * sin(k * 31.0 - uTime * 47.0);
        // fine streaks running down the flame, so it reads as fast gas and not a smooth lamp
        float streak = 0.88 + 0.12 * sin(vA * 14.0 + k * 9.0 - uTime * 9.0);
        vec3 base = mix(uColor, uTip, smoothstep(0.12, 0.85, k));
        vec3 c = mix(base, uCore, clamp((pow(k1, 3.0) * (0.75 + 0.5 * uHot) + rings * 0.5 * uHot) * uWhite, 0.0, 1.0));
        float soft = smoothstep(0.0, 0.06, k1); // the very tip fades out instead of ending in a point
        gl_FragColor = vec4(c * body * diamonds * flick * streak * soft * uPower * 2.3 * (0.12 + face), 1.0);
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  return m;
}

// The boosters are real parts of the robot: they hang from his chest, open up in a teardown, fly
// to their place on the jet and lock in like every other part. Call this before the forms are made.
export const BOOSTER_SECTION = { id: 'boosters', label: 'Boosters', lines: ['Two ignition boosters', 'Petal nozzles and igniter rings'], view: [2.6, 0.18] };
const PETALS = 12;
export function addBoosters(rig, m, kit = 'boosters', pack = { scale: 0.6, gap: 0.13, drop: 0.3, spread: 0.3 }) {
  rig.section(BOOSTER_SECTION);
  rig.root.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(rig.get('chest').body);
  const size = bb.getSize(new THREE.Vector3());
  const mid = bb.getCenter(new THREE.Vector3());
  const hotMat = new THREE.MeshStandardMaterial({ color: '#2b2d33', metalness: 0.85, roughness: 0.42, emissive: '#ff5a14', emissiveIntensity: 0 });
  const boreMat = new THREE.MeshStandardMaterial({ color: '#0a0b0d', metalness: 0.6, roughness: 0.7 });
  // on his back they stand nose up, one each side of the spine
  const left = new THREE.Matrix4().compose(new THREE.Vector3(mid.x + size.x * pack.spread, mid.y - pack.drop, bb.min.z - pack.gap), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), new THREE.Vector3(1, 1, 1));
  const flip = new THREE.Matrix4().makeScale(-1, 1, 1);
  for (const side of ['l', 'r']) {
    const S = side.toUpperCase();
    const part = rig.part({ id: `booster_${side}`, parent: 'chest', label: `Ignition booster ${S}`, section: 'boosters', at: [0, 0, 0], explode: [0.35, 0.7, 0.1], stowed: kit !== 'boosters', note: 'Engine pod with a spiked intake, a petal nozzle and an igniter ring. Rides on his back, and on the wing root of the jet.' });
    const holder = new THREE.Group();
    const into = part.pivot.parent;
    into.updateMatrixWorld(true);
    const world = side === 'l' ? left : new THREE.Matrix4().multiplyMatrices(flip, left); // the right one is a mirror of the left
    new THREE.Matrix4().copy(into.matrixWorld).invert().multiply(world).decompose(holder.position, holder.quaternion, holder.scale);
    into.add(holder);
    holder.add(part.pivot);

    const shell = new THREE.Group();
    shell.add(mesh(lathe([[0.118, -0.78], [0.156, -0.7], [0.172, -0.3], [0.172, 0.3], [0.156, 0.56], [0.13, 0.68], [0.108, 0.665], [0.1, 0.5]]), m.armor));
    for (const z of [0.33, -0.47]) shell.add(mesh(ring(0.174, 0.011, 'z'), m.trim, [0, 0, z]));
    shell.add(mesh(ring(0.166, 0.007, 'z'), m.glow, [0, 0, -0.62]));
    // a spine fairing and a marker band, so it reads as built hardware and not a plain tube
    shell.add(mesh(box(0.1, 0.05, 0.86, 0.016), m.armor2, [0, 0.17, -0.05]));
    shell.add(mesh(box(0.104, 0.054, 0.1, 0.01), m.mark, [0, 0.17, 0.2]));
    shell.add(mesh(box(0.05, 0.03, 0.5, 0.008), m.frame, [-0.165, -0.02, -0.1]));
    // cut lines, bolts, hatches, vents and pipes: the small hard things that make it read as machined metal
    for (const z of [0.46, 0.12, -0.12, -0.3]) shell.add(mesh(ring(0.1726, 0.0035, 'z'), boreMat, [0, 0, z]));
    shell.add(around(6, 0.1716, 0, () => mesh(box(0.005, 0.004, 0.56, 0.001), boreMat), 0.26));
    for (const z of [0.365, 0.295, -0.435, -0.505]) shell.add(around(18, 0.1735, z, () => mesh(disc(0.0055, 0.008, 'y', 6), m.trim)));
    shell.add(around(3, 0.1725, -0.21, () => group([
      mesh(box(0.075, 0.008, 0.13, 0.003), m.armor2),
      ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => mesh(disc(0.005, 0.006, 'y', 6), m.trim, [a * 0.028, 0.004, b * 0.052])),
      mesh(box(0.04, 0.003, 0.012, 0.001), m.mark, [0, 0.005, 0]),
    ]), 1.05));
    shell.add(around(2, 0.1725, 0.03, () => group([0, 1, 2, 3, 4, 5].map((i) => mesh(box(0.06, 0.006, 0.01, 0.001), boreMat, [0, 0, 0.11 + i * 0.022], [-28, 0, 0]))), -Math.PI / 2 + 0.3));
    for (const a of [2.55, 3.73]) {
      const pipe = group([mesh(disc(0.011, 0.74, 'z', 10), m.frame, [0, 0.184, -0.1]), ...[0.2, -0.05, -0.4].map((z) => mesh(box(0.034, 0.018, 0.022, 0.003), m.trim, [0, 0.182, z]))]);
      pipe.rotation.z = a;
      shell.add(pipe);
    }
    shell.add(mesh(lathe([[0.158, 0.555], [0.16, 0.6], [0.136, 0.676]], 36), m.armor2)); // a second-colour lip cowl
    bake(shell);
    const fins = new THREE.Group();
    for (const [deg, mat] of [[-45, m.armor2], [-135, m.armor2], [180, m.trim]]) {
      const h = new THREE.Group();
      h.rotation.z = (deg * Math.PI) / 180;
      h.add(mesh(fin([[0, 0], [0.34, 0], [0.42, 0.17], [0.3, 0.19]]), mat, [0, 0.15, -0.38]));
      fins.add(h);
    }
    const intake = new THREE.Group();
    const spike = new THREE.Group(); // draws back into the shell while he carries them on his back
    intake.add(spike);
    spike.add(mesh(disc([0.004, 0.086], 0.4, 'z', 24), m.trim, [0, 0, 0.64]), mesh(ring(0.119, 0.012, 'z'), m.trim, [0, 0, 0.672]), mesh(ring(0.096, 0.008, 'z'), m.glow, [0, 0, 0.58]));
    const fan = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const h = new THREE.Group();
      h.rotation.z = (i / 9) * Math.PI * 2;
      h.add(mesh(box(0.016, 0.1, 0.03, 0.003), m.frame, [0, 0.055, 0], [0, 28, 0]));
      fan.add(h);
    }
    fan.position.z = 0.54;
    intake.add(fan);
    // the nozzle: a ring of petals that open as the engine comes up
    const nozzle = new THREE.Group();
    const petals = [];
    for (let i = 0; i < PETALS; i++) {
      const turn = new THREE.Group();
      turn.rotation.z = (i / PETALS) * Math.PI * 2;
      const hinge = new THREE.Group();
      hinge.position.set(0, 0.117, -0.77);
      hinge.add(mesh(box(0.058, 0.012, 0.25, 0.004), hotMat, [0, 0, -0.125]));
      hinge.add(mesh(box(0.009, 0.007, 0.21, 0.001), boreMat, [0, 0.008, -0.12])); // a stiffening rib down each petal
      hinge.add(mesh(box(0.03, 0.01, 0.03, 0.002), m.trim, [0, 0.01, -0.012])); // and its hinge block
      hinge.userData.live = true;
      turn.add(hinge);
      nozzle.add(turn);
      petals.push(hinge);
    }
    nozzle.add(mesh(disc(0.114, 0.14, 'z', 24), boreMat, [0, 0, -0.74]));
    const throatMat = new THREE.MeshStandardMaterial({ color: '#050607', metalness: 0.5, roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0 });
    nozzle.add(mesh(new THREE.CircleGeometry(0.1, 24), throatMat, [0, 0, -0.815], [0, 180, 0]));
    // inside the nozzle: a flame holder of rings and spokes, seen when you look up the pipe
    nozzle.add(mesh(ring(0.07, 0.006, 'z'), boreMat, [0, 0, -0.8]), mesh(ring(0.035, 0.006, 'z'), boreMat, [0, 0, -0.8]), around(8, 0.052, -0.8, () => mesh(box(0.006, 0.09, 0.006, 0.001), boreMat)));
    nozzle.add(mesh(ring(0.124, 0.007, 'z'), m.trim, [0, 0, -0.775]), around(12, 0.127, -0.745, () => mesh(box(0.012, 0.012, 0.06, 0.002), m.frame), Math.PI / 12));
    part.add('Booster shell', shell, [0, 0, 0]);
    part.add('Tail fins', fins, [0, 0.3, -0.25]);
    part.add('Intake spike and fan', intake, [0, 0, 0.5]);
    part.add('Petal nozzle', nozzle, [0, 0, -0.5]);
    // the armour housing: on his back each booster sits inside a faceted shell in his own armour
    // colours, so it reads as part of his back. Only the nozzle shows, until it lights.
    let shroud = null;
    if (pack.shroud && kit === 'boosters') {
      const out = 0.215; // how far the housing stands out past the booster's centre line
      const back = pack.gap / pack.scale + 0.3; // and how far in it reaches, well into his back so no gap shows
      const d = out + back;
      const zc = -(out - back) / 2;
      // steep chamfers leave only a narrow flat down the middle, so no wide face can mirror a lamp
      const hull = loft([
        { y: -0.6, w: 0.36, d: d * 0.8, c: 0.13, z: zc + d * 0.1 },
        { y: -0.4, w: 0.45, d, c: 0.16, z: zc },
        { y: 0.5, w: 0.47, d, c: 0.17, z: zc },
        { y: 0.74, w: 0.4, d: d * 0.78, c: 0.15, z: zc + d * 0.11 },
        { y: 0.9, w: 0.24, d: d * 0.4, c: 0.08, z: zc + d * 0.3 },
      ]);
      hull.rotateX(Math.PI / 2);
      shroud = new THREE.Group();
      // his armour colour in a duller finish: the housing's big flat faces would mirror the lamps
      // straight into the camera otherwise. buildArsenal keeps its colour in step with the paint line.
      const hullMat = m.armor.clone();
      hullMat.roughness = Math.max(hullMat.roughness, 0.62);
      hullMat.metalness = Math.min(hullMat.metalness, 0.55);
      if ('clearcoat' in hullMat) Object.assign(hullMat, { clearcoat: 0.2, clearcoatRoughness: 0.5 }); // the lacquer coat is what mirrors
      shroud.userData.hullMat = hullMat;
      shroud.add(mesh(hull, hullMat));
      // a raised spine in the second colour, bronze end caps, a marker bar and a row of dark louvres
      shroud.add(mesh(box(0.1, 0.03, 0.74, 0.012), m.armor2, [0, out, 0.06]));
      shroud.add(mesh(box(0.115, 0.012, 0.03, 0.004), m.trim, [0, out + 0.006, 0.445]), mesh(box(0.115, 0.012, 0.03, 0.004), m.trim, [0, out + 0.006, -0.325]));
      shroud.add(mesh(box(0.07, 0.012, 0.05, 0.004), m.mark, [0, out + 0.012, 0.34]));
      for (let i = 0; i < 5; i++) shroud.add(mesh(box(0.075, 0.012, 0.022, 0.002), boreMat, [0, out + 0.011, 0.16 - i * 0.055], [-24, 0, 0]));
      shroud.add(mesh(ring(0.2, 0.016, 'z'), m.trim, [0, 0, -0.6])); // the collar the nozzle comes out of
      // depth: a second shell stepped out over the top half, then on each chamfer a raised panel with
      // a light slit, bolt heads and a bank of louvres, so no face of the housing is a plain slab
      const cap = loft([
        { y: 0.2, w: 0.49, d: d * 0.6, c: 0.165, z: out - d * 0.3 + 0.012 },
        { y: 0.5, w: 0.5, d: d * 0.6, c: 0.175, z: out - d * 0.3 + 0.014 },
        { y: 0.76, w: 0.42, d: d * 0.5, c: 0.155, z: out - d * 0.25 - d * 0.1 },
      ]);
      cap.rotateX(Math.PI / 2);
      shroud.add(mesh(cap, m.armor2));
      for (const sg of [1, -1]) {
        const face = new THREE.Group(); // lies on the chamfer: x across it, y out of it, z along the housing
        face.position.set(sg * 0.158, out - 0.082, 0);
        face.rotation.z = -sg * Math.PI / 4;
        face.add(mesh(box(0.15, 0.016, 0.3, 0.006), hullMat, [0, 0.014, 0.36]));
        face.add(mesh(box(0.016, 0.01, 0.2, 0.003), m.glow, [0, 0.024, 0.36]));
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) face.add(mesh(disc(0.008, 0.01, 'y', 6), m.trim, [a * 0.055, 0.022, 0.36 + b * 0.125]));
        face.add(mesh(box(0.16, 0.014, 0.36, 0.005), m.armor2, [0, 0.004, -0.09]));
        for (let i = 0; i < 6; i++) face.add(mesh(box(0.11, 0.014, 0.022, 0.002), boreMat, [0, 0.012, 0.05 - i * 0.052], [-26, 0, 0]));
        face.add(mesh(box(0.13, 0.012, 0.022, 0.003), m.trim, [0, 0.012, -0.3]));
        face.add(mesh(disc(0.012, 0.46, 'z', 8), m.frame, [sg * 0.092, -0.004, -0.06])); // a feed pipe tucked under the panel's edge
        shroud.add(face);
      }
      bake(shroud);
      part.add('Armour housing', shroud, [0, 0.45, 0.1]);
    }
    part.pod = { shell, nozzle, petals, fan, hotMat, boreMat, throatMat, fins, spike, shroud, pack };
  }
}

export function buildArsenal({ rig, stage, paint, forms, effects, kit = 'boosters', flame = null }) {
  // the flame's colours: a preset { color, core, tip }, or nothing to follow the paint line's light
  let flamePreset = flame && flame.color ? flame : null;
  const fBody = new THREE.Color();
  const fTip = new THREE.Color();
  const fCore = new THREE.Color();
  const m = paint.mats;
  const emit = (type, detail) => window.dispatchEvent(new CustomEvent('sentinel:fx', { detail: { type, ...detail } }));
  // metal that glows when it has been burning for a while: nozzle petals and heat fins
  const { hotMat, boreMat, pack } = rig.get('booster_l').pod;
  const dot = softDot();
  const shadow = (o) => o.traverse((x) => x.isMesh && (x.castShadow = true));
  rig.root.updateMatrixWorld(true);

  // ---- a rocket rack: a box of six tubes on a short arm -----------------------------------------
  const tubeAt = [];
  for (const y of [0.032, -0.032]) for (const x of [-0.068, 0, 0.068]) tubeAt.push([x, y]);
  const makeRack = () => {
    const g = new THREE.Group();
    g.add(mesh(box(0.25, 0.15, 0.5, 0.02), m.armor2));
    g.add(mesh(box(0.27, 0.022, 0.36, 0.006), m.trim, [0, 0.082, -0.02]));
    g.add(mesh(box(0.255, 0.03, 0.06, 0.006), m.mark, [0, 0, -0.16]));
    g.add(mesh(box(0.08, 0.1, 0.16, 0.012), m.frame, [0, -0.11, -0.08]));
    for (const [x, y] of tubeAt) {
      g.add(mesh(disc(0.027, 0.03, 'z', 14), boreMat, [x, y, 0.245]));
      g.add(mesh(ring(0.028, 0.005, 'z'), m.glow, [x, y, 0.258]));
    }
    shadow(g);
    return g;
  };

  // The working pieces of each booster, added once the forms have measured the parts: the igniter
  // ring, the heat fins, the rocket rack and the flames.
  const fitOut = (part, side) => {
    const { shell, nozzle, petals, fan, throatMat } = part.pod;
    // the igniter: a ring of studs inside the nozzle that spins up and sparks before the flame catches
    const igniter = new THREE.Group();
    const igMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    igniter.add(mesh(ring(0.082, 0.007, 'z'), igMat));
    for (let i = 0; i < 6; i++) igniter.add(mesh(new THREE.SphereGeometry(0.014, 8, 6), igMat, [Math.cos(i * 1.047) * 0.082, Math.sin(i * 1.047) * 0.082, 0]));
    igniter.position.z = -0.86;
    nozzle.add(igniter);
    // heat fins: slide out of the shell at full throttle and glow
    const heat = [];
    for (const deg of [0, 120, 240]) {
      const h = new THREE.Group();
      h.rotation.z = ((deg + 60) * Math.PI) / 180;
      const f = mesh(fin([[0, 0], [0.5, 0], [0.56, 0.12], [0.08, 0.12]], 0.014), hotMat, [0, 0.06, 0.16]);
      f.castShadow = true;
      h.add(f);
      shell.add(h);
      heat.push(f);
    }
    // a rocket rack that rises out of the top
    const rack = makeRack();
    const rackArm = new THREE.Group();
    rackArm.position.set(0, 0.2, 0.02);
    rackArm.add(rack);
    shell.add(rackArm);
    const flame = burnFlame();
    flame.position.z = -0.9;
    const coreFlame = burnFlame();
    coreFlame.position.z = -0.9;
    nozzle.add(flame, coreFlame);
    return { part, petals, fan, igniter, igMat, heat, rack, rackArm, flame, coreFlame, side, throatMat };
  };

  const pods = [rig.get('booster_l'), rig.get('booster_r')].map((part, i) => fitOut(part, i ? -1 : 1));
  const jetRoot = new THREE.Group(); // rides with the body, banks with it
  rig.tilt.add(jetRoot);
  const chest = rig.get('chest');
  const bb = new THREE.Box3().setFromObject(chest.body);

  // short swept wings that carry the boosters on the jet when the feathered wings are gone
  const stubs = [];
  const tips = []; // a point at each wing tip, where the vapour trails come off
  if (kit !== 'wings') {
    for (const side of [1, -1]) {
      const g = new THREE.Group();
      const outline = [[0.3, -0.25], [1.42, 0.82], [1.42, 1.22], [0.98, 1.5], [0.3, 1.62]]; // [out, aft]
      const wingGeo = plate(outline, 0.05, 0.012);
      wingGeo.rotateX(-Math.PI / 2); // the outline's second number runs aft, so it ends up along -z
      const w = mesh(wingGeo, m.armor);
      const panelGeo = plate([[0.42, 0.05], [1.3, 0.86], [1.3, 1.12], [0.42, 1.3]], 0.062, 0.006);
      panelGeo.rotateX(-Math.PI / 2);
      g.add(w, mesh(panelGeo, m.armor2));
      g.add(beam([0.31, 0.03, 0.24], [1.41, 0.03, -0.81], 0.012, 0.03, m.edge));
      g.add(beam([1.43, 0, -0.8], [1.43, 0, -1.24], 0.07, 0.05, m.trim));
      g.add(beam([1.0, 0.032, -1.05], [1.3, 0.032, -1.05], 0.012, 0.09, m.mark));
      g.add(mesh(fin([[0, 0], [0.36, 0], [0.44, 0.3], [0.3, 0.32]], 0.024), m.armor2, [1.38, 0.0, -0.86], [0, 0, -22]));
      // ---- wing detail: control surfaces, cut lines, rivets, pylon, lights ----
      const le = (x) => 0.25 - (x - 0.3) * 0.955; // where the leading edge is at span x
      const te = (x) => (x < 0.98 ? -1.62 + (x - 0.3) * 0.176 : -1.5 + (x - 0.98) * 0.636); // and the trailing edge
      for (const y of [0.0318, -0.0318]) {
        // chordwise and spanwise cut lines, top and bottom
        for (const x of [0.56, 0.82, 1.08]) g.add(beam([x, y, le(x) - 0.1], [x, y, te(x) + 0.05], 0.003, 0.005, boreMat));
        g.add(beam([0.44, y, -0.5], [1.28, y, -0.95], 0.003, 0.005, boreMat));
        g.add(beam([0.44, y, -1.26], [0.96, y, -1.2], 0.003, 0.006, boreMat)); // the flap hinge line
        g.add(beam([1.0, y, -1.19], [1.3, y, -1.0], 0.003, 0.006, boreMat)); // the aileron hinge line
        // a row of rivets behind the leading edge, and one along the root
        for (let i = 0; i < 14; i++) {
          const x = 0.46 + i * 0.062;
          g.add(mesh(disc(0.006, 0.004, 'y', 6), m.trim, [x, y, le(x) - 0.14]));
        }
        for (let i = 0; i < 12; i++) g.add(mesh(disc(0.006, 0.004, 'y', 6), m.trim, [0.45, y, 0 - i * 0.11]));
      }
      // flap and aileron stand a hair proud of the wing, in the second colour, with their actuator fairings
      const surf = (pts) => {
        const geo = plate(pts, 0.058, 0.004);
        geo.rotateX(-Math.PI / 2);
        return mesh(geo, m.armor);
      };
      g.add(surf([[0.46, 1.285], [0.95, 1.225], [0.95, 1.5], [0.46, 1.585]]), surf([[1.0, 1.21], [1.29, 1.025], [1.4, 1.03], [1.4, 1.215], [1.0, 1.47]]));
      for (const x of [0.6, 0.86]) g.add(mesh(box(0.035, 0.03, 0.2, 0.008), m.frame, [x, -0.04, -1.3]));
      // vortex generators: a line of tiny blades on top
      for (let i = 0; i < 7; i++) g.add(mesh(box(0.004, 0.016, 0.03, 0.001), m.trim, [0.62 + i * 0.09, 0.04, -0.42 - i * 0.075], [0, 18, 0]));
      // a slat along the leading edge in the second colour
      g.add(beam([0.36, 0, 0.165], [1.4, 0, -0.83], 0.034, 0.05, m.armor2));
      // the root fairing where the wing meets the body, with cooling slots
      g.add(mesh(box(0.1, 0.085, 1.5, 0.02), m.armor2, [0.33, 0.005, -0.75]));
      for (let i = 0; i < 9; i++) g.add(mesh(box(0.07, 0.006, 0.014, 0.001), boreMat, [0.335, 0.049, -0.3 - i * 0.03], [-24, 0, 0]));
      // the pylon the missile hangs from, and a sway brace
      g.add(mesh(box(0.05, 0.1, 0.42, 0.012), m.frame, [1.0, -0.075, -1.3]), mesh(box(0.14, 0.014, 0.05, 0.004), m.trim, [1.0, -0.12, -1.22]), mesh(box(0.14, 0.014, 0.05, 0.004), m.trim, [1.0, -0.12, -1.42]));
      // tip rail end caps and the navigation light
      g.add(mesh(disc(0.02, 0.05, 'z', 10), m.frame, [1.43, 0, -0.76]), mesh(new THREE.SphereGeometry(0.018, 10, 8), m.glow, [1.445, 0.02, -1.26]));
      bake(g);
      g.scale.x = side;
      g.position.set(0, 0.02, 0);
      shadow(g);
      jetRoot.add(g);
      stubs.push(g);
      const tip = new THREE.Object3D();
      tip.position.set(1.44, 0, -1.12);
      g.add(tip);
      tips.push(tip);
    }
  }

  // The engine pods under the body are plain shells in the model. On the jet each gets a proper back
  // end (a cowl, a ring of nozzle petals, a flame holder up the pipe) and cut lines, bolt rings,
  // hatches and a vent bank along its length, so the tail is machinery and not two smooth domes.
  const keel = new THREE.Group();
  {
    const R = 0.236; // the pod's radius; its axis runs along z at x 0.105, y -0.205
    for (const sx of [1, -1]) {
      const pod = new THREE.Group();
      pod.position.set(sx * 0.105, -0.205, 0);
      // back end
      // back end: the shell boat-tails in to its own nozzle, so the two engines end as two clear pipes
      pod.add(mesh(lathe([[R + 0.004, -2.2], [R + 0.008, -2.3], [0.17, -2.52], [0.104, -2.74], [0.09, -2.74], [0.098, -2.5]], 40), m.armor2));
      pod.add(mesh(ring(R + 0.008, 0.008, 'z'), m.trim, [0, 0, -2.2]), mesh(ring(0.172, 0.005, 'z'), boreMat, [0, 0, -2.52]), mesh(ring(0.1, 0.006, 'z'), m.trim, [0, 0, -2.742]));
      pod.add(around(12, 0.2, -2.4, () => mesh(box(0.012, 0.012, 0.2, 0.002), m.frame, [0, 0, 0], [-17, 0, 0]), 0.2)); // actuator rods down the boat-tail
      pod.add(around(12, 0.088, -2.74, () => group([mesh(box(0.042, 0.008, 0.13, 0.002), hotMat, [0, 0, -0.05], [-9, 0, 0]), mesh(box(0.006, 0.005, 0.1, 0.001), boreMat, [0, 0.006, -0.05], [-9, 0, 0])])));
      pod.add(mesh(disc(0.09, 0.22, 'z', 24), boreMat, [0, 0, -2.62]));
      pod.add(mesh(ring(0.05, 0.006, 'z'), m.frame, [0, 0, -2.72]), around(8, 0.045, -2.72, () => mesh(box(0.006, 0.085, 0.006, 0.001), m.frame)));
      pod.add(mesh(disc([0.003, 0.028], 0.09, 'z', 12), m.trim, [0, 0, -2.76], [180, 0, 0]));
      pod.add(mesh(ring(0.07, 0.005, 'z'), m.glow, [0, 0, -2.7]));
      // along the shell (only the outer and lower half shows; the inner sides meet)
      for (const z of [-1.05, -1.5, -1.95]) pod.add(mesh(ring(R + 0.001, 0.004, 'z'), boreMat, [0, 0, z]));
      for (const z of [-1.0, -1.1, -2.12]) pod.add(around(22, R + 0.002, z, () => mesh(disc(0.006, 0.008, 'y', 6), m.trim)));
      for (const a of [-1.2, -2.0, -2.75]) {
        const strip = group([mesh(box(0.005, 0.004, 1.0, 0.001), boreMat, [0, R, -1.6])]);
        strip.rotation.z = sx * a;
        pod.add(strip);
      }
      const side = group([
        mesh(box(0.11, 0.01, 0.2, 0.004), m.armor2, [0, R + 0.002, -1.28]),
        ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([i, j]) => mesh(disc(0.006, 0.008, 'y', 6), m.trim, [i * 0.042, R + 0.008, -1.28 + j * 0.082])),
        mesh(box(0.06, 0.004, 0.016, 0.001), m.mark, [0, R + 0.008, -1.28]),
        ...[0, 1, 2, 3, 4, 5, 6].map((i) => mesh(box(0.1, 0.008, 0.012, 0.001), boreMat, [0, R + 0.001, -1.62 - i * 0.03], [-30, 0, 0])),
        mesh(box(0.13, 0.006, 0.26, 0.003), m.frame, [0, R - 0.001, -1.71]),
      ]);
      side.rotation.z = sx * -1.75;
      const belly = group([
        mesh(box(0.1, 0.012, 0.7, 0.004), m.armor2, [0, R + 0.002, -1.55]),
        mesh(box(0.03, 0.016, 0.62, 0.004), m.trim, [0, R + 0.006, -1.55]),
      ]);
      belly.rotation.z = sx * -2.75;
      pod.add(side, belly);
      keel.add(pod);
    }
    bake(keel);
    shadow(keel);
    keel.traverse((o) => o.isMesh && (o.receiveShadow = true));
    jetRoot.add(keel);
  }

  // gun pods under the nose: three barrels each, spin when they fire
  const guns = [];
  for (const side of [1, -1]) {
    const g = new THREE.Group();
    g.add(mesh(box(0.11, 0.1, 0.42, 0.02), m.armor2));
    g.add(mesh(box(0.115, 0.03, 0.1, 0.006), m.trim, [0, 0.02, -0.1]));
    const spin = new THREE.Group();
    for (let i = 0; i < 3; i++) spin.add(mesh(disc(0.013, 0.34, 'z', 10), m.frame, [Math.cos(i * 2.094) * 0.024, Math.sin(i * 2.094) * 0.024, 0]));
    spin.add(mesh(disc(0.04, 0.03, 'z', 14), m.trim, [0, 0, 0.12]));
    spin.position.set(0, -0.02, 0.33);
    g.add(spin);
    const flashMat = new THREE.MeshBasicMaterial({ map: dot, color: '#ffd9a0', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const flash = new THREE.Group();
    for (const r of [0, Math.PI / 2]) {
      const q = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.2), flashMat);
      q.rotation.set(0, Math.PI / 2, r, 'ZYX');
      flash.add(q);
    }
    const front = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), flashMat);
    flash.add(front);
    flash.position.set(0, -0.02, 0.62);
    g.add(flash);
    shadow(g);
    flash.traverse((o) => (o.castShadow = false));
    g.userData = { spin, flash, flashMat, side };
    jetRoot.add(g);
    guns.push(g);
  }

  // the robot's own shoulder racks: rise from behind his shoulders at full throttle
  const backRacks = [];
  for (const side of [1, -1]) {
    const arm = new THREE.Group();
    const rack = makeRack();
    arm.add(rack);
    const at = new THREE.Vector3(side * (bb.max.x - bb.min.x) * 0.27, bb.max.y - 0.16, bb.min.z + 0.1);
    arm.position.copy(at);
    stage.scene.add(arm);
    arm.updateMatrixWorld(true);
    chest.body.attach(arm);
    arm.userData = { home: arm.position.clone(), rack };
    backRacks.push(arm);
  }

  // the vapour cone: the ring of mist that snaps round him when he punches through a speed boost
  const coneGeo = new THREE.ConeGeometry(1, 1, 40, 8, true);
  coneGeo.translate(0, -0.5, 0);
  coneGeo.rotateX(Math.PI / 2); // apex at the origin, opening toward -z
  const cone = new THREE.Mesh(
    coneGeo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uPower: { value: 0 }, uColor: { value: new THREE.Color('#ffffff') } },
      vertexShader: 'varying float vK; void main() { vK = -position.z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uPower; uniform vec3 uColor; varying float vK; void main() { float a = smoothstep(0.25, 1.0, vK) * (1.0 - smoothstep(0.9, 1.0, vK)); gl_FragColor = vec4(uColor * a * uPower, 1.0); }',
    }),
  );
  cone.frustumCulled = false;
  cone.visible = false;
  cone.position.z = 1.7;
  jetRoot.add(cone);

  // ---- things that fly free of him: rockets, smoke, fire, tracers ------------------------------
  const smoke = new Puffs(1400, false, dot);
  const glow = new Puffs(900, true, dot);
  stage.scene.add(smoke.points, glow.points);

  const ROCKETS = 44;
  const rocketGeo = (() => {
    const g = lathe([[0.001, -0.17], [0.03, -0.16], [0.03, 0.08], [0.018, 0.15], [0.001, 0.19]], 10);
    return g;
  })();
  const rocketMat = new THREE.MeshStandardMaterial({ color: '#c9ced6', metalness: 0.7, roughness: 0.35, emissive: '#ff8a3a', emissiveIntensity: 0.25 });
  const rocketMesh = new THREE.InstancedMesh(rocketGeo, rocketMat, ROCKETS);
  rocketMesh.frustumCulled = false;
  rocketMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  stage.scene.add(rocketMesh);
  const rockets = Array.from({ length: ROCKETS }, () => ({ live: false, pos: new THREE.Vector3(), dir: new THREE.Vector3(), carry: new THREE.Vector3(), axis: new THREE.Vector3(), curl: 0, speed: 0, fuse: 0, puff: 0 }));
  let nextRocket = 0;
  const hide = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < ROCKETS; i++) rocketMesh.setMatrixAt(i, hide);

  const TRACERS = 64;
  const tracerPos = new Float32Array(TRACERS * 6);
  const tracerGeo = new THREE.BufferGeometry();
  tracerGeo.setAttribute('position', new THREE.BufferAttribute(tracerPos, 3));
  const tracerMesh = new THREE.LineSegments(tracerGeo, new THREE.LineBasicMaterial({ color: new THREE.Color(3, 2.3, 1.2), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  tracerMesh.frustumCulled = false;
  stage.scene.add(tracerMesh);
  const tracers = Array.from({ length: TRACERS }, () => ({ life: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3() }));
  let nextTracer = 0;

  const fireLight = new THREE.PointLight('#ffb070', 0, 9, 2);
  stage.scene.add(fireLight);
  const blast = new THREE.PointLight('#ffb070', 0, 16, 2);
  stage.scene.add(blast);
  let blastLevel = 0;

  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  const u = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const mat4 = new THREE.Matrix4();
  const Z = new THREE.Vector3(0, 0, 1);
  const ONE = new THREE.Vector3(1, 1, 1);
  const fwd = new THREE.Vector3();
  const up = new THREE.Vector3();
  const left = new THREE.Vector3();
  const carry = new THREE.Vector3();
  const tint = new THREE.Color();
  const grey = new THREE.Color('#8b9099');
  const white = new THREE.Color('#ffffff');

  const explode = (at, big = 1) => {
    tint.copy(FIRE).lerp(HOT, 0.4);
    for (let i = 0; i < 7; i++) glow.add(at, rnd(-2, 2), rnd(-1, 2.5), rnd(-2, 2), i < 2 ? HOT : tint, 1, 0.4 * big, rnd(1.6, 2.8) * big, rnd(0.25, 0.5));
    for (let i = 0; i < 5; i++) smoke.add(at, rnd(-1.2, 1.2), rnd(0, 1.6), rnd(-1.2, 1.2), grey, 0.3, 0.6 * big, rnd(2.0, 3.2) * big, rnd(0.9, 1.6));
    effects.spark(at, 26);
    effects.ring(at, 1.5 * big, 0.35, false);
    blast.position.copy(at);
    blastLevel = Math.max(blastLevel, 1);
    emit('explode');
  };

  const launch = (at, dir) => {
    const r = rockets[nextRocket];
    nextRocket = (nextRocket + 1) % ROCKETS;
    r.live = true;
    r.pos.copy(at);
    r.dir.copy(dir).normalize();
    r.carry.copy(carry);
    r.axis.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
    r.curl = rnd(0.5, 2.4) * (Math.random() < 0.5 ? -1 : 1);
    r.speed = rnd(5, 8);
    r.fuse = rnd(0.9, 1.9);
    r.puff = 0;
    for (let i = 0; i < 3; i++) glow.add(at, dir.x * 2 + rnd(-1, 1), dir.y * 2 + rnd(-1, 1), dir.z * 2 + rnd(-1, 1), HOT, 0.9, 0.25, 0.6, 0.14);
    smoke.add(at, -dir.x * 2, -dir.y * 2, -dir.z * 2, grey, 0.3, 0.2, 0.9, 0.7);
    emit('rocket');
  };

  const state = {
    power: 0,
    heat: 0,
    ign: 9, // seconds since the boosters were last lit
    lit: false,
    fire: 0,
    rocketClock: 0,
    gunClock: 0,
    flareClock: 0,
    cone: 0,
    rackTurn: 0,
    fireOn: false,
  };

  const api = {
    kit,
    get power() {
      return state.power;
    },
    pods,
    tips,
    smoke,
    glow,
    // the flame colours this frame ({ body, tip, core }), for other fires that burn to match (the Drake's tail and breath)
    flame: { body: fBody, tip: fTip, core: fCore },
    // the booster flames' colours: a preset from FLAMES, or nothing to follow the paint line
    setFlame(preset) {
      flamePreset = preset && preset.color ? preset : null;
    },
    // a speed boost in the air: a vapour cone, two rings of force behind him and a flash
    burst(heading) {
      state.cone = 1;
      jetRoot.getWorldPosition(v);
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, heading);
      effects.ring(v, 4.2, 0.55, false, q);
      effects.ring(v.clone().addScaledVector(fwd, -1.2), 2.6, 0.4, false, q);
      effects.kick(v, 0.16, 1.6);
      for (const p of pods) {
        p.flame.getWorldPosition(w);
        for (let i = 0; i < 10; i++) glow.add(w, -fwd.x * rnd(4, 12) + rnd(-1.5, 1.5), rnd(-1.5, 1.5), -fwd.z * rnd(4, 12) + rnd(-1.5, 1.5), HOT, 0.8, 0.2, 0.6, rnd(0.2, 0.45));
      }
      emit('boost');
    },
    // ctx: { flying, fly (0..1), boost (0..1), fire (0..1), overdrive (0..1), heading, speed, open,
    //        mouth, aim: as the Drake, where his jaw is and which way it points (his guns fire from it) }
    update(dt, time, ctx) {
      const lineC = paint.mats.glow.emissive; // the paint line's light: the keel and stub wings keep it
      if (flamePreset) {
        fBody.set(flamePreset.color);
        fTip.set(flamePreset.tip || flamePreset.color);
        fCore.set(flamePreset.core || '#fff6e6');
      } else {
        fBody.copy(lineC);
        fTip.copy(lineC);
        fCore.copy(HOT);
      }
      const glowC = fBody;
      fwd.set(Math.sin(ctx.heading), 0, Math.cos(ctx.heading));
      up.set(0, 1, 0).applyQuaternion(rig.tilt.getWorldQuaternion(q));
      left.crossVectors(up, fwd).normalize();
      carry.copy(fwd).multiplyScalar(ctx.speed);

      // ---- where the boosters are ----
      // the boosters are out and locked when their part is at full size and nothing is in pieces
      const lead = pods[0].part.pivot;
      const dep = lead.visible && lead.scale.x > 0.3 && !forms.busy && !ctx.open ? 1 : 0;
      const jetK = smooth((ctx.fly - 0.7) / 0.27);
      // on his back they are packed down: fins flat, spike drawn in, armour housing closed round
      // them. They open out as they grow to their jet size.
      if (pack.fold || pack.shroud) {
        const outK = smooth((lead.scale.x - pack.scale) / Math.max(0.01, 0.82 - pack.scale) / 0.7);
        for (const p of pods) {
          const pod = p.part.pod;
          if (pack.fold) {
            pod.fins.scale.setScalar(Math.max(1e-3, outK));
            pod.fins.visible = outK > 0.01;
            pod.spike.position.z = -0.24 * (1 - outK);
          }
          if (pod.shroud) {
            pod.shroud.userData.hullMat.color.copy(paint.mats.armor.color);
            pod.shroud.scale.setScalar(Math.max(1e-3, 1 - outK));
            pod.shroud.visible = outK < 0.99;
          }
        }
      }
      const keelK = jetK * (ctx.open ? 0 : 1);
      keel.visible = keelK > 0.003;
      keel.scale.setScalar(Math.max(1e-4, keelK));
      for (const s of stubs) {
        const k = jetK * (ctx.open ? 0 : 1);
        s.visible = k > 0.003;
        s.scale.set(Math.sign(s.scale.x) * Math.max(1e-4, k), Math.max(1e-4, k), Math.max(1e-4, k));
      }

      // ---- how hard they burn ----
      // on the jet they idle with a pilot flame and roar on the boost; on the robot's back they
      // light only when he is told to burn
      const want = dep > 0.9 ? Math.max(ctx.boost, ctx.fire, ctx.flying ? 0 : ctx.overdrive) : 0;
      if (want > 0.5 && !state.lit) {
        state.lit = true;
        state.ign = 0;
        emit('ignite');
      } else if (want < 0.2) state.lit = false;
      const wasCatching = state.ign < 0.45;
      state.ign += dt;
      if (wasCatching && state.ign >= 0.45 && state.lit) {
        // the flame catches
        for (const p of pods) {
          p.flame.getWorldPosition(v);
          u.set(0, 0, -1).transformDirection(p.flame.matrixWorld);
          effects.ring(v, 0.9, 0.3, false, q.setFromUnitVectors(Z, u));
          effects.spark(v, 30);
          for (let i = 0; i < 8; i++) glow.add(v, u.x * rnd(2, 7) + rnd(-1, 1), u.y * rnd(2, 7) + rnd(-1, 1), u.z * rnd(2, 7) + rnd(-1, 1), HOT, 0.9, 0.25, 0.9, rnd(0.15, 0.35));
        }
        effects.kick(jetRoot.getWorldPosition(v), 0.1, 1.2);
        emit('catch');
      }
      state.power = damp(state.power, want, want > state.power ? 6 : 2.2, dt);
      state.heat = damp(state.heat, state.power, state.power > state.heat ? 0.9 : 0.5, dt);
      hotMat.emissiveIntensity = state.heat * state.heat * 1.5;
      const catching = state.lit && state.ign < 0.45;
      const overshoot = state.lit ? 1 + 0.7 * Math.exp(-Math.max(0, state.ign - 0.45) * 4) : 1;
      const idle = dep > 0.9 && ctx.flying ? 0.14 : 0;
      const burn = catching ? Math.random() * 0.25 : Math.max(idle, state.power * overshoot);
      const openK = Math.max(state.power, catching ? state.ign / 0.45 : 0);
      state.fire = damp(state.fire, dep > 0.9 || !ctx.flying ? ctx.fire : 0, 3, dt);
      const fire = state.fire;
      for (const p of pods) {
        if (!p.part.pivot.visible) continue;
        for (const h of p.petals) h.rotation.x = -0.3 + 0.56 * openK + 0.02 * Math.sin(time * 50 + h.id) * state.power;
        p.fan.rotation.z -= dt * (4 + 50 * Math.max(state.power, ctx.flying ? 0.3 : 0));
        p.igniter.rotation.z += dt * (catching ? 30 : 6 * state.power);
        p.igMat.opacity = catching ? 0.6 + 0.4 * Math.random() : state.power * 0.5;
        p.igMat.color.copy(glowC).lerp(white, 0.6).multiplyScalar(2.5);
        p.throatMat.emissive.copy(glowC).lerp(white, 0.5);
        p.throatMat.emissiveIntensity = Math.min(3, burn * 3);
        if (catching && Math.random() < dt * 30) effects.spark(p.flame.getWorldPosition(v), 5);
        for (const [flame, wide, long, hot] of [[p.flame, 0.12, 1, 0], [p.coreFlame, 0.06, 0.62, 1]]) {
          flame.visible = burn > 0.01;
          if (!flame.visible) continue;
          const un = flame.material.uniforms;
          // the wide outer flame keeps the colour; only the thin inner one burns white-hot
          un.uColor.value.copy(glowC).lerp(fCore, hot ? 0.5 : 0);
          un.uTip.value.copy(fTip).lerp(fCore, hot ? 0.25 : 0);
          un.uWhite.value = hot ? 1 : 0.22;
          un.uCore.value.copy(fCore);
          un.uTime.value = time + p.side;
          un.uPower.value = Math.min(1.3, 0.35 + burn) * (hot ? 0.7 : 0.8);
          un.uHot.value = state.power;
          const wob = 1 + 0.05 * Math.sin(time * 41 + p.side * 2);
          flame.scale.set(wide * (0.55 + 0.95 * openK), wide * (0.55 + 0.95 * openK), Math.max(0.05, (0.25 + 3.4 * burn) * long * wob));
        }
        // exhaust: glowing specks torn off the flame, and a thin smoke trail at full burn
        if (state.power > 0.4 && Math.random() < dt * 80 * state.power) {
          p.flame.getWorldPosition(v);
          u.set(rnd(-0.03, 0.03), rnd(-0.03, 0.03), -1).transformDirection(p.flame.matrixWorld).multiplyScalar(rnd(1, 3));
          tint.copy(Math.random() < 0.5 ? glowC : fTip).lerp(fCore, 0.35);
          glow.add(v.add(u), carry.x * 0.3 + u.x * 2, u.y * 2, carry.z * 0.3 + u.z * 2, tint, 0.6, 0.12, 0.34, rnd(0.2, 0.4));
        }
        // heat fins and the rocket rack come out at full throttle
        for (const f of p.heat) {
          f.position.y = 0.045 + 0.13 * smooth(fire * 1.4);
          f.visible = fire > 0.02;
        }
        const rk = smooth(fire * 1.6 - 0.1);
        p.rackArm.visible = rk > 0.003;
        p.rackArm.scale.setScalar(Math.max(1e-4, rk));
        p.rackArm.position.y = 0.12 + 0.2 * rk;
        p.rackArm.rotation.x = -0.3 * rk;
      }
      // the vapour cone snaps on and fades
      state.cone = Math.max(0, state.cone - dt * 2.2);
      cone.visible = state.cone > 0.01 && ctx.fly > 0.9;
      if (cone.visible) {
        const k = 1 - state.cone;
        cone.scale.set(1.6 + 1.6 * k, 1.6 + 1.6 * k, 2.4 + 1.2 * k);
        cone.position.z = 1.7 - 1.4 * k;
        cone.material.uniforms.uPower.value = state.cone * state.cone * 0.55;
        cone.material.uniforms.uColor.value.copy(white).lerp(glowC, 0.25);
      }

      // ---- gun pods (jet) and shoulder racks (robot) ----
      const air = ctx.fly > 0.9 ? 1 : 0;
      const gunK = smooth(fire * 1.6) * air * (ctx.open ? 0 : 1);
      for (const g of guns) {
        g.visible = gunK > 0.003;
        if (!g.visible) continue;
        g.scale.setScalar(Math.max(1e-4, gunK));
        g.position.set(g.userData.side * 0.2, -0.06 - 0.2 * gunK, 0.62);
        g.userData.spin.rotation.z += dt * 40 * fire;
        const on = fire > 0.75;
        g.userData.flashMat.opacity = on ? 0.5 + 0.5 * Math.random() : 0;
        g.userData.flash.scale.setScalar(on ? 0.6 + Math.random() * 0.8 : 0.01);
        g.userData.flash.rotation.z = Math.random() * 6;
      }
      const landK = smooth(fire * 1.6) * (1 - air) * (ctx.fly < 0.1 ? 1 : 0) * (ctx.open ? 0 : 1);
      for (const arm of backRacks) {
        arm.visible = landK > 0.003;
        if (!arm.visible) continue;
        arm.scale.setScalar(Math.max(1e-4, landK));
        arm.position.copy(arm.userData.home).addScaledVector(THREE.Object3D.DEFAULT_UP, 0.34 * landK);
        arm.userData.rack.rotation.x = -0.55 * landK;
      }

      // ---- firing ----
      const firing = fire > 0.75 && !ctx.open && (air || ctx.fly < 0.1);
      if (firing !== state.fireOn) {
        state.fireOn = firing;
        emit(firing ? 'fire-start' : 'fire-stop');
      }
      fireLight.intensity = 0;
      if (firing) {
        // rockets: one after another from each rack in turn, thrown out in every direction
        state.rocketClock -= dt;
        while (state.rocketClock <= 0) {
          state.rocketClock += 0.085;
          const racks = air ? pods.map((p) => p.rack) : backRacks.map((a) => a.userData.rack);
          const rack = racks[state.rackTurn % racks.length];
          const tube = tubeAt[(state.rackTurn >> 1) % tubeAt.length];
          state.rackTurn++;
          rack.updateWorldMatrix(true, false);
          v.set(tube[0], tube[1], 0.3).applyMatrix4(rack.matrixWorld);
          if (Math.random() < 0.22) u.set(rnd(-1, 1), rnd(0.05, 1), rnd(-1, 1));
          else u.copy(fwd).multiplyScalar(rnd(0.25, 1)).addScaledVector(up, rnd(-0.05, 0.95)).addScaledVector(left, rnd(-1.25, 1.25));
          launch(v, u);
        }
        // guns: tracers straight ahead with a little scatter
        state.gunClock -= dt;
        while (state.gunClock <= 0) {
          state.gunClock += 0.04;
          for (const side of [1, -1]) {
            if (air) {
              const g = guns[side > 0 ? 0 : 1];
              g.userData.flash.getWorldPosition(v);
            } else if (ctx.mouth) {
              // as the Drake the bolts come out of his jaw, along the way his head is pointing
              v.copy(ctx.mouth).addScaledVector(left, side * 0.05);
            } else {
              const hand = rig.get(side > 0 ? 'hand_l' : 'hand_r');
              hand.body.getWorldPosition(v).addScaledVector(fwd, 0.25);
              glow.add(v, fwd.x * 2, rnd(-0.5, 0.5), fwd.z * 2, HOT, 0.8, 0.1, rnd(0.3, 0.55), 0.06);
            }
            const t = tracers[nextTracer];
            nextTracer = (nextTracer + 1) % TRACERS;
            t.life = 0.5;
            t.pos.copy(v);
            t.vel.copy(!air && ctx.mouth ? ctx.aim : fwd).multiplyScalar(70 + ctx.speed).add(u.set(rnd(-2.4, 2.4), rnd(-1.6, 1.6) - (air ? 5 : 0), rnd(-2.4, 2.4)));
          }
        }
        // flares: thrown out to both sides and behind, burning as they fall
        state.flareClock -= dt;
        if (state.flareClock <= 0) {
          state.flareClock = air ? 0.16 : 0.5;
          jetRoot.getWorldPosition(v);
          for (const side of [1, -1]) {
            w.copy(v).addScaledVector(fwd, air ? -1.6 : -0.3).addScaledVector(left, side * 0.4);
            u.copy(left).multiplyScalar(side * rnd(3, 7)).addScaledVector(fwd, -rnd(1, 4)).addScaledVector(up, rnd(0.5, 3)).addScaledVector(carry, 0.6);
            const life = rnd(1.0, 1.6);
            glow.add(w, u.x, u.y, u.z, FIRE, 1, 0.5, 0.25, life, 5);
            glow.add(w, u.x, u.y, u.z, HOT, 1, 0.2, 0.1, life, 5);
            smoke.add(w, u.x * 0.5, u.y * 0.5, u.z * 0.5, grey, 0.16, 0.2, 1.1, 1.2, 1);
          }
        }
        fireLight.position.copy(jetRoot.getWorldPosition(v)).addScaledVector(fwd, 2.2).addScaledVector(up, 0.3);
        fireLight.intensity = 1.5 + 2.5 * Math.random();
      }

      // ---- rockets in the air ----
      let any = false;
      for (let i = 0; i < ROCKETS; i++) {
        const r = rockets[i];
        if (!r.live) continue;
        any = true;
        r.fuse -= dt;
        r.speed = Math.min(30, r.speed + 34 * dt);
        r.dir.applyAxisAngle(r.axis, r.curl * dt).normalize();
        r.carry.multiplyScalar(1 - Math.min(1, 0.8 * dt));
        r.pos.addScaledVector(r.dir, r.speed * dt).addScaledVector(r.carry, dt);
        r.puff -= dt;
        if (r.puff <= 0) {
          r.puff = 0.016;
          w.copy(r.pos).addScaledVector(r.dir, -0.2);
          smoke.add(w, rnd(-0.2, 0.2), rnd(-0.1, 0.3), rnd(-0.2, 0.2), grey, 0.34, 0.1, rnd(0.45, 0.8), rnd(0.8, 1.4));
          glow.add(w, -r.dir.x * 3, -r.dir.y * 3, -r.dir.z * 3, FIRE, 1, 0.4, 0.1, 0.1);
          glow.add(w, 0, 0, 0, HOT, 1, 0.2, 0.05, 0.05);
        }
        if (r.fuse <= 0 || r.pos.y < 0.12) {
          r.live = false;
          rocketMesh.setMatrixAt(i, hide);
          if (r.pos.y < 0.12) r.pos.y = 0.12;
          explode(r.pos, rnd(0.8, 1.3));
          continue;
        }
        rocketMesh.setMatrixAt(i, mat4.compose(r.pos, q.setFromUnitVectors(Z, r.dir), ONE));
      }
      if (any || state.rocketsDirty) rocketMesh.instanceMatrix.needsUpdate = true;
      state.rocketsDirty = any;

      for (let i = 0; i < TRACERS; i++) {
        const t = tracers[i];
        if (t.life <= 0) {
          tracerPos.fill(0, i * 6, i * 6 + 6);
          continue;
        }
        t.life -= dt;
        t.pos.addScaledVector(t.vel, dt);
        if (t.pos.y < 0.05) {
          t.life = 0;
          if (Math.random() < 0.5) effects.spark(t.pos.setY(0.06), 3);
        }
        tracerPos.set([t.pos.x, t.pos.y, t.pos.z, t.pos.x - t.vel.x * 0.06, t.pos.y - t.vel.y * 0.06, t.pos.z - t.vel.z * 0.06], i * 6);
      }
      tracerGeo.attributes.position.needsUpdate = true;

      blastLevel = Math.max(0, blastLevel - dt * 5);
      blast.intensity = blastLevel * 30;
      const scale = stage.renderer.getDrawingBufferSize(new THREE.Vector2()).y / (2 * Math.tan((stage.camera.fov * Math.PI) / 360));
      smoke.update(dt, scale);
      glow.update(dt, scale);
    },
  };
  return api;
}
