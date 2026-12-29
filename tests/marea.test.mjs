import assert from "node:assert/strict";
import { test } from "node:test";
import { makeAmbience } from "../marea/ambience.mjs";
import { swell, wake } from "../marea/sea.mjs";

test("the surface varies in depth and a click sends a finite wave outwards", () => {
  assert.notEqual(swell(0, 4, 3), swell(0, 8, 3));
  assert.notEqual(swell(0, 4, 3), swell(0, 4, 5));
  assert.equal(wake(0, -0.01), 0);
  assert.equal(wake(0, 0), 1);
  assert.equal(wake(2.1, 0), 0);
  assert.ok(wake(2.1, 0.5) > 0.5);
  assert.equal(wake(0, 0.5), 0);
  assert.equal(wake(8.4, 2), 0);
});

function buttons() {
  const toggle = () => ({
    on: false,
    setAttribute(key, value) { assert.equal(key, "aria-pressed"); this.on = value; },
    getAttribute() { return String(this.on); }
  });
  const music = toggle(), surf = toggle();
  const track = {
    paused:true,
    play() { this.paused = false; return Promise.resolve(); },
    pause() { this.paused = true; }
  };
  const notes = [];
  const silence = makeAmbience(music, surf, track, text => notes.push(text));
  return { music, surf, track, notes, silence };
}

test("silence cancels both pending starts, including a delayed audio resume", async t => {
  const resume = Promise.withResolvers();
  let buffers = 0;
  globalThis.AudioContext = class {
    state = "suspended";
    async resume() { await resume.promise; this.state = "running"; }
    createBuffer() { buffers++; }
  };
  t.after(() => { delete globalThis.AudioContext; });
  const { music, surf, track, notes, silence } = buttons();
  assert.equal(track.paused, true);
  assert.deepEqual(notes, []);
  const waiting = [music.onclick(), surf.onclick()];
  assert.ok(music.on && surf.on);
  silence();
  resume.resolve();
  await Promise.all(waiting);
  assert.deepEqual(notes, [""]);
  assert.ok(track.paused && !music.on && !surf.on);
  assert.equal(buffers, 0);
});

test("unavailable backgrounds report failure and let a new user gesture retry", async () => {
  const { music, surf, track, notes } = buttons();
  const play = track.play;
  track.play = () => Promise.reject(new Error("Cannot start"));
  await music.onclick();
  assert.equal(music.on, false);
  assert.match(notes.at(-1), /No se pudo reproducir la música/);
  await surf.onclick();
  assert.equal(surf.on, false);
  assert.match(notes.at(-1), /No se pudo reproducir el mar/);
  track.play = play;
  await music.onclick();
  assert.equal(music.on, true);
  track.onended();
  assert.equal(music.on, false);
  assert.equal(notes.at(-1), "");
});

test("a media key cannot restart the music over the clicks", async () => {
  const { music, track, notes, silence } = buttons();
  await music.onclick();
  track.pause();
  track.onpause();
  assert.equal(music.on, false);
  assert.equal(notes.at(-1), "");
  await music.onclick();
  silence();
  await track.play();
  track.onplay();
  assert.equal(track.paused, true);
  assert.equal(music.on, false);
  await music.onclick();
  track.onpause(); // A queued event from the previous pause.
  assert.equal(music.on, true);
});
