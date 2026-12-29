"use strict";

(() => {
  const models = [
    ["baseline_mae_ms", "Repeat gap 3"],
    ["linear_mae_ms", "Linear"],
    ["mlp_mae_ms", "Neural net"],
  ];
  const validRow = (row) => Number.isSafeInteger(row?.n) && row.n > 0 &&
    models.every(([key]) => Number.isFinite(row[key]) && row[key] >= 0);

  function crossValidationPanel(data, cv) {
    if (cv == null) return "";
    const invalid = "<p>Cross-validation results are inconsistent with this run.</p>";
    const rows = Object.values(cv.by_whale ?? {});
    if (!data.source_sha256 || cv.source_sha256 !== data.source_sha256 ||
        cv.device !== data.device || cv.seed !== data.seed ||
        !rows.length || rows.length !== cv.whales || !rows.every(validRow) ||
        rows.reduce((sum, r) => sum + r.n, 0) !== cv.n) return invalid;
    const scores = [];
    for (const [key, name] of models) {
      const reported = cv.summary?.[key.replace("_mae_ms", "")];
      const pooled = rows.reduce((sum, r) => sum + r[key] * r.n, 0) / cv.n;
      const equal = rows.reduce((sum, r) => sum + r[key], 0) / rows.length;
      const wins = rows.filter((r) => r[key] < r.baseline_mae_ms).length;
      if (!reported || !Number.isFinite(reported.per_coda_mae_ms) ||
          !Number.isFinite(reported.per_whale_mae_ms) ||
          Math.abs(pooled - reported.per_coda_mae_ms) > 0.001 ||
          Math.abs(equal - reported.per_whale_mae_ms) > 0.001 ||
          wins !== reported.wins_vs_baseline) return invalid;
      scores.push(`<tr><th scope="row">${name}</th><td>${pooled.toFixed(2)}</td>
        <td>${equal.toFixed(2)}</td><td>${key === "baseline_mae_ms" ? "Ref." : wins + " / " + rows.length}</td></tr>`);
    }
    return `<section class="ac-cv">
      <h3>Exploratory cross-validation</h3>
      <p>Each of ${rows.length} whales was held out in turn. These ${cv.n.toLocaleString("en-US")} codas
        include the fixed test set above. The results come from separate refits.</p>
      <table>
        <caption>Mean absolute error in ms. Wins count whales with lower error than repeating gap 3.</caption>
        <thead><tr><th scope="col">Model</th><th scope="col">Per coda</th>
          <th scope="col">Per whale</th><th scope="col">Wins</th></tr></thead>
        <tbody>${scores.join("")}</tbody>
      </table>
    </section>`;
  }

  function renderAcousticResults(root, data, crossValidation = null) {
    root.classList.add("acoustic");
    root.replaceChildren();
    if (data == null) {
      root.textContent = "No prediction results loaded. Only recorded timings are available.";
      return;
    }
    const groups = Object.entries(data.by_whale ?? {});
    if (!validRow(data) || !groups.length || groups.length !== data.whales ||
        !groups.every(([id, row]) => /^\d{1,12}$/.test(id) && validRow(row)) ||
        groups.reduce((sum, [, row]) => sum + row.n, 0) !== data.n ||
        models.some(([key]) => Math.abs(groups.reduce((sum, [, r]) =>
          sum + r[key] * r.n / data.n, 0) - data[key]) > 0.001)) {
      root.textContent = "Inconsistent prediction results. Metrics are unavailable.";
      return;
    }

    const means = models.map(([key, name]) => ({
      name, pooled: data[key],
      equal: groups.reduce((sum, [, row]) => sum + row[key], 0) / groups.length,
    }));
    const max = Math.max(0.01, ...means.flatMap((m) => [m.pooled, m.equal]));
    const chart = (label, field) => `
      <div class="ac-chart">
        <h4>${label}</h4>
        ${means.map((m) => `<div class="ac-bar">
          <span>${m.name}</span>
          <span class="ac-track" aria-hidden="true"><i style="width:${100 * m[field] / max}%"></i></span>
          <strong>${m[field].toFixed(2)} ms</strong>
        </div>`).join("")}
      </div>`;
    const rows = groups.map(([id, row]) => {
      const best = Math.min(...models.map(([key]) => row[key]));
      return `<tr><th scope="row">${id}</th><td>${row.n}</td>
        ${models.map(([key]) => `<td>${row[key] === best ? `<strong>${best.toFixed(2)}</strong>` : row[key].toFixed(2)}</td>`).join("")}</tr>`;
    });
    const [largestId, largest] = groups.reduce((a, b) => a[1].n > b[1].n ? a : b);
    root.innerHTML = `
      <p>Given three gaps, how closely can we predict the fourth? Mean absolute error on
        <strong>${data.n} codas from ${groups.length} test whales</strong>. Smaller is better.</p>
      <div class="ac-charts">${chart("Each coda counts equally", "pooled")}${chart("Each whale counts equally", "equal")}</div>
      <p>Whale ${largestId} accounts for ${largest.n} of ${data.n} codas. The second average gives each whale one vote, even when it has very few examples.</p>
      <table>
        <caption>Mean absolute error by whale in ms. Lowest in bold.</caption>
        <thead><tr><th scope="col">Whale</th><th scope="col">Codas</th><th scope="col">Repeat</th><th scope="col">Linear</th><th scope="col">Neural net</th></tr></thead>
        <tbody>${rows.join("")}</tbody>
      </table>
      ${crossValidationPanel(data, crossValidation)}`;
  }
  window.renderAcousticResults = renderAcousticResults;
})();
