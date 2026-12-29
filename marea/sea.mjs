// World units are illustrative. Only the launch time of each ripple comes from the coda.
export function swell(x, z, t) {
  return 0.62 * Math.sin(0.69 * x + 0.64 * z - 0.67 * t)
    + 0.35 * Math.sin(1.07 * x - 0.39 * z - 0.8 * t + 1.1)
    + 0.16 * Math.sin(1.51 * x + 1.24 * z + 1.03 * t)
    + 0.07 * Math.sin(2.85 * x - 1.14 * z - 1.34 * t);
}

export function wake(distance, age) {
  if (age < 0 || age >= 2) return 0;
  const phase = (distance - 4.2 * age) * 4.6;
  if (Math.abs(phase) > 3) return 0;
  return (1 - age / 2) ** 2 * Math.cos(phase * 1.8) * Math.exp(-phase * phase);
}

// Project a height field onto the camera plane. Paint the strips from far to
// near, filling below each crest so it occludes the ridges behind it.
function drawSea(ctx, w, h, t, pulses, origin, pan) {
  const focus = h * 1.08;
  const horizon = h * 0.13;
  const eye = 3.65;
  const rows = w < 650 ? 62 : 92;
  const steps = Math.min(300, Math.ceil(w / 5));
  const camera = 0.33 * pan;
  const light = ctx.createLinearGradient(0, 0, 0, h);
  light.addColorStop(0, "#12526a");
  light.addColorStop(0.58, "#0b4259");
  light.addColorStop(1, "#032439");
  const ink = ctx.createLinearGradient(0, 0, w, 0);
  ink.addColorStop(0, "#3596af");
  ink.addColorStop(0.4, "#5ac5c1");
  ink.addColorStop(0.66, "#a4f1dd");
  ink.addColorStop(1, "#309aae");
  ctx.clearRect(0, 0, w, h);
  ctx.lineJoin = "round";
  // Suspended specks, fixed in world space. Their parallax changes with depth.
  for (let i = 1; i <= 110; i++) {
    const z = 4 + i % 17;
    const x = (0.5 + 0.5 * Math.sin(913.4 * i)) * w - (camera * focus / z);
    const y = ((i * 79.2 - 14 * t / z) % h + h) % h;
    ctx.fillStyle = i % 5 ? "#a3dcd7" : "#ffd5a1";
    ctx.globalAlpha = 0.32 + 0.2 * Math.sin(0.8 * t + i);
    const size = Math.min(1.8, 10 / z);
    ctx.fillRect(x, y, size, size);
  }
  const highlights = [];
  for (let j = 0; j <= rows; j++) {
    const depth = j / rows;
    const z = 3.1 + 14.6 * (1 - depth) ** 1.65;
    const scale = focus / z;
    ctx.beginPath();
    highlights.length = 0;
    for (let i = 0; i <= steps; i++) {
      const sx = w * i / steps;
      const x = (sx - w * 0.5) / scale + camera;
      let wave = 0;
      if (pulses.length) {
        const distance = Math.sqrt((x - origin) ** 2 + (z - 5.6) ** 2);
        for (const start of pulses) wave += wake(distance, t - start);
      }
      const y = swell(x, z, t) + 0.48 * wave;
      const sy = horizon + (eye - y) * scale;
      ctx.lineTo(i === 0 ? -2 : i === steps ? w + 2 : sx, sy);
      if (wave > 0.08 || (y > 0.57 && (j * 13 + i * 17) % 23 === 0)) {
        highlights.push(sx, sy, wave);
      }
    }
    ctx.fillStyle = light;
    ctx.globalAlpha = Math.min(1, depth * 10);
    ctx.lineTo(w + 2, h + 3);
    ctx.lineTo(-2, h + 3);
    ctx.fill();
    ctx.lineWidth = (j % 5 ? 0.57 : 0.98) * (0.55 + depth);
    ctx.strokeStyle = ink;
    ctx.globalAlpha = Math.min(0.88, 1.05 * depth);
    ctx.stroke();
    for (let k = 0; k < highlights.length; k += 3) {
      const crest = highlights[k + 2];
      ctx.globalAlpha = Math.min(1, 0.55 + crest);
      ctx.fillStyle = crest > 0.08 ? "#ffda95" : "#c6ffe9";
      ctx.fillRect(highlights[k], highlights[k + 1], 1.3 + 4 * crest, 1 + 1.5 * crest);
    }
  }
  ctx.globalAlpha = 1;
}

export function makeSea(canvas, button, portrait, reducedMotion) {
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    button.hidden = true;
    return { pulse() {}, clear() {} };
  }
  let w = 0, h = 0, origin = 0;
  let time = 0, previous = null, frame = 0, pan = 0, goal = 0;
  let paused = reducedMotion.matches, visible = false;
  const pulses = [];
  const paint = () => drawSea(ctx, w, h, time, pulses, origin, pan);
  function animate(now) {
    const delta = previous === null ? 0 : now - previous;
    if (previous === null || delta >= (pulses.length ? 0 : 31)) {
      time += Math.min(0.1, delta / 1000);
      previous = now;
      while (pulses.length && time - pulses[0] >= 2) pulses.shift();
      pan += (goal - pan) * 0.09;
      paint();
    }
    frame = requestAnimationFrame(animate);
  }
  function update() {
    cancelAnimationFrame(frame);
    previous = null;
    if (!paused && visible && !document.hidden && !document.querySelector("dialog[open]")) {
      frame = requestAnimationFrame(animate);
    } else {
      pulses.length = 0;
    }
    button.querySelector("use").setAttribute("href", paused ? "#play" : "#pause");
    button.querySelector("span").textContent = paused ? "Animar olas" : "Pausar olas";
  }
  function resize() {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const ratio = Math.min(devicePixelRatio, 2, 2600 / box.width);
    w = box.width;
    h = box.height;
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const img = portrait.querySelector("img").getBoundingClientRect();
    const head = img.left + img.width * 0.5 - 0.38 * Math.min(img.width, 1.5 * img.height);
    origin = (head - box.left - 0.5 * w) * 5.6 / (1.08 * h);
    paint();
  }
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  }).observe(canvas);
  portrait.addEventListener("pointermove", event => {
    if (event.pointerType !== "mouse" || paused) return;
    const box = portrait.getBoundingClientRect();
    goal = 2 * (event.clientX - box.left) / box.width - 1;
  });
  portrait.addEventListener("pointerleave", () => { goal = 0; });
  button.onclick = () => { paused = !paused; update(); };
  reducedMotion.addEventListener("change", () => { paused = reducedMotion.matches; update(); });
  document.addEventListener("visibilitychange", update);
  for (const panel of document.querySelectorAll("dialog")) {
    new MutationObserver(update).observe(panel, { attributes:true, attributeFilter:["open"] });
  }
  update();
  return {
    pulse(ageMs) {
      if (paused || !visible) return;
      // The idle surface skips frames. Account for the time since the last paint.
      const now = document.timeline.currentTime;
      const delta = now === null || previous === null ? 0 : Math.max(0, now - previous);
      pulses.push(time + (Math.min(delta, 100) - ageMs) / 1000);
    },
    clear() { pulses.length = 0; }
  };
}
