import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { archiveRun, clickTimes, compare, fromResults, predictor } from "../demo/decoder/model.mjs";
import { nearestOnset } from "../demo/decoder/view.mjs";

const extraction = JSON.parse(readFileSync(
  new URL("../artifacts/release/spec-005-extraction.json", import.meta.url), "utf8",
));
const archive = archiveRun(extraction);

test("nearby marks on coda 785 remain separately tappable on small screens", () => {
  const row = archive.examples.find((e) => e.coda_id === "dominica:785");
  const times = clickTimes(row.prefix_ms);
  for (const width of [234, 304]) {
    const centers = times.map((t) => 43 + t * width / (times[3] * 1.35));
    assert.ok(centers[3] - centers[2] < 22);
    centers.forEach((x, i) => assert.equal(nearestOnset(Math.round(x), centers), i));
    assert.equal(nearestOnset(centers[2] + 5, centers), 2);
    assert.equal(nearestOnset(centers[3] - 5, centers), 3);
  }
});

test("replay uses resolved five-click metadata in ms, with no trained model implied", () => {
  assert.equal(archive.examples.length, 2168);
  assert.equal(archive.radius, null);
  assert.equal(archive.data, null);
  const timings = new Map(extraction.timings.map((row) => [row.coda_id, row]));
  for (const e of archive.examples) {
    const row = timings.get(e.coda_id);
    assert.equal(row.whale_id_raw, e.whale_id);
    assert.equal(row.identity_status, "resolved");
    assert.equal(row.click_count, 5);
    assert.ok(row.duration_consistent);
    assert.equal(archive.predict(e.prefix_ms), row.icis_s[2] * 1000);
    const times = clickTimes(e.prefix_ms, e.actual_ms);
    assert.equal(times.length, 5);
    times.forEach((ms, i) => assert.ok(Math.abs(ms - row.click_times_s[i] * 1000) < 0.001));
  }
  assert.throws(() => archiveRun({ timings: [] }));
});

test("timing and prediction only need three gaps, independent of the hidden target", () => {
  const { prefix_ms: prefix } = archive.examples[0];
  const [a, b, c] = prefix;
  assert.deepEqual(clickTimes(prefix), [0, a, a + b, a + b + c]);
  assert.equal(clickTimes(prefix, 0).at(-1), a + b + c);
  // Algebraic fixture: one active neuron and a negative output residual.
  const predict = predictor({
    input_center_ms: 250, scale_ms: 100,
    layers: [
      { weight: [[1, 0, 0], [0, 1, 0]], bias: [0, 0] },
      { weight: [[1, -1]], bias: [0] },
    ],
  });
  assert.equal(predict([200, 270, 150]), 130);
  assert.equal(predict([200, 550, 150]), 0);
  assert.throws(() => predict([a, b, c, 1]));
  assert.throws(() => predict([a, null, c]));
  assert.throws(() => predictor({ layers: [] }));
});

test("uncertainty reference is clipped at zero and distinct from observed error", () => {
  assert.deepEqual(compare(10, null, 20), { error: null, low: 0, high: 30, inside: null });
  assert.deepEqual(compare(10, 30, 20), { error: -20, low: 0, high: 30, inside: true });
  assert.deepEqual(compare(40, 19, 20), { error: 21, low: 20, high: 60, inside: false });
  assert.deepEqual(compare(30, 30, null), { error: 0, low: null, high: null, inside: null });
});

test("missing or inconsistent results are rejected before display", () => {
  for (const value of [null, [], {}, { examples: [] }, { n: 1, examples: [null] }]) {
    assert.throws(() => fromResults(value));
  }
});

if (process.env.CODA_RESULTS) {
  const data = JSON.parse(readFileSync(process.env.CODA_RESULTS, "utf8"));
  test("all local examples match the sealed timings, identities and network replay", () => {
    const run = fromResults(data);
    const rows = new Map(archive.examples.map((entry) => [entry.coda_id, entry]));
    assert.equal(run.examples.length, data.n);
    assert.equal(run.radius, data.calibration.abs_error_p90_ms);
    assert.equal(new Set(run.examples.map((e) => e.whale_id)).size, data.whales);
    for (const e of run.examples) {
      const source = rows.get(e.coda_id);
      assert.equal(source.whale_id, e.whale_id);
      assert.deepEqual(source.prefix_ms, e.prefix_ms);
      assert.equal(source.actual_ms, e.actual_ms);
      assert.ok(Math.abs(run.predict(e.prefix_ms) - e.predicted_ms) < 0.001);
    }
  });
  test("reject altered weights, wrong units, invalid groups and malformed inputs", () => {
    for (const alter of [
      (d) => { d.model.layers[0].bias.pop(); },
      (d) => { d.model.layers.at(-1).bias[0] += 0.1; },
      (d) => { d.splits.train.whale_ids.push(d.examples[0].whale_id); },
      (d) => { d.examples[0].prefix_ms = d.examples[0].prefix_ms.map((ms) => ms / 1000); },
      (d) => { d.examples[0].actual_ms = -1; },
      (d) => { d.examples[0].coda_id = d.examples[1].coda_id; },
      (d) => { d.examples[0].whale_id = "<b>test</b>"; },
      (d) => { d.calibration.abs_error_p90_ms = -1; },
    ]) {
      const copy = structuredClone(data);
      alter(copy);
      assert.throws(() => fromResults(copy));
    }
  });
}
