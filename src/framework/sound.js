// Sound: a small Web Audio player for one-shot effects and continuous loops. It knows nothing
// about the robot. Browsers only allow sound after the visitor has clicked, tapped or pressed a
// key, so nothing is created or downloaded until then; a muted visitor downloads nothing at all.
//
//   const sound = new Sound({ base: './sounds/', manifest: './sounds/manifest.json' });
//   sound.play('lock', { gain: 0.6, rate: 1.1 });   // fire once
//   sound.loop('jet_loop', 0.4, 1.2);               // call every frame: volume and pitch to ease toward
//   sound.setMuted(true);                           // remembered for the next visit
//
// `offline: seconds` plays into a recording instead of the speakers (used to make clips with
// sound): call tick(dt) as the page steps, then render() for a WAV file.

const KEY = 'sentinel.sound';

export class Sound {
  constructor({ base = './sounds/', manifest, offline = 0, enabled = true, volume = 0.9 } = {}) {
    this.base = base;
    this.manifestUrl = manifest || `${base}manifest.json`;
    this.offline = offline;
    this.enabled = enabled && !!(window.AudioContext || window.webkitAudioContext || offline);
    this.volume = volume;
    this.buffers = new Map();
    this.loops = new Map(); // name -> { src, gain, level }
    this.meta = {};
    this.clock = 0; // offline time
    this.ctx = null;
    this.loaded = false;
    this.onchange = null; // called when muted changes
    let saved = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {}
    this.muted = saved === 'off';
    this.ready = new Promise((ok) => (this.resolveReady = ok));
    if (!this.enabled) return;
    if (offline) this.unlock();
    else {
      // the first click, tap or key press is what lets the browser play sound
      const first = () => {
        if (!this.muted) this.unlock();
      };
      for (const ev of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(ev, first, { capture: true, passive: true });
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) this.ctx.suspend();
        else if (!this.muted) this.ctx.resume();
      });
    }
  }

  get now() {
    return this.offline ? this.clock : this.ctx.currentTime;
  }

  // true once sound can actually be heard
  get live() {
    return !!this.ctx && this.loaded && !this.muted;
  }

  unlock() {
    if (!this.enabled) return this.ready;
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume();
      return this.ready;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    this.ctx = this.offline ? new OfflineAudioContext(2, Math.ceil(this.offline * 44100), 44100) : new Ctx({ latencyHint: 'interactive' });
    // everything goes through one volume and a limiter, so stacked effects never clip
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    const limit = this.ctx.createDynamicsCompressor();
    limit.threshold.value = -9;
    limit.knee.value = 6;
    limit.ratio.value = 8;
    limit.attack.value = 0.003;
    limit.release.value = 0.18;
    this.master.connect(limit).connect(this.ctx.destination);
    this.load();
    return this.ready;
  }

  async load() {
    try {
      this.meta = await (await fetch(this.manifestUrl)).json();
      await Promise.all(
        Object.keys(this.meta).map(async (name) => {
          const data = await (await fetch(`${this.base}${name}.mp3`)).arrayBuffer();
          // the callback form, because older Safari has no promise form
          const buf = await new Promise((ok, no) => this.ctx.decodeAudioData(data, ok, no));
          this.buffers.set(name, buf);
        }),
      );
      this.loaded = true;
    } catch (err) {
      console.warn('Sounds did not load', err);
    }
    this.resolveReady(this.loaded);
  }

  // Fire a sound once. `delay` seconds from now; `jitter` varies the pitch a little each time.
  play(name, { gain = 1, rate = 1, delay = 0, jitter = 0 } = {}) {
    const buf = this.buffers.get(name);
    if (!buf || (this.muted && !this.offline)) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * jitter);
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(this.master);
    src.start(this.now + delay);
  }

  // Hold a loop at a volume and pitch. Call it every frame; it eases to the new values.
  loop(name, gain, rate = 1) {
    const buf = this.buffers.get(name);
    if (!buf) return;
    let l = this.loops.get(name);
    if (!l) {
      if (gain < 0.002) return;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const range = this.meta[name].loop;
      if (range) [src.loopStart, src.loopEnd] = range;
      const g = this.ctx.createGain();
      g.gain.value = 0;
      src.connect(g).connect(this.master);
      src.start(this.now, range ? range[0] : 0);
      this.loops.set(name, (l = { src, g }));
    }
    l.g.gain.setTargetAtTime(Math.max(0, gain), this.now, 0.09);
    l.src.playbackRate.setTargetAtTime(Math.max(0.25, rate), this.now, 0.12);
  }

  setMuted(muted) {
    this.muted = !!muted;
    try {
      localStorage.setItem(KEY, this.muted ? 'off' : 'on');
    } catch {}
    if (!this.muted) this.unlock();
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.now, 0.03);
    if (this.onchange) this.onchange(this.muted);
  }

  // ---- recording (offline only) ----
  tick(dt) {
    this.clock += dt;
  }

  // the whole recording as a base64 WAV file
  async render() {
    const buf = await this.ctx.startRendering();
    const n = buf.length;
    const out = new DataView(new ArrayBuffer(44 + n * 4));
    const text = (at, s) => [...s].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
    text(0, 'RIFF');
    out.setUint32(4, 36 + n * 4, true);
    text(8, 'WAVEfmt ');
    out.setUint32(16, 16, true);
    out.setUint16(20, 1, true);
    out.setUint16(22, 2, true);
    out.setUint32(24, buf.sampleRate, true);
    out.setUint32(28, buf.sampleRate * 4, true);
    out.setUint16(32, 4, true);
    out.setUint16(34, 16, true);
    text(36, 'data');
    out.setUint32(40, n * 4, true);
    const l = buf.getChannelData(0);
    const r = buf.getChannelData(1);
    for (let i = 0; i < n; i++) {
      out.setInt16(44 + i * 4, Math.max(-1, Math.min(1, l[i])) * 32767, true);
      out.setInt16(46 + i * 4, Math.max(-1, Math.min(1, r[i])) * 32767, true);
    }
    let bin = '';
    const bytes = new Uint8Array(out.buffer);
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
}
