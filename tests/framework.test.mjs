import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Rig } from '../src/framework/rig.js';
import { Forms } from '../src/framework/forms.js';
import { Tour } from '../src/framework/tour.js';
import { buildSentinel, SECTIONS } from '../src/sentinel/model.js';
import { addDrake } from '../src/sentinel/drake.js';
import { compactRig } from '../src/framework/compact.js';
import { ROLES, LINES, FORMS, STATES, STATE_ALIAS, TOUR, ROUTES, KITS, formsForKit } from '../src/sentinel/config.js';

const mats = Object.fromEntries(Object.keys(ROLES).map((r) => [r, new THREE.MeshStandardMaterial()]));
const build = () => {
  const rig = new Rig();
  const model = buildSentinel(rig, mats);
  return { rig, model };
};
const DRAKE_PARTS = ['spine', 'neck1', 'neck2', 'drakehead', 'tail1', 'tail2', 'tail3'];
const buildWithDrake = () => {
  const made = build();
  made.drake = addDrake(made.rig, mats);
  return made;
};
const settle = (rig, forms) => {
  for (let i = 0; i < 900; i++) {
    forms?.update(1 / 60);
    rig.update(1 / 60);
  }
};

test('the Sentinel is split joint by joint, and every part has pieces', () => {
  const { rig } = build();
  assert.equal(rig.parts.size, 26);
  for (const p of rig.parts.values()) {
    assert.ok(p.subs.length >= 2, `${p.id} has pieces`);
    assert.ok(rig.sections.has(p.section), `${p.id} belongs to a section`);
    assert.ok(p.note, `${p.id} has a note`);
  }
  for (const s of SECTIONS) assert.ok(rig.sections.get(s.id).parts.length > 0, `${s.id} has parts`);
  for (const name of ['thigh', 'knee', 'shin', 'boot', 'shoulder', 'upperarm', 'forearm', 'hand', 'wingdrive', 'blades']) {
    assert.ok(rig.get(`${name}_l`) && rig.get(`${name}_r`), `${name} exists on both sides`);
  }
  assert.equal(rig.get('shin_l').parent, 'knee_l');
});

test('left and right mirror each other', () => {
  const { rig } = build();
  rig.root.updateMatrixWorld(true);
  const l = rig.get('boot_l').body.getWorldPosition(new THREE.Vector3());
  const r = rig.get('boot_r').body.getWorldPosition(new THREE.Vector3());
  assert.ok(l.x > 0.2);
  assert.ok(Math.abs(l.x + r.x) < 1e-6 && Math.abs(l.y - r.y) < 1e-6);
});

test('opening a part spreads only that part, and closing puts everything back', () => {
  const { rig } = build();
  rig.openPart('thigh_l');
  settle(rig);
  const thigh = rig.get('thigh_l');
  assert.ok(thigh.sub > 0.99);
  assert.ok(thigh.subs.some((s) => s.object.position.distanceTo(s.home) > 0.2));
  assert.ok(rig.get('helm').sub < 0.01 && rig.get('helm').sep < 0.01);
  rig.closeAll();
  settle(rig);
  for (const p of rig.parts.values()) {
    assert.ok(p.sep < 0.01 && p.sub < 0.01);
    for (const s of p.subs) assert.ok(s.object.position.distanceTo(s.home) < 0.01);
  }
  assert.ok(rig.lift < 0.01);
});

test('teardown lifts the robot so the legs never go through the floor', () => {
  const { rig } = build();
  rig.teardown(1);
  settle(rig);
  assert.ok(rig.isOpen());
  assert.ok(rig.lift > 0.9, `lift ${rig.lift}`);
  const chain = ['thigh_l', 'knee_l', 'shin_l', 'boot_l'].reduce((s, id) => s + rig.get(id).explode.y, 0);
  assert.ok(Math.abs(rig.lift + chain) < 0.02);
});

test('forms only name joints that exist, and a form change arrives', () => {
  const { rig } = buildWithDrake();
  for (const [id, f] of Object.entries(FORMS)) {
    // pauldrons are their own joint only on the Blender model; the coded fallback simply ignores them
    for (const joint of Object.keys(f.joints || {})) assert.ok(rig.parts.has(joint) || /^pauldron_/.test(joint), `${id}: ${joint}`);
    for (const key of Object.keys(FORMS.sentinel.params)) assert.equal(typeof f.params[key], 'number', `${id}.${key}`);
  }
  const forms = new Forms(rig, FORMS, 'sentinel');
  assert.equal(forms.set('vehicle'), true);
  assert.ok(forms.busy);
  settle(rig, forms);
  assert.ok(!forms.busy);
  assert.equal(forms.params.fanTop, FORMS.vehicle.params.fanTop);
  assert.ok(Math.abs(forms.height - FORMS.vehicle.height) < 1e-9);
  assert.equal(forms.set('vehicle'), false);
});

