# Reproducing the release

The golden run in `artifacts/release/` is content-addressed: every artifact's
sha256 is pinned in `artifacts/release/manifest.json`, keyed by the sha256 of
the two source CSVs.

## Verify

```bash
uv sync
uv run python -m scripts.replay_release
```

Expected output ends with:

```
verified: 7/7 deterministic replayed, 6/6 sealed verified
```

## What is replayed vs. sealed

Replayed bit-for-bit (deterministic stage):

- `spec-002-load.json`, `spec-003-normalization.json`,
  `spec-004-duration-gate.json`
- `spec-005-extraction.json`
- `spec-007-phonology.jsonl`, `spec-007-featureset.json`
- `spec-008-analyst-evidence.json`

Sealed by hash (model stage; a fresh call would differ, so integrity is
verified against the manifest, not reproduced):

- `spec-008-model-calls.jsonl`
- `spec-009-ranked-hypotheses.json` / `.jsonl`
- `spec-010-report.json` / `.md`
- `spec-012-calibration.json`

## Regenerate from scratch

```bash
uv run python -m scripts.run_pipeline            # full run, needs ROSETTA_API_KEY
uv run python -m scripts.run_pipeline --no-model # deterministic stages only
```

Outputs land in `artifacts/runs/pipeline-<dataset-hash>-<codamd-hash>/`; the
run id is derived from input hashes, so identical inputs always produce the
same run directory.

Environment: Python 3.11+, dependencies locked in `uv.lock`.

## Predict the last gap of a five-click coda

Run `python scripts/train_coda.py` from the repository root with PyTorch installed.
Set `REQUIRE_GPU=1` to reject a CPU fallback. The script uses the pinned release
file or downloads that same revision if absent. It verifies the SHA-256 before fitting.
Run `python -m pytest tests/test_coda_prediction.py` with PyTorch to exercise the
experiment. The tests skip when this optional dependency is absent.

Inputs are the first three gaps of a known five-click sequence. The task assumes
the fifth click exists. It cannot detect coda boundaries or infer meanings.
Only resolved identities are eligible. Both copies of two duplicate timing
sequences are excluded. Individual identity selects folds and is never a feature.

The script writes two files under `artifacts/model/`.

- `coda-results.json` contains a fixed split by whale (17 training, 6 calibration,
  6 test), saved weights, timing predictions and absolute errors by individual.
  The calibration 90th percentile describes errors on that split. It carries no
  coverage guarantee on new animals.
- `coda-cross-validation.json` reports an exploratory refit for each of the 29
  animals, using the other 28 for training. Each coda receives one out-of-fold
  prediction. These refits reuse the corpus and do not constitute independent
  replication. They never replace the fixed-split weights.

Compare the mean absolute error across codas with the mean of the individual
errors. Animals with many recordings dominate the former. Keep both files
from the same run together. CPU and GPU results can differ despite fixed seeds.
