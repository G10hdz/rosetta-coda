import { archiveRun, clickTimes, fromResults } from "./decoder/model.mjs";
import { Player } from "./decoder/audio.mjs";
import { describeRun, nearestOnset, renderPlot, renderVerdict } from "./decoder/view.mjs";

const get = (id) => document.getElementById(id);
const player = new Player();
const status = (text) => { get("play-status").textContent = text; };
const noAudio = () => {
  get("sound-error").textContent = "Sound is unavailable. Follow the timing marks or reveal the prediction.";
  get("sound-error").hidden = false;
};
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const filter = get("whale-filter");
const picker = get("coda-picker");
const speed = get("speed");
const tapPad = get("tap-fifth");
const custom = get("tap-own");
const playLabel = get("listen").querySelector("span");
const head = get("playhead");
const hint = "Press play, then tap when you expect click 5.";
let run, choices, current, extent;
let prediction = null;
let observed = null;
let tap = null;
let active = null;
let taps = [];
let loadId = 0;

function clearPlayback() {
  player.stop();
  active = null;
  playLabel.textContent = "Play first 4";
  tapPad.classList.remove("is-ready");
  head.hidden = true;
  get("plot").querySelector(".is-playing")?.classList.remove("is-playing");
}

function show() {
  describeRun(run, current);
  extent = renderPlot(current.prefix_ms, prediction, observed, run.radius);
  renderVerdict(prediction, observed, tap, run.radius, Boolean(run.data));
}

function choose(index) {
  clearPlayback();
  const i = (index + choices.length) % choices.length;
  picker.selectedIndex = i;
  current = choices[i];
  prediction = observed = tap = null;
  get("position").textContent = (i + 1) + " / " + choices.length;
  for (const name of ["prev-coda", "next-coda", "largest-miss"]) get(name).disabled = choices.length === 1;
  status(hint);
  show();
}

function selectWhale() {
  choices = run.examples.filter((e) => !filter.value || e.whale_id === filter.value);
  picker.replaceChildren(...choices.map((e) => new Option(e.coda_id.split(":")[1], e.coda_id)));
  choose(0);
}

function install(next, cv = null) {
  run = next;
  resetOwn();
  const whales = [...new Set(run.examples.map((e) => e.whale_id))].sort();
  filter.replaceChildren(new Option("All", ""), ...whales.map((id) => new Option(id, id)));
  selectWhale();
  get("loading-run").hidden = true;
  get("session").hidden = false;
  get("file-error").hidden = true;
  const root = get("acoustic-results");
  if (window.renderAcousticResults) window.renderAcousticResults(root, run.data, cv);
  else root.textContent = "Evaluation panel unavailable.";
}

function advance() {
  clearPlayback();
  if (observed !== null) return choose(picker.selectedIndex + 1);
  if (prediction === null) prediction = run.predict(current.prefix_ms);
  else observed = current.actual_ms;
  show();
  status(observed === null ? "The prediction is ready. The measured ending is still hidden." :
    "Listen to the two endings at ¼× speed to hear small differences.");
}

function play(kind) {
  clearPlayback();
  get("sound-error").hidden = true;
  active = kind;
  const prefixOnly = kind === "prefix";
  const times = clickTimes(current.prefix_ms, prefixOnly ? null : kind === "observed" ? observed : prediction);
  const marks = [...get("plot").querySelectorAll("[data-beat]")];
  const fourth = times[3];
  let previous = -1;
  playLabel.textContent = "Stop";
  status(prefixOnly ? "Listen for four clicks, then tap the fifth." :
    (kind === "observed" ? "Playing the measured timing." : "Playing the predicted timing."));
  player.play(times, Number(speed.value), {
    unavailable: noAudio,
    wait: prefixOnly ? 1800 : 0,
    draw(elapsed) {
      const beat = times.findLastIndex((time) => elapsed >= time);
      if (beat !== previous) {
        for (const mark of marks) mark.classList.remove("is-playing");
        marks[beat === 4 && kind === "observed" ? 5 : beat]?.classList.add("is-playing");
        previous = beat;
        if (prefixOnly && elapsed >= fourth) tapPad.classList.add("is-ready");
      }
      head.hidden = reduceMotion.matches || elapsed < 0 || elapsed > extent;
      if (!head.hidden) head.style.left = (100 * elapsed / extent) + "%";
    },
    finish() {
      clearPlayback();
      status(prefixOnly ? "Play again to try a tap, or predict the fifth click." : "Playback finished.");
    },
  });
}

function tapFifth(time) {
  if (!run) return;
  if (active !== "prefix") return play("prefix");
  const elapsed = player.elapsed(time);
  const gap = elapsed === null ? -1 : elapsed - clickTimes(current.prefix_ms)[3];
  if (gap <= 0) {
    status("Too soon. Wait for click 4, then tap.");
    return;
  }
  clearPlayback();
  tap = gap;
  prediction = run.predict(current.prefix_ms);
  player.play([0], 1, { unavailable: noAudio });
  show();
  status("Tap captured at the original speed. Audio and touch delays can affect your timing.");
}