test('the Drake brings out his neck, head and tail, and folds them away again', () => {
  const { rig, drake } = buildWithDrake();
  assert.equal(rig.parts.size, 26 + DRAKE_PARTS.length);
  for (const id of DRAKE_PARTS) {
    const p = rig.get(id);
    assert.ok(p.stowed, `${id} is stowed`);
    assert.ok(p.subs.length >= 2, `${id} has pieces`);
    assert.ok(rig.sections.has(p.section), `${id} belongs to a section`);
    assert.ok(p.note, `${id} has a note`);
  }
  assert.ok(drake.jaw && drake.tails.length === 3);
  const forms = new Forms(rig, FORMS, 'sentinel');
  settle(rig, forms);
  for (const id of DRAKE_PARTS) assert.ok(!rig.get(id).pivot.visible, `${id} is hidden on the robot`);
  assert.ok(rig.get('helm').pivot.visible);
  assert.equal(forms.set('drake'), true);
  settle(rig, forms);
  assert.ok(!forms.busy);
  assert.equal(forms.params.beast, 1);
  for (const id of DRAKE_PARTS) assert.ok(rig.get(id).pivot.visible && rig.get(id).pivot.scale.x > 0.99, `${id} is out on the Drake`);
  assert.ok(!rig.get('helm').pivot.visible, 'the helm folds away');
  // the head ends up ahead of the hips and the tail tip behind them
  rig.root.updateMatrixWorld(true);
  const z = (id) => rig.get(id).pivot.getWorldPosition(new THREE.Vector3()).z;
  assert.ok(z('drakehead') > 0.8, 'head forward');
  assert.ok(z('tail3') < -0.8, 'tail back');
  forms.set('sentinel');
  settle(rig, forms);
  for (const id of DRAKE_PARTS) assert.ok(!rig.get(id).pivot.visible, `${id} folds away again`);
  assert.equal(forms.params.beast, 0);
});

test('closed parts are drawn as welded copies, and their real pieces come back when opened', () => {
  const { rig } = buildWithDrake();
  const count = () => {
    let n = 0;
    rig.root.traverseVisible((o) => o.isMesh && n++);
    return n;
  };
  rig.update(1 / 60);
  const before = count();
  const saved = compactRig(rig, { skip: /^(blades|core)(_|$)/ });
  rig.update(1 / 60);
  assert.ok(saved > 100, `welding saves draw calls (${saved})`);
  assert.equal(count(), before - saved);
  // opening a part's pieces shows the real pieces again, and only for that part
  const chest = rig.get('chest');
  assert.ok(chest.isClosed);
  rig.openPart('chest');
  settle(rig);
  assert.equal(chest.isClosed, false);
  assert.ok(chest.closedSources.every((o) => o.visible) && chest.closedMeshes.every((m) => !m.visible));
  assert.ok(rig.get('pelvis').isClosed);
  rig.closeAll();
  settle(rig);
  assert.ok(chest.isClosed && chest.closedSources.every((o) => !o.visible));
  assert.equal(count(), before - saved);
});

test('wings fold away and spread again', () => {
  const { rig, model } = build();
  const forms = new Forms(rig, FORMS, 'sentinel');
  const p = FORMS.sentinel.params;
  model.wings(0, p.fanTop, p.fanBottom, 0, forms);
  const folded = model.feathers[0].map((b) => [b.rotation.z, b.scale.x]);
  assert.ok(folded.every(([, s]) => s < 0.3), 'blades are drawn in');
  assert.ok(forms.add.get('wingdrive_l')[2] < -1.5, 'arm is swung down');
  forms.add.clear();
  model.wings(1, p.fanTop, p.fanBottom, 0, forms);
  const open = model.feathers[0];
  assert.ok(open.every((b) => Math.abs(b.scale.x - 1) < 1e-9));
  assert.ok(Math.abs(open[0].rotation.z - (p.fanTop * Math.PI) / 180) < 0.02);
  assert.ok(Math.abs(forms.add.get('wingdrive_l')[2]) < 1e-9);
  // half way: the top blade leads the bottom one
  model.wings(0.6, p.fanTop, p.fanBottom, 0, forms);
  assert.ok(open[0].scale.x > open[open.length - 1].scale.x);
});

