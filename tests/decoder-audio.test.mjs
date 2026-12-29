import assert from "node:assert/strict";
import { test } from "node:test";
import { makePulse, Player } from "../demo/decoder/audio.mjs";

test("the click is a short, finite pulse with headroom and a quiet tail", () => {
  for (const rate of [44100, 48000, 96000]) {
    const samples = makePulse(rate);
    assert.equal(samples.length, Math.ceil(rate * 0.024));
    assert.equal(samples[0], 0);
    assert.ok(Math.abs(samples.at(-1)) < 0.001);
    const peak = Math.max(...samples.map(Math.abs));
    assert.ok(peak > 0.2 && peak < 0.5);
  }
});

test("audio scheduling, speed compensation, cancellation and silent fallback", async (t) => {
  const scheduled = [];
  const cancelled = [];
  let frame;
  class FakeContext {
    currentTime = 10;
    sampleRate = 48000;
    state = "running";
    createBuffer() { return { copyToChannel() {} }; }
    createBufferSource() {
      return {
        connect() {}, disconnect() {},
        start(time) { scheduled.push(time); },
        stop() { cancelled.push(this); },
      };
    }
    getOutputTimestamp() { return { contextTime: 10, performanceTime: 1000 }; }
  }
  globalThis.AudioContext = FakeContext;
  globalThis.requestAnimationFrame = (fn) => { frame = fn; };
  globalThis.cancelAnimationFrame = () => { frame = null; };
  t.after(() => {
    delete globalThis.AudioContext;
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });

  const player = new Player();
  await player.play([0, 100, 350, 500, 700], 0.5);
  assert.deepEqual(scheduled.map((s) => Math.round(1000 * (s - scheduled[0]))), [0, 200, 700, 1000, 1400]);
  assert.ok(Math.abs(player.elapsed(2235) - 600) < 0.001);
  const stale = frame;
  let finished = false;
  await player.play([0], 1, { finish: () => { finished = true; } });
  assert.equal(cancelled.length, 5);
  stale(5000);
  assert.equal(finished, false);
  frame(1500);
  assert.equal(finished, true);
  assert.equal(player.elapsed(1500), null);

  let resume;
  globalThis.AudioContext = class extends FakeContext {
    state = "suspended";
    resume() { return new Promise((resolve) => { resume = resolve; }); }
  };
  const waiting = new Player();
  const pending = waiting.play([0, 100], 1);
  waiting.stop();
  resume();
  await pending;
  assert.equal(scheduled.length, 6);
  assert.equal(frame, null);

  delete globalThis.AudioContext;
  let warning = false;
  let drawn = false;
  const silent = new Player();
  await silent.play([0, 100], 1, {
    draw: () => { drawn = true; },
    unavailable: () => { warning = true; },
  });
  frame(performance.now() + 500);
  assert.ok(warning && drawn);
});
