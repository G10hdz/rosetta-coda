// Two bands of filtered noise with independent, slowly changing envelopes.
// This is a listening backdrop, never a sample from the field.
function shore(context) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(2, Math.round(rate * 23), rate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let low = 0, mid = 0, dc = 0;
    for (let i = 0; i < data.length; i++) {
      const noise = Math.random() * 2 - 1;
      const angle = 2 * Math.PI * i / data.length;
      const swell = 0.5 + 0.32 * Math.sin(angle * 3 + 0.13 * channel) + 0.18 * Math.sin(angle * 5);
      low += (noise - low) * 0.034;
      mid += (noise - mid) * (0.1 + swell * 0.08);
      dc += (low - dc) * 0.006;
      const edge = Math.min(1, i / 500, (data.length - i) / 500);
      data[i] = edge * ((low - dc) * (0.18 + swell * 0.32) + (mid - low) * 0.12 * swell ** 2);
    }
  }
  return buffer;
}

export function makeAmbience(music, surf, track, tell) {
  let context, buffer, water;
  let musicTurn = 0, seaTurn = 0;
  const active = button => button.getAttribute("aria-pressed") === "true";
  const set = (button, value) => button.setAttribute("aria-pressed", value);
  function report() {
    const layers = [];
    if (active(music)) layers.push("Música · Luz de fondo");
    if (active(surf)) layers.push("Mar sintético");
    tell(layers.length ? layers.join(" + ") + ". Al escuchar clics se apaga el fondo." : "");
  }
  function stopMusic() {
    musicTurn++;
    set(music, false);
    track.pause();
  }
  function stopSurf() {
    seaTurn++;
    if (water) {
      const { source, gain } = water;
      const now = context.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, 0.003);
      source.stop(now + 0.022);
      water = null;
    }
    set(surf, false);
  }
  track.onplay = () => { if (!active(music)) track.pause(); };
  track.onpause = () => {
    if (track.paused && active(music)) {
      stopMusic();
      report();
    }
  };
  track.onended = () => { if (active(music)) { stopMusic(); report(); } };
  music.onclick = async () => {
    if (active(music)) {
      stopMusic();
      report();
      return;
    }
    const turn = ++musicTurn;
    set(music, true);
    try {
      track.volume = 0.28;
      await track.play();
      if (turn === musicTurn) report();
    } catch {
      if (turn !== musicTurn) return;
      stopMusic();
      tell("No se pudo reproducir la música. Puedes volver a intentarlo.");
    }
  };
  surf.onclick = async () => {
    if (active(surf)) {
      stopSurf();
      report();
      return;
    }
    const turn = ++seaTurn;
    set(surf, true);
    try {
      context ??= new AudioContext();
      if (context.state !== "running") await context.resume();
      if (turn !== seaTurn) return;
      if (context.state !== "running") throw new Error("Audio suspended");
      buffer ??= shore(context);
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      source.loop = true;
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(0.48, context.currentTime, 0.22);
      source.connect(gain).connect(context.destination);
      source.onended = () => { source.disconnect(); gain.disconnect(); };
      source.start();
      water = { source, gain };
      report();
    } catch {
      if (turn !== seaTurn) return;
      stopSurf();
      tell("No se pudo reproducir el mar. Puedes volver a intentarlo.");
    }
  };
  return () => {
    if (active(music) || active(surf)) {
      stopMusic();
      stopSurf();
      report();
    }
  };
}