function resetOwn() {
  taps = [];
  custom.textContent = "Tap 1 of 4";
  get("own-result").textContent = "";
}

function ownTap(time) {
  clearPlayback();
  status(hint);
  if (taps.length && time - taps.at(-1) > 2000) resetOwn();
  if (taps.length && time - taps.at(-1) < 40) return;
  const message = get("own-result");
  taps.push(time);
  const gaps = taps.slice(1).map((t, i) => t - taps[i]);
  message.textContent = gaps.length ? "Your gaps · " + gaps.map(Math.round).join(" / ") + " ms" : "Keep tapping.";
  if (taps.length < 4) {
    player.play([0], 1, { unavailable: noAudio });
    custom.textContent = `Tap ${taps.length + 1} of 4`;
    return;
  }
  taps = [];
  custom.textContent = "Tap again";
  try {
    const last = run.predict(gaps);
    message.textContent += ` · ${run.data ? "Neural net" : "Baseline"} adds click 5 after ${last.toFixed(2)} ms.`;
    player.play([0, last], 1, { unavailable: noAudio });
  } catch {
    message.textContent += ". Try a shorter rhythm within the playback range.";
  }
}

function onTap(button, handler) {
  button.addEventListener("pointerdown", (event) => {
    if (event.isPrimary && event.button === 0) handler(event.timeStamp);
  });
  button.addEventListener("keydown", (event) => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    if (!event.repeat) handler(event.timeStamp);
  });
  button.addEventListener("click", (event) => {
    if (event.detail === 0) handler(event.timeStamp);
  });
}

onTap(tapPad, tapFifth);
onTap(custom, ownTap);
document.addEventListener("keydown", (event) => {
  if (!run || event.code !== "Space" || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.target !== document.body && !(active === "prefix" && event.target === get("listen"))) return;
  event.preventDefault();
  if (!event.repeat) tapFifth(event.timeStamp);
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    clearPlayback();
    resetOwn();
    status(hint);
  }
});
get("reset-own").onclick = () => { clearPlayback(); resetOwn(); };
get("own-rhythm").ontoggle = () => {
  if (!get("own-rhythm").open) { clearPlayback(); resetOwn(); }
};
filter.onchange = selectWhale;
picker.onchange = () => choose(picker.selectedIndex);
get("prev-coda").onclick = () => choose(picker.selectedIndex - 1);
get("next-coda").onclick = () => choose(picker.selectedIndex + 1);
get("largest-miss").onclick = () => {
  const error = (e) => Math.abs((e.predicted_ms ?? e.prefix_ms[2]) - e.actual_ms);
  const worst = choices.reduce((a, b) => error(b) > error(a) ? b : a);
  choose(choices.indexOf(worst));
  prediction = run.predict(current.prefix_ms);
  advance();
};
get("advance").onclick = advance;
get("listen").onclick = () => {
  if (active === null) play("prefix");
  else { clearPlayback(); status(hint); }
};
speed.onchange = () => { clearPlayback(); status(hint); };
get("hear-estimate").onclick = () => play("predicted");
get("hear-actual").onclick = () => play("observed");
get("plot").onclick = (event) => {
  let button = event.target.closest("button");
  if (!button) return;
  // Touch targets can overlap because the time axis is to scale. Keep keyboard focus literal.
  if (event.detail > 0) {
    const marks = [...get("plot").querySelectorAll("button")];
    const centers = marks.map((mark) => {
      const rect = mark.getBoundingClientRect();
      return rect.left + rect.width / 2;
    });
    button = marks[nearestOnset(event.clientX, centers)];
    button.focus({ preventScroll: true });
  }
  clearPlayback();
  const index = Number(button.dataset.beat);
  button.classList.add("is-playing");
  status(`Click ${index + 1} · ${clickTimes(current.prefix_ms)[index].toFixed(2)} ms from the start.`);
  player.play([0], 1, { unavailable: noAudio, finish: clearPlayback });
};

function loadError(message) {
  get("loading-run").hidden = true;
  get("file-error").hidden = false;
  get("file-error").textContent = message + (run ? " The previous selection is unchanged." : " Open a local results file to continue.");
}

get("results-file").onchange = async (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  const order = ++loadId;
  try {
    if (file.size > 4 * 1024 * 1024) throw new Error("Choose a JSON file under 4 MiB.");
    const data = JSON.parse(await file.text());
    if (order === loadId) install(fromResults(data));
  } catch (error) {
    if (order === loadId) loadError(error instanceof SyntaxError ? "Invalid JSON." : error.message);
  }
};

async function boot() {
  const order = ++loadId;
  const embedded = get("decoder-data");
  try {
    if (embedded) {
      const { results, crossValidation } = JSON.parse(embedded.textContent);
      install(fromResults(results), crossValidation);
    } else {
      const response = await fetch("/artifacts/release/spec-005-extraction.json");
      if (!response.ok) throw new Error();
      const source = await response.json();
      if (order === loadId) install(archiveRun(source));
    }
  } catch {
    if (order === loadId) loadError(embedded ? "The embedded results failed validation." : "Archive timings are unavailable.");
  }
}
boot();
