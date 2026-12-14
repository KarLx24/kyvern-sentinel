// Effects that belong to the Sentinel rather than the framework: thruster flames on his soles
// and back, the visor's scanning beam, and the light grid on the floor in the light-line form.
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);

function flameMesh() {
  // a cone with its base at the origin, pointing down -Y; the tip fades out
  const geo = new THREE.ConeGeometry(1, 1, 20, 6, true);
  geo.translate(0, -0.5, 0);
  geo.rotateX(Math.PI);
  geo.translate(0, -1, 0);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color('#35d9f8') }, uTime: { value: 0 }, uPower: { value: 0 } },
    vertexShader: 'varying float vK; varying vec3 vN; varying vec3 vV; void main() { vK = -position.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
    fragmentShader: `uniform vec3 uColor; uniform float uTime; uniform float uPower; varying float vK; varying vec3 vN; varying vec3 vV;
      void main() {
        // bright through the middle and soft at the silhouette, so it reads as fire and not a frosted cone
        float face = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
        float k1 = clamp(1.0 - vK, 0.0, 1.0); // never a negative number under pow(), see burnFlame in arsenal.js
        float body = pow(k1, 1.6) * (0.12 + face) * 1.35;
        float flick = 0.8 + 0.2 * sin(vK * 26.0 - uTime * 42.0);
        vec3 c = mix(uColor, vec3(1.0), pow(k1, 5.0) * 0.85);
        gl_FragColor = vec4(c * body * flick * uPower * 1.6, 1.0);
      }`,
  });
  return new THREE.Mesh(geo, mat);
}

