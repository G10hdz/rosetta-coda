from __future__ import annotations

from pathlib import Path

import pytest

from analysis.calibration import evaluate_claims
from contracts.models import AnalystEvidence, FeatureSet, GateResult
from interpretation.hypotheses import build_analyst_evidence
from phonology.features import partition_contrasts, whale_feature_means
from tests.test_calibration import make_ranked

RELEASE = Path("artifacts/release")


def test_reserved_whale_cannot_change_analyst_input():
    gate = GateResult.model_validate_json((RELEASE / "spec-004-duration-gate.json").read_bytes())
    features = FeatureSet.model_validate_json((RELEASE / "spec-007-featureset.json").read_bytes())
    evidence = build_analyst_evidence(gate, features, sample_size=1000)
    fit = [f for f in features.partition_features if f.whale_id_raw != "PINCHY"]
    assert len(fit) == 521
    assert len(evidence.feature_records_sample) == len(fit)
    assert evidence.partition_contrasts == partition_contrasts(fit)
    assert evidence.whale_feature_means == whale_feature_means(fit)
    assert "PINCHY" not in evidence.model_dump_json()
    doc = evidence.model_dump(mode="json")
    index = next(i for i, c in enumerate(evidence.partition_contrasts) if c.feature == "mean_ici_s")
    ranked = make_ranked([f"/partition_contrasts/{index}"])
    before = evaluate_claims(features.partition_features, ranked, doc)

    # Change the reserved measurements and every full-cohort summary or fingerprint.
    for row in features.partition_features:
        if row.whale_id_raw == "PINCHY":
            row.mean_ici_s = 0.05 if row.vowel == "a" else 0.9
            row.duration_z = 100
    features.partition_contrasts = partition_contrasts(features.partition_features)
    features.whale_feature_means = whale_feature_means(features.partition_features)
    features.input_hashes = {"codamd": "b" * 64}
    gate.codamd_hash = "b" * 64
    gate.summary = "changed"
    gate.cohort_flow.clear()
    gate.per_whale_effects.clear()
    gate.mixed_model = None
    changed = build_analyst_evidence(gate, features, sample_size=1000)
    assert changed.model_dump_json() == evidence.model_dump_json()
    after = evaluate_claims(features.partition_features, ranked, doc)
    assert before.claims[0].replicated is True
    assert after.claims[0].replicated is False

    fit[0].mean_ici_s = 1.5
    assert (
        build_analyst_evidence(gate, features).partition_contrasts != evidence.partition_contrasts
    )


def test_empty_fit_is_rejected():
    gate = GateResult.model_validate_json((RELEASE / "spec-004-duration-gate.json").read_bytes())
    features = FeatureSet(n_features=0, n_gate_partition=0)
    with pytest.raises(ValueError, match="fit"):
        build_analyst_evidence(gate, features)


def test_historical_evidence_cannot_be_reused_for_new_hypotheses():
    with pytest.raises(ValueError, match="extra_forbidden"):
        AnalystEvidence.model_validate_json(
            (RELEASE / "spec-008-analyst-evidence.json").read_bytes()
        )
