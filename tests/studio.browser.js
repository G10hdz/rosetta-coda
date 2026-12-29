// Run on the built studio in a browser with Web Audio at desktop and phone widths.
(async () => {
  const find = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const check = (ok, why) => { if (!ok) throw new Error(why); };
  const recordings = JSON.parse(find("#codas").textContent);
  const prototype = AudioBufferSourceNode.prototype;
  const original = prototype.start;
  const starts = [];
  const firstMode = document.body.dataset.mode;
  const firstCoda = all(".string").indexOf(find('.string[aria-pressed="true"]'));
  const firstReference = all(".imprint").indexOf(find(".imprint.reference"));
  const firstHash = location.hash;
  const pin = find("#pin");
  const slow = find("#slow");
  const firstSpeed = slow.getAttribute("aria-pressed");
  const stop = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  const mode = name => find('button[data-mode="' + name + '"]').click();
  const shortcut = n => document.dispatchEvent(new KeyboardEvent("keydown", { key: String(n) }));
  let pulses = 0;
  try {
    prototype.start = function (time) {
      starts.push(time);
      return original.call(this, time);
    };
    for (const speed of [1, .25]) {
      if ((slow.getAttribute("aria-pressed") === "true") !== (speed === .25)) slow.click();
      for (const name of ["marea", "tinta", "cuerdas"]) {
        mode(name);
        check(document.documentElement.scrollWidth <= innerWidth, name + " horizontal overflow");
        const keys = all("article:not([hidden]) :is(.string, .imprint, #portraitPlay)");
        for (const key of keys) {
          const rect = key.getBoundingClientRect();
          check(rect.width >= 44 && rect.height >= 44, name + " touch size");
        }
        for (const [i, record] of recordings.entries()) {
          starts.length = 0;
          if (name === "marea") shortcut(i + 1);
          else keys[i].click();
          for (let j = 0; j < 80 && !starts.length; j++) {
            await new Promise(resolve => setTimeout(resolve, 10));
          }
          check(starts.length === 3, name + " missing clicks");
          for (const [k, time] of starts.entries()) {
            const offset = (time - starts[0]) * speed * 1000;
            check(Math.abs(offset - record.ms[k]) < .001, record.id + " changed timing");
          }
          pulses += starts.length;
          check(find("#record").textContent.includes(record.id), name + " wrong source");
          stop();
          check(find("#listen span").textContent === "Escuchar", name + " still playing");
        }
      }
    }
    find("#about").click();
    shortcut(2);
    check(find(".sample").children.length === 3, "Missing comparison");
    find('[data-choose="tinta"]').click();
    check(document.body.dataset.mode === "tinta", "Preview did not switch");
    check(all(".imprint")[6].getAttribute("aria-pressed") === "true", "Selection lost in dialog");
    check(slow.getAttribute("aria-pressed") === "true", "Speed lost in dialog");
    if (pin.getAttribute("aria-pressed") === "true") pin.click();
    pin.click();
    find(".imprint").click();
    check(find("#difference").textContent.includes("Coda 1 frente a la 7"), "Reference was lost");
    if (innerWidth >= 1024 && innerHeight >= 720 && innerWidth / innerHeight <= 16 / 9) {
      check(find(".paths").getBoundingClientRect().bottom <= innerHeight, "Fifth-click link clipped");
    }
    for (let j = 0; j < 150 && find("#listen span").textContent !== "Escuchar"; j++) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    check(find("#listen span").textContent === "Escuchar", "Playback stalled while pinned");
    pin.click();
    mode("marea");
    const sea = find("#sea").getBoundingClientRect();
    const intro = find(".portrait .prose").getBoundingClientRect();
    if (innerWidth <= 800) check(sea.bottom < intro.top + 35, "Waves obscure the mobile story");
    const track = find("#soundtrack");
    const quiet = () => track.paused && !find('.ambience [aria-pressed="true"]');
    check(quiet(), "An optional sound started on its own");
    find("#music").click();
    find("#surf").click();
    for (let i = 0; i < 100 && track.currentTime === 0; i++) {
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    check(track.currentTime > 0 && all('.ambience [aria-pressed="true"]').length === 2,
      "Both backgrounds should play on request");
    find("#listen").click();
    check(quiet() && find("#music").disabled && find("#surf").disabled, "Music over clicks");
    stop();
    check(quiet() && !find("#music").disabled, "Music resumed automatically");
    find("#surf").click();
    check(find("#muteReading").offsetHeight >= 44, "Missing stop control in the story");
    find("#muteReading").click();
    check(quiet() && document.activeElement === find("#bitacora"), "Cannot silence while reading");
    find("#fieldSources").click();
    check(find("#source").open, "Cannot reach sources from the story");
    find("#source").close();
    return { pulses, width: innerWidth };
  } finally {
    find("dialog[open]")?.close();
    if (pin.getAttribute("aria-pressed") === "true") pin.click();
    if (firstReference >= 0) {
      shortcut(firstReference + 1);
      pin.click();
    }
    mode(firstMode);
    history.replaceState(null, "", location.pathname + location.search + firstHash);
    if (slow.getAttribute("aria-pressed") !== firstSpeed) slow.click();
    shortcut(firstCoda + 1);
    stop();
    prototype.start = original;
  }
})()
