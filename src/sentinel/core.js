// The reactor in his chest. The model file gives a flat dark disc with a glowing ball on it; this
// turns it into something with depth that answers to what he is doing:
//   - the disc becomes a well you can see down into (drawn in the shader, so it shifts as you move
//     round him): ribbed walls, rings of light racing up from the bottom, a fan turning over plasma
//   - the ball becomes a plasma orb, calm at rest and boiling white-hot at full power
//   - a ring of turbine vanes around the orb: shut flat in Standby, wide open and spinning in Overdrive
//   - a soft halo in front, and arcs that jump from the orb to the housing when he is pushed hard
// Everything is driven by one number, `power`, that the page works out from the state, the turbo
// boosters, the engines and a change of form. Any new state drives it without touching this file.
import * as THREE from 'three';

const NOISE = `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { return noise(p) * 0.6 + noise(p * 2.1 + 7.3) * 0.3 + noise(p * 4.3 + 1.7) * 0.1; }`;

const TAIL = '#include <tonemapping_fragment>\n#include <colorspace_fragment>';

function wellMaterial(centre, axis, radius) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCentre: { value: centre }, uAxis: { value: axis }, uR: { value: radius }, uDepth: { value: radius * 1.5 },
      uColor: { value: new THREE.Color('#35d9f8') }, uTime: { value: 0 }, uPower: { value: 0.5 }, uFlow: { value: 0 }, uFan: { value: 0 }, uKick: { value: 0 },
    },
    vertexShader: `uniform vec3 uCentre; varying vec3 vPos; varying vec3 vCam; varying vec3 vN;
      void main() {
        vPos = position; vN = normal;
        vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `uniform vec3 uCentre; uniform vec3 uAxis; uniform float uR; uniform float uDepth;
      uniform vec3 uColor; uniform float uTime; uniform float uPower; uniform float uFlow; uniform float uFan; uniform float uKick;
      varying vec3 vPos; varying vec3 vCam; varying vec3 vN;
      ${NOISE}
      void main() {
        vec3 a = uAxis;
        vec3 u = normalize(cross(abs(a.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), a));
        vec3 v = cross(a, u);
        vec3 rd = normalize(vPos - vCam);
        vec3 rel = vPos - uCentre;
        vec2 p = vec2(dot(rel, u), dot(rel, v));
        vec2 d = vec2(dot(rd, u), dot(rd, v));
        float dz = max(-dot(rd, a), 0.02); // how fast the sight line goes down the well
        float Rt = uR * 0.93;
        vec3 hot = mix(uColor, vec3(1.0), 0.75);
        vec3 col;
        if (abs(dot(normalize(vN), a)) < 0.5 || length(p) > Rt) {
          col = vec3(0.012, 0.014, 0.018) + uColor * 0.05 * uPower; // the lip
        } else {
          float A = max(dot(d, d), 1e-6), B = dot(p, d), C = dot(p, p) - Rt * Rt;
          float tw = (-B + sqrt(max(B * B - A * C, 0.0))) / A; // where the sight line meets the wall
          float tb = uDepth / dz;                               // ... and the bottom
          if (tb < tw) {
            // the bottom: plasma under a slow fan
            vec2 q = (p + d * tb) / Rt;
            float r = length(q), ang = atan(q.y, q.x);
            float swirl = fbm(vec2(ang * 1.6 + r * 5.0 - uTime * (0.6 + uPower * 2.0), r * 4.0 - uTime * 0.8));
            float glow = exp(-r * r * 2.2) * (0.7 + 0.9 * swirl);
            float fan = smoothstep(0.1, 0.32, abs(sin(ang * 3.0 + uFan))) * smoothstep(0.16, 0.24, r);
            float hub = smoothstep(0.2, 0.15, r);
            col = mix(uColor, hot, glow * 0.6 * uPower) * glow * (0.3 + 1.2 * uPower + 1.6 * uPower * uPower) * (0.25 + 0.75 * fan);
            col = mix(col, mix(uColor, hot, uPower) * (0.5 + 3.4 * uPower * uPower), hub * 0.8);
            col += hot * uKick * 2.0 * exp(-r * r * 3.0);
          } else {
            // the wall: ribs, with rings of light racing up toward the mouth
            vec2 q = p + d * tw;
            float k = clamp(tw * dz / uDepth, 0.0, 1.0); // 0 at the mouth, 1 at the bottom
            float ang = atan(q.y, q.x);
            float ribs = 0.55 + 0.45 * smoothstep(0.0, 0.25, abs(sin(ang * 12.0)));
            float steps = 0.75 + 0.25 * step(0.5, fract(k * 5.0));
            float deep = pow(k, 1.6);
            float ring = pow(max(0.0, sin((k * 3.0 + uFlow) * 6.2832)), 14.0);
            float fixedRing = smoothstep(0.035, 0.0, abs(k - 0.28)) + smoothstep(0.03, 0.0, abs(k - 0.66));
            float pulse = smoothstep(0.12, 0.0, abs(k - (1.0 - uKick))) * uKick;
            col = vec3(0.02, 0.024, 0.03) * ribs * steps;
            col += uColor * (0.1 + 0.6 * deep) * (0.45 + 1.5 * uPower) * ribs * steps;
            col += mix(uColor, hot, 0.4) * ring * (0.35 + 1.4 * uPower) * (0.4 + 0.6 * k);
            col += mix(uColor, hot, 0.3) * fixedRing * (0.9 + 1.6 * uPower);
            col += hot * pulse * 3.0;
          }
        }
        gl_FragColor = vec4(col, 1.0);
        ${TAIL}
      }`,
  });
}

function orbMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color('#35d9f8') }, uTime: { value: 0 }, uPower: { value: 0.5 }, uKick: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vO;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vO = normalize(position);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 uColor; uniform float uTime; uniform float uPower; uniform float uKick;
      varying vec3 vN; varying vec3 vV; varying vec3 vO;
      ${NOISE}
      void main() {
        float face = max(dot(normalize(vN), normalize(vV)), 0.0);
        float t = uTime * (0.35 + 1.6 * uPower);
        vec2 uv = vec2(atan(vO.z, vO.x) * 1.4 + vO.y * 1.5, vO.y * 3.0);
        float n = fbm(uv * 1.6 + vec2(t, -t * 0.6));
        float cells = pow(abs(sin((n + fbm(uv * 3.0 - t * 0.5) * 0.5) * 9.0 + t)), 3.0); // bright filaments
        vec3 hot = mix(uColor, vec3(1.0), 0.85);
        float heart = pow(face, 2.2);
        vec3 col = uColor * (0.3 + 0.9 * (1.0 - face)) * (0.35 + 0.85 * cells);
        col = mix(col, hot, heart * smoothstep(0.25, 1.1, uPower) * 0.85);
        col += hot * cells * heart * uPower * uPower;
        col *= 0.2 + 2.6 * uPower * uPower + 0.9 * uPower + 2.5 * uKick;
        gl_FragColor = vec4(col, 1.0);
        ${TAIL}
      }`,
  });
}

function haloTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,0.9)');
  r.addColorStop(0.18, 'rgba(255,255,255,0.4)');
  r.addColorStop(0.45, 'rgba(255,255,255,0.1)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function buildCore({ rig, paint }) {
  const part = rig.get('core');
  let well = null;
  let orb = null;
  part?.body.traverse((o) => {
    if (!o.isMesh) return;
    if (/^Reactor[ _]?well/i.test(o.name)) well = o;
    else if (/^Reactor$/i.test(o.name)) orb = o;
  });
  // the model drawn in code has no well: leave it as it is
  if (!well || !orb) return { power: 0.5, update() {} };

  // the well's own space: where its middle is, which way it faces, how wide it is
  well.geometry.computeBoundingBox();
  const bb = well.geometry.boundingBox;
  const size = bb.getSize(new THREE.Vector3());
  const centre = bb.getCenter(new THREE.Vector3());
  const thin = size.x < size.y ? (size.x < size.z ? 'x' : 'z') : size.y < size.z ? 'y' : 'z';
  const axis = new THREE.Vector3();
  axis[thin] = 1;
  // it faces away from the chest: toward the orb, which floats in front of it
  const toOrb = orb.getWorldPosition(new THREE.Vector3());
  well.worldToLocal(toOrb).sub(centre);
  if (toOrb.dot(axis) < 0) axis.negate();
  const R = Math.max(size.x, size.y, size.z) / 2;
  const front = centre.clone().addScaledVector(axis, size[thin] / 2);
  const orbAt = centre.clone().addScaledVector(axis, toOrb.dot(axis));

  const wellMat = wellMaterial(centre, axis, R);
  well.material = wellMat;
  const orbMat = orbMaterial();
  orb.material = orbMat;
  // a smaller orb than the file's, so the well shows round it
  orb.geometry.computeBoundingBox();
  const oc = orb.geometry.boundingBox.getCenter(new THREE.Vector3());
  orb.geometry.translate(-oc.x, -oc.y, -oc.z).scale(0.66, 0.66, 0.66).translate(oc.x, oc.y, oc.z);

  // everything else hangs off the well, facing out of it (+Z = out of the chest)
  const face = new THREE.Group();
  face.position.copy(front);
  face.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis);
  well.add(face);

  // turbine vanes: eight blades round the orb, each turning on its own spoke
  const VANES = 10;
  const turbine = new THREE.Group();
  turbine.position.z = R * 0.1;
  face.add(turbine);
  const r0 = R * 0.46;
  const r1 = R * 0.97;
  const half = (r) => r * Math.tan(Math.PI / VANES) * 0.62;
  const shape = new THREE.Shape([new THREE.Vector2(r0, -half(r0)), new THREE.Vector2(r1, -half(r1)), new THREE.Vector2(r1, half(r1)), new THREE.Vector2(r0, half(r0))]);
  const vaneGeo = new THREE.ExtrudeGeometry(shape, { depth: R * 0.035, bevelEnabled: true, bevelThickness: R * 0.012, bevelSize: R * 0.012, bevelSegments: 2 });
  vaneGeo.translate(0, 0, -R * 0.0175);
  vaneGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(vaneGeo.getAttribute('position').count * 4).fill(1), 4));
  const edgeGeo = new THREE.BoxGeometry(r1 - r0, R * 0.03, R * 0.05);
  edgeGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(edgeGeo.getAttribute('position').count * 4).fill(1), 4));
  const vanes = [];
  for (let i = 0; i < VANES; i++) {
    const spoke = new THREE.Group();
    spoke.rotation.z = (i / VANES) * Math.PI * 2;
    const blade = new THREE.Group();
    const plate = new THREE.Mesh(vaneGeo, paint.mats.frame);
    plate.name = 'Reactor vane';
    plate.castShadow = true;
    // a bronze leading edge, so an open vane still reads against the dark well
    const edge = new THREE.Mesh(edgeGeo, paint.mats.trim);
    edge.name = 'Reactor vane edge';
    edge.position.set((r0 + r1) / 2, half((r0 + r1) / 2) * 0.9, 0);
    blade.add(plate, edge);
    spoke.add(blade);
    turbine.add(spoke);
    vanes.push(blade);
  }
  const hub = new THREE.Mesh(new THREE.TorusGeometry(r0 * 0.97, R * 0.03, 8, 40), paint.mats.trim);
  hub.name = 'Reactor vane hub';
  hub.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(hub.geometry.getAttribute('position').count * 4).fill(1), 4));
  turbine.add(hub);

  // halo: a soft glow in front of the orb
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture(), color: '#35d9f8', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.position.copy(orbAt).sub(front).applyQuaternion(face.quaternion.clone().invert());
  halo.position.z += R * 0.3;
  face.add(halo);

  // arcs: short bolts from the orb out to the housing
  const ARCS = 6;
  const SEGS = 6;
  const arcPos = new Float32Array(ARCS * SEGS * 6);
  const arcGeo = new THREE.BufferGeometry();
  arcGeo.setAttribute('position', new THREE.BufferAttribute(arcPos, 3));
  const arcs = new THREE.LineSegments(arcGeo, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  arcs.frustumCulled = false;
  arcs.visible = false;
  face.add(arcs);
  const orbZ = halo.position.z - R * 0.3;
  const orbR = R * 0.28;
  let arcClock = 0;
  const strike = (chance) => {
    let n = 0;
    for (let a = 0; a < ARCS; a++) {
      const base = a * SEGS * 6;
      if (Math.random() > chance) {
        arcPos.fill(0, base, base + SEGS * 6);
        continue;
      }
      const ang = Math.random() * Math.PI * 2;
      const end = [Math.cos(ang) * R * 1.05, Math.sin(ang) * R * 1.05, R * 0.2];
      const start = [Math.cos(ang) * orbR * 0.8, Math.sin(ang) * orbR * 0.8, orbZ + orbR * 0.5];
      let px = start[0], py = start[1], pz = start[2];
      for (let s = 1; s <= SEGS; s++) {
        const k = s / SEGS;
        const j = Math.sin(Math.PI * k) * R * 0.16;
        const x = start[0] + (end[0] - start[0]) * k + (Math.random() - 0.5) * j;
        const y = start[1] + (end[1] - start[1]) * k + (Math.random() - 0.5) * j;
        const z = start[2] + (end[2] - start[2]) * k + (Math.random() - 0.5) * j + Math.sin(Math.PI * k) * R * 0.15;
        arcPos.set([px, py, pz, x, y, z], base + (s - 1) * 6);
        px = x; py = y; pz = z;
      }
      n++;
    }
    arcGeo.attributes.position.needsUpdate = true;
    return n;
  };

  const white = new THREE.Color('#ffffff');
  const tint = new THREE.Color();
  let power = 0.5; // 0 dark, 0.45 on guard, 1 flat out, a little over on a surge
  let heat = 0.3; // follows power slowly: he stays hot for a while after a hard push
  let kick = 0;
  let lastDrive = 0;
  let flow = 0;
  let fan = 0;

  const out = {
    power,
    heat,
    // drive: the page's reactor level (1 = Guard). boost and thrust are 0..1.
    update(dt, time, { drive = 1, boost = 0, thrust = 0, busy = false } = {}) {
      const want = Math.min(1.5, (drive + boost * 0.9 + thrust * 0.25 + (busy ? 0.35 : 0)) / 2.2);
      // a sudden jump in what is asked of him sends a pulse up the well
      if (want - lastDrive > 0.12) kick = Math.max(kick, Math.min(1, (want - lastDrive) * 3));
      lastDrive += (want - lastDrive) * Math.min(1, dt * 3);
      power += (want - power) * Math.min(1, dt * 5);
      heat += (power - heat) * Math.min(1, dt * 0.5);
      kick = Math.max(0, kick - dt * 1.6);
      flow += dt * (0.12 + 1.5 * power * power);
      fan -= dt * (0.4 + 5 * power);
      out.power = power;
      out.heat = heat;

      // the paint line's light colour, pushed toward white as he heats up
      const glow = paint.mats.core.emissive;
      tint.copy(glow).lerp(white, Math.min(0.55, Math.max(0, heat - 0.5) * 0.9));
      for (const m of [wellMat, orbMat]) {
        m.uniforms.uColor.value.copy(tint);
        m.uniforms.uTime.value = time;
        m.uniforms.uPower.value = power;
        m.uniforms.uKick.value = kick;
      }
      wellMat.uniforms.uFlow.value = flow;
      wellMat.uniforms.uFan.value = fan;

      // vanes: shut flat when he is powered down, edge-on when he is flat out; the whole ring turns
      const open = THREE.MathUtils.degToRad(14 + 68 * smooth(0.1, 0.75, power));
      for (const b of vanes) b.rotation.x = open;
      turbine.rotation.z += dt * (0.15 + 7 * Math.max(0, power - 0.3) ** 2);

      halo.material.color.copy(tint);
      halo.material.opacity = Math.min(1, 0.1 + 0.5 * power + kick * 0.5) * (0.92 + 0.08 * Math.sin(time * 23));
      halo.scale.setScalar(R * (2.2 + 3.4 * power + kick * 2.5));

      const charge = Math.max(0, power - 0.62) * 2.2 + kick * 0.8;
      arcClock -= dt;
      if (charge > 0.03) {
        if (arcClock <= 0) {
          arcClock = 0.04 + Math.random() * 0.05;
          arcs.visible = strike(Math.min(0.9, charge)) > 0;
        }
        arcs.material.color.copy(tint).lerp(white, 0.6).multiplyScalar(3);
        arcs.material.opacity = 0.55 + 0.45 * Math.random();
      } else arcs.visible = false;
    },
  };
  return out;
}
