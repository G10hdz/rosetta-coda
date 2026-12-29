import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname, sep } from "node:path";
import { fromResults } from "./model.mjs";

const [resultsPath, cvPath, output] = process.argv.slice(2);
if (!output) throw new Error("Expected results.json, cross-validation.json and a new output HTML path.");
const root = resolve(import.meta.dirname, "../..");
if (resolve(output).startsWith(root + sep)) throw new Error("Keep the portable results outside the repository.");
const read = (path) => readFileSync(resolve(root, path), "utf8");
const results = JSON.parse(readFileSync(resultsPath, "utf8"));
const crossValidation = JSON.parse(readFileSync(cvPath, "utf8"));
fromResults(results);
for (const key of ["source_sha256", "seed", "device", "torch_version"]) {
  if (results[key] == null || results[key] !== crossValidation[key]) {
    throw new Error("Choose the results and cross-validation from the same run.");
  }
}

const source = read("artifacts/release/spec-002-load.json");
if (createHash("sha256").update(source).digest("hex") !== results.source_sha256) {
  throw new Error("The results do not reference the local sealed corpus.");
}
const records = new Map(JSON.parse(source).records.map((r) => [r.coda_id, r]));
for (const example of results.examples) {
  const row = records.get(example.coda_id);
  const gaps = [...example.prefix_ms, example.actual_ms];
  if (row?.identity_status !== "resolved" || row.whale_id !== example.whale_id ||
      row.click_count !== 5 || row.icis_s.length !== 4 ||
      !gaps.every((ms, i) => Math.abs(ms - row.icis_s[i] * 1000) < 0.001)) {
    throw new Error("Example does not match the sealed observation.");
  }
}

// Inline the static module graph so file:// never needs to fetch another file.
function embedImports(path) {
  return read(path).replace(/from "(\..*?\.mjs)"/g, (_, relative) => {
    const dependency = embedImports(resolve(root, dirname(path), relative));
    return 'from "data:text/javascript;base64,' + Buffer.from(dependency).toString("base64") + '"';
  });
}
const logo = readFileSync(resolve(root, "demo/assets/whale-silhouette.png")).toString("base64");
const json = JSON.stringify({ results, crossValidation }).replaceAll("<", "\\u003c");
const page = read("index.html").split("<!-- Historical instrument -->")[0]
  .replace(/^\s*<link rel="canonical".*$/m, "")
  .replace(/^\s*<a class="web-only".*$/gm, "")
  .replace('<meta charset="utf-8" />', `<meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'" />`)
  .replace(/<link rel="stylesheet" href="\/(demo\/\w+\.css)" \/>/g, (_, path) => {
    const css = read(path).replace(/url\("assets\/[^"]+"\)/g, () =>
      path === "demo/decoder.css" ? "url(data:image/png;base64," + logo + ")" : "none");
    return "<style>" + css + "</style>";
  });
const html = `${page}</main>
<script id="decoder-data" type="application/json">${json}</script>
<script>${read("demo/acoustic.js")}</script>
<script type="module">${embedImports("demo/decoder.js")}</script>
</body></html>
`;
writeFileSync(output, html, { flag: "wx", mode: 0o600 });
console.log(`Wrote ${results.n} examples and ${crossValidation.whales} refits to ${output}`);
