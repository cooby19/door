// Keeps the frame rate up by changing the drawing resolution. It goes by how long the GPU works on a frame, because the
// frame rate alone cannot tell: with vsync a frame that is 1 ms too slow and one that is 15 ms too slow both show 30 fps.
export class AutoScale {
  constructor(renderer, min) {
    this.queue = renderer?.backend.device?.queue || null; this.min = min; this.scale = 1; this.fps = 60; this.gpu = 0;
    this.cost = []; this.time = this.count = this.skip = this.calm = 0;
    this.cap = 1; this.capLeft = 0; this.hold = 8; this.sinceRaise = 1e3; // a resolution that was too much lately, and for how long to avoid it
    this.from = null; this.limit = 60; this.limitLeft = 0; this.wait = 30; // where the current descent began; a frame rate imposed from outside
  }
  // around the drawing of a frame
  begin() { this.t0 = performance.now(); }
  end() { if (!this.queue || this.busy) return; const t = this.t0; this.busy = true; this.queue.onSubmittedWorkDone().then(() => { this.busy = false; if (!this.skip) this.cost.push(performance.now() - t); }); }
  // ms since the last frame; returns a new scale when it is time to change, otherwise 0
  frame(ms) {
    if (ms > 250) { this.time = this.count = 0; this.cost.length = 0; return 0; } // hidden or stalled
    if (this.skip) { this.skip--; return 0; }
    this.time += ms; this.count++; if (this.time < 500) return 0;
    const sec = this.time / 1000, c = this.cost.sort((a, b) => a - b), g = this.gpu = c.length ? c[c.length >> 1] : 0, fps = this.fps = this.count / sec, now = this.scale;
    this.time = this.count = 0; this.cost = []; this.sinceRaise += sec; if ((this.capLeft -= sec) <= 0) this.cap = 1;
    if (fps > this.limit * 1.1) { this.limit = 60; this.wait = 30; } else if ((this.limitLeft -= sec) <= 0) this.limit = 60;
    const hz = this.limit, room = 1000 / hz, over = fps < hz * 0.93; let to = now;
    if (over && (!g || g > room * 0.8)) {
      this.from ||= { scale: now, fps, g }; const f = this.from, done = now <= this.min + 0.01;
      // By now it should have helped, but nothing moved: something else holds the frame rate (power saving, a slow screen).
      if (now < f.scale - 0.01 && fps < f.fps * 1.05 && (f.g ? f.g * (now / f.scale) ** 2 < room * 0.75 : done)) { this.limit = fps * 1.02; this.limitLeft = this.wait; this.wait = Math.min(600, this.wait * 2); to = f.scale; this.from = null; }
      else if (!done) {
        this.hold = this.sinceRaise < 3 ? Math.min(60, this.hold * 2) : 8; this.cap = now - 0.04; this.capLeft = this.hold; this.calm = 0;
        to = Math.max(this.min, now * (g ? Math.min(0.95, Math.max(0.8, Math.sqrt((room * 0.85) / g))) : 0.9));
      }
    } else {
      this.from = null;
      if (over || g > room * 0.9) this.calm = 0;
      else if ((this.calm += sec) > 1.5 && now < this.cap - 0.01) { to = Math.min(this.cap, now + (g && g < room * 0.6 ? 0.1 : 0.05)); this.calm = 0; this.sinceRaise = 0; } // steady: try a little more
    }
    if (Math.abs(to - now) < 0.01) return 0;
    this.scale = to; this.skip = 6; return to; // let frames of the old size drain first
  }
}
