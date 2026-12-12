// Tour: a guided run through a list of steps, one at a time. It plays on its own (each step holds
// for its `seconds`), and can be paused and stepped by hand, forwards or back.
// The hooks do the showing: { show(step, index, total, tour), end(), progress(k) }.
export class Tour {
  constructor(steps, hooks) {
    this.steps = steps;
    this.hooks = hooks;
    this.active = null; // the step being shown, or null when the tour is not running
    this.index = -1;
    this.playing = false; // false while paused: the step stays until next() or prev()
    this.t = 0;
  }

  get total() {
    return this.steps.length;
  }

  go(i) {
    if (!this.steps.length) return;
    this.index = Math.max(0, Math.min(this.steps.length - 1, i));
    this.active = this.steps[this.index];
    this.t = 0;
    this.hooks.show(this.active, this.index, this.steps.length, this);
  }

  // from the first step, playing on its own
  playAll() {
    this.playing = true;
    this.go(0);
  }

  // jump straight to one step and hold there
  play(id) {
    const i = this.steps.findIndex((s) => s.id === id);
    if (i < 0) return;
    this.playing = false;
    this.go(i);
  }

  next() {
    if (!this.active) return;
    if (this.index >= this.steps.length - 1) this.stop();
    else this.go(this.index + 1);
  }

  prev() {
    if (this.active && this.index > 0) this.go(this.index - 1);
  }

  // pause or carry on
  toggle() {
    if (!this.active) return;
    this.playing = !this.playing;
    this.hooks.show(this.active, this.index, this.steps.length, this);
  }

  stop() {
    if (!this.active) return;
    this.active = null;
    this.index = -1;
    this.playing = false;
    this.hooks.end();
    this.hooks.progress(0);
  }

  update(dt) {
    const step = this.active;
    if (!step) return;
    this.hooks.progress((this.index + (this.playing ? Math.min(1, this.t / step.seconds) : 1)) / this.steps.length);
    if (!this.playing) return;
    this.t += dt;
    if (this.t >= step.seconds) this.next();
  }
}
