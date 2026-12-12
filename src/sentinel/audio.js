// The Sentinel's sound: which effect plays for which action. It only watches what the page
// already knows (form, state, speed, boosters, open parts) once a frame and plays the matching
// sound when something changes, so nothing else has to call it. The sound files in sounds/ were
// made with ElevenLabs sound effects and prepared by tools/build_sounds.py.
//
// Other code can fire a sound itself: sentinel.sound.play('rocket_volley', { gain: 0.8 }).
// A new state gets its own sound by adding sounds/state_<id>.mp3 (letters only, lower case).
import { Sound } from '../framework/sound.js';
import { FORMS, STATES } from './config.js';

const ICON_ON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.7 6a8.6 8.6 0 0 1 0 12"/></svg>';
const ICON_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5"/></svg>';
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const stateKey = (id) => String(id).replace(/[^a-z]/gi, '').toLowerCase();

export function buildAudio({ app, forms, walker, behaviour, paint, effects, hud, query, manual }) {
  const bare = query.get('hud') === '0';
  const asked = query.get('sound');
  // ?sound=0 turns it off; the bare robot (side screen, embeds) stays silent unless ?sound=1.
  // ?manual=1&sound=<seconds> records that many seconds instead of playing (for clips).
  const offline = manual && +asked > 1 ? +asked : 0;
  const sound = new Sound({ base: './sounds/', enabled: asked !== '0' && (!bare || asked === '1') && (!manual || offline > 0), offline });

  // ---- the sound switch in the top bar, and M on the keyboard ----
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sound';
  const paintBtn = () => {
    const on = sound.enabled && !sound.muted;
    btn.classList.toggle('on', on);
    btn.innerHTML = `${on ? ICON_ON : ICON_OFF}<span>Sound ${on ? 'on' : 'off'}</span>`;
    btn.setAttribute('aria-pressed', String(on));
    btn.title = on ? 'Mute (M)' : 'Turn the sound on (M)';
  };
  const toggle = () => sound.setMuted(!sound.muted);
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggle();
  });
  sound.onchange = paintBtn;
  paintBtn();
  if (sound.enabled && hud && hud.root) {
    (hud.root.querySelector('.top') || hud.root).append(btn);
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyM' && !e.metaKey && !e.ctrlKey && !e.altKey && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) toggle();
    });
    // every button and menu entry clicks; the dock buttons that open a menu get a softer chirp
    hud.root.addEventListener(
      'click',
      (e) => {
        const b = e.target.closest && e.target.closest('button, a');
        if (!b || b === btn || b.closest('.pad')) return;
        sound.play(b.classList.contains('dbtn') && !b.classList.contains('solo') ? 'ui_open' : 'ui_click', { gain: 0.5 });
      },
      true,
    );
  }

  // each part that locks home during a transformation clanks (the page already flashes it)
  if (effects && typeof effects.lock === 'function') {
    const lock = effects.lock;
    let last = -1;
    effects.lock = function (...args) {
      if (sound.ctx && sound.now - last > 0.05) {
        last = sound.now;
        sound.play('lock', { gain: 0.6, jitter: 0.2 });
      }
      return lock.apply(this, args);
    };
  }

  const isBig = () => forms.busy && ((FORMS[forms.current] && FORMS[forms.current].burst != null) || (FORMS[forms.from] && FORMS[forms.from].burst != null));
  const wingGoal = () => (forms.current === 'vehicle' || (app.wings && (STATES[app.state] || {}).wings !== false) ? 1 : 0);
  const p = { first: true }; // what things were last frame
  let clock = 0;
  let nextRepeat = Infinity;
  let igniteAt = -9;
  let boomAt = -9;

  function update(real) {
    if (!sound.enabled) return;
    if (sound.offline) sound.tick(real);
    clock += real;
    const busy = forms.busy;
    const big = isBig();
    const flying = forms.height > 0.5;
    const fly = clamp(forms.params.fly || 0);
    const boost = walker.boost || 0;
    const st = STATES[app.state] || {};
    const key = stateKey(app.state);
    const full = key === 'fullthrottle';
    const wg = 'wings' in app ? wingGoal() : null;
    const step = Math.floor((walker.phase - Math.PI / 2) / Math.PI);

    if (!p.first && sound.loaded) {
      // ---- transformation: clamps let go, machinery runs, parts lock, the last one slams home ----
      if (busy && (!p.busy || forms.current !== p.form)) {
        if (big) sound.play('transform_start', { gain: 0.9 });
        else sound.play('servo', { gain: 0.6, rate: 0.8 });
      }
      if (!busy && p.busy) {
        if (p.big) sound.play('transform_end', { gain: 1 });
        else sound.play('lock', { gain: 0.7, rate: 0.8 });
      }
      // the engines spool up as the last parts of a flying form lock in
      if (busy && fly > 0.5 && FORMS[forms.current] && FORMS[forms.current].params && FORMS[forms.current].params.fly && p.t < 0.78 && forms.t >= 0.78) sound.play('takeoff', { gain: 0.7 });

      // ---- states: each has its own cue; scan keeps pinging, full throttle keeps firing ----
      if (app.state !== p.state) {
        sound.play(`state_${key}`, { gain: 0.85 });
        nextRepeat = key === 'scan' ? clock + 4.5 : full ? clock + 0.9 : Infinity;
      }
      if (clock >= nextRepeat) {
        if (key === 'scan') sound.play('state_scan', { gain: 0.3 });
        else if (full) sound.play('rocket_volley', { gain: 0.75, jitter: 0.08 });
        nextRepeat = clock + (key === 'scan' ? 4.5 : 2.8);
      }

      // ---- boosters: ignition as they light, a sonic boom as he hits top speed in the air ----
      if (boost > 0.2 && p.boost <= 0.2 && clock - igniteAt > 0.8) {
        igniteAt = clock;
        sound.play('turbo_ignite', { gain: 0.9 });
      }
      if (flying && boost > 0.85 && p.boost <= 0.85 && clock - boomAt > 5) {
        boomAt = clock;
        sound.play('sonic_boom', { gain: 0.9 });
      }

      // ---- wings ----
      if (wg !== null && wg !== p.wg && !big) {
        sound.play('servo', { gain: 0.45, rate: wg ? 0.85 : 0.75 });
        sound.play(wg ? 'wings_open' : 'wings_fold', { gain: 0.8, delay: wg ? 0.35 : 0.5 });
      }

      // ---- parts: teardown, one part or section opening, everything closing again ----
      if (app.teardownLevel !== p.tl) {
        if (app.teardownLevel > p.tl) sound.play('teardown', { gain: 0.8, rate: app.teardownLevel > 1 ? 1.12 : 1 });
        else sound.play('assemble', { gain: 0.8 });
      } else if (app.openPart !== p.part) {
        if (app.openPart) sound.play('panel_open', { gain: 0.7, jitter: 0.06 });
        else sound.play('servo', { gain: 0.5, rate: 1.15 });
      } else if (app.section !== p.sec) {
        if (app.section === 'overview') sound.play('assemble', { gain: 0.6 });
        else sound.play('panel_open', { gain: 0.7, rate: 0.85 });
      }

      // ---- footsteps, on the beat of the walk ----
      if (!flying && walker.gait > 0.15 && step !== p.step) sound.play('footstep', { gain: 0.3 + 0.45 * walker.gait, jitter: 0.07 });

      // ---- colour line ----
      if (paint.current !== p.line) sound.play('paint', { gain: 0.6 });
    }

    // ---- the continuous layers: reactor hum, machinery, turbines, wind, afterburner ----
    if (sound.loaded) {
      const core = clamp(Math.min(2.4, behaviour.core || 0) / 2.4);
      const pace = clamp((app.speed || 1) * 0.2 + 0.8, 0.8, 1.3);
      const speed = clamp(Math.abs(walker.speed || 0) / 8);
      const thrust = st.jet && st.jet.thrust != null ? st.jet.thrust : 1;
      sound.loop('reactor_loop', 0.04 + 0.2 * core, 0.8 + 0.5 * core);
      sound.loop('transform_bed', busy ? (big ? 0.5 : 0.25) * Math.sqrt(Math.sin(Math.PI * clamp(forms.t))) : 0, pace);
      sound.loop('jet_loop', fly * (0.16 + 0.22 * speed) * (0.45 + 0.55 * thrust), 0.8 + 0.35 * speed + 0.2 * boost - (1 - thrust) * 0.15);
      sound.loop('wind_loop', flying ? fly * (0.03 + 0.3 * speed * speed) : 0, 0.85 + 0.4 * speed);
      sound.loop('afterburner_loop', clamp(boost * (flying ? 0.6 : 0.4) + (full ? 0.35 : 0)), 0.9 + 0.2 * boost);
    }

    Object.assign(p, { first: false, busy, big, form: forms.current, t: forms.t, state: app.state, boost, wg, tl: app.teardownLevel, part: app.openPart, sec: app.section, step, line: paint.current });
  }

  return {
    sound,
    update,
    toggle,
    play: (name, opts) => sound.play(name, opts),
    setMuted: (m) => sound.setMuted(m),
    get muted() {
      return sound.muted;
    },
  };
}