test('every colour line paints every role, and chapters point at real things', () => {
  for (const l of LINES) for (const role of ['armor', 'armor2', 'frame', 'trim', 'glow', 'core', 'thrust', 'mark']) assert.match(l.roles[role], /^#[0-9a-f]{6}$/i, `${l.id}.${role}`);
  assert.equal(new Set(LINES.map((l) => l.id)).size, LINES.length);
  for (const t of TOUR) assert.ok(t.part && t.label && t.job.length > 20 && t.view.length === 2, t.part);
  assert.equal(new Set(TOUR.map((t) => t.part)).size, TOUR.length);
  assert.ok(STATES.guard && STATES.combat);
});

test('the tour takes one step at a time, can pause, step back, and hands back at the end', () => {
  const log = [];
  const steps = [{ id: 'a', seconds: 2 }, { id: 'b', seconds: 2 }, { id: 'c', seconds: 1 }];
  const tour = new Tour(steps, { show: (s, i, n) => log.push(`${s.id} ${i + 1}/${n}`), end: () => log.push('end'), progress: () => {} });
  tour.playAll();
  for (let i = 0; i < 400 && tour.active; i++) tour.update(1 / 60);
  assert.deepEqual(log, ['a 1/3', 'b 2/3', 'c 3/3', 'end']);
  assert.equal(tour.active, null);
  // by hand: paused, it stays on a step until told to move
  log.length = 0;
  tour.play('b');
  for (let i = 0; i < 400; i++) tour.update(1 / 60);
  assert.equal(tour.active.id, 'b');
  tour.prev();
  tour.prev(); // already at the first step
  tour.next();
  tour.next();
  tour.next(); // past the last step: the tour ends
  assert.deepEqual(log, ['b 2/3', 'a 1/3', 'b 2/3', 'c 3/3', 'end']);
  tour.stop();
  assert.equal(tour.active, null);
});

test('every part of the Sentinel has its step in the tour list', () => {
  const { rig } = build();
  const listed = new Set(TOUR.map((t) => t.part));
  for (const p of rig.parts.values()) assert.ok(listed.has(p.id.replace(/_[lr]$/, '')), `${p.id} has a tour entry`);
  // outside in: a part always leaves before the part it hangs from
  const at = (id) => TOUR.findIndex((t) => t.part === id.replace(/_[lr]$/, ''));
  for (const p of rig.parts.values()) if (p.parent) assert.ok(at(p.id) < at(p.parent), `${p.id} leaves before ${p.parent}`);
});

test('a form can put a part anywhere: its middle lands where the form says, mirrored on the right', () => {
  const { rig } = build();
  const forms = new Forms(rig, FORMS, 'sentinel');
  forms.set('vehicle');
  settle(rig, forms);
  rig.root.updateMatrixWorld(true);
  const tiltInv = rig.tilt.matrixWorld.clone().invert();
  const middle = (id) => {
    const box = new THREE.Box3();
    rig.get(id).body.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.computeBoundingBox();
      box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
    });
    return box.getCenter(new THREE.Vector3()).applyMatrix4(tiltInv);
  };
  const at = FORMS.vehicle.place.forearm.at;
  const l = middle('forearm_l');
  const r = middle('forearm_r');
  assert.ok(l.distanceTo(new THREE.Vector3(...at)) < 1e-3, `left forearm at ${l.toArray()}`);
  assert.ok(r.distanceTo(new THREE.Vector3(-at[0], at[1], at[2])) < 1e-3, `right forearm at ${r.toArray()}`);
  forms.set('sentinel');
  settle(rig, forms);
  assert.ok(rig.get('forearm_l').formOffset.length() < 1e-6);
});

test('every state flies a real route in jet form, and Onslaught exists', () => {
  assert.ok(STATES.fullthrottle && STATES.fullthrottle.fire === 1 && STATES.fullthrottle.jet.boost === 1);
  assert.equal(STATES.fullthrottle.label, 'Onslaught');
  assert.equal(STATE_ALIAS.onslaught, 'fullthrottle');
  assert.ok(STATES.overdrive.jet.burst, 'overdrive gets a speed boost on each leg');
  for (const [id, st] of Object.entries(STATES)) {
    const route = ROUTES[st.jet.route];
    assert.ok(route && route.length >= 4, `${id} has a route`);
    // a route is legs and turns, never one circle: its points must not all sit the same distance from the pad
    const xs = route.map((p) => p[0]);
    const zs = route.map((p) => p[1]);
    assert.ok(Math.max(...xs) - Math.min(...xs) > 20 && Math.max(...zs) - Math.min(...zs) > 20, `${id} covers ground`);
  }
});

test('kits decide where the feathered wings show', () => {
  assert.equal(KITS.default, 'boosters');
  assert.equal(formsForKit(FORMS, KITS.a).vehicle.scale.wingdrive, undefined);
  const jet = formsForKit(FORMS, KITS.b);
  assert.equal(jet.vehicle.scale.wingdrive, 0);
  assert.equal(jet.sentinel.scale?.wingdrive, undefined);
  const none = formsForKit(FORMS, KITS.c);
  for (const id of Object.keys(FORMS)) assert.equal(none[id].scale.wingdrive, 0);
  assert.ok(none.sentinel.scale.booster > 0 && none.vehicle.scale.booster > none.sentinel.scale.booster, 'boosters ride on his back and on the jet');
});
