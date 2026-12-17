// Paint: one material per role (armour, frame, trim, glow ...) shared by the whole robot,
// and colour lines that repaint those roles. A change of line spreads the new colour
// slowly outward from the rim of the reactor as a ring of light instead of snapping.
import * as THREE from 'three';

const SWEEP_TIME = 5.5; // the colour spreads out slowly
const START = 0.19; // it starts at the rim of the reactor shell, not inside it
const REACH = 5.2; // how far from the core the colour has to travel

export class Paint {
  constructor(roles, lines, first) {
    this.lines = lines;
    this.current = first;
    this.mats = {};
    this.shared = {
      uSweep: { value: -99 },
      uSwOn: { value: 0 },
      uSwOrigin: { value: new THREE.Vector3(0, 1.9, 0) },
      uSwDir: { value: new THREE.Vector3(0.3, 1, 0.25).normalize() },
      uSwEdge: { value: new THREE.Color('#ffffff') },
      uTime: { value: 0 },
      uGrid: { value: 0 }, // 0..1 the light-line look: armour goes dark, edges and contour lines light up
    };
    this.t = 1;
    this.spread = 0; // 0..1 while the colour is travelling
    const line = lines.find((l) => l.id === first);
    for (const [role, base] of Object.entries(roles)) {
      const c = line.roles[role] || base.color || '#888888';
      // armour is lacquered like car paint: a clear coat over the colour gives the long smooth highlights
      const mat = new (base.coat ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({
        ...(base.coat ? { clearcoat: base.coat, clearcoatRoughness: base.coatRough ?? 0.14 } : {}),
        color: base.glow ? '#000000' : c,
        emissive: base.glow ? c : '#000000',
        emissiveIntensity: base.glow || 1,
        roughness: base.rough ?? 0.5,
        metalness: base.metal ?? 0.5,
        envMapIntensity: base.env ?? 1,
        flatShading: !!base.flat,
      });
      mat.name = role;
      mat.userData.glow = !!base.glow;
      mat.userData.wear = base.glow ? 0 : base.wear ?? 0;
      // the fine finish: `flake` metal flake under the lacquer, `brush` a brushed grain, `cast` the
      // tooth of cast metal, `pearl` how far the colour deepens face on and lifts toward the rim
      mat.userData.finish = base.glow ? null : { flake: base.flake || 0, brush: base.brush || 0, cast: base.cast || 0, pearl: base.pearl || 0 };
      mat.userData.to = { uToColor: { value: mat.color.clone() }, uToEmissive: { value: mat.emissive.clone() } };
      this.patch(mat);
      this.mats[role] = mat;
    }
    // the light lines take the colour of the glow role, old and new, so they follow a colour sweep
    this.shared.uGlowA = { value: this.mats.glow.emissive };
    this.shared.uGlowB = { value: this.mats.glow.userData.to.uToEmissive.value };
  }

  patch(mat) {
    const shared = this.shared;
    const to = mat.userData.to;
    const wear = mat.userData.wear || 0;
    const fin = mat.userData.finish || { flake: 0, brush: 0, cast: 0, pearl: 0 };
    const f2 = (v) => v.toFixed(3);
    // The shader text below is written with this material's own finish and wear in it. three.js
    // tells shaders apart by this function's source, which is the same for every role, so without
    // a key of its own a role is drawn with the first compiled role's finish (bronze got the
    // frame's cast grain, which showed as blotches on mirror-smooth discs).
    mat.customProgramCacheKey = () => `paint:${JSON.stringify(fin)}:${wear}`;
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, shared, to);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSwp;\nattribute vec3 aRest;\nvarying vec3 vRest;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvSwp = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvRest = aRest;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vSwp;
          uniform float uSweep; uniform float uSwOn; uniform vec3 uSwOrigin; uniform vec3 uSwDir; uniform vec3 uSwEdge;
          uniform vec3 uToColor; uniform vec3 uToEmissive; uniform float uTime;
          uniform float uGrid; uniform vec3 uGlowA; uniform vec3 uGlowB; float gridGlow = 0.0;
          // Worn metal: grime, fine scratches and bare edges, drawn from where each point sat
          // in the rest pose (aRest) so the marks stay put when he moves.
          varying vec3 vRest;
          float wHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
          float wNoise(vec3 x) {
            vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(wHash(i), wHash(i + vec3(1, 0, 0)), f.x), mix(wHash(i + vec3(0, 1, 0)), wHash(i + vec3(1, 1, 0)), f.x), f.y),
                       mix(mix(wHash(i + vec3(0, 0, 1)), wHash(i + vec3(1, 0, 1)), f.x), mix(wHash(i + vec3(0, 1, 1)), wHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
          }
          float wFbm(vec3 p) { return wNoise(p) * 0.5 + wNoise(p * 2.1) * 0.3 + wNoise(p * 4.3) * 0.2; }
          float wGrime = 0.5; float wBare = 0.0; float cCut = 0.0;
          // Fine finish, drawn at a scale of millimetres from the rest pose. Each layer fades out
          // before it gets smaller than a pixel, so it is sharp close up and never shimmers far off.
          vec3 hHash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
          float hFade(float freq) { return 1.0 - smoothstep(0.18, 0.55, length(fwidth(vRest)) * freq); }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          #ifdef USE_COLOR_ALPHA
            diffuseColor.a = opacity; // the model's colour alpha marks panel lines, it is not transparency
          #endif
          float swS = length(vSwp - uSwOrigin);
          float swK = 1.0 - smoothstep(uSweep - 0.03, uSweep + 0.03, swS);
          vec3 swTo = uToColor;
          #ifdef USE_COLOR
            swTo *= vColor.rgb; // keep the model's painted shading under the new colour
          #endif
          diffuseColor.rgb = mix(diffuseColor.rgb, swTo, swK);
          #if ${mat.userData.glow ? 0 : 1}
            if (uGrid > 0.001) {
              float gEdge = smoothstep(0.1, 0.55, length(fwidth(normalize(vNormal))) * 2.4);
              vec3 gp = abs(fract(vRest * vec3(2.5, 2.5, 3.5)) - 0.5);
              float gLine = smoothstep(0.482, 0.496, max(gp.x, gp.z));
              #ifdef USE_COLOR_ALPHA
                // the model has real panel lines: light those as circuits and leave only a faint edge glint
                gLine = smoothstep(0.3, 0.85, 1.0 - vColor.a);
                gridGlow = clamp(gLine + gEdge * 0.1, 0.0, 1.0) * uGrid;
              #else
                gridGlow = clamp(gEdge + gLine * 0.85, 0.0, 1.0) * uGrid;
              #endif
              diffuseColor.rgb *= mix(1.0, 0.07, uGrid);
            }
          #endif
          #if ${mat.userData.glow ? 0 : 1}
            // Crisp metal: every hard edge catches a thin line (light on dark paint, dark on light
            // paint) and the model's panel lines are cut in dark, so plates read as separate pieces.
            float cEdge = smoothstep(0.22, 0.75, length(fwidth(normalize(vNormal))) * 2.4) * (1.0 - uGrid);
            float cLum = dot(diffuseColor.rgb, vec3(0.3333));
            diffuseColor.rgb *= 1.0 - 0.2 * smoothstep(0.5, 0.85, cLum); // very pale paint is held back a little so it keeps its shading under bright light
            diffuseColor.rgb = mix(diffuseColor.rgb, cLum > 0.3 ? diffuseColor.rgb * 0.45 : diffuseColor.rgb * 1.9 + 0.04, cEdge * 0.6);
            #ifdef USE_COLOR_ALPHA
              cCut = smoothstep(0.3, 0.85, 1.0 - vColor.a) * (1.0 - uGrid);
              diffuseColor.rgb *= 1.0 - 0.82 * cCut;
            #endif
          #endif
          #if ${fin.pearl > 0 ? 1 : 0}
            // deep paint: darker and richer where you look straight at it, lifting toward the light's colour at the rim
            float hRim = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normalize(vNormal))), 0.0, 1.0), 2.5);
            vec3 hBase = diffuseColor.rgb;
            float hL = dot(hBase, vec3(0.3333));
            hBase = mix(vec3(hL), hBase, 1.0 + 0.5 * ${f2(fin.pearl)}); // more colour in the paint itself
            diffuseColor.rgb = max(mix(hBase * (1.0 - 0.3 * ${f2(fin.pearl)}), hBase * 1.3 + mix(uGlowA, uGlowB, swK) * 0.05, hRim * ${f2(fin.pearl)}), 0.0);
          #endif
          #if ${wear > 0 ? 1 : 0}
            wGrime = wFbm(vRest * 7.0);
            float wScr = smoothstep(0.7, 0.95, wNoise(vec3(vRest.x * 70.0 + vRest.y * 22.0, vRest.y * 5.0, vRest.z * 70.0)))
                       + smoothstep(0.76, 0.96, wNoise(vec3(vRest.x * 9.0, vRest.y * 80.0 - vRest.x * 30.0, vRest.z * 9.0 + 4.0)));
            float wEdge = smoothstep(0.25, 0.9, length(fwidth(normalize(vNormal))) * 3.2) * smoothstep(0.3, 0.75, wNoise(vRest * 23.0));
            wBare = clamp(wScr * 0.18 * smoothstep(0.35, 0.7, wGrime) + wEdge * 0.85, 0.0, 1.0) * ${wear.toFixed(2)};
            vec3 wMetal = mix(vec3(0.5, 0.52, 0.55), diffuseColor.rgb * 3.0 + 0.12, 0.5);
            diffuseColor.rgb *= mix(1.0, 0.62 + 0.7 * wGrime, ${wear.toFixed(2)});
            diffuseColor.rgb = mix(diffuseColor.rgb, wMetal, wBare);
          #endif`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          #if ${fin.flake > 0 ? 1 : 0}
            { // metal flake: each tiny flake lies at its own angle, so highlights break into sparkle (the lacquer over it stays smooth)
              vec3 hA = hHash3(floor(vRest * 1400.0)) - 0.5; vec3 hB = hHash3(floor(vRest * 420.0 + 7.3)) - 0.5;
              normal = normalize(normal + (hA * hFade(1400.0) * 0.55 + hB * hFade(420.0) * 0.3) * ${f2(fin.flake)});
            }
          #endif
          #if ${fin.brush > 0 ? 1 : 0}
            { // brushed: long fine strokes running up the part
              vec3 hQ = vec3(vRest.x * 900.0, vRest.y * 900.0, vRest.z * 14.0);
              vec3 hA = vec3(wNoise(hQ), wNoise(hQ + 31.7), 0.5) - 0.5; vec3 hB = vec3(wNoise(hQ * 0.3 + 5.1), wNoise(hQ * 0.3 + 47.0), 0.5) - 0.5;
              normal = normalize(normal + (hA * hFade(900.0) + hB * hFade(270.0) * 0.0) * ${f2(fin.brush)});
            }
          #endif
          #if ${fin.cast > 0 ? 1 : 0}
            { // cast metal: a fine even tooth
              vec3 hQ = vRest * 520.0;
              vec3 hA = vec3(wNoise(hQ), wNoise(hQ + 31.7), wNoise(hQ + 73.1)) - 0.5; vec3 hB = vec3(wNoise(hQ * 0.27 + 9.0), wNoise(hQ * 0.27 + 51.0), wNoise(hQ * 0.27 + 88.0)) - 0.5;
              normal = normalize(normal + (hA * hFade(520.0) + hB * hFade(140.0) * 0.6) * ${f2(fin.cast)});
            }
          #endif`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor + (wGrime - 0.5) * 0.4 * ${wear.toFixed(2)} - wBare * 0.2 + cCut * 0.45 + (wNoise(vRest * 46.0) - 0.5) * 0.015 + (wNoise(vRest * 380.0) - 0.5) * 0.06 * hFade(380.0), 0.08, 1.0); // the sheen varies at the scale of a millimetre: broader than that it shows as blotches in a mirror finish`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          totalEmissiveRadiance = mix(totalEmissiveRadiance, uToEmissive * ${mat.emissiveIntensity.toFixed(2)}, swK);
          // lights breathe: a soft pulse travels out from the core along every lit line
          totalEmissiveRadiance *= ${mat.userData.glow ? '0.7 + 0.55 * pow(0.5 + 0.5 * sin(swS * 2.4 - uTime * 2.6), 3.0)' : '1.0'};
          totalEmissiveRadiance += mix(uGlowA, uGlowB, swK) * gridGlow * (1.1 + 0.9 * pow(0.5 + 0.5 * sin(swS * 2.4 - uTime * 2.6), 3.0));
          totalEmissiveRadiance += uSwEdge * exp(-abs(swS - uSweep) * 22.0) * uSwOn * 1.8;`,
        );
    };
  }

  line(id = this.current) {
    return this.lines.find((l) => l.id === id);
  }

  set(id, instant = false) {
    const line = this.line(id);
    if (!line || id === this.current) return false;
    this.finish(); // land any sweep still running
    this.current = id;
    for (const [role, mat] of Object.entries(this.mats)) {
      const c = line.roles[role];
      if (!c) continue;
      const to = mat.userData.to;
      if (mat.userData.glow) to.uToEmissive.value.set(c);
      else to.uToColor.value.set(c);
    }
    this.shared.uSwEdge.value.set(line.roles.glow);
    this.t = 0;
    if (instant) this.finish();
    return true;
  }

  finish() {
    for (const mat of Object.values(this.mats)) {
      mat.color.copy(mat.userData.to.uToColor.value);
      mat.emissive.copy(mat.userData.to.uToEmissive.value);
    }
    this.t = 1;
    this.spread = 0;
    this.shared.uSweep.value = -99;
    this.shared.uSwOn.value = 0;
  }

  update(dt, origin) {
    if (origin) this.shared.uSwOrigin.value.copy(origin);
    this.shared.uTime.value += dt;
    if (this.t >= 1) return;
    this.t = Math.min(1, this.t + dt / SWEEP_TIME);
    this.spread = this.t;
    this.shared.uSweep.value = START + (REACH - START) * this.t; // steady pace, so it never rushes
    this.shared.uSwOn.value = 1;
    if (this.t >= 1) this.finish();
  }
}
