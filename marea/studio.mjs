import { Player } from "../demo/decoder/audio.mjs";
import { makeSea } from "./sea.mjs";
import { makeAmbience } from "./ambience.mjs";

const byId = id => document.getElementById(id);
const recordings = JSON.parse(byId("codas").textContent);
const player = new Player();
const modes = [...document.querySelectorAll(".modes button")];
const proofs = [...document.querySelectorAll("[data-choose]")];
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const note = byId("soundNote").textContent;
const playButton = byId("listen");
const endMs = 350;
const ocean = makeSea(byId("sea"), byId("motion"), byId("portraitPlay"), reduce);
const silence = makeAmbience(byId("music"), byId("surf"), byId("soundtrack"), message => {
  byId("soundNote").textContent = message || note;
});
let choice = 0;
let reference = null;
let playing = false;
let speed = 1;

function mark(parent, ms, label) {
  const point = document.createElement(label ? "div" : "i");
  point.style.setProperty("--t", (ms / endMs) * 100 + "%");
  if (label) {
    point.className = "tick";
    const caption = document.createElement("span");
    caption.textContent = label;
    point.append(caption);
  }
  parent.append(point);
}

function compareGaps() {
  const pin = byId("pin");
  pin.setAttribute("aria-pressed", reference !== null);
  pin.textContent = reference === null ? "Fijar coda " + (choice + 1) : "Soltar coda " + (reference + 1);
  [...byId("imprints").children].forEach((row, i) => row.classList.toggle("reference", i === reference));
  const difference = byId("difference");
  if (reference === null || choice === reference) {
    difference.textContent = reference === null ? "" : "Elige otra fila para ver cuánto cambia cada pausa.";
    return;
  }
  const selected = recordings[choice].ms;
  const base = recordings[reference].ms;
  const delta = i => (selected[i] - selected[i - 1]) - (base[i] - base[i - 1]);
  const unit = n => n.toLocaleString("es-MX", { signDisplay:"exceptZero", maximumFractionDigits:2 }) + " ms";
  difference.textContent = "Coda " + (choice + 1) + " frente a la " + (reference + 1) +
    ". Primera pausa " + unit(delta(1)) + ". Segunda pausa " + unit(delta(2)) + ".";
}
byId("pin").onclick = () => {
  reference = reference === null ? choice : null;
  compareGaps();
};

function makeKey(item, index, isPrint) {
  const button = document.createElement("button");
  button.className = isPrint ? "imprint" : "string";
  const number = document.createElement("span");
  number.textContent = index + 1;
  const axis = document.createElement("span");
  axis.className = isPrint ? "inkline" : "wire";
  button.append(number, axis);
  if (isPrint) {
    for (const ms of [100, 200, 300]) {
      const guide = document.createElement("span");
      guide.className = "division";
      guide.style.left = (ms / endMs) * 100 + "%";
      axis.append(guide);
    }
  }
  for (const ms of item.ms) mark(axis, ms);
  if (!isPrint) {
    const line = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    line.setAttribute("aria-hidden", "true");
    line.setAttribute("viewBox", "0 0 100 350");
    line.setAttribute("preserveAspectRatio", "none");
    line.setAttribute("hidden", "");
    const path = document.createElementNS(line.namespaceURI, "path");
    path.setAttribute("vector-effect", "non-scaling-stroke");
    line.append(path);
    axis.prepend(line);
  }
  if (isPrint) {
    const end = document.createElement("span");
    end.className = "end";
    end.textContent = Math.round(item.ms.at(-1)) + " ms";
    button.append(end);
  }
  button.setAttribute("aria-label", "Escuchar coda " + (index + 1) + ", clics en " +
    item.ms.map(Math.round).join(", ") + " milisegundos");
  button.onclick = () => select(index, true);
  byId(isPrint ? "imprints" : "strings").append(button);
}
recordings.forEach((item, index) => {
  makeKey(item, index, true);
  makeKey(item, index, false);
});

