import { clickTimes, compare } from "./model.mjs";

const byId = (id) => document.getElementById(id);
const ms = (n) => n.toFixed(2) + " ms";
const at = (percent) => `style="left:${percent}%"`;

export function nearestOnset(x, centers) {
  return centers.reduce((closest, center, i) =>
    Math.abs(x - center) < Math.abs(x - centers[closest]) ? i : closest, 0);
}

function direction(error) {
  if (Math.abs(error) < 0.005) return "Within 0.01 ms";
  return ms(Math.abs(error)) + (error < 0 ? " early" : " late");
}

export function renderPlot(prefix, predicted, observed, radius) {
  const times = clickTimes(prefix);
  const fourth = times.at(-1);
  const extent = fourth + Math.max(0.35 * fourth, 225,
    (predicted ?? 0) + (radius ?? 0) + 30, (observed ?? 0) + 30);
  const position = (time) => 100 * time / extent;
  let plot = times.map((time, i) => `
    <button class="dec-onset" data-beat="${i}" ${at(position(time))}
      aria-label="Play click ${i + 1} at ${ms(time)}" title="${ms(time)} from the start">
      <span>${i + 1}</span>
      <svg viewBox="0 0 36 96" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true">
        <path d="M2 46v4m5-11v18m5-32v46m6-65v84m6-63v42m5-30v18m5-11v4"/>
      </svg>
    </button>`).join("");
  if (predicted === null) {
    plot += `<span class="dec-unknown" ${at(position((extent + fourth) / 2))}>?</span>`;
  } else {
    if (radius !== null) {
      const left = position(fourth + Math.max(0, predicted - radius));
      const right = position(fourth + predicted + radius);
      plot += `<span class="dec-band" style="left:${left}%; width:${right - left}%"></span>`;
    }
    plot += `<span class="dec-mark dec-predicted" data-beat="4" ${at(position(fourth + predicted))}></span>`;
    if (observed !== null) {
      plot += `<span class="dec-mark dec-observed" data-beat="5" ${at(position(fourth + observed))}></span>`;
    }
  }
  byId("plot").innerHTML = plot;
  byId("gaps").innerHTML = prefix.map((gap, i) =>
    `<li><span>${i + 1} → ${i + 2}</span> <strong>${gap.toFixed(1)} ms</strong></li>`).join("");
  return extent;
}

export function renderVerdict(prediction, observed, tap, radius, trained) {
  const revealed = observed !== null;
  const tapped = tap === null ? "" :
    `<p class="dec-you">Your tap · ${ms(tap)}${revealed ? " · " + direction(tap - observed) : ""}</p>`;
  let html;
  if (prediction === null) {
    html = `<p class="dec-prompt">When will click 5 land?</p>
      <p>${trained ? "The neural net gets only the first three gaps." : "The baseline repeats gap 3. Open results to try the neural net."} The last click stays hidden until you reveal it.</p>`;
  } else {
    const score = compare(prediction, observed, radius);
    const headline = revealed ? direction(score.error) : ms(prediction);
    const band = radius === null ? "No calibration for this estimate." :
      `${revealed ? (score.inside ? "Inside" : "Outside") + " the " : ""}reference band · ${score.low.toFixed(2)} to ${ms(score.high)}.
      The margin uses the 90th percentile of past errors on other whales. It is not a guarantee.`;
    html = `<p class="dec-headline">${headline}</p>
      <dl>
        <div><dt class="dec-net-key">Predicted</dt><dd>${ms(prediction)}</dd></div>
        <div><dt class="dec-real-key">Observed</dt><dd>${revealed ? ms(observed) : "Hidden"}</dd></div>
      </dl>
      <p class="dec-uncertainty">${band}</p>`;
  }
  byId("verdict").innerHTML = html + tapped;
  byId("advance").querySelector("span").textContent = revealed ? "Next coda" :
    prediction === null ? "Predict click 5" : "Reveal actual click";
  byId("audition").hidden = prediction === null;
  byId("hear-actual").hidden = !revealed;
}

export function describeRun(run, example) {
  const { data, radius } = run;
  const source = data ? "Local results · " + (data.device ?? "MLP") : "Archive · SPEC-005";
  byId("timing-source").textContent = "Whale " + example.whale_id;
  byId("run-source").textContent = source + " · " + example.coda_id;
  byId("method").textContent = data ? "Neural net" : "Repeat gap 3";
  const pointer = data ? "examples/" + run.examples.indexOf(example) :
    "spec-005-extraction.json#/timings/" + example.index;
  byId("click-track").dataset.source = pointer;
  byId("gaps").title = pointer + (data ? "/prefix_ms" : "/icis_s × 1000");
  byId("verdict").dataset.source = pointer;
  const notes = byId("provenance");
  notes.replaceChildren();
  function note(text) {
    const p = document.createElement("p");
    p.textContent = text;
    notes.append(p);
  }
  note("We already know each coda has five clicks. The question is how long after click four the last one occurs. Spacing shows elapsed time. Mark height and click sound are design choices. These are timing measurements, not recordings.");
  if (data) {
    note(`The multilayer perceptron (MLP) runs here using exported weights. It was trained on ${data.splits.train.whale_ids.length} whales and tested on ${data.whales} different whales. Only the first three gaps enter the network. The error is the predicted gap minus the measured gap.`);
    if (radius !== null) {
      note(`The shaded band uses ±${ms(radius)}, the 90th percentile of absolute error on ${data.calibration.n} separate calibration codas from ${data.splits.calibration.whale_ids.length} other whales. It describes those errors. It is not a probability for this click.`);
    }
    note(`Local file · ${data.device ?? "device unspecified"} · ${pointer} · model/layers · calibration/abs_error_p90_ms. File contents stay in this browser session.`);
  } else {
    note(`Recorded intervals come from ${pointer}/icis_s, converted from seconds to milliseconds. This baseline repeats the last visible gap. Choose a local results file for trained predictions and calibration.`);
  }
  note("Tap timing is approximate. Device and audio delays can affect your score. Slow playback scales your tap back to the original time.");
}
