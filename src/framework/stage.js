// Stage: renderer, camera, lights, floor and backdrop. The robot is added to stage.scene.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';

const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

// `backdrop: 'studio'` is a plain dark room with nothing behind the robot; 'city' adds towers and pylons.
const STUDIO = { zenith: '#0c0d10', horizon: '#2b2d33', haze: '#1c1e22', floor: '#191a1e' };
const DEFAULT_THEME = {
  backdrop: 'studio',
  zenith: '#04060c',
  horizon: '#1b3a66',
  haze: '#0d1a2e',
  floor: '#0a0e14',
  grid: '#2bd9ff',
  key: '#ffffff',
  rimCool: '#35d6ff',
  rimWarm: '#ffb07a',
  windows: ['#39e1ff', '#ffb35c', '#ff4fa3', '#9d7bff'],
};

export class Stage {
  constructor(canvas, opts = {}) {
    this.theme = { ...DEFAULT_THEME, ...(opts.theme || {}) };
    this.studio = this.theme.backdrop !== 'city';
    if (this.studio) Object.assign(this.theme, STUDIO, opts.theme || {});
    this.canvas = canvas;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: !!opts.clear, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = renderer;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    // phones and small tablets: a lighter shadow map, and quality steps down sooner
    this.mobile = !!window.matchMedia && matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
    this.inset = { top: 0, bottom: 0, left: 0 }; // page furniture over the top and bottom of the canvas, in pixels

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(this.theme.haze, this.studio ? 0.03 : 0.011);

    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 400);
    this.focus = new THREE.Vector3(0, 1.95, 0);
    this.homeDir = new THREE.Vector3(0.58, 0.16, 1).normalize(); // three-quarter view, so depth reads
    this.baseDistance = opts.distance || 11.5;
    this.zoom = 1;
    this.reach = 1; // the model asks for more room when it is fully taken apart
    this.camera.position.copy(this.focus).addScaledVector(this.homeDir, this.baseDistance);

    const controls = new OrbitControls(this.camera, canvas);
    controls.target.copy(this.focus);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 4;
    controls.maxDistance = 26;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI / 2 + 0.06;
    controls.rotateSpeed = 0.7;
    // Shift is the turbo key, and OrbitControls turns a Shift-drag into a pan (which is off here),
    // so the camera froze while he boosted. A drag always turns the view, whatever keys are held.
    window.addEventListener('pointerdown', (e) => {
      if (e.target !== canvas || !(e.shiftKey || e.ctrlKey || e.metaKey)) return;
      for (const k of ['shiftKey', 'ctrlKey', 'metaKey']) Object.defineProperty(e, k, { value: false });
    }, true);
    controls.addEventListener('start', () => {
      this.goal = null;
      this.spin = 0;
      this.dragging = true;
    });
    controls.addEventListener('end', () => (this.dragging = false));
    this.controls = controls;
    this.goal = null; // { az, el } the camera is easing toward
    this.spin = 0; // turntable speed, radians per second

    this.lights();
    this.environment();
    this.floor();
    this.backdrop();
    this.motes();
    if (opts.clear) this.goClear();