function stop(clearWake = true) {
  player.stop();
  playing = false;
  if (clearWake) ocean.clear();
  byId("surf").disabled = byId("music").disabled = false;
  document.querySelector(".wire svg:not([hidden])")?.setAttribute("hidden", "");
  byId("portraitPlay").setAttribute("aria-label", "Escuchar la coda de Lady Oracle");
  playButton.querySelector("use").setAttribute("href", "#play");
  playButton.querySelector("span").textContent = "Escuchar";
  document.querySelectorAll(".lit").forEach(node => node.classList.remove("lit"));
}

function play() {
  stop();
  silence();
  playing = true;
  byId("surf").disabled = byId("music").disabled = true;
  const {ms} = recordings[choice];
  const labels = [...byId("tape").children];
  const group = document.querySelector("article:not([hidden]) :is(.imprint,.string)[aria-pressed=true]");
  const points = group?.querySelectorAll("i");
  const wave = group?.querySelector(".wire svg");
  let next = 0;
  byId("portraitPlay").setAttribute("aria-label", "Detener la coda");
  playButton.querySelector("use").setAttribute("href", "#stop");
  playButton.querySelector("span").textContent = "Detener";
  byId("soundNote").textContent = note;
  player.play(ms, speed, {
    draw(time) {
      while (next < ms.length && time >= ms[next]) {
        if (document.body.dataset.mode === "marea") ocean.pulse((time - ms[next]) / speed);
        next++;
      }
      if (reduce.matches) return;
      if (wave && next) {
        const age = (time - ms[next - 1]) / speed;
        const pull = 17 * Math.sin(age * 0.054) * Math.exp(-age / 85);
        const peak = Math.max(12, ms[next - 1]);
        wave.removeAttribute("hidden");
        wave.firstChild.setAttribute("d", "M50 0 Q" + (50 + pull) + " " + peak + " 50 350");
      }
      ms.forEach((onset, i) => {
        const on = time >= onset && time < onset + 72;
        labels[i].classList.toggle("lit", on);
        points?.[i].classList.toggle("lit", on);
      });
    },
    unavailable() {
      byId("soundNote").textContent = "Audio no disponible. Los tiempos siguen visibles.";
    },
    finish: () => stop(false)
  });
}

function select(index, listen) {
  stop();
  choice = (index + recordings.length) % recordings.length;
  const item = recordings[choice];
  byId("number").textContent = "Coda " + (choice + 1) + " de " + recordings.length;
  byId("record").textContent = "Coda seleccionada. Fila " + item.row + " del archivo de Dominica, identificador " + item.id + ".";
  byId("intervals").textContent = "Del primer clic al segundo transcurrieron " + item.ms[1] +
    " ms. Del segundo al tercero, " + Number((item.ms[2] - item.ms[1]).toFixed(4)) + " ms.";
  byId("tape").replaceChildren();
  byId("tape").setAttribute("aria-label", "Clics en " + item.ms.map(Math.round).join(", ") + " milisegundos");
  for (const ms of item.ms) mark(byId("tape"), ms, Math.round(ms) + " ms");
  for (const name of ["imprints", "strings"]) {
    [...byId(name).children].forEach((button, i) => button.setAttribute("aria-pressed", i === choice));
  }
  compareGaps();
  if (listen) play();
}

