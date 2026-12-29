export function makePulse(sampleRate) {
  const samples = new Float32Array(Math.ceil(sampleRate * 0.024));
  for (let i = 0; i < samples.length; i++) {
    const t = i / sampleRate;
    const envelope = (1 - Math.exp(-6000 * t)) * Math.exp(-290 * t);
    samples[i] = envelope * (0.42 * Math.sin(2 * Math.PI * 1450 * t) +
      0.19 * Math.sin(2 * Math.PI * 2850 * t));
  }
  return samples;
}

// Schedule all onsets on the audio clock. Animation frames only drive the display.
export class Player {
  #context;
  #buffer;
  #sources = [];
  #frame;
  #generation = 0;
  #clock;

  stop() {
    this.#generation++;
    cancelAnimationFrame(this.#frame);
    for (const source of this.#sources) {
      source.stop();
      source.disconnect();
    }
    this.#sources = [];
    this.#clock = null;
  }

  elapsed(time) {
    return this.#clock?.(time) ?? null;
  }

  async play(times, speed, { draw, finish, unavailable, wait = 0 } = {}) {
    this.stop();
    const generation = this.#generation;
    const lead = 0.035;
    try {
      const context = this.#context ??= new AudioContext({ latencyHint: "interactive" });
      if (context.state !== "running") await context.resume();
      if (generation !== this.#generation) return;
      if (context.state !== "running") throw new Error("Audio interrupted");
      if (!this.#buffer) {
        const samples = makePulse(context.sampleRate);
        this.#buffer = context.createBuffer(1, samples.length, context.sampleRate);
        this.#buffer.copyToChannel(samples, 0);
      }
      const start = context.currentTime + lead;
      for (const ms of times) {
        const source = context.createBufferSource();
        source.buffer = this.#buffer;
        source.connect(context.destination);
        source.start(start + ms / (1000 * speed));
        this.#sources.push(source);
      }
      const fallback = performance.now() + (lead + (context.outputLatency || 0)) * 1000;
      this.#clock = (time) => {
        const stamp = context.getOutputTimestamp?.();
        const origin = stamp?.performanceTime > 0 && stamp.contextTime > 0
          ? stamp.performanceTime + (start - stamp.contextTime) * 1000
          : fallback;
        return (time - origin) * speed;
      };
    } catch {
      if (generation !== this.#generation) return;
      unavailable?.();
      const start = performance.now() + lead * 1000;
      this.#clock = (time) => (time - start) * speed;
    }
    const tick = (time) => {
      if (generation !== this.#generation) return;
      const elapsed = this.elapsed(time);
      draw?.(elapsed);
      if (elapsed < times.at(-1) + Math.max(120, wait) * speed) {
        this.#frame = requestAnimationFrame(tick);
      } else {
        this.stop();
        finish?.();
      }
    };
    this.#frame = requestAnimationFrame(tick);
  }
}
