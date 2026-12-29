from __future__ import annotations

import csv
import json
import math
import os
import re
from collections import defaultdict
from pathlib import Path
from statistics import fmean

import pytest

from scripts.acoustic_summary import summarize
from scripts.export_acoustic import export_tables
from scripts.verify_acoustic import (
    SOURCE,
    unique_codas,
    verify_cross_validation,
    verify_predictions,
    verify_results,
)
from storage.io import sha256_file


def test_displayed_contrasts_reproduce_from_sealed_features():
    summary = json.loads(Path("demo/acoustic-summary.json").read_text())
    assert summarize() == summary
    assert summary["fit"]["whales"] == ["ATWOOD", "FORK", "TBB"]
    assert summary["holdout"]["whales"] == ["PINCHY"]
    assert (summary["fit"]["n"], summary["holdout"]["n"]) == (521, 106)


def displayed_errors(table):
    page = Path("research/index.html").read_text()
    body = page.split(f'<table id="{table}">')[1].split("</table>")[0]
    return re.findall(r"<td>([0-9]+\.[0-9]{2})</td>", body)


def test_evidence_page_keeps_the_exports_local():
    assert len(displayed_errors("fixed-errors")) == len(displayed_errors("refit-errors")) == 6
    for path in ("research/index.html", "research/research.js"):
        text = Path(path).read_text()
        assert "acoustic-cross-validation.json" not in text
        assert "acoustic-results.json" not in text


def test_public_tables_reproduce_the_displayed_errors():
    release = json.loads((SOURCE.parent / "manifest.json").read_bytes())
    records = unique_codas({"source_sha256": release["artifacts"]["load"]["sha256"]}, SOURCE)
    groups = defaultdict(list)
    for key, row in records.items():
        groups[row["whale_id"]].append(key)
    assert (len(records), len(groups)) == (2164, 29)

    def read_rows(filename, fields):
        with (Path("results") / filename).open(newline="", encoding="utf-8") as stream:
            reader = csv.DictReader(stream)
            assert reader.fieldnames == fields
            rows = list(reader)
        assert all(None not in row and all(row.values()) for row in rows)
        return rows

    estimates = read_rows(
        "fifth-click-predictions.csv", ["coda_id", "whale_id", "linear_ms", "predicted_ms"]
    )
    test = {"5130", "5133", "5560", "5563", "5987", "6052"}
    predictions = {row["coda_id"]: row for row in estimates}
    assert len(predictions) == len(estimates) == 451
    assert predictions.keys() == {key for whale in test for key in groups[whale]}
    for key, row in predictions.items():
        assert row["whale_id"] == records[key]["whale_id"]
        assert all(
            math.isfinite(float(row[k])) and float(row[k]) >= 0
            for k in ("linear_ms", "predicted_ms")
        )

    metrics = ["baseline_mae_ms", "linear_mae_ms", "mlp_mae_ms"]
    scores = read_rows("fifth-click-errors.csv", ["evaluation", "whale_id", "n", *metrics])
    assert len(scores) == 35
    for label, whales, table in [
        ("fixed", test, "fixed-errors"),
        ("leave_one_out", groups.keys(), "refit-errors"),
    ]:
        rows = {r["whale_id"]: r for r in scores if r["evaluation"] == label}
        assert rows.keys() == whales
        for whale, row in rows.items():
            keys = groups[whale]
            assert int(row["n"]) == len(keys)
            assert all(math.isfinite(float(row[k])) and float(row[k]) >= 0 for k in metrics)
            observed = {key: records[key]["icis_s"][3] * 1000 for key in keys}
            repeat = fmean(abs(records[k]["icis_s"][2] * 1000 - observed[k]) for k in keys)
            assert float(row["baseline_mae_ms"]) == pytest.approx(repeat, abs=1e-4)
            if label == "fixed":
                for field, metric in (
                    ("linear_ms", "linear_mae_ms"),
                    ("predicted_ms", "mlp_mae_ms"),
                ):
                    mae = fmean(abs(float(predictions[k][field]) - observed[k]) for k in keys)
                    assert float(row[metric]) == pytest.approx(mae, abs=1e-9)
        cells = []
        for metric in metrics:
            per_coda = sum(int(r["n"]) * float(r[metric]) for r in rows.values()) / sum(
                int(r["n"]) for r in rows.values()
            )
            per_whale = fmean(float(r[metric]) for r in rows.values())
            cells.extend([f"{per_coda:.2f}", f"{per_whale:.2f}"])
        assert displayed_errors(table) == cells


@pytest.fixture
def report():
    if not os.getenv("CODA_RESULTS"):
        pytest.skip("Set CODA_RESULTS to check the local T4 export")
    result = json.loads(Path(os.environ["CODA_RESULTS"]).read_bytes())
    summary = verify_results(result)
    verify_predictions(result)
    return summary


