# Predicting the fifth click

This extends the rhythm replay in [SPEC-011](../specs/SPEC-011-api-and-ui.md)
under the [scientific contract](../specs/SPEC-000-scientific-contract.md).
Each example is already known to contain five clicks. The question is how long
the last gap lasts. The task says nothing about whether a whale will click
again or what a coda means.

## Input and display contract

- The first four clicks give three gaps in milliseconds. The first click is
  at zero. The timeline adds successive gaps. Synthetic clicks mark those
  times, with no information about pitch, amplitude or the recorded sound.
- The local results file supplies one example per test coda, a whale ID,
  three `prefix_ms` values, `predicted_ms` and `actual_ms`. Both outputs
  measure the gap from click four. Only the prefix enters the network.
- Subtract the input center, divide by the training scale, apply the dense
  layers with ReLU between layers, multiply the linear output by the scale
  and add gap three. Clamp negative results to zero. Reject a replay that
  differs from an exported prediction by more than 0.001 ms.
- The calibration reference is the 90th percentile of absolute errors on
  separate whales. Its band cannot extend below zero. It describes past
  errors and has no guaranteed coverage for a particular coda or a human tap.
- Keep the observed gap out of the timeline scale, labels and playback until
  reveal. A positive prediction minus observation is late. A negative one
  is early. Include large misses and allow selection by individual.
- Without a results file, replay the resolved five-click timings from
  SPEC-005 and repeat the third gap as a simple baseline. Mark unavailable
  model results and uncertainty explicitly. Keep inputs on the device.

## Local replay

Serve the repository root on loopback, open `http://127.0.0.1:4195/` and
use **Open results** to read a local JSON file. The picker reads a single
fixed-split export. Selecting another file clears the prior evaluation.
An invalid selection leaves the last working example in place.

```sh
python3 -m http.server 4195 --bind 127.0.0.1
```

**Play first 4** starts the rhythm. Tap **Tap click 5** or press Space
when you expect the ending. You can also use **Predict click 5** without
tapping. **Reveal actual click** shows the signed difference and enables
both replays. **Largest miss** uses the current whale filter. **Tap your
own rhythm** takes four new taps and plays an estimated ending.

## Portable copy and checks

Use Node 22 or later. Give the exporter a fixed split and the exploratory
refits from the same run. It checks the model against the exported
predictions and the observations against the sealed load artifact.
The output must be a new file outside the repository.

```sh
export CODA_RESULTS="$HOME/Downloads/Rosetta-Coda/coda-results-gpu.json"
export CODA_CV="$HOME/Downloads/Rosetta-Coda/coda-cross-validation-gpu.json"
node --test tests/decoder*.test.mjs
node demo/decoder/standalone.mjs "$CODA_RESULTS" "$CODA_CV" "$HOME/Downloads/Rosetta-Coda.html"
```

Open the HTML directly. It includes the two evaluation views, model
weights and test examples. Keep it local. The separate duration study
and evidence explorer remain on the repository site. The exploratory
refits reuse the corpus and do not constitute an independent replication.

## Listening across two speakers