export function buildEffects({ rig, stage, paint, forms, behaviour, kit }) {
  const flames = [];
  const box = new THREE.Box3();
  const size = new THREE.Vector3();
  const centre = new THREE.Vector3();
  const beamAt = new THREE.Vector3();
  rig.root.updateMatrixWorld(true);

  // a flame under each sole, and two bigger ones on the back
  const addFlame = (part, at, dir, radius, length) => {
    const f = flameMesh();
    f.userData = { radius, length };
    f.position.copy(at);
    f.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    stage.scene.add(f);
    f.updateMatrixWorld(true);
    part.body.attach(f); // keeps where it is now, then rides with the part
    f.userData.base = f.scale.clone();
    f.frustumCulled = false;
    flames.push(f);
  };
  for (const side of ['l', 'r']) {
    const boot = rig.get(`boot_${side}`);
    if (!boot) continue;
    box.setFromObject(boot.body);
    box.getSize(size);
    box.getCenter(centre);
    addFlame(boot, new THREE.Vector3(centre.x, box.min.y + 0.03, centre.z - size.z * 0.12), new THREE.Vector3(0, -1, 0), size.x * 0.34, 1.5);
  }
  const chest = rig.get('chest');
  if (chest && kit !== 'boosters') { // with the boosters kit the big ignition boosters ride on his back instead
    box.setFromObject(chest.body);
    box.getSize(size);
    box.getCenter(centre);
    const dir = new THREE.Vector3(0, -0.97, -0.24).normalize();
    for (const s of [-1, 1]) {
      const at = new THREE.Vector3(centre.x + s * size.x * 0.17, box.min.y + size.y * 0.25, box.min.z + 0.02);
      // the turbo boosters: a pod on each side of his back, nozzle down and back; the flame comes out of it
      const pod = new THREE.Group();
      const m = paint.mats;
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.5, 24, 1), m.armor2);
      shell.position.y = 0.25;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), m.armor2);
      cap.position.y = 0.5;
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.014, 8, 28), m.trim);
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.34;
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.12, 24, 1, true), m.frame);
      bell.position.y = -0.04;
      const glowRing = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.01, 8, 28), m.glow);
      glowRing.rotation.x = Math.PI / 2;
      glowRing.position.y = -0.09;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.3, 0.12), m.trim);
      fin.position.set(s * 0.12, 0.3, 0);
      for (const o of [shell, cap, band, bell, glowRing, fin]) {
        o.castShadow = true;
        pod.add(o);
      }
      pod.name = 'Turbo booster';
      pod.position.copy(at).addScaledVector(dir, -0.06);
      pod.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
      stage.scene.add(pod);
      pod.updateMatrixWorld(true);
      chest.body.attach(pod);
      addFlame(chest, at.clone().addScaledVector(dir, 0.06), dir, 0.11, 0.9);
      flames[flames.length - 1].userData.booster = true;
    }
  }

  // the visor's scan: a flat fan of light from his eyes, swept by the head
  const helm = rig.get('helm');
  let beam = null;
  // a fan of light `reach` long that opens `half` of its length to each side and slopes down
  const fanBeam = (reach = 4.2, half = 0.24, drop = 1.5) => {
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -reach * half, -drop, reach, reach * half, -drop, reach], 3));
    shape.setAttribute('uv', new THREE.Float32BufferAttribute([0.5, 0, 0, 1, 1, 1], 2));
    const m = new THREE.Mesh(
      shape,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: { uColor: { value: new THREE.Color('#35d9f8') }, uTime: { value: 0 }, uPower: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform vec3 uColor; uniform float uTime; uniform float uPower; varying vec2 vUv;
          void main() {
            float fade = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.3);
            float lines = 0.55 + 0.45 * step(0.5, fract(vUv.y * 22.0 - uTime * 1.5));
            gl_FragColor = vec4(uColor * fade * lines * uPower * 0.3, 1.0);
          }`,
      }),
    );
    m.frustumCulled = false;
    stage.scene.add(m);
    return m;
  };
  if (helm) {
    beam = fanBeam();
    beam.removeFromParent();
    box.setFromObject(helm.body);
    box.getSize(size);
    box.getCenter(centre);
    beam.position.set(centre.x, centre.y + size.y * 0.05, box.max.z);
    stage.scene.add(beam);
    beam.updateMatrixWorld(true);
    helm.pivot.attach(beam);
    beam.frustumCulled = false;
  }
  // in the air the scan is a fan of light from under his nose down to the ground, swept side to side
  let groundBeam = null;
  if (beam) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -0.55, -1, 0.7, 0.55, -1, 0.7], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0.5, 0, 0, 1, 1, 1], 2));
    groundBeam = new THREE.Mesh(g, beam.material.clone());
    groundBeam.frustumCulled = false;
    groundBeam.position.set(0, -0.35, 1.1);
    rig.tilt.add(groundBeam);
  }

  // floor grid for the light-line form
  const grid = new THREE.Mesh(
    new THREE.PlaneGeometry(160, 160),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uColor: { value: new THREE.Color('#35d9f8') }, uPower: { value: 0 } },
      vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform vec3 uColor; uniform float uPower; varying vec3 vW;
        float lines(vec2 p, float px) { vec2 g = abs(fract(p - 0.5) - 0.5) / fwidth(p); return 1.0 - min(min(g.x, g.y) / px, 1.0); }
        void main() {
          float fine = lines(vW.xz, 1.1);
          float bold = lines(vW.xz / 5.0, 1.8);
          float far = exp(-length(vW.xz - cameraPosition.xz) * 0.035);
          gl_FragColor = vec4(uColor, (fine * 0.35 + bold * 0.75) * far * uPower);
        }`,
    }),
  );
  grid.rotation.x = -Math.PI / 2;
  grid.position.y = 0.03;
  grid.visible = false;
  stage.scene.add(grid);

  // air streaks: specks that hang still in the air and smear into lines as he flies through them
  const N = 110;
  const SPAN = 34;
  const seeds = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) seeds.set([Math.random() * SPAN, 0.4 + Math.random() * 6.5, Math.random() * SPAN], i * 3);
  const streakPos = new Float32Array(N * 6);
  const streakGeo = new THREE.BufferGeometry();
  streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
  const streaks = new THREE.LineSegments(streakGeo, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  streaks.frustumCulled = false;
  streaks.visible = false;
  stage.scene.add(streaks);
  const wrap = (v, c) => c + ((((v - c + SPAN / 2) % SPAN) + SPAN) % SPAN) - SPAN / 2;

  // sparks: a short spray of hot specks where a part locks into place while he changes form
  const SPARKS = 480;
  const sparkPos = new Float32Array(SPARKS * 3);
  const sparkCol = new Float32Array(SPARKS * 3);
  const sparkVel = new Float32Array(SPARKS * 3);
  const sparkLife = new Float32Array(SPARKS);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkCol, 3));
  const sparkDot = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d');
    const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.4, 'rgba(255,255,255,0.5)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 32, 32);
    return new THREE.CanvasTexture(c);
  })();
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ size: 0.07, map: sparkDot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  sparks.frustumCulled = false;
  stage.scene.add(sparks);
  let nextSpark = 0;
  const hot = new THREE.Color('#fff2d6');
  const tint = new THREE.Color();
  const spark = (at, n = 36) => {
    tint.copy(paint.mats.glow.emissive).lerp(hot, 0.45);
    for (let k = 0; k < n; k++) {
      const i = nextSpark;
      nextSpark = (nextSpark + 1) % SPARKS;
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const v = 1.2 + Math.random() * 2.6;
      sparkPos.set([at.x, at.y, at.z], i * 3);
      sparkVel.set([r * Math.cos(a) * v, u * v + 1.2, r * Math.sin(a) * v], i * 3);
      sparkLife[i] = 0.35 + Math.random() * 0.5;
    }
  };


  // ---- transformation effects -------------------------------------------------------------
  // While he changes form: arcs of energy jump between his parts, every part that locks in gives a
  // flash of light and a ring of force, and the start and end of the change send a shockwave
  // along the ground. The page also shakes the camera a little on each hit (see `shake`).
  const ARCS = 10;
  const ARC_SEGS = 9;
  // each bolt is a ribbon of quads turned to face the camera, so it reads as a thick, bright line
  const arcPos = new Float32Array(ARCS * ARC_SEGS * 6 * 3);
  const arcGeo = new THREE.BufferGeometry();
  arcGeo.setAttribute('position', new THREE.BufferAttribute(arcPos, 3));
  const arcMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false });
  const arcs = new THREE.Mesh(arcGeo, arcMat);
  arcs.frustumCulled = false;
  arcs.visible = false;
  stage.scene.add(arcs);
  let arcClock = 0;
  const partList = [...rig.parts.values()];
  const pa = new THREE.Vector3();
  const pb = new THREE.Vector3();
  const pts = Array.from({ length: ARC_SEGS + 1 }, () => new THREE.Vector3());
  const seg = new THREE.Vector3();
  const side = new THREE.Vector3();
  const view = new THREE.Vector3();
  const centreOf = (part, out) => (box.setFromObject(part.body).isEmpty() ? part.pivot.getWorldPosition(out) : box.getCenter(out));
  const drawArcs = (power) => {
    const live = partList.filter((p) => p.pivot.visible);
    let n = 0;
    for (let a = 0; a < ARCS; a++) {
      const base = a * ARC_SEGS * 18;
      if (Math.random() > power || live.length < 2) {
        arcPos.fill(0, base, base + ARC_SEGS * 18);
        continue;
      }
      const p = live[(Math.random() * live.length) | 0];
      const q = p.parent && rig.get(p.parent)?.pivot.visible ? rig.get(p.parent) : live[(Math.random() * live.length) | 0];
      centreOf(p, pa);
      centreOf(q, pb);
      const len = pa.distanceTo(pb);
      // a jagged bolt: each joint pushed sideways, more in the middle than at the ends
      for (let s = 0; s <= ARC_SEGS; s++) {
        const k = s / ARC_SEGS;
        const bend = Math.sin(Math.PI * k) * len * 0.22;
        pts[s].lerpVectors(pa, pb, k).add(seg.set((Math.random() - 0.5) * bend, (Math.random() - 0.5) * bend, (Math.random() - 0.5) * bend));
      }
      const w = 0.012 + Math.random() * 0.014;
      for (let s = 0; s < ARC_SEGS; s++) {
        const p0 = pts[s];
        const p1 = pts[s + 1];
        seg.subVectors(p1, p0);
        view.subVectors(stage.camera.position, p0);
        side.crossVectors(seg, view).normalize().multiplyScalar(w);
        const i = base + s * 18;
        arcPos.set([p0.x - side.x, p0.y - side.y, p0.z - side.z, p0.x + side.x, p0.y + side.y, p0.z + side.z, p1.x + side.x, p1.y + side.y, p1.z + side.z], i);
        arcPos.set([p0.x - side.x, p0.y - side.y, p0.z - side.z, p1.x + side.x, p1.y + side.y, p1.z + side.z, p1.x - side.x, p1.y - side.y, p1.z - side.z], i + 9);
      }
      n++;
    }
    arcGeo.attributes.position.needsUpdate = true;
    return n;
  };

  // vapour trails: a ribbon of mist left in the air behind each emitter (the jet's booster
  // nozzles and wing tips), thin and faint at cruise, thick and bright at speed and in hard turns
  const TRAIL = 56;
  const trails = [];
  const trailMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false });
  const addTrail = (obj, width = 0.1, bright = 1) => {
    const pos = new Float32Array(TRAIL * 6);
    const col = new Float32Array(TRAIL * 6);
    const idx = [];
    for (let i = 0; i < TRAIL - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, trailMat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    stage.scene.add(mesh);
    trails.push({ obj, width, bright, mesh, pts: Array.from({ length: TRAIL }, () => new THREE.Vector3()), age: new Float32Array(TRAIL).fill(9), n: 0 });
  };
  const tp = new THREE.Vector3();
  const tSide = new THREE.Vector3();
  const tSeg = new THREE.Vector3();
  const tView = new THREE.Vector3();
  const mist = new THREE.Color();
  const updateTrails = (dt, power) => {
    for (const t of trails) {
      for (let i = 0; i < TRAIL; i++) t.age[i] += dt;
      if (power > 0.01 && t.obj.visible !== false) {
        t.obj.getWorldPosition(tp);
        // a new point every 1/30 s; the newest point always sits on the emitter
        if (t.n === 0 || t.age[0] > 1 / 30) {
          for (let i = TRAIL - 1; i > 0; i--) {
            t.pts[i].copy(t.pts[i - 1]);
            t.age[i] = t.age[i - 1];
          }
          t.n = Math.min(TRAIL, t.n + 1);
          t.age[0] = 0;
        }
        t.pts[0].copy(tp);
      }
      const live = t.n > 1 && t.age[1] < 1.8;
      t.mesh.visible = live;
      if (!live) {
        if (power <= 0.01) t.n = 0;
        continue;
      }
      const pos = t.mesh.geometry.attributes.position.array;
      const col = t.mesh.geometry.attributes.color.array;
      mist.copy(paint.mats.glow.emissive).lerp(hot, 0.75);
      for (let i = 0; i < TRAIL; i++) {
        const p = t.pts[Math.min(i, t.n - 1)];
        const q = t.pts[Math.min(i + 1, t.n - 1)];
        tSeg.subVectors(i < t.n - 1 ? p : t.pts[Math.max(0, i - 1)], i < t.n - 1 ? q : p);
        tView.subVectors(stage.camera.position, p);
        tSide.crossVectors(tSeg, tView).normalize();
        const k = Math.min(1, t.age[i] / 1.8);
        const w = t.width * (0.5 + 1.6 * k); // the mist spreads as it hangs in the air
        tSide.multiplyScalar(w);
        pos.set([p.x - tSide.x, p.y - tSide.y, p.z - tSide.z, p.x + tSide.x, p.y + tSide.y, p.z + tSide.z], i * 6);
        const a = i >= t.n ? 0 : Math.pow(1 - k, 2.2) * Math.min(1, i / 3) * power * t.bright * 0.26;
        col.set([mist.r * a, mist.g * a, mist.b * a, mist.r * a, mist.g * a, mist.b * a], i * 6);
      }
      t.mesh.geometry.attributes.position.needsUpdate = true;
      t.mesh.geometry.attributes.color.needsUpdate = true;
    }
  };

  // rings of force: a flat ring that races outward and fades
  const RINGS = 16;
  const ringGeo = new THREE.RingGeometry(0.94, 1, 64, 1);
  const rings = [];
  for (let i = 0; i < RINGS; i++) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    m.visible = false;
    m.frustumCulled = false;
    m.userData = { life: 0, max: 1, size: 1 };
    stage.scene.add(m);
    rings.push(m);
  }
  let nextRing = 0;
  const ring = (at, size, seconds, flat, facing) => {
    const m = rings[nextRing];
    nextRing = (nextRing + 1) % RINGS;
    m.position.copy(at);
    if (flat) m.rotation.set(-Math.PI / 2, 0, 0);
    else if (facing) m.quaternion.copy(facing); // stands across the way he is flying
    else m.quaternion.copy(stage.camera.quaternion); // faces the camera
    m.userData = { life: seconds, max: seconds, size };
    m.material.color.copy(paint.mats.glow.emissive).lerp(hot, 0.35);
    m.visible = true;
  };

  // a flash of light at each lock, and a ground shockwave light at the start and end
  const flash = new THREE.PointLight('#ffffff', 0, 6, 2);
  stage.scene.add(flash);
  let flashLevel = 0;
  let shake = 0;
  const ground = new THREE.Vector3();

  const fx = {
    turbo: 0, // 0..1, set by the page each frame from the turbo key
    // a part has just locked into place
    lock(at) {
      spark(at, 60);
      ring(at, 0.42, 0.3, false);
      flash.position.copy(at);
      flash.color.copy(paint.mats.glow.emissive).lerp(hot, 0.5);
      flashLevel = Math.max(flashLevel, 1);
      shake = Math.max(shake, 0.05);
    },
    // the change starts (he cracks open) or ends (the last part is in)
    boom(at, big = 1) {
      ground.set(at.x, 0.06, at.z);
      ring(ground, 6 * big, 0.9, true);
      ring(ground, 3.5 * big, 0.6, true);
      ring(at, 1.6 * big, 0.45, false);
      spark(at, 120);
      flash.position.copy(at);
      flash.color.copy(paint.mats.glow.emissive).lerp(hot, 0.5);
      flashLevel = Math.max(flashLevel, 2 * big);
      shake = Math.max(shake, 0.12 * big);
    },
  };

  return {
    flames,
    thrust: 0, // how hard the engines are burning, set by the page each frame
    trail: 0, // 0..1 how thick the vapour trails are, set by the page each frame
    spark,
    ring,
    grid,
    fanBeam,
    addTrail,
    // a hit with no sparks of its own: a flash of light and a camera shake
    kick(at, shakeBy = 0.1, flashBy = 1) {
      flash.position.copy(at);
      flash.color.copy(paint.mats.glow.emissive).lerp(hot, 0.5);
      flashLevel = Math.max(flashLevel, flashBy);
      shake = Math.max(shake, shakeBy);
    },
    ...fx,
    shake: () => shake,
    update(dt, time) {
      // transformation: arcs while parts are in the air, rings and flashes fading out
      const changing = forms.busy && (forms.forms[forms.current].burst ?? forms.forms[forms.from].burst);
      arcClock -= dt;
      if (changing) {
        if (arcClock <= 0) {
          arcClock = 0.05 + Math.random() * 0.05;
          const mid = Math.sin(Math.PI * forms.t);
          arcs.visible = drawArcs(0.25 + 0.6 * mid) > 0;
          arcMat.color.copy(paint.mats.glow.emissive).lerp(hot, 0.6).multiplyScalar(3);
        }
        arcMat.opacity = 0.6 + 0.4 * Math.random();
      } else arcs.visible = false;
      for (const m of rings) {
        if (!m.visible) continue;
        const u = m.userData;
        u.life -= dt;
        if (u.life <= 0) {
          m.visible = false;
          continue;
        }
        const k = 1 - u.life / u.max;
        m.scale.setScalar(0.05 + u.size * (1 - Math.pow(1 - k, 3)));
        m.material.opacity = Math.pow(1 - k, 2) * 0.7;
      }
      flashLevel = Math.max(0, flashLevel - dt * 6);
      flash.intensity = flashLevel * 14;
      shake = Math.max(0, shake - dt * 0.6);
      for (let i = 0; i < SPARKS; i++) {
        if (sparkLife[i] <= 0) {
          sparkCol[i * 3] = sparkCol[i * 3 + 1] = sparkCol[i * 3 + 2] = 0;
          continue;
        }
        sparkLife[i] -= dt;
        sparkVel[i * 3 + 1] -= 7 * dt;
        for (let j = 0; j < 3; j++) {
          sparkVel[i * 3 + j] *= 1 - 1.8 * dt;
          sparkPos[i * 3 + j] += sparkVel[i * 3 + j] * dt;
        }
        const f = Math.max(0, Math.min(1, sparkLife[i] * 2.2));
        sparkCol[i * 3] = tint.r * f * 2;
        sparkCol[i * 3 + 1] = tint.g * f * 2;
        sparkCol[i * 3 + 2] = tint.b * f * 2;
      }
      sparkGeo.attributes.position.needsUpdate = true;
      sparkGeo.attributes.color.needsUpdate = true;

      const glow = paint.mats.glow.emissive;
      // flames follow the thrust the form asks for, with a kick when the user flies him
      const thrust = Math.max(0, Math.min(1.4, ((this.thrust || 0) - 0.6) / 5));
      const turbo = this.turbo || 0;
      for (const f of flames) {
        // turbo: the boosters roar out long and white-hot, the engines burn longer too
        const kick = 1 + turbo * (f.userData.booster ? 2.6 : 0.9);
        f.visible = thrust * kick > 0.01;
        if (!f.visible) continue;
        const u = f.material.uniforms;
        u.uColor.value.copy(glow);
        u.uTime.value = time;
        u.uPower.value = Math.min(1, thrust * 1.4 + turbo * 0.4);
        if (turbo > 0.05) u.uColor.value.lerp(hot, turbo * 0.5);
        const wob = 1 + 0.06 * Math.sin(time * 37 + f.id);
        const b = f.userData.base;
        const fat = 1 + turbo * (f.userData.booster ? 0.5 : 0.25);
        f.scale.set(b.x * f.userData.radius * fat, b.y * f.userData.length * thrust * kick * wob, b.z * f.userData.radius * fat);
      }
      if (beam) {
        const air = forms.height > 0.5 ? 1 : 0;
        const k = behaviour.cur.scan * (1 - air);
        beam.visible = k > 0.01;
        if (groundBeam) {
          const kg = behaviour.cur.scan * air;
          groundBeam.visible = kg > 0.01;
          if (groundBeam.visible) {
            const u = groundBeam.material.uniforms;
            u.uColor.value.copy(glow);
            u.uTime.value = time;
            u.uPower.value = kg * 1.6;
            groundBeam.rotation.y = Math.sin(time * 0.9) * 0.7;
            groundBeam.getWorldPosition(beamAt);
            groundBeam.scale.set(beamAt.y * 0.8, beamAt.y, beamAt.y);
          }
        }
        beam.material.uniforms.uColor.value.copy(glow);
        beam.material.uniforms.uTime.value = time;
        beam.material.uniforms.uPower.value = k;
      }
      const fly = forms.params.fly;
      updateTrails(dt, this.trail || 0);
      streaks.visible = fly > 0.05;
      if (streaks.visible) {
        const root = rig.root;
        const hx = Math.sin(root.rotation.y);
        const hz = Math.cos(root.rotation.y);
        const len = 1.6 * fly * (1 + turbo * 1.6);
        for (let i = 0; i < N; i++) {
          const x = wrap(seeds[i * 3], root.position.x);
          const z = wrap(seeds[i * 3 + 2], root.position.z);
          const y = seeds[i * 3 + 1];
          streakPos.set([x, y, z, x - hx * len, y, z - hz * len], i * 6);
        }
        streakGeo.attributes.position.needsUpdate = true;
        streaks.material.opacity = fly * 0.4;
        streaks.material.color.copy(glow).lerp(new THREE.Color('#ffffff'), 0.5);
      }
      // the floor grid shows in the light-line form, and under the jet so the ground is seen passing
      const g = Math.max(forms.params.grid * 0.6, fly * 0.4);
      grid.visible = g > 0.01;
      grid.position.x = rig.root.position.x; // the lines are drawn from world position, so the sheet can follow him
      grid.position.z = rig.root.position.z;
      grid.material.uniforms.uPower.value = g;
      grid.material.uniforms.uColor.value.copy(glow);
    },
  };
}