function changeMode(name) {
  stop();
  silence();
  document.body.dataset.mode = name;
  byId("soundNote").textContent = note;
  for (const button of modes) {
    const active = button.dataset.mode === name;
    button.setAttribute("aria-pressed", active);
    byId(button.dataset.mode).hidden = !active;
  }
  if (location.hash !== "#" + name) history.replaceState(null, "", "#" + name);
}
function compare() {
  byId("compareNote").textContent = "Coda " + (choice + 1) + " de 7. Puedes cambiar de vista sin perder la selección ni la velocidad.";
  for (const button of proofs) {
    const name = button.dataset.choose;
    button.setAttribute("aria-pressed", document.body.dataset.mode === name);
    const box = button.querySelector(".mini");
    if (name === "marea") {
      const tape = document.createElement("span");
      tape.className = "sample";
      for (const ms of recordings[choice].ms) mark(tape, ms);
      box.replaceChildren(byId("portraitPlay").querySelector("img").cloneNode(), tape);
      continue;
    }
    const score = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    score.setAttribute("viewBox", "0 0 350 210");
    const vertical = name === "cuerdas";
    for (const [j, item] of recordings.entries()) {
      const x = 25 + 50 * j, y = 24 + 27 * j;
      const ink = vertical ? (j === choice ? "#ddfc77" : "#c1c6b2") : (j === choice ? "#9b2512" : "#132d54");
      const path = document.createElementNS(score.namespaceURI, "path");
      path.setAttribute("d", vertical ? "M" + x + " 22v166" : "M25 " + y + "h300");
      path.setAttribute("stroke", ink);
      path.setAttribute("opacity", vertical ? ".9" : ".3");
      score.append(path);
      for (const ms of item.ms) {
        const dot = document.createElementNS(score.namespaceURI, vertical ? "circle" : "rect");
        const at = ms / endMs;
        const shape = vertical ? {cx:x, cy:22 + 166 * at, r:5} : {x:21 + 300 * at, y:y - 9, width:8, height:18};
        for (const [attr, value] of Object.entries(shape)) dot.setAttribute(attr, value);
        dot.setAttribute("fill", ink);
        score.append(dot);
      }
    }
    box.replaceChildren(score);
  }
}
for (const button of proofs) {
  button.onclick = () => {
    byId("guide").close();
    changeMode(button.dataset.choose);
    modes.find(mode => mode.dataset.mode === button.dataset.choose).focus({preventScroll:true});
  };
}
for (const button of modes) button.onclick = () => changeMode(button.dataset.mode);
playButton.onclick = () => playing ? stop() : play();
byId("portraitPlay").onclick = playButton.onclick;
byId("earlier").onclick = () => select(choice - 1, true);
byId("later").onclick = () => select(choice + 1, true);
byId("slow").onclick = () => {
  const replay = playing;
  speed = speed === 1 ? 0.25 : 1;
  byId("slow").setAttribute("aria-pressed", speed !== 1);
  if (replay) play();
};
for (const [trigger, panel] of [["about","guide"], ["why","source"], ["fieldSources","source"]]) {
  byId(trigger).onclick = () => {
    stop();
    silence();
    if (panel === "guide") compare();
    byId(panel).showModal();
  };
}
const strings = byId("strings");
let contact;
strings.onpointerdown = event => {
  if (event.button !== 0 || !event.isPrimary) return;
  contact = { id:event.pointerId, x:event.clientX, y:event.clientY, dragging:false };
};
strings.onpointermove = event => {
  if (contact?.id !== event.pointerId || !(event.buttons & 1)) return;
  const dx = Math.abs(event.clientX - contact.x);
  if (!contact.dragging) {
    if (dx < 9 || dx <= Math.abs(event.clientY - contact.y)) return;
    contact.dragging = true;
    strings.setPointerCapture(event.pointerId);
  }
  const box = strings.getBoundingClientRect();
  const index = Math.floor((event.clientX - box.left) / box.width * recordings.length);
  if (index < 0 || index >= recordings.length || index === contact.last) return;
  contact.last = index;
  select(index, true);
};
strings.onpointercancel = () => { contact = null; };
strings.onpointerup = () => { contact = null; };
function quiet() { stop(); silence(); }
byId("muteReading").onclick = () => {
  silence();
  byId("bitacora").focus({ preventScroll:true });
};
document.addEventListener("keydown", event => {
  if (event.key === "Escape") quiet();
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
      document.querySelector("dialog[open]") || event.defaultPrevented) return;
  if (/^[1-7]$/.test(event.key)) select(Number(event.key) - 1, true);
});
document.addEventListener("visibilitychange", () => { if (document.hidden) quiet(); });
window.addEventListener("pagehide", quiet);
for (const link of document.querySelectorAll("a:not([href^='#'])")) link.addEventListener("click", quiet);
byId("back").onclick = event => {
  event.preventDefault();
  window.scrollTo(0, 0);
  playButton.focus({ preventScroll:true });
  history.replaceState(null, "", "#marea");
};
select(0, false);
const initialMode = location.hash.slice(1);
if (modes.some(button => button.dataset.mode === initialMode)) changeMode(initialMode);
