const check = (condition, message) => {
  if (!condition) throw new Error(message);
};
const gap = (n) => Number.isFinite(n) && n > 0 && n <= 2000;
const validPrefix = (values) => Array.isArray(values) && values.length === 3 && values.every(gap);
const validWhale = (id) => typeof id === "string" && /^[1-9]\d{0,11}$/.test(id) && id !== "9999";

export function clickTimes(prefix, last = null) {
  const times = [0];
  for (const ms of prefix) times.push(times.at(-1) + ms);
  if (last !== null) times.push(times.at(-1) + last);
  return times;
}

export function compare(prediction, observed, radius) {
  const error = observed === null ? null : prediction - observed;
  if (radius === null) return { error, low: null, high: null, inside: null };
  const low = Math.max(0, prediction - radius);
  const high = prediction + radius;
  return { error, low, high, inside: observed === null ? null : observed >= low && observed <= high };
}

// Only a prefix crosses this boundary. The target and full-coda features never enter the net.
export function predictor(model) {
  const { input_center_ms: center, scale_ms: scale, layers } = model ?? {};
  check(Number.isFinite(center) && scale > 0 && Number.isFinite(scale) &&
    Array.isArray(layers) && layers.length > 0 && layers.length <= 8, "Invalid model settings.");
  let width = 3;
  let maxWidth = width;
  for (const layer of layers) {
    const { weight, bias } = layer ?? {};
    check(Array.isArray(bias) && bias.length > 0 && bias.length <= 128 && bias.every(Number.isFinite) &&
      Array.isArray(weight) && weight.length === bias.length && weight.every((row) =>
        Array.isArray(row) && row.length === width && row.every(Number.isFinite)), "Invalid model layer.");
    width = bias.length;
    maxWidth = Math.max(maxWidth, width);
  }
  check(width === 1, "Expected a single output gap.");
  const first = new Float64Array(maxWidth);
  const second = new Float64Array(maxWidth);
  const lastLayer = layers.at(-1);
  return (prefix) => {
    check(validPrefix(prefix), "Expected three positive gaps in milliseconds.");
    let input = first;
    let output = second;
    for (let i = 0; i < 3; i++) input[i] = (prefix[i] - center) / scale;
    for (const layer of layers) {
      for (let j = 0; j < layer.weight.length; j++) {
        const row = layer.weight[j];
        let sum = layer.bias[j];
        for (let k = 0; k < row.length; k++) sum += row[k] * input[k];
        output[j] = layer === lastLayer ? sum : Math.max(0, sum);
      }
      const swap = input;
      input = output;
      output = swap;
    }
    const ms = Math.max(0, prefix[2] + scale * input[0]);
    check(Number.isFinite(ms) && ms <= 2000, "Prediction outside the playback range.");
    return ms;
  };
}

function checkSplits(data, whales) {
  const { train, calibration, test } = data.splits ?? {};
  const all = new Set();
  for (const group of [train, calibration, test]) {
    check(Array.isArray(group?.whale_ids) && group.whale_ids.length > 0 &&
      Number.isSafeInteger(group.n) && group.n >= group.whale_ids.length, "Missing whale split.");
    for (const id of group.whale_ids) {
      check(validWhale(id) && !all.has(id), "Invalid or overlapping whale splits.");
      all.add(id);
    }
  }
  check(test.n === data.n && test.whale_ids.length === whales.size &&
    test.whale_ids.every((id) => whales.has(id)), "Test whales do not match the examples.");
  if (data.calibration) {
    check(data.calibration.n === calibration.n, "Calibration size does not match the split.");
  }
}

export function fromResults(data) {
  const examples = data?.examples;
  check(Array.isArray(examples) && examples.length > 0 && examples.length <= 10000 &&
    examples.length === data.n, "Expected a complete set of test examples.");
  const predict = predictor(data.model);
  const whales = new Set();
  const ids = new Set();
  for (const e of examples) {
    check(typeof e?.coda_id === "string" && /^dominica:\d{1,12}$/.test(e.coda_id) &&
      !ids.has(e.coda_id) && validWhale(e.whale_id), "Invalid or duplicate example ID.");
    ids.add(e.coda_id);
    whales.add(e.whale_id);
    check(gap(e.actual_ms) && Number.isFinite(e.predicted_ms) && e.predicted_ms >= 0 &&
      Math.abs(predict(e.prefix_ms) - e.predicted_ms) <= 0.001,
    "The timing or exported prediction does not match this model.");
  }
  check(whales.size === data.whales, "Unexpected whale count.");
  checkSplits(data, whales);
  const radius = data.calibration?.abs_error_p90_ms ?? null;
  check(radius === null || (Number.isFinite(radius) && radius >= 0 && radius <= 2000),
    "Invalid calibration error.");
  return { examples, predict, radius, data };
}

export function archiveRun(archive) {
  const examples = [];
  for (const [index, row] of archive.timings.entries()) {
    if (row.click_count !== 5 || row.identity_status !== "resolved" || !row.duration_consistent) continue;
    const intervals = row.icis_s.map((n) => n * 1000);
    check(intervals.length === 4 && intervals.every(gap), "Invalid archived timing.");
    examples.push({
      whale_id: row.whale_id_raw, coda_id: row.coda_id,
      prefix_ms: intervals.slice(0, 3), actual_ms: intervals[3], index,
    });
  }
  check(examples.length, "No five-click timings available.");
  return { examples, predict: (prefix) => prefix[2], radius: null, data: null };
}