def test_displayed_mae_depends_on_weighting(report):
    assert report["source_sha256"] == sha256_file(SOURCE)
    rows = list(report["by_whale"].values())
    assert len(rows) == report["whales"] == 6
    assert sum(r["n"] for r in rows) == report["n"] == 451
    cells = []
    for key in ("baseline_mae_ms", "linear_mae_ms", "mlp_mae_ms"):
        assert report[key] == pytest.approx(sum(r[key] * r["n"] for r in rows) / report["n"])
        cells.extend([f"{report[key]:.2f}", f"{fmean(r[key] for r in rows):.2f}"])
    assert displayed_errors("fixed-errors") == cells
    assert report["mlp_mae_ms"] < report["baseline_mae_ms"]
    assert fmean(r["mlp_mae_ms"] for r in rows) > fmean(r["baseline_mae_ms"] for r in rows)


def test_verify_export_rejects_overlap_wrong_timings_and_incorrect_scores(tmp_path):
    source = tmp_path / "source.json"
    records = [
        {
            "whale_id": str(i),
            "identity_status": "resolved",
            "click_count": 5,
            "coda_id": f"row{i}",
            "icis_s": [i / 1000, 0.2, 0.3, 0.4],
        }
        for i in range(1, 4)
    ]
    source.write_text(json.dumps({"records": records}))
    example = {
        "coda_id": "row3",
        "whale_id": "3",
        "prefix_ms": [3, 200, 300],
        "actual_ms": 400,
        "baseline_ms": 300,
        "linear_ms": 410,
        "predicted_ms": 398,
    }
    metrics = {"n": 1, "baseline_mae_ms": 100, "linear_mae_ms": 10, "mlp_mae_ms": 2}
    result = {
        **metrics,
        "source_sha256": sha256_file(source),
        "device": "cpu",
        "seed": 42,
        "whales": 1,
        "by_whale": {"3": metrics},
        "examples": [example],
        "splits": {
            name: {"n": 1, "whale_ids": [str(i)]}
            for i, name in enumerate(("train", "calibration", "test"), 1)
        },
    }
    assert verify_results(result, source)["mlp_mae_ms"] == 2
    with pytest.raises(ValueError, match="incorrect mlp"):
        verify_results({**result, "mlp_mae_ms": 0}, source)
    with pytest.raises(ValueError, match="timing mismatch"):
        verify_results({**result, "examples": [{**example, "actual_ms": 390}]}, source)
    with pytest.raises(ValueError, match="coverage"):
        verify_results({**result, "examples": [example, example]}, source)
    result["splits"]["train"]["whale_ids"] = ["3"]
    with pytest.raises(ValueError, match="overlap"):
        verify_results(result, source)


def test_exploratory_folds_match_source_and_fixed_export(report):
    if not os.getenv("CODA_CV"):
        pytest.skip("Set CODA_CV to check the local cross-validation export")
    cv = json.loads(Path(os.environ["CODA_CV"]).read_bytes())
    assert cv["device"] == report["device"] == "Tesla T4"
    verify_cross_validation(cv, report)
    assert displayed_errors("refit-errors") == [
        f"{cv['summary'][model][metric]:.2f}"
        for model in ("baseline", "linear", "mlp")
        for metric in ("per_coda_mae_ms", "per_whale_mae_ms")
    ]
    with pytest.raises(ValueError, match="different run"):
        verify_cross_validation({**cv, "device": "cpu"}, report)
    cv["summary"]["mlp"]["wins_vs_baseline"] += 1
    with pytest.raises(ValueError, match="incorrect cross-validation"):
        verify_cross_validation(cv, report)


def test_only_derived_results_leave_the_local_exports(report, tmp_path):
    if not os.getenv("CODA_CV"):
        pytest.skip("Set CODA_CV to check the local cross-validation export")
    result = json.loads(Path(os.environ["CODA_RESULTS"]).read_bytes())
    cv = json.loads(Path(os.environ["CODA_CV"]).read_bytes())
    result["examples"][0]["extra"] = "private"
    next(iter(cv["by_whale"].values()))["extra"] = "private"
    export_tables(result, cv, tmp_path)
    for filename in ("fifth-click-errors.csv", "fifth-click-predictions.csv"):
        assert (tmp_path / filename).read_bytes() == (Path("results") / filename).read_bytes()
    errors = list(csv.DictReader((tmp_path / "fifth-click-errors.csv").read_text().splitlines()))
    assert len(errors) == 6 + 29
    assert list(errors[0]) == [
        "evaluation",
        "whale_id",
        "n",
        "baseline_mae_ms",
        "linear_mae_ms",
        "mlp_mae_ms",
    ]
    for label, source in (("fixed", report), ("leave_one_out", cv)):
        observed = {row["whale_id"]: row for row in errors if row["evaluation"] == label}
        assert observed.keys() == source["by_whale"].keys()
        for whale, row in observed.items():
            for key in list(row)[2:]:
                assert float(row[key]) == source["by_whale"][whale][key]
    predictions = list(
        csv.DictReader((tmp_path / "fifth-click-predictions.csv").read_text().splitlines())
    )
    assert len(predictions) == len({row["coda_id"] for row in predictions}) == 451
    assert list(predictions[0]) == ["coda_id", "whale_id", "linear_ms", "predicted_ms"]
    assert predictions == [
        {key: str(row[key]) for key in predictions[0]} for row in result["examples"]
    ]
    result["examples"][0]["predicted_ms"] += 1
    with pytest.raises(ValueError):
        export_tables(result, cv, tmp_path / "rejected")
    assert not (tmp_path / "rejected").exists()
