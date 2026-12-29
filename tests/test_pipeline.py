from __future__ import annotations

import json

from scripts.run_pipeline import analyst_candidates, write_run_manifest
from storage.io import write_json_atomic


class Boom:
    def __init__(self, *args, **kwargs):
        raise RuntimeError("model down")


def test_analyst_candidates_failure_is_generation_failed(monkeypatch):
    monkeypatch.setenv("ROSETTA_API_KEY", "sk-test")
    monkeypatch.setattr("scripts.run_pipeline.generate_candidates", Boom)
    candidates, records, state = analyst_candidates(object(), run_model_stage=True)
    assert candidates == []
    assert records == []
    assert state == "generation_failed"


def test_analyst_candidates_skips_without_key(monkeypatch):
    monkeypatch.delenv("ROSETTA_API_KEY", raising=False)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    candidates, records, state = analyst_candidates(object(), run_model_stage=True)
    assert candidates == []
    assert records == []
    assert state == "skipped_no_api_key"


def test_stub_manifest_carries_inputs(tmp_path):
    run = tmp_path / "run"
    run.mkdir()
    artifact = write_json_atomic({"state": "pass"}, run / "gate.json")
    manifest = write_run_manifest(
        run,
        run_id="run-test",
        inputs={"DominicaCodas.csv": "a" * 64, "codamd.csv": "b" * 64},
        artifact_paths={"gate": artifact},
        gate_state="pass",
        model_stage="skipped_no_api_key",
    )
    on_disk = json.loads((run / "manifest.json").read_text())
    assert on_disk["inputs"]["DominicaCodas.csv"] == "a" * 64
    assert on_disk["artifacts"]["gate"]["sha256"] == manifest["artifacts"]["gate"]["sha256"]
    assert len(on_disk["manifest_sha256"]) == 64


def test_run_isolates_analyst_and_preserves_identical_input_runs(tmp_path, monkeypatch):
    from pathlib import Path

    from contracts.models import ExtractionResult, GateResult, LoadResult
    from scripts import run_pipeline as pipeline
    from scripts.replay_release import historical_evidence_hash

    release = Path("artifacts/release")
    manifest = json.loads((release / "manifest.json").read_text())
    assert historical_evidence_hash(release) == manifest["artifacts"]["evidence"]["sha256"]
    loaded = LoadResult.model_validate_json((release / "spec-002-load.json").read_bytes())
    gate = GateResult.model_validate_json((release / "spec-004-duration-gate.json").read_bytes())
    extraction = ExtractionResult.model_validate_json(
        (release / "spec-005-extraction.json").read_bytes()
    )
    monkeypatch.setattr(pipeline, "load_dominica_codas", lambda *a, **kw: loaded)
    monkeypatch.setattr(pipeline, "run_duration_gate", lambda path: gate)
    monkeypatch.setattr(pipeline, "extract_all", lambda *a, **kw: extraction)
    first, _ = pipeline.run_pipeline(artifacts_root=tmp_path, run_model_stage=False)
    original = (first / "manifest.json").read_bytes()
    evidence = (first / "spec-008-analyst-evidence.json").read_bytes()
    assert b"PINCHY" not in evidence
    assert json.loads(evidence)["gate"] == {"state": "pass"}
    for row in extraction.gate_partition:
        if row.whale_id_raw == "PINCHY":
            row.vowel = "a"
    second, _ = pipeline.run_pipeline(artifacts_root=tmp_path, run_model_stage=False)
    assert first != second
    assert (first / "manifest.json").read_bytes() == original
    assert (second / "spec-008-analyst-evidence.json").read_bytes() == evidence
    assert (second / "spec-007-featureset.json").read_bytes() != (
        first / "spec-007-featureset.json"
    ).read_bytes()
    calibration = json.loads((second / "spec-012-calibration.json").read_text())
    assert calibration["groups"]["holdout"] == ["PINCHY"]
    assert calibration["state"] == "indeterminate"
