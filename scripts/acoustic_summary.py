"""Print descriptive timing contrasts from the sealed release without opening a model."""

from __future__ import annotations

import json
from pathlib import Path

from analysis.split import split_whales
from contracts.models import FeatureSet, GateResult
from interpretation.hypotheses import build_analyst_evidence
from phonology.features import partition_contrasts
from storage.io import sha256_file


def summarize(release: Path = Path("artifacts/release")) -> dict:
    manifest = json.loads((release / "manifest.json").read_text())

    def verified(name: str) -> bytes:
        entry = manifest["artifacts"][name]
        path = release / Path(entry["path"]).name
        if sha256_file(path) != entry["sha256"]:
            raise ValueError(f"release hash mismatch for {name}")
        return path.read_bytes()

    features = FeatureSet.model_validate_json(verified("featureset"))
    gate = GateResult.model_validate_json(verified("gate"))
    evidence = build_analyst_evidence(gate, features)
    rows = features.partition_features
    groups = split_whales([row.whale_id_raw for row in rows])
    reserved = [row for row in rows if row.whale_id_raw in groups["holdout"]]

    def mean_gap_ms(contrasts):
        return next(c.a_minus_i * 1000 for c in contrasts if c.feature == "mean_ici_s")

    return {
        "run_id": manifest["run_id"],
        "fit_features_sha256": evidence.evidence_manifest["fit_features_sha256"],
        "fit": {
            "whales": groups["fit"],
            "n": sum(row.n for row in evidence.whale_feature_means),
            "a_minus_i_ms": mean_gap_ms(evidence.partition_contrasts),
        },
        "holdout": {
            "whales": groups["holdout"],
            "n": len(reserved),
            "a_minus_i_ms": mean_gap_ms(partition_contrasts(reserved)),
        },
    }


if __name__ == "__main__":
    print(json.dumps(summarize(), indent=2))