    // the picture is drawn into the composer's own buffer, which has no edge smoothing unless it
    // is asked for: four samples a pixel keeps every plate edge and panel line clean
    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: this.mobile ? 2 : 4 }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // contact shadow where plates meet and overlap, so the armour reads as layered metal.
    // It is heavy, so it is off unless the address has ?ao=1.
    this.aoWanted = new URLSearchParams(location.search).get('ao') === '1';
    this.ao = new GTAOPass(this.scene, this.camera, 1, 1);
    this.ao.blendIntensity = 1;
    this.ao.updateGtaoMaterial({ radius: 0.42, distanceExponent: 1.4, thickness: 1.2, scale: 1.25, samples: 12 });
    this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    this.ao.enabled = this.aoWanted;
    this.composer.addPass(this.ao);
    // a safety net ahead of the glow: one pixel that is not a number would be blurred over the whole
    // picture by the bloom and black it out, so any such pixel is drawn black here instead
    this.guard = new ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main() { vec4 c = texture2D(tDiffuse, vUv); if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0, 0.0, 0.0, 1.0); gl_FragColor = c; }',
    });
    this.composer.addPass(this.guard);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.16, 0.45, 1.35);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.quality = 3; // 3 full, 2 no bloom, 1 no shadows either
    this.frameMs = 16;
    this.slowFor = 0;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  lights() {
    const t = this.theme;
    this.scene.add(new THREE.HemisphereLight('#cfd6e2', '#0c0d10', 0.3));
    const key = new THREE.DirectionalLight(t.key, 3.4);
    key.position.set(6.5, 9, 5.5); // well off to one side, so every plate has a lit face and a dark one
    key.castShadow = true;
    key.shadow.mapSize.setScalar(this.mobile ? 1024 : 2048);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    const c = key.shadow.camera;
    c.left = c.bottom = -7;
    c.right = c.top = 7;
    c.near = 1;
    c.far = 30;
    this.key = key;
    this.keyOffset = key.position.clone();
    this.scene.add(key, key.target);
    const cool = new THREE.DirectionalLight(this.studio ? '#dfe8f5' : t.rimCool, this.studio ? 2.2 : 0.9);
    cool.position.set(-7, 5, -8);
    const warm = new THREE.DirectionalLight(this.studio ? '#ffe2c4' : t.rimWarm, this.studio ? 1.6 : 0.9);
    warm.position.set(8, 3.5, -6);
    const fill = new THREE.DirectionalLight('#c2cad8', 0.22);
    fill.position.set(-6, 2, 6);
    this.scene.add(cool, warm, fill);
  }

  // Reflections come from a small light rig of our own, so glossy armour reads as armour.
  environment() {
    const t = this.theme;
    const env = new THREE.Scene();
    const room = new THREE.Mesh(new THREE.BoxGeometry(30, 20, 30), new THREE.MeshBasicMaterial({ color: '#06090f', side: THREE.BackSide }));
    env.add(room);
    const panel = (w, h, color, k, pos, look = [0, 2, 0]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.set(...pos);
      m.lookAt(...look);
      env.add(m);
    };
    panel(9, 5, '#ffffff', 7, [0, 9.5, 2]);
    panel(3, 9, t.rimCool, 3, [-11, 4, -4]);
    panel(3, 9, t.rimWarm, 7, [11, 4, -5]);
    panel(12, 4, '#c8d0de', 2.2, [0, 3, 13]);
    panel(1.2, 8, '#ffffff', 6, [-7, 4, 9]);
    panel(1.2, 8, '#ffffff', 5, [8, 5, 8]);
    panel(14, 1.2, t.rimCool, 3, [0, 0.4, -12]);
    // thin strip lights: they draw long bright streaks along the curved armour
    panel(0.35, 9, '#ffffff', 9, [-4.5, 5, 11]);
    panel(0.35, 9, '#ffffff', 8, [5, 5, 11.5]);
    panel(10, 0.3, '#ffffff', 8, [0, 8.5, 9]);
    panel(0.4, 7, t.rimWarm, 6, [12, 4, 3]);
    panel(0.4, 7, t.rimCool, 5, [-12, 4, 2]);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(env, 0.03).texture;
    pmrem.dispose();

    // sky dome
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(300, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { zenith: { value: new THREE.Color(t.zenith) }, horizon: { value: new THREE.Color(t.horizon) }, warm: { value: new THREE.Color(t.rimWarm) } },
        vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec3 vP; uniform vec3 zenith, horizon, warm;
          void main(){ vec3 d = normalize(vP); float h = clamp(d.y, 0.0, 1.0);
            vec3 c = mix(horizon, zenith, pow(h, 0.42));
            c += warm * ${this.studio ? '0.0' : '0.16'} * exp(-h * 9.0) * (0.5 + 0.5 * d.x);
            gl_FragColor = vec4(c, 1.0); }`,
      }),
    );
    sky.name = 'sky';
    this.scene.add(sky);
    this.sky = sky;
  }

  floor() {
    const t = this.theme;
    // deck plates with thin lit seams
    const cv = document.createElement('canvas');
    cv.width = cv.height = 512;
    const g = cv.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, 512, 512);
    g.strokeStyle = t.grid;
    g.globalAlpha = 0.9;
    g.lineWidth = 3;
    g.strokeRect(1.5, 1.5, 509, 509);
    g.globalAlpha = 0.28;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(256, 0);
    g.lineTo(256, 512);
    g.moveTo(0, 256);
    g.lineTo(512, 256);
    g.stroke();
    const seams = new THREE.CanvasTexture(cv);
    seams.wrapS = seams.wrapT = THREE.RepeatWrapping;
    seams.repeat.set(40, 40);
    seams.anisotropy = 8;
    seams.colorSpace = THREE.SRGBColorSpace;
    const deck = new THREE.Mesh(
      new THREE.CircleGeometry(120, 72),
      new THREE.MeshStandardMaterial({ color: t.floor, roughness: 0.92, metalness: 0.1, envMapIntensity: 0.25, emissive: '#ffffff', emissiveMap: seams, emissiveIntensity: this.studio ? 0 : 0.12 }),
    );
    deck.rotation.x = -Math.PI / 2;
    deck.receiveShadow = true;
    deck.name = 'deck';
    this.deck = deck;
    this.scene.add(deck);

    // Ground shadows: one soft patch under his body and a tight one under each foot or paw. They are
    // placed from where his parts really are each frame, so they move with every step: a foot's
    // shadow darkens as it comes down and thins as it lifts, and the body's spreads and fades as he
    // leaves the ground. Five flat cards, so they cost a phone nothing and stay when the shadow map
    // is switched off.
    const sc = document.createElement('canvas');
    sc.width = sc.height = 64;
    const sg = sc.getContext('2d');
    const grad = sg.createRadialGradient(32, 32, 0, 32, 32, 32);
    [[0, 1], [0.35, 0.78], [0.65, 0.3], [0.85, 0.08], [1, 0]].forEach(([at, a]) => grad.addColorStop(at, `rgba(0,0,0,${a})`));
    sg.fillStyle = grad;
    sg.fillRect(0, 0, 64, 64);
    const soft = new THREE.CanvasTexture(sc);
    const card = new THREE.PlaneGeometry(1, 1);
    const patch = (y) => {
      const m = new THREE.Mesh(card, new THREE.MeshBasicMaterial({ map: soft, transparent: true, opacity: 0, depthWrite: false, fog: false }));
      m.rotation.x = -Math.PI / 2;
      m.position.y = y;
      m.renderOrder = 1;
      m.visible = false;
      this.scene.add(m);
      return m;
    };
    this.shade = { body: patch(0.012), feet: [0, 1, 2, 3].map((i) => patch(0.014 + i * 0.001)) };
  }

  // A city of our own behind the pad: towers with lit windows, and a ring of pylons up close.
  backdrop() {
    if (this.studio) return;
    const t = this.theme;
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 512;
    const g = cv.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, 128, 512);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let y = 4; y < 506; y += 8) {
      for (let x = 4; x < 124; x += 8) {
        if (rnd() < 0.62) continue;
        g.fillStyle = t.windows[Math.floor(rnd() * rnd() * t.windows.length)];
        g.globalAlpha = 0.25 + rnd() * 0.75;
        g.fillRect(x, y, 5, 3);
      }
    }
    const win = new THREE.CanvasTexture(cv);
    win.colorSpace = THREE.SRGBColorSpace;
    win.magFilter = THREE.NearestFilter;
    const towerMat = new THREE.MeshStandardMaterial({ color: '#0c121c', roughness: 0.5, metalness: 0.6, emissive: '#ffffff', emissiveMap: win, emissiveIntensity: 0.4 });
    const count = 150;
    const towers = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), towerMat, count);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = 0; i < count; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 55 + rnd() * 75;
      const w = 6 + rnd() * 9;
      const h = 10 + rnd() * rnd() * 60 + (r > 90 ? 16 : 0);
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rnd() * Math.PI);
      m.compose(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r), q, new THREE.Vector3(w, h, 6 + rnd() * 9));
      towers.setMatrixAt(i, m);
    }
    towers.name = 'city';
    this.scene.add(towers);

    const pylons = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({ color: '#151c27', roughness: 0.45, metalness: 0.8 });
    const lampCool = new THREE.MeshBasicMaterial({ color: new THREE.Color(t.rimCool).multiplyScalar(0.7) });
    const lampWarm = new THREE.MeshBasicMaterial({ color: new THREE.Color(t.rimWarm).multiplyScalar(0.7) });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.31;
      if (Math.sin(a) > -0.2 || Math.abs(Math.cos(a)) < 0.3) continue; // keep the camera side clear
      const p = new THREE.Group();
      const h = 7 + (i % 3) * 1.6;
      p.add(new THREE.Mesh(new THREE.BoxGeometry(0.7, h, 0.7).translate(0, h / 2, 0), steel));
      p.add(new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.5, 1.3).translate(0, 0.25, 0), steel));
      p.add(new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.25, 0.5).translate(-0.9, h, 0), steel));
      p.add(new THREE.Mesh(new THREE.BoxGeometry(0.08, h * 0.7, 0.74).translate(-0.34, h * 0.5, 0), i % 2 ? lampCool : lampWarm));
      p.position.set(Math.cos(a) * 19, 0, Math.sin(a) * 19);
      p.lookAt(0, 0, 0);
      p.rotateY(-Math.PI / 2);
      pylons.add(p);
    }
    pylons.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true));
    this.scene.add(pylons);
  }

  motes() {
    const n = 110;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.5 + Math.random() * 10;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = Math.random() * 7;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: new THREE.Color(this.theme.grid).multiplyScalar(1.4), size: 0.03, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    pts.visible = !this.studio;

    // Studio graphics: thin rings and tick marks turning slowly behind the robot.
    const halo = new THREE.Group();
    const lineMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(this.theme.grid), transparent: true, opacity: 0.08, depthWrite: false, fog: false, side: THREE.DoubleSide });
    this.haloRings = [];
    for (const [r, w, arc] of [[3.1, 0.012, 6.283], [3.9, 0.03, 1.9], [4.6, 0.01, 6.283], [5.6, 0.05, 0.9], [6.4, 0.008, 6.283]]) {
      const g = new THREE.Group();
      for (let i = 0; i < (arc < 6 ? 3 : 1); i++) g.add(new THREE.Mesh(new THREE.RingGeometry(r, r + w, 128, 1, (i * Math.PI * 2) / 3, arc), lineMat));
      if (arc > 6) for (let i = 0; i < 48; i++) {
        const t = new THREE.Mesh(new THREE.PlaneGeometry(0.008, i % 4 ? 0.06 : 0.14), lineMat);
        const a = (i / 48) * Math.PI * 2;
        t.position.set(Math.cos(a) * (r + 0.1), Math.sin(a) * (r + 0.1), 0);
        t.rotation.z = a - Math.PI / 2;
        g.add(t);
      }
      halo.add(g);
      this.haloRings.push(g);
    }
    halo.position.set(0, 2.3, -4.5);
    halo.visible = this.studio;
    this.halo = halo;
    this.scene.add(halo);
    this.dust = pts;
    this.scene.add(pts);
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    // keep the whole robot in frame on tall, narrow screens, and inside the clear space
    // between the title block and the controls on small ones
    const free = Math.max(0.3, 1 - (this.inset.top + this.inset.bottom) / h);
    this.fit = Math.max(this.camera.aspect < 1 ? 1 / Math.max(0.5, this.camera.aspect) : 1, 0.8 / free);
    const shift = Math.round((this.inset.bottom - this.inset.top) / 2);
    const side = Math.round(this.inset.left / 2); // a card down the left side: he stands in the middle of what is left
    if (shift || side) this.camera.setViewOffset(w, h, -side, shift, w, h);
    else if (this.camera.view) this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.width = w;
    this.height = h;
  }

  // The robot is centred in what is left of the canvas once this much is covered top and bottom.
  setInsets(top, bottom, left = 0) {
    if (Math.abs(top - this.inset.top) < 1 && Math.abs(bottom - this.inset.bottom) < 1 && Math.abs(left - this.inset.left) < 1) return;
    this.inset.left = left;
    this.inset.top = top;
    this.inset.bottom = bottom;
    this.resize();
  }

  setQuality(q) {
    this.quality = q;
    this.bloom.enabled = q >= 3;
    this.ao.enabled = this.aoWanted && q >= 3;
    this.renderer.shadowMap.enabled = q >= 2;
    this.key.castShadow = q >= 2;
    if (q < 3) this.pixelRatio = Math.min(this.pixelRatio, 1.25);
    this.resize();
  }

  // Ease the camera round to a view angle. Distance is left alone on purpose.
  view(az, el) {
    this.goal = { az, el };
  }

  // Nothing behind him: no sky, floor, pad or dust, so the page he is laid over shows through.
  // Only his shadow is left on the ground. Used by the side screen (?side=1).
  goClear() {
    this.renderer.setClearColor(0x000000, 0);
    this.scene.fog = null;
    for (const o of [this.sky, this.pad, this.halo, this.dust]) if (o) o.visible = false;
    this.halo = null;
    this.deck.material = new THREE.ShadowMaterial({ opacity: 0.5 });
    this.clear = true;
  }

  // On a see-through picture a glow must only add light. Ordinary additive blending also adds to
  // the picture's opacity, which turns a faint beam or flame into a dark smear over whatever is
  // behind the frame. So every additive material is switched to add colour and leave opacity alone.
  // Effects make materials as they go, so the page calls this now and then.
  glowsOnClear() {
    this.scene.traverse((o) => {
      for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
        if (m.blending !== THREE.AdditiveBlending) continue;
        m.blending = THREE.CustomBlending;
        m.blendEquation = THREE.AddEquation;
        m.blendSrc = m.premultipliedAlpha ? THREE.OneFactor : THREE.SrcAlphaFactor;
        m.blendDst = THREE.OneFactor;
        m.blendSrcAlpha = THREE.ZeroFactor;
        m.blendDstAlpha = THREE.OneFactor;
        m.needsUpdate = true;
      }
    });
  }

  home() {
    this.zoom = 1;
    this._zooming = true;
    this.view(Math.atan2(this.homeDir.x, this.homeDir.z), Math.asin(this.homeDir.y));
  }

  setZoom(z) {
    this.zoom = Math.min(1.9, Math.max(0.55, z));
    return this.zoom;
  }

  // Screen position of a world point, for labels.
  project(v, out = { x: 0, y: 0, visible: false }) {
    const p = this._p || (this._p = new THREE.Vector3());
    p.copy(v).project(this.camera);
    out.x = (p.x * 0.5 + 0.5) * this.width;
    out.y = (-p.y * 0.5 + 0.5) * this.height;
    out.visible = p.z < 1 && p.z > -1;
    return out;
  }

  update(dt, focus) {
    const c = this.controls;
    // follow the robot: carry camera and target together
    if (focus) {
      const d = this._d || (this._d = new THREE.Vector3());
      d.copy(focus).sub(c.target);
      // `follow` is how tightly: the page raises it when he runs, so he stays in the frame
      d.multiplyScalar(1 - Math.exp(-(this.follow || 6) * dt));
      c.target.add(d);
      this.camera.position.add(d);
      this.key.position.copy(c.target).add(this.keyOffset);
      this.key.target.position.copy(c.target);
      // the deck follows in whole plates, so the floor never runs out however far he flies
      this.deck.position.x = Math.round(c.target.x / 6) * 6;
      this.deck.position.z = Math.round(c.target.z / 6) * 6;
      this.dust.position.set(c.target.x, 0, c.target.z);
      this.sky.position.copy(this.camera.position);
    }
    const off = this._o || (this._o = new THREE.Vector3());
    const sph = this._s || (this._s = new THREE.Spherical());
    off.copy(this.camera.position).sub(c.target);
    sph.setFromVector3(off);
    if (this.goal) {
      let da = this.goal.az - sph.theta;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      sph.theta += da * (1 - Math.exp(-3 * dt));
      const phi = Math.PI / 2 - this.goal.el;
      sph.phi += (phi - sph.phi) * (1 - Math.exp(-3 * dt));
      if (Math.abs(da) < 0.004 && Math.abs(phi - sph.phi) < 0.004) this.goal = null;
    }
    if (this.spin) sph.theta += this.spin * dt;
    if (!this.dragging) {
      const want = (this.baseDistance * this.fit * this.reach) / this.zoom;
      if (this._want !== want) {
        this._want = want;
        this._zooming = true;
      }
      if (this._zooming) {
        sph.radius = damp(sph.radius, want, 5, dt);
        if (Math.abs(sph.radius - want) < 0.01) this._zooming = false;
      }
    }
    off.setFromSpherical(sph);
    this.camera.position.copy(c.target).add(off);
    c.update();
    this.haloRings.forEach((g, i) => (g.rotation.z += dt * (i % 2 ? -0.05 : 0.035) * (1 + i * 0.3)));
    this.dust.rotation.y += dt * 0.01;
  }

  // Lay the ground shadows for this frame. `body` is the middle of his trunk in the world, `along`
  // the way it points, `long` 0 for upright and 1 for a body stretched out level (beast, jet),
  // `feet` up to four world points at ankle height with how much each one counts.
  ground(body, along, long, feet) {
    const s = this.shade;
    const up = Math.max(0, body.y - 1.1);
    const b = s.body;
    const grow = 1 + up * 0.12;
    b.scale.set((2.7 - 0.5 * long) * grow, (2.1 + 3.6 * long) * grow, 1);
    b.rotation.z = along;
    b.position.x = body.x;
    b.position.z = body.z;
    b.material.opacity = 0.72 / (1 + up * 0.22);
    b.visible = true;
    s.feet.forEach((m, i) => {
      const f = feet[i];
      const k = f ? f.w * Math.min(1, Math.max(0, 1 - (f.y - 0.3) / 0.6)) : 0;
      m.visible = k > 0.01;
      if (!m.visible) return;
      const lift = Math.max(0, f.y - 0.3);
      m.scale.set(0.95 + lift * 0.9, 1.35 + lift * 0.9, 1);
      m.rotation.z = along;
      m.position.x = f.x;
      m.position.z = f.z;
      m.material.opacity = 0.7 * k * k;
    });
  }

  render(dt) {
    if (this.quality >= 3) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
    // step quality down on machines that cannot keep up
    this.frameMs = this.frameMs * 0.95 + dt * 1000 * 0.05;
    if (this.frameMs > (this.mobile ? 34 : 42) && this.autoQuality !== false) {
      this.slowFor += dt;
      if (this.slowFor > 3 && this.mobile && this.pixelRatio > 1.5) {
        // on a phone, a softer picture comes first: it keeps the glow and the shadows
        this.pixelRatio = 1.5;
        this.resize();
        this.slowFor = 0;
        this.frameMs = 20;
      } else if (this.slowFor > 3 && this.quality > 1) {
        this.setQuality(this.quality - 1);
        this.slowFor = 0;
        this.frameMs = 20;
      }
    } else this.slowFor = 0;
  }
}
