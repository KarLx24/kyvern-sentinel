// The Forge Bay: the service hangar Kyv was built in. Walls of ribbed panels, a split bay door
// behind him, two gantries with service arms, an overhead crane, work lights and painted floor
// bands. Depth comes from layers: machines in the middle distance, alcoves let into the walls,
// shafts of light through the haze, raised side decks, and the door standing open on a long
// tunnel. Everything static is welded into one mesh per material, so the whole bay is a dozen
// draw calls and adds no lights or passes of its own.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const CYAN = '#4fd8ff';
const BRONZE = '#c98a3c';
const HALF = 46; // the hall is a square this far from the middle to each wall
const TOP = 24;
const LAMPS = [[-12, -24], [12, -24], [-24, -12], [24, -12], [-24, 12], [24, 12], [-12, 24], [12, 24], [0, -36], [-36, -36], [36, -36], [-36, 0], [36, 0]]; // roof lamps that throw a shaft
const MACHINES = [[-17, -22, 6.4, 'cyan'], [16.5, -21.5, 5.2, 'warm'], [-29.5, -7, 4.4, 'warm'], [30.5, 3, 5.6, 'cyan'], [-22, 19, 5, 'cyan'], [21, 21, 4.2, 'warm']];
const FACE = 0.526; // turned so the bay door sits behind him in the home view