The separate Spanish listening page uses two handpicked excerpts from the
[dialogue CSV](https://github.com/pratyushasharma/sw-combinatoriality/blob/7228c8eed2cc27ddd23b74c51aeccec9d762389e/data/sperm-whale-dialogues.csv)
published with [Sharma et al. (2024)](https://doi.org/10.1038/s41467-024-47221-8).
Save the raw file as `external/sw-combinatoriality/data/sperm-whale-dialogues.csv`.
The builder checks its SHA-256 and writes a new local HTML file.

```sh
python -m scripts.build_listening "$HOME/Downloads/Escuchar-dos-cachalotes.html"
python -m pytest -q tests/test_listening.py
```

The two scenes use CSV lines 210 through 213 and 279 through 282, counting
the header as line 1. Each group contains four five-click codas. The shaded
interval runs between the last click of one coda and the first click of the
next. Its sign distinguishes a gap from an overlap. Speaker labels are local
to each scene. Solo playback skips initial silence and preserves timing
within the selected track. The pulses share a synthetic timbre.

These examples illustrate a contrast. They cannot establish the frequency
of coordination, whether one animal answered the other, or what either
intended. Keep the generated file local. The release data and the fifth-click
evaluation are independent of this listening page.

## A documented life in Unit A

The Spanish field story follows Lady Oracle, ID 5712. It uses the seven
three-click codas from April 24, 2016 in the frozen SPEC-002 release.
They are played separately as synthetic pulses. The 2022 resting observation
and the 2023 birth were recorded years later.

The second player uses the first eight automatic coda annotations from
CETI23-277, rows 3 to 10 of the birth study's supplementary workbook.
It interprets TfS as a file-relative onset in seconds and ICI as successive
intervals in seconds. All 35 clicks share one clock starting at the first
click. Solo mode removes only the selected row's initial delay. Rows identify
codas. SegmentWhale is not a catalogue ID. The [field log and movie captions](https://pmc-oa-opendata.s3.amazonaws.com/PMC13022504.1/41598_2025_27438_MOESM9_ESM.docx)
describe a turn by Lady Oracle in movie S5. They do not tie this recording
to that moment or identify its callers. A gap in the annotation doesn't
establish silence in the water.

The offline, noncommercial readings embed unmodified figures 1 and 5 from
[Aluma et al. (2026)](https://doi.org/10.1038/s41598-025-27438-3),
© The Authors 2025, [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/).
Keep the photographs in the ignored local directory. For the independent
CSV check, save the [source CSV](https://github.com/pratyushasharma/sw-combinatoriality/blob/7228c8eed2cc27ddd23b74c51aeccec9d762389e/data/DominicaCodas.csv)
under `external/sw-combinatoriality/data/`.

```sh
sources=artifacts/runs/story-lady-oracle
mkdir -p "$sources"
for file in Fig1_HTML.jpg Fig5_HTML.jpg MOESM1_ESM.xlsx; do
  name="41598_2025_27438_$file"
  curl -fsSL "https://pmc-oa-opendata.s3.amazonaws.com/PMC13022504.1/$name" -o "$sources/$name"
done
out=$(mktemp -d)
python -m scripts.build_story "$out/Lectura-A.html" --sources "$sources"
python -m scripts.build_story "$out/Lectura-B.html" --sources "$sources" --by-number
python -m scripts.build_story "$out/Lectura-C.html" --sources "$sources" --field-notes
python -m scripts.audit_birth "$sources" > "$out/annotation-inventory.json"
python -m pytest -q tests/test_story.py
```

A and C compare storytelling with field notes using the same name. A and B
vary only the focal whale's label before the sources. Both identifiers
appear in the expandable evidence section. Ask each consenting reader to
read one version and answer the same open question before opening that
section. The pages collect nothing. A stated choice in a hypothetical scene
cannot establish empathy, real behavior or an animal's preferences.

The inventory counts a five-click row only when the first four intervals
are positive and the remaining fields are zero. It flags equal recording,
TfS and interval values across rows, preserving each row and SegmentWhale
label for review. Such matches are not proof of duplicated calls. The
seventeen recordings come from one encounter. The inventory neither fits
a model nor changes the existing evaluation.

## Follow Lady Oracle's rhythms

Open `/marea/` on the local server or follow **Lady Oracle · ES** from the
decoder. The seven three-click codas come from rows 8241–8247 of the Dominica
file. The browser plays synthetic pulses at the annotated times. These are
separate from the five-click prediction task. The later family observations
provide context and do not establish what a coda meant.

- **Historia** shows a species illustration and a simulated 3D surface.
  Each click starts a ripple. Its size, speed and position are artistic choices.
  Pause the waves or use the system setting for reduced motion.
- **Comparar** plots all seven codas on the same 350 ms axis. Pin one with
  **Fijar coda**, then select another to see the change in each interval.
  Positive values mean longer gaps in the selected coda.
- **Tocar** turns that axis upright. Tap a string, drag sideways or use keys
  1 through 7. Changing views stops playback and keeps the selection and speed.

The optional story soundtrack is the original 30-second Lyria instrumental
*Luz de fondo, miniatura*. The sea sound is filtered noise generated locally.
Both start off. Playing a coda, opening a dialog, switching views, hiding
the page or pressing Escape silences them until explicitly restarted.

### Build and test the offline edition

Build beside `Relato-01/Lectura-A.html`, `Escuchar-dos-cachalotes.html` and
`demo/index.html`. The builder checks the timings against the field story,
embeds the illustration, music and player, and refuses to overwrite a file.
Keep those three relative paths when moving the folder.

```sh
python -m scripts.build_studio "$HOME/Downloads/Rosetta-Coda/index.html"
python -m pytest -q tests/test_studio.py
node --test tests/marea.test.mjs
```

In a Web Audio browser, run `tests/studio.browser.js` on each edition at
320 px and desktop width. It checks all 126 scheduled onsets across the
three views and two speeds, then checks playback with a reference pinned.
