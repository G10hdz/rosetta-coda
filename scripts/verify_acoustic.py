"""Verify exported predictions against the sealed timing records. No fitting or network."""

from __future__ import annotations

import argparse
import json
import math
from collections import Counter, defaultdict
from pathlib import Path
from statistics import fmean

import numpy as np

from storage.io import sha256_file

SOURCE = Path("artifacts/release/spec-002-load.json")
PREDICTIONS = {"baseline": "baseline_ms", "linear": "linear_ms", "mlp": "predicted_ms"}


def unique_codas(result: dict, source: Path) -> dict:
    if result["source_sha256"] != sha256_file(source):
        raise ValueError("source hash mismatch")
    records = json.loads(source.read_bytes())["records"]
    eligible = [
        row for row in records if row["identity_status"] == "resolved" and row["click_count"] == 5
    ]
    counts = Counter(tuple(row["icis_s"]) for row in eligible)
    return {row["coda_id"]: row for row in eligible if counts[tuple(row["icis_s"])] == 1}


def verify_results(result: dict, source: Path = SOURCE) -> dict:
    unique = unique_codas(result, source)
    seen = set()
    for name in ("train", "calibration", "test"):
        split = result["splits"][name]
        ids = set(split["whale_ids"])
        if not ids or len(ids) != len(split["whale_ids"]) or ids & seen:
            raise ValueError("overlap or invalid whale partition")
        seen.update(ids)
        if sum(row["whale_id"] in ids for row in unique.values()) != split["n"]:
            raise ValueError(f"{name} count mismatch")
    if seen != {row["whale_id"] for row in unique.values()}:
        raise ValueError("incomplete whale assignment")

    test = set(result["splits"]["test"]["whale_ids"])
    expected = {key for key, row in unique.items() if row["whale_id"] in test}
    examples = result["examples"]
    if (
        len(examples) != len(expected)
        or {x["coda_id"] for x in examples} != expected
        or result["n"] != len(expected)
        or result["whales"] != len(test)
    ):
        raise ValueError("test coverage mismatch")

    by_whale = defaultdict(list)
    for example in examples:
        row = unique[example["coda_id"]]
        gaps = [seconds * 1000 for seconds in row["icis_s"]]
        if (
            example["whale_id"] != row["whale_id"]
            or [*example["prefix_ms"], example["actual_ms"]] != gaps
            or not math.isclose(example["baseline_ms"], gaps[2], abs_tol=1e-4)
        ):
            raise ValueError(f"timing mismatch for {row['coda_id']}")
        by_whale[row["whale_id"]].append(example)

    def metrics(rows, reported):
        if len(rows) != reported["n"]:
            raise ValueError("incorrect group size")
        values = {"n": len(rows)}
        for model, field in PREDICTIONS.items():
            key = f"{model}_mae_ms"
            mae = fmean(abs(x[field] - x["actual_ms"]) for x in rows)
            if not math.isfinite(mae) or not math.isclose(mae, reported[key], abs_tol=1e-4):
                raise ValueError(f"incorrect {key}")
            values[key] = mae
        return values

    return {
        **metrics(examples, result),
        "whales": len(test),
        "source_sha256": result["source_sha256"],
        "device": result["device"],
        "seed": result["seed"],
        "by_whale": {w: metrics(by_whale[w], result["by_whale"][w]) for w in sorted(test)},
    }


def verify_predictions(result: dict) -> None:
    """Replay the exported residual models on three observed gaps, without training."""
    examples = result["examples"]
    model = result["model"]
    gaps = np.array([row["prefix_ms"] for row in examples], dtype=np.float32)
    scale = model["scale_ms"]
    x = (gaps - model["input_center_ms"]) / scale
    coeff = np.asarray(result["linear_residual_coefficients"])
    linear = gaps[:, 2] + scale * (x @ coeff[:3] + coeff[3])
    for i, layer in enumerate(model["layers"]):
        x = x @ np.asarray(layer["weight"], dtype=np.float32).T + np.asarray(
            layer["bias"], dtype=np.float32
        )
        if i < len(model["layers"]) - 1:
            x = np.maximum(0, x)
    neural = gaps[:, 2] + scale * x.reshape(len(examples))
    for key, values in (("linear_ms", linear), ("predicted_ms", neural)):
        saved = [row[key] for row in examples]
        if not np.allclose(np.maximum(0, values), saved, rtol=0, atol=0.001):
            raise ValueError(f"exported weights do not reproduce {key}")


def verify_cross_validation(cv: dict, fixed: dict, source: Path = SOURCE) -> None:
    """Check fold counts, repeat-last errors and reported aggregates, without refitting."""
    if any(cv[k] != fixed[k] for k in ("device", "seed", "source_sha256")):
        raise ValueError("cross-validation belongs to a different run")
    records = unique_codas(cv, source)
    errors = defaultdict(list)
    for row in records.values():
        gaps = row["icis_s"]
        errors[row["whale_id"]].append(abs(gaps[3] - gaps[2]) * 1000)
    groups = cv["by_whale"]
    if set(groups) != set(errors) or cv["n"] != len(records) or cv["whales"] != len(groups):
        raise ValueError("fold coverage mismatch")
    for whale, values in errors.items():
        row = groups[whale]
        if row["n"] != len(values) or not math.isclose(
            fmean(values), row["baseline_mae_ms"], abs_tol=1e-4
        ):
            raise ValueError(f"baseline or count mismatch for {whale}")
    for model in PREDICTIONS:
        key = f"{model}_mae_ms"
        rows = groups.values()
        if any(not math.isfinite(row[key]) or row[key] < 0 for row in rows):
            raise ValueError("invalid fold error")
        expected = cv["summary"][model]
        pooled = sum(row["n"] * row[key] for row in rows) / len(records)
        equal = fmean(row[key] for row in rows)
        wins = sum(row[key] < row["baseline_mae_ms"] for row in rows)
        if (
            not math.isclose(pooled, expected["per_coda_mae_ms"])
            or not math.isclose(equal, expected["per_whale_mae_ms"])
            or wins != expected["wins_vs_baseline"]
        ):
            raise ValueError(f"incorrect cross-validation summary for {model}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("results", type=Path)
    parser.add_argument("--cross-validation", type=Path)
    args = parser.parse_args()
    result = json.loads(args.results.read_bytes())
    summary = verify_results(result)
    verify_predictions(result)
    summary["results_sha256"] = sha256_file(args.results)
    if args.cross_validation:
        cv = json.loads(args.cross_validation.read_bytes())
        verify_cross_validation(cv, summary)
        summary["cross_validation_sha256"] = sha256_file(args.cross_validation)
    print(json.dumps(summary, indent=2, allow_nan=False))
