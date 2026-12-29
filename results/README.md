# Predicting the fifth click

Given the first three gaps of a known five-click sperm whale coda, how long
until the fifth click? Each prediction measures the gap from click four in
milliseconds. The experiment assumes click five exists. It cannot establish
what a coda means.

| Evaluation | Codas | Whales | Weighting | Repeat gap 3 | Linear | Neural net |
| --- | ---: | ---: | --- | ---: | ---: | ---: |
| Fixed test | 451 | 6 | Per coda | 15.02 | 14.51 | 9.70 |
| Fixed test | 451 | 6 | Per whale | 19.65 | 21.91 | 20.53 |
| Leave one whale out | 2,164 | 29 | Per coda | 16.40 | 13.28 | 10.77 |
| Leave one whale out | 2,164 | 29 | Per whale | 19.35 | 18.39 | 16.36 |

All scores are mean absolute errors in milliseconds. Lower is better.
Whale 5560 accounts for 255 of the 451 fixed-test codas. Whale 5133 has
only two. The neural net has the lowest error for five of the six whales,
but its two errors for 5133 change the ranking when each whale counts equally.

## Files

- [Errors by whale](fifth-click-errors.csv) gives each individual's sample
  size (`n`) and three errors. Filter on `evaluation` before aggregating.
  The six `fixed` rows and 29 `leave_one_out` rows overlap. The latter come
  from separate refits on the same population.
- [451 fixed-test predictions](fifth-click-predictions.csv) gives one row per
  coda. `linear_ms` is the linear estimate and `predicted_ms` is the neural
  network estimate. The repeat baseline would copy an observed gap, so it
  is omitted from this file. The two keys are `coda_id` and `whale_id`.

## Verify the results

The source is the [Dominica table](https://github.com/pratyushasharma/sw-combinatoriality/blob/7228c8eed2cc27ddd23b74c51aeccec9d762389e/data/DominicaCodas.csv)
from [Sharma et al. (2024)](https://doi.org/10.1038/s41467-024-47221-8).
Strip the `dominica:` prefix from `coda_id` to match `codaNUM2018`, then check
that `whale_id` matches `IDN`. Multiply `ICI4` by 1,000 for the measured gap
and `ICI3` by 1,000 for the repeat baseline. Average the absolute errors
within each whale. For the per-coda score, weight those means by `n`.
For the per-whale score, give each mean equal weight.

Run this check from the repository root using the sealed source records.
It requires neither a GPU nor the original model files.

```sh
uv run --frozen --extra dev python -m pytest -q tests/test_acoustic.py -k public_tables
```

The check reconstructs all fixed-test errors and the fold sizes and baseline
errors for the 29 refits. For the learned models in those refits, only the
individual summaries are available. The check verifies their aggregation.
It cannot reconstruct their individual predictions.

The [experiment](../scripts/train_coda.py) ran on a Tesla T4 with seed
20261228. The [evaluation notes](../docs/acoustic-evaluation.md) describe
the held-out individuals, exclusions and how to regenerate both tables from
the original exports.
