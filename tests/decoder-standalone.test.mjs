import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const { CODA_RESULTS, CODA_CV } = process.env;

if (CODA_RESULTS && CODA_CV) {
  test("portable replay keeps both runs local and rejects a mismatched pair", (t) => {
    const dir = mkdtempSync(join(tmpdir(), "coda-portable-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const target = join(dir, "index.html");
    const build = (cv) => spawnSync(process.execPath, [
      "demo/decoder/standalone.mjs", CODA_RESULTS, cv, target,
    ], { encoding: "utf8" });
    const crossValidation = JSON.parse(readFileSync(CODA_CV, "utf8"));
    const other = join(dir, "other.json");
    writeFileSync(other, JSON.stringify({ ...crossValidation, device: "different device" }));
    assert.match(build(other).stderr, /same run/);
    const result = build(CODA_CV);
    assert.equal(result.status, 0, result.stderr);
    const html = readFileSync(target, "utf8");
    assert.doesNotMatch(html, /<(script|link|img)\b[^>]*(src|href)="(?!data:)/);
    assert.match(html, /default-src 'none'/);
    assert.match(html, /id="acoustic-results"/);
    assert.match(html, /data:text\/javascript;base64,/);
    const embedded = html.match(/<script id="decoder-data" type="application\/json">(.*?)<\/script>/s);
    const data = JSON.parse(embedded[1]);
    assert.deepEqual(data.results, JSON.parse(readFileSync(CODA_RESULTS, "utf8")));
    assert.deepEqual(data.crossValidation, crossValidation);
    assert.match(build(CODA_CV).stderr, /EEXIST/);
    assert.equal(readFileSync(target, "utf8"), html);
  });
}
