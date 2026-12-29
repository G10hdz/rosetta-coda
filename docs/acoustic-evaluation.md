# What the click timings support

The records contain intervals between clicks. They do not pair codas with
translations, intentions, behavior or listener responses. A model can predict
timing or recover an existing annotation. Neither task identifies what a whale
meant. The released measurements come from metadata. They cannot establish
pitch, formants, spectral quality or detector accuracy on raw recordings.

## Two different populations

The [load artifact](../artifacts/release/spec-002-load.json) has 8,719 source
rows and five quarantined for inconsistent interval layout. Of 8,714 usable
records, 2,950 have resolved identities across 31 individuals. Filtering those
to five clicks gives 2,168 records from 29 individuals, with one to 318 records
per individual. These are eligibility counts before any model-specific filters.

| Question | Available evidence | Suitable comparison |
| --- | --- | --- |
| How long until click five? | First three gaps as inputs, fourth gap as target | Compare a simple baseline, linear regression and a small multilayer perceptron by mean absolute error in milliseconds. Hold out whole individuals. |
| Does timing distinguish the supplied a/i labels? | Joined, labeled 1+1+3 codas from four individuals | Within-whale contrasts or exploratory regularized logistic regression. Use a training-only majority baseline and report performance per held-out whale. |
| Which annotated rhythm is this? | Coda type and intervals | A timing classifier may reproduce an annotation rule. Five-click classes range from one to 1,417 examples. Check class support by whale before scoring. |

For last-gap prediction exclude total duration, click rate, ratios normalized
by the full coda and any feature derived from the fourth gap. Fit preprocessing
inside each training fold. Report the aggregation method because a pooled
error weights frequent whales more heavily. This audit does not train models.

## Hypothesis evidence

SPEC-004 checks the original 628 labeled durations. The timing join has 627
eligible rows because coda 5092 was quarantined. The locked SPEC-012 rule
assigns ATWOOD, FORK and TBB to fit (521), and PINCHY to holdout (106).
The full gate remains a prerequisite, so the design is conditional on that
earlier corpus-wide check. Only its pass state enters the analyst input.
SPEC-007 remains a full-cohort description. SPEC-008 v0.2.0 recomputes means,
bootstrap contrasts, sample and digest from fit rows. Calibration uses the
same assignment and reads the reserved rows only at evaluation.

The sealed 0.1.0 analyst saw PINCHY. Its reported 0.5 replication fraction
and uncertainty labels cannot support an independent validation claim.
The corrected comparison is retrospective, with one reserved whale.
The original observations have already been inspected. A prospective test
would require new individuals and a frozen hypothesis.

From the repository root, using the locked Python 3.11 environment:

```sh
uv run --frozen --offline python -m scripts.acoustic_summary
uv run --frozen --offline pytest -q tests/test_fit_evidence.py tests/test_pipeline.py
```

The summary verifies the gate and feature hashes, then computes each whale's
mean gap for a minus its mean gap for i and averages whales equally. The
difference is +39.00 ms in fit and +17.92 ms in holdout. This measures the
average interval across a coda, separate from the last-gap prediction task.

## Fifth-click prediction on a fixed test set

The Tesla T4 export (seed 20261228) excluded both members of each identical
four-gap pair, codas 1112/1125 and 3381/3386. Its 2,164 rows split into
1,311 training codas from 17 whales, 402 calibration codas from six others
and 451 test codas from six more. The three ID lists are disjoint. This
split is independent of the a/i hypothesis procedure above.

| Mean absolute error in ms | Repeat gap 3 | Linear | Neural net |
| --- | ---: | ---: | ---: |
| Weight each test coda equally | 15.02 | 14.51 | 9.70 |
| Weight each test whale equally | 19.65 | 21.91 | 20.53 |

One whale contributes 255 of 451 test codas. The neural net has the lowest
error for five whales. The sixth has only two test codas and a larger error.
The ranking changes with weighting. This split cannot establish a
population-wide advantage.

The [evidence page](../research/index.html) reports rounded group means
and the [timing contrasts](../demo/acoustic-summary.json) from the sealed
release. The [public results](../results/README.md) include errors by whale
and fixed-test predictions. The original model exports and weights stay local.
To check both original files against the release and the published tables,
set `CODA_RESULTS` and `CODA_CV` to their paths, then run these commands from
the repository root.

```sh
uv run --frozen --offline python -m scripts.verify_acoustic "$CODA_RESULTS" --cross-validation "$CODA_CV"
uv run --frozen --offline python -m pytest tests/test_acoustic.py
uv run --frozen --offline python -m scripts.acoustic_summary | diff - demo/acoustic-summary.json
```

To derive two local CSVs from the verified pair, run

```sh
uv run --frozen --offline python -m scripts.export_acoustic "$CODA_RESULTS" "$CODA_CV" artifacts/model/tables
```

`fifth-click-errors.csv` gives the sample size and three mean absolute errors
for each individual. Keep the six fixed-test rows separate from the 29
leave-one-out rows. The fixed errors are recomputed from predictions. The
refit errors come from the checked fold summaries.

`fifth-click-predictions.csv` contains 451 fixed-test estimates in milliseconds
from the linear model and neural net. Join `dominica:<codaNUM2018>` and
`whale_id` to `codaNUM2018` and `IDN` in the
[pinned Dominica table](https://github.com/pratyushasharma/sw-combinatoriality/blob/7228c8eed2cc27ddd23b74c51aeccec9d762389e/data/DominicaCodas.csv)
from [Sharma et al. (2024)](https://doi.org/10.1038/s41467-024-47221-8).
For each prediction, take the absolute difference from `1000 × ICI4`.
The repeat baseline uses `1000 × ICI3`, with small float32 rounding differences.
The output omits observed intervals, repeated gaps and model weights.

The verifier checks the source digest, partition membership and sizes,
test coverage, the four observed gaps and the repeat baseline. It recomputes
all three errors overall and by whale from the supplied predictions.
It also replays both exported predictors on each three-gap prefix to within
0.001 ms. Both estimate a correction to gap three. The neural net uses two
hidden layers of 32 and 16 ReLU units. The export alone cannot verify how
the weights were selected.


## Exploratory leave-one-whale-out evaluation

The separate local T4 cross-validation export
reports 29 refits, each withholding one whale. It reuses the same corpus,
including the six fixed-test whales. It adds no independent population.
The neural net beats the repeat baseline for 24 of 29 whales. Its mean absolute
error is 10.77 ms per coda and 16.36 ms per whale, compared with 16.40 and
19.35 ms for repeating gap three. The linear model scores 13.28 and 18.39 ms.

The verifier checks fold membership counts and baseline errors against the
source. It recomputes both weightings and win counts from per-whale metrics.
The export contains no per-coda predictions for these refits, so their learned
errors cannot be independently reconstructed from this file.
