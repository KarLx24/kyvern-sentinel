import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { STATES } from '../src/sentinel/config.js';

const manifest = JSON.parse(readFileSync(new URL('../sounds/manifest.json', import.meta.url)));
const file = (name) => new URL(`../sounds/${name}.mp3`, import.meta.url);

test('every sound in the manifest has its file, and the set stays small for the web', () => {
  let bytes = 0;
  for (const name of Object.keys(manifest)) {
    assert.ok(existsSync(file(name)), `${name}.mp3 exists`);
    bytes += statSync(file(name)).size;
  }
  assert.ok(bytes < 1.5e6, `sounds are ${Math.round(bytes / 1024)} KB`);
});

test('every state has its own sound, and loops name a stretch inside their file', () => {
  for (const id of Object.keys(STATES)) assert.ok(manifest[`state_${id.replace(/[^a-z]/gi, '').toLowerCase()}`], `state_${id}`);
  for (const [name, m] of Object.entries(manifest)) if (m.loop) assert.ok(m.loop[0] > 0 && m.loop[1] < m.seconds, `${name} loop is inside the file`);
});