export function buildForge(stage) {
  const lists = {};
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const put = (key, geo, x, y, z, rx = 0, ry = 0, rz = 0) => {
    e.set(rx, ry, rz);
    q.setFromEuler(e);
    m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
    (lists[key] || (lists[key] = [])).push(geo.applyMatrix4(m4));
  };
  const box = (key, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => put(key, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
  const tube = (key, r, h, x, y, z, rx = 0, rz = 0, sides = 14) => put(key, new THREE.CylinderGeometry(r, r, h, sides), x, y, z, rx, 0, rz);
  // soft light drawn as flat cards: shafts under the roof lamps and washes down the alcoves.
  // All of them share one mesh; each card's tint rides in its corner colours.
  const cards = [];
  const card = (wTop, wBottom, h, x, y, z, ry, color, k) => {
    const g = new THREE.BufferGeometry();
    const a = wTop / 2, b = wBottom / 2;
    g.setAttribute('position', new THREE.Float32BufferAttribute([-b, 0, 0, b, 0, 0, a, h, 0, -b, 0, 0, a, h, 0, -a, h, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
    const col = new THREE.Color(color).multiplyScalar(k);
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array(6).fill([col.r, col.g, col.b]).flat(), 3));
    e.set(0, ry, 0);
    q.setFromEuler(e);
    m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
    cards.push(g.applyMatrix4(m4));
  };
  let seed = 23;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  // ---- walls: a run of tall panels between ribs, the same on all four sides ----------------
  // `at(u, out)` places a point u metres along the wall and `out` metres into the hall
  const sides = [
    { at: (u, o) => [u, -HALF + o], ry: 0 },
    { at: (u, o) => [u, HALF - o], ry: Math.PI },
    { at: (u, o) => [-HALF + o, u], ry: Math.PI / 2 },
    { at: (u, o) => [HALF - o, u], ry: -Math.PI / 2 },
  ];
  sides.forEach((s, si) => {
    const wb = (key, w, h, d, u, y, o, rz = 0) => {
      const [x, z] = s.at(u, o);
      box(key, w, h, d, x, y, z, 0, s.ry, rz);
    };
    for (let i = -7; i <= 7; i++) {
      const u = i * 6;
      const door = si === 0 && Math.abs(i) <= 2;
      if (!door) {
        // every other panel stands proud of the wall; the ones between are alcoves lit from above
        const proud = i % 2 !== 0;
        const po = proud ? 1.8 : 0;
        wb('wall', 5.5, TOP, 0.6 + po, u, TOP / 2, 0.3 + po / 2);
        wb('dark', 5.5, 2.4, 0.5, u, 1.2, 0.75 + po); // a darker kick band along the floor
        wb('dark', 4.2, 0.16, 0.1, u, 1.5, 1.02 + po);
        wb('dark', 4.2, 0.16, 0.1, u, 1.0, 1.02 + po);
        if (proud) {
          wb('bronze', 5.5, 0.26, 0.2, u, 7, 0.7 + po);
          wb('wall', 3.4, 2.6, 0.3, u, 4.6, 0.72 + po); // a raised access plate
          wb('dark', 2.6, 0.1, 0.1, u, 4.6, 0.9 + po);
        } else {
          wb('dark', 5.5, 0.5, 2.0, u, 10.1, 1.3); // the alcove's lintel, with its lamp underneath
          wb(i % 4 ? 'lamp' : 'warm', 4.4, 0.08, 0.5, u, 9.82, 1.3);
          const [wx, wz] = s.at(u, 0.66);
          card(4.6, 5.2, 8.9, wx, 0.9, wz, s.ry, i % 4 ? '#cfe6ff' : '#ffc890', 0.34);
          // pipes and a control box standing in the alcove
          for (const du of [-1.9, -1.5]) {
            const [px, pz] = s.at(u + du, 0.85);
            tube('dark', 0.13, 9.4, px, 4.9, pz);
            tube('bronze', 0.17, 0.2, px, 3.2 + du, pz);
          }
          const [vx, vz] = s.at(u + 1.2, 0.9);
          box('dark', 1.5, 2.2, 0.5, vx, 2.5, vz, 0, s.ry);
          box(i % 4 ? 'cyanDim' : 'warm', 0.9, 0.3, 0.06, vx + Math.sin(s.ry) * 0.27, 3, vz + Math.cos(s.ry) * 0.27, 0, s.ry);
        }
        if (i % 3 === 0) wb('dark', 1.6, 1.6, 0.4, u, 17.5, 0.7 + po);
      }
      // the rib between panels, with a light strip let into its face
      if (!(si === 0 && Math.abs(i + 0.5) < 2)) {
        wb('dark', 0.7, TOP, 3.0, u + 3, TOP / 2, 1.5);
        wb('bronze', 0.9, 0.3, 3.2, u + 3, 2.6, 1.5);
        wb(i % 2 ? 'cyan' : 'cyanDim', 0.09, 7, 0.06, u + 3, 6, 3.02);
      }
    }
    wb('dark', HALF * 2, 0.7, 1.2, 0, 14.6, 0.9); // girders right round the hall
    wb('dark', HALF * 2, 1.0, 1.8, 0, TOP - 0.5, 0.9);
    wb('wall', HALF * 2, 0.24, 2.0, 0, 15.1, 1.2); // a catwalk on the girder
    for (let u = -44; u <= 44; u += 4) wb('dark', 0.08, 1.1, 0.08, u, 15.75, 2.1);
    wb('dark', HALF * 2, 0.08, 0.08, 0, 16.3, 2.1);
  });

  // ---- the bay door: two leaves of slats that meet on a light seam -------------------------
  const DW = 27, DH = 18, dz = -HALF + 0.5;
  const GAP = 8; // the leaves stand this far apart, open on the tunnel beyond
  const LW = (DW - GAP) / 2;
  for (const s of [-1, 1]) {
    const lx = s * (GAP / 2 + LW / 2);
    box('dark', LW, DH, 0.5, lx, DH / 2, dz);
    for (let k = 0; k < 9; k++) box('wall', LW - 0.9, 0.5, 0.3, lx, 1.2 + k * 2, dz + 0.3);
    box('wall', 0.8, DH, 0.7, s * (GAP / 2 + 0.4), DH / 2, dz + 0.3); // the leaf's leading edge
    box('cyan', 0.1, DH - 1, 0.08, s * (GAP / 2 + 0.02), DH / 2, dz + 0.3);
    box('bronze', 0.5, 1.6, 0.4, s * (GAP / 2 + 0.4), 4.2, dz + 0.72); // the lock housings
    box('bronze', 0.5, 1.6, 0.4, s * (GAP / 2 + 0.4), 11, dz + 0.72);
    box('dark', 1.6, DH + 2, 2.2, s * (DW / 2 + 0.8), DH / 2 + 1, dz + 0.6); // door posts
    box('bronze', 1.8, 0.4, 2.4, s * (DW / 2 + 0.8), 3, dz + 0.6);
    box('bronze', 1.8, 0.4, 2.4, s * (DW / 2 + 0.8), 14, dz + 0.6);
    box('beacon', 0.5, 0.5, 0.5, s * (DW / 2 + 0.8), DH + 2.4, dz + 1.2);
    box('wall', 12, TOP - DH - 2, 0.6, s * 9, DH + 2 + (TOP - DH - 2) / 2, -HALF + 0.3); // wall over the door
  }
  box('wall', 6, TOP - DH - 2, 0.6, 0, DH + 2 + (TOP - DH - 2) / 2, -HALF + 0.3);
  // the tunnel: frame after frame running away into the haze, each with its own lights
  for (let k = 0; k < 11; k++) {
    const z = -HALF - 3 - k * 8;
    for (const s of [-1, 1]) {
      box('dark', 1.4, 13, 1.4, s * 6.2, 6.5, z);
      box(k % 2 ? 'cyan' : 'cyanDim', 0.08, 9, 0.5, s * 5.48, 6, z);
      box('wall', 0.6, 13, 6.6, s * 6.9, 6.5, z - 4);
      box('bronze', 0.3, 0.3, 6.6, s * 6.5, 3, z - 4);
    }
    box('dark', 13.8, 1.2, 1.4, 0, 13.4, z);
    box(k % 3 ? 'lamp' : 'warm', 5, 0.08, 0.6, 0, 12.76, z);
    box('wall', 13.8, 0.5, 6.6, 0, 13.6, z - 4);
    if (k < 6) card(3, 8, 12.6, 0, 0.05, z, 0, k % 3 ? '#cfe6ff' : '#ffc890', 0.2 - k * 0.02);
  }
  box('wall', 14, 14, 0.6, 0, 7, -HALF - 92);
  box('lamp', 6, 8, 0.1, 0, 5, -HALF - 91.6);
  box('wall', 0.5, 8.4, 0.3, 0, 5, -HALF - 91.4);
  box('wall', 6.4, 0.5, 0.3, 0, 5, -HALF - 91.4);
  box('dark', DW + 5, 2, 2.6, 0, DH + 1, dz + 0.7); // header beam
  box('bronze', DW + 5.2, 0.35, 2.8, 0, DH + 0.1, dz + 0.7);
  box('cyan', DW - 2, 0.1, 0.08, 0, DH + 1, dz + 2.02);

  // ---- two gantries with service arms reaching in toward the work spot -----------------------
  for (const s of [-1, 1]) {
    const gx = s * 21, gz = -27, GH = 17;
    for (const ax of [-1.6, 1.6]) for (const az of [-1.6, 1.6]) box('dark', 0.4, GH, 0.4, gx + ax, GH / 2, gz + az);
    for (let y = 3.4; y <= GH; y += 3.4) {
      box('wall', 3.9, 0.22, 3.9, gx, y, gz);
      box(s > 0 ? 'warm' : 'cyan', 2.6, 0.07, 0.07, gx, y - 0.16, gz + 1.9);
      for (const az of [-1.9, 1.9]) box('dark', 3.9, 0.07, 0.07, gx, y + 1.0, gz + az); // rails
      // cross braces on the outer faces
      box('dark', 0.14, 4.6, 0.14, gx + s * 1.6, y - 1.7, gz, 0.76, 0, 0);
      box('dark', 0.14, 4.6, 0.14, gx + s * 1.6, y - 1.7, gz, -0.76, 0, 0);
    }
    box('dark', 4.6, 0.6, 4.6, gx, 0.3, gz);
    box('bronze', 4.2, 0.3, 4.2, gx, GH + 0.3, gz);
    // upper arm: a boom, a bronze clamp head and a tool hanging from it
    box('wall', 8.5, 0.7, 0.9, gx - s * 5.2, 8.2, gz, 0, 0, s * 0.16);
    box('dark', 8.5, 0.16, 1.0, gx - s * 5.2, 8.65, gz, 0, 0, s * 0.16);
    tube('dark', 0.6, 1.1, gx - s * 9.5, 7.5, gz, Math.PI / 2);
    tube('bronze', 0.3, 1.2, gx - s * 9.5, 7.5, gz, Math.PI / 2);
    box('dark', 0.3, 2, 0.3, gx - s * 9.5, 6.2, gz);
    box('bronze', 1.1, 0.7, 1.1, gx - s * 9.5, 5.0, gz);
    box(s > 0 ? 'warm' : 'cyan', 0.5, 0.08, 0.5, gx - s * 9.5, 4.62, gz);
    card(0.5, 3.4, 4.5, gx - s * 9.5, 0.05, gz, 0, s > 0 ? '#ffc890' : '#9fe6ff', 0.3);
    // lower arm, folded back
    box('wall', 5, 0.5, 0.7, gx - s * 3.6, 4.2, gz + 1.2, 0, 0, -s * 0.3);
    tube('dark', 0.45, 0.9, gx - s * 6, 4.95, gz + 1.2, Math.PI / 2);
    tube('bronze', 0.2, 1.0, gx - s * 6, 4.95, gz + 1.2, Math.PI / 2);
    box('wall', 3.4, 0.4, 0.6, gx - s * 7.2, 3.9, gz + 1.2, 0, 0, s * 0.7);
    // hoses down the back leg
    tube('dark', 0.12, GH - 2, gx + s * 2.0, GH / 2, gz - 1.6);
    tube('bronze', 0.1, GH - 4, gx + s * 2.0, GH / 2, gz - 1.2);
  }

  // ---- overhead: roof trusses with work lights, and a travelling crane ----------------------
  for (let z = -36; z <= 36; z += 12) {
    box('dark', HALF * 2, 0.5, 0.5, 0, TOP - 1.6, z);
    box('dark', HALF * 2, 0.4, 0.4, 0, TOP - 3.6, z);
    for (let x = -42; x <= 42; x += 6) {
      box('dark', 0.2, 2.9, 0.2, x, TOP - 2.6, z, 0, 0, x % 12 ? 0.6 : -0.6);
      if (x % 12 === 0) box('lamp', 3.6, 0.1, 0.5, x, TOP - 3.9, z);
    }
  }
  for (const x of [-34, 34]) box('wall', 0.8, 1.2, HALF * 2, x, 19.4, 0); // crane rails
  box('wall', 68, 1.6, 1.4, 0, 20.2, -12); // the bridge
  box('bronze', 68, 0.2, 1.6, 0, 19.3, -12);
  box('dark', 3, 1.4, 2.4, 9, 19, -12); // trolley
  for (const dx of [-0.5, 0.5]) tube('dark', 0.05, 5.4, 9 + dx, 15.6, -12);
  box('bronze', 1.8, 1.2, 1.0, 9, 12.5, -12);
  tube('dark', 0.5, 0.3, 9, 11.6, -12, Math.PI / 2);
  box('beacon', 0.3, 0.3, 0.3, 9, 18.1, -10.7);

  // ---- the control room: a band of lit windows over the wall opposite the door -------------
  box('dark', 40, 6, 5, 0, 10, HALF - 2.5);
  box('warm', 37, 2.2, 0.1, 0, 10.4, HALF - 5.06);
  for (let x = -18.5; x <= 18.5; x += 3.7) box('dark', 0.22, 2.6, 0.24, x, 10.4, HALF - 5.1);
  box('bronze', 40.4, 0.3, 5.2, 0, 7.1, HALF - 2.6);
  box('wall', 40, 0.3, 2.2, 0, 6.8, HALF - 6);
  for (let x = -20; x <= 20; x += 2.5) box('dark', 0.08, 1.1, 0.08, x, 7.5, HALF - 7);
  box('dark', 40, 0.08, 0.08, 0, 8.05, HALF - 7);

  // shafts of light through the haze under some of the roof lamps
  for (const [x, z] of LAMPS) {
    card(3, 9, TOP - 4, x, 0.05, z, 0, '#dfeaff', 0.16);
    card(3, 9, TOP - 4, x, 0.05, z, Math.PI / 2, '#dfeaff', 0.16);
  }

  // ---- the middle distance: machines between him and the walls, just outside where he walks ----
  for (const [x, z, tall, tint] of MACHINES) {
    const ry = Math.atan2(-x, -z);
    box('dark', 2.6, 0.5, 2.6, x, 0.25, z, 0, ry);
    box('wall', 2, tall, 2, x, tall / 2 + 0.5, z, 0, ry);
    box('bronze', 2.2, 0.25, 2.2, x, tall * 0.62, z, 0, ry);
    box('dark', 2.3, 0.6, 2.3, x, tall + 0.6, z, 0, ry);
    box(tint, 1.2, 0.5, 0.06, x + Math.sin(ry) * 1.02, tall * 0.8, z + Math.cos(ry) * 1.02, 0, ry);
    box(tint, 0.08, tall * 0.5, 0.06, x + Math.sin(ry) * 1.02 + Math.cos(ry) * 0.8, tall * 0.36, z + Math.cos(ry) * 1.02 - Math.sin(ry) * 0.8, 0, ry);
    tube('dark', 0.16, 3, x, tall + 2.2, z);
    tube('bronze', 0.3, 0.3, x, tall + 3.6, z);
    tube('dark', 0.05, TOP - tall - 7.2, x, (TOP + tall) / 2 + 0.2, z); // a cable up into the roof
  }

  // ---- raised decks along both side walls, with steps and rails -----------------------------
  for (const s of [-1, 1]) {
    const x = s * (HALF - 5.5);
    box('wall', 5, 1.2, 70, x, 0.6, 0);
    box('bronze', 0.2, 0.2, 70, x - s * 2.5, 1.15, 0);
    box('dark', 0.3, 1.0, 70, x - s * 2.55, 0.5, 0);
    box('dark', 0.08, 0.08, 70, x - s * 2.4, 2.3, 0);
    for (let z = -35; z <= 35; z += 3.5) if (Math.abs(z) > 2.5) box('dark', 0.08, 1.1, 0.08, x - s * 2.4, 1.75, z);
    for (let k = 0; k < 4; k++) box('dark', 1.0, 0.3, 4, x - s * (3 + k * 0.9), 1.05 - k * 0.3, 0);
    for (let z = -30; z <= 30; z += 10) box('cyanDim', 0.06, 0.12, 4, x - s * 2.72, 0.75, z + 5);
  }

  // ---- things standing about, well outside where he walks ------------------------------------
  const crate = (x, z, w, h, d, ry) => {
    box('wall', w, h, d, x, h / 2, z, 0, ry);
    box('bronze', w + 0.06, 0.1, d + 0.06, x, h * 0.78, z, 0, ry);
    box('dark', w + 0.04, 0.16, d + 0.04, x, 0.08, z, 0, ry);
  };
  for (const [x, z] of [[-34, -30], [-36, 8], [33, 14], [35, -32], [-30, 34], [28, 36]]) {
    const ry = rnd() * 0.5;
    crate(x, z, 3, 2, 2.4, ry);
    crate(x + 3.4, z + 0.4, 2, 2.8, 2, ry + 0.2);
    crate(x + 0.2, z + 0.1, 2.2, 1.4, 1.8, ry + 0.1);
    lists.wall[lists.wall.length - 1].translate(0, 2, 0);
    lists.bronze[lists.bronze.length - 1].translate(0, 2, 0);
    lists.dark[lists.dark.length - 1].translate(0, 2, 0);
  }
  // fuel cells in racks along one side
  for (let k = 0; k < 7; k++) {
    const x = 41.5, z = -22 + k * 2.6;
    tube('wall', 0.95, 4.6, x, 3.9, z);
    tube('bronze', 1.0, 0.25, x, 5.6, z);
    tube('bronze', 1.0, 0.25, x, 2.2, z);
    tube(k % 3 ? 'cyanDim' : 'cyan', 0.98, 0.12, x, 3.9, z);
    box('dark', 2.4, 0.4, 2.4, x, 1.4, z);
  }
  box('dark', 2.6, 0.3, 20, 41.5, 6.5, -14.2);
  // a parts rack along the other side: spare plates on shelves
  for (let k = 0; k < 5; k++) {
    const x = -42, z = -14 + k * 5;
    for (const dzz of [-2.3, 2.3]) box('dark', 0.25, 9, 0.25, x + 1.2, 5.7, z + dzz);
    for (let y = 3.2; y <= 9.2; y += 3) {
      box('dark', 2.6, 0.16, 4.8, x, y, z);
      box(rnd() < 0.8 ? 'wall' : 'bronze', 1.6, 0.9 + rnd(), 1.4 + rnd() * 2, x, y + 0.7, z + (rnd() - 0.5), 0, 0, (rnd() - 0.5) * 0.3);
    }
  }
  // tool carts
  for (const [x, z, ry] of [[-27, -31, 0.4], [27, -33, -0.3], [-31, 22, 1.2]]) {
    box('wall', 2.2, 1.1, 1.2, x, 0.9, z, 0, ry);
    box('dark', 2.3, 0.1, 1.3, x, 1.5, z, 0, ry);
    box('warm', 0.5, 0.1, 0.06, x + Math.sin(ry) * 0.62, 1.2, z + Math.cos(ry) * 0.62, 0, ry);
  }

  // ---- weld each material's pieces into one mesh ----------------------------------------------
  const lit = (color, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) });
  const mats = {
    wall: new THREE.MeshStandardMaterial({ color: '#2b303a', roughness: 0.55, metalness: 0.6, envMapIntensity: 1 }),
    dark: new THREE.MeshStandardMaterial({ color: '#14171d', roughness: 0.6, metalness: 0.6, envMapIntensity: 0.8 }),
    bronze: new THREE.MeshStandardMaterial({ color: BRONZE, roughness: 0.4, metalness: 0.9, envMapIntensity: 0.9 }),
    cyan: lit(CYAN, 1.25),
    cyanDim: lit(CYAN, 0.5),
    warm: lit('#ffb468', 1.3),
    lamp: lit('#fff0d8', 2.1),
    beacon: lit('#ff7a30', 2.2),
  };
  const group = new THREE.Group();
  group.name = 'forge';
  group.rotation.y = FACE;
  for (const key of Object.keys(lists)) {
    const mesh = new THREE.Mesh(mergeGeometries(lists[key].map((g) => (g.index ? g.toNonIndexed() : g))), mats[key]);
    mesh.receiveShadow = key === 'wall' || key === 'dark';
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }

  const gv = document.createElement('canvas');
  gv.width = 64;
  gv.height = 128;
  const gc = gv.getContext('2d');
  const img = gc.createImageData(64, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) {
    const across = Math.sin((x / 63) * Math.PI) ** 1.5; // bright down the middle, nothing at the edges
    const up = 1 - y / 127; // row 0 is the top of the card
    const v = 255 * across * (0.25 + 0.75 * up * up) * Math.min(1, (y / 127) * 8 + 0.4);
    img.data.set([v, v, v, 255], (y * 64 + x) * 4);
  }
  gc.putImageData(img, 0, 0);
  const light = new THREE.Mesh(mergeGeometries(cards), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(gv), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  light.matrixAutoUpdate = false;
  light.renderOrder = 2;
  group.add(light);

  // ---- floor paint: guide lines to the door, hazard bands, plate seams, the bay's number -----
  const px = stage.mobile ? 1024 : 2048;
  const cv = document.createElement('canvas');
  cv.width = cv.height = px;
  const c = cv.getContext('2d');
  c.translate(px / 2, px / 2);
  c.scale(px / (HALF * 2), px / (HALF * 2));
  // shade gathers toward the walls and under the big machines; pools of light lie under the lamps
  const pool = (x, z, r, rgb, a) => {
    const g2 = c.createRadialGradient(x, z, 0, x, z, r);
    g2.addColorStop(0, `rgba(${rgb},${a})`);
    g2.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = g2;
    c.fillRect(x - r, z - r, r * 2, r * 2);
  };
  const edge = c.createRadialGradient(0, 0, 22, 0, 0, HALF * 1.25);
  edge.addColorStop(0, 'rgba(0,0,0,0)');
  edge.addColorStop(1, 'rgba(0,0,0,0.62)');
  c.fillStyle = edge;
  c.fillRect(-HALF, -HALF, HALF * 2, HALF * 2);
  for (const [x, z] of LAMPS) pool(x, z, 8, '214,230,255', 0.16);
  pool(0, -HALF + 2, 16, '214,230,255', 0.22); // light spilling in from the tunnel
  for (const sx of [-1, 1]) {
    pool(sx * 11.5, -27, 4, sx > 0 ? '255,190,130' : '130,220,255', 0.3);
    pool(sx * 21, -27, 6, '0,0,0', 0.6);
  }
  for (const [x, z] of MACHINES) pool(x, z, 3.4, '0,0,0', 0.6);
  c.strokeStyle = 'rgba(255,255,255,0.05)';
  c.lineWidth = 0.06;
  for (let v = -45; v <= 45; v += 6) {
    c.beginPath();
    c.moveTo(v, -HALF);
    c.lineTo(v, HALF);
    c.moveTo(-HALF, v);
    c.lineTo(HALF, v);
    c.stroke();
  }
  const band = (x0, z0, len, alongX, w = 0.9) => {
    c.save();
    c.beginPath();
    alongX ? c.rect(x0, z0, len, w) : c.rect(x0, z0, w, len);
    c.clip();
    c.fillStyle = 'rgba(201,138,60,0.5)';
    for (let t = -2; t < len + 2; t += 1.3) {
      c.beginPath();
      if (alongX) {
        c.moveTo(x0 + t, z0);
        c.lineTo(x0 + t + 0.65, z0);
        c.lineTo(x0 + t + 0.65 - w, z0 + w);
        c.lineTo(x0 + t - w, z0 + w);
      } else {
        c.moveTo(x0, z0 + t);
        c.lineTo(x0, z0 + t + 0.65);
        c.lineTo(x0 + w, z0 + t + 0.65 - w);
        c.lineTo(x0 + w, z0 + t - w);
      }
      c.fill();
    }
    c.restore();
  };
  band(-DW / 2 - 1, -HALF + 3.2, DW + 2, true, 1.1); // the door's threshold
  band(-DW / 2 - 2.4, -HALF + 3.2, 34, false);
  band(DW / 2 + 1.5, -HALF + 3.2, 34, false);
  band(-HALF + 3, -HALF + 3, HALF * 2 - 6, false, 0.6);
  band(HALF - 3.6, -HALF + 3, HALF * 2 - 6, false, 0.6);
  band(-HALF + 3, HALF - 10.6, HALF * 2 - 6, true, 0.6);
  c.fillStyle = 'rgba(79,216,255,0.42)';
  for (const x of [-DW / 2 + 1.2, DW / 2 - 1.3]) c.fillRect(x, -HALF + 4.6, 0.1, 70);
  c.fillStyle = 'rgba(255,255,255,0.13)';
  for (let z = -HALF + 6; z < 28; z += 5) for (const x of [-DW / 2 + 1.9, DW / 2 - 2.6]) c.fillRect(x, z, 0.7, 0.12);
  c.save();
  c.translate(0, -HALF + 12);
  c.textAlign = 'center';
  c.font = '700 5px sans-serif';
  c.fillStyle = 'rgba(255,255,255,0.11)';
  c.fillText('BAY 01', 0, 0);
  c.font = '700 1.5px sans-serif';
  c.fillStyle = 'rgba(201,138,60,0.45)';
  c.fillText('KYVERN FORGE', 0, 2.6);
  c.restore();
  // parking boxes for the gantries and the racks
  c.strokeStyle = 'rgba(201,138,60,0.4)';
  c.lineWidth = 0.14;
  for (const s of [-1, 1]) c.strokeRect(s * 21 - 3.4, -27 - 3.4, 6.8, 6.8);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const paint = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  paint.rotation.x = -Math.PI / 2;
  paint.position.y = 0.005;
  group.add(paint);

  // the number on the door itself
  const dv = document.createElement('canvas');
  dv.width = 512;
  dv.height = 256;
  const d = dv.getContext('2d');
  d.font = '700 190px sans-serif';
  d.textAlign = 'center';
  d.textBaseline = 'middle';
  d.fillStyle = 'rgba(255,255,255,0.9)';
  d.fillText('01', 256, 136);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(dv), transparent: true, opacity: 0.2, depthWrite: false }));
  sign.position.set(-DW / 4, 6.2, dz + 0.5);
  group.add(sign);

  // ---- the room's air and floor ---------------------------------------------------------------
  const fog = stage.scene.fog;
  const away = { color: fog.color.clone(), density: fog.density };
  const here = { color: new THREE.Color('#171b22'), density: 0.0135 };
  stage.deck.material.color.set('#0d0f12');
  stage.deck.material.roughness = 0.82;
  stage.deck.material.metalness = 0.15;
  stage.halo.visible = false;
  const sky = stage.sky.material.uniforms;
  sky.zenith.value.set('#08090b');
  sky.horizon.value.set('#16181d');
  stage.scene.add(group);

  const beacon = mats.beacon.color.clone();
  let gone = -1;
  return {
    group,
    // `fly` 0..1: as he takes to the air the bay sinks into the floor, so the ground can run on for ever
    update(time, fly) {
      mats.beacon.color.copy(beacon).multiplyScalar(0.25 + 0.75 * Math.max(0, Math.sin(time * 2.6)) ** 2);
      const f = Math.min(1, Math.max(0, fly));
      if (f === gone) return;
      gone = f;
      const k = f * f * (3 - 2 * f);
      group.visible = k < 0.995;
      group.scale.y = Math.max(0.001, 1 - k);
      paint.material.opacity = 1 - k;
      light.visible = k < 0.5;
      fog.density = here.density + (away.density - here.density) * k;
      fog.color.copy(here.color).lerp(away.color, k);
    },
  };
}
