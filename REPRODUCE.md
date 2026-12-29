# Reproducing the release

The golden run in `artifacts/release/` is content-addressed: every artifact's
sha256 is pinned in `artifacts/release/manifest.json`, keyed by the sha256 of
the two source CSVs.

## Verify

```bash
uv sync
uv run python -m scripts.replay_release
```

An exact match ends with:

```
verified: 7/7 deterministic replayed, 6/6 sealed verified
```

### Numerical replay by platform

On macOS arm64 with Python 3.11.15 and NumPy 2.4.6 linked to Accelerate, the locked inputs
replayed 4/7 deterministic artifacts byte-for-byte and verified 6/6 sealed
artifacts. Only `rubato_slope` differed in the phonology records (maximum
absolute difference 4.45e-16 or less). This changes the feature set and
historical evidence hashes. The strict replay returns failure in this case.
Keep the original release and its digests intact. Two fresh runs on that
environment produced identical evidence.

On Linux x86-64 with Python 3.11.18 and NumPy 2.4.6, the strict check matched
3/7 deterministic artifacts and all 6 sealed artifacts. The duration gate
file also differed, although its pass decision matched. Both input hashes
matched on both platforms. Replaying the prior revision `158ea48` on each
machine produced the same set of failures as the integrated code.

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

New runs use `artifacts/runs/pipeline-<dataset-hash>-<codamd-hash>-fit-v2-<unique>/`.
Each invocation creates a fresh directory, including repeated runs on identical
inputs. Compare the evidence digest across runs. Paths and run IDs differ.

Replay reconstructs the original 0.1.0 evidence in memory for hash comparison
only. Its hypotheses saw all four whales, so its calibration is historical
and cannot establish independent replication. New evidence uses only the fit
whales. See [the corpus audit](docs/acoustic-evaluation.md).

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
