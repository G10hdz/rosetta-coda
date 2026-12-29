# Rosetta Coda

[![Python 3.11+](https://img.shields.io/badge/python-3.11+-blue.svg)](https://www.python.org/downloads/)
[![Ruff](https://img.shields.io/badge/code%20style-ruff-000000.svg)](https://github.com/astral-sh/ruff)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Deployed](https://img.shields.io/badge/site-rosetta--coda.vercel.app-0aa)](https://rosetta-coda.vercel.app)

**Phonological hypothesis instrument for sperm-whale codas.**

Rosetta Coda is a local-first research instrument for generating falsifiable phonological hypotheses about sperm-whale vocalisations (codas). It is **not** a translator: there is no semantic ground truth. Every transformation is reproducible from immutable inputs, versioned code, configuration, and model identifiers.

## Why we listen

Our goal is to help secure recognition of the consciousness and intelligence
of other animals, including cetaceans and elephants, and their right to make
choices about their lives and surroundings. Treating them as individuals
with interests of their own should never depend on our ability to translate
their signals.

We want to understand what sperm whales communicate to each other before
trying to communicate with them. Our first question is whether hearing one
whale's rhythm helps predict when another starts a coda. We will compare
that prediction with one based on the second whale's own recent timing,
using separate recordings and a control that shifts the two sequences out
of alignment. Even a reliable timing effect would leave the meaning open.
To study a preference we would also need observations of the choices
available to the animal and what it did, including when it disengaged.

---

## Fifth-click results

How long is the gap between the fourth and fifth clicks of a known five-click
coda? The neural net averaged 9.70 ms of error across 451 test codas, versus
15.02 ms for repeating the previous gap. Giving each of the six whales equal
weight reverses the ranking. One whale contributed 255 codas.

Explore the [errors by whale](results/fifth-click-errors.csv) and
[451 predictions with source keys](results/fifth-click-predictions.csv).
The [results guide](results/README.md) explains how to verify the numbers
and why timing alone cannot tell us what the whales meant.

## Overview

Sperm whales produce rhythmic click patterns called *codas*. Rosetta Coda provides a reproducible pipeline to:

- **Ingest** metadata and optional audio into canonical, validated records
- **Cohort** individuals by identity resolution status (resolved / unresolved)
- **Normalize** per-whale timing baselines with z-scores
- **Gate** against preregistered published results before further analysis
- **Extract** deterministic phonological features (rhythm, tempo, ornament, rubato)
- **Generate** falsifiable, evidence-grounded hypotheses via structured LLM calls
- **Assemble** citable reports with explicit uncertainty and limitations

All stages produce immutable JSON/JSONL artifacts with content-hash manifests for full auditability.

## Repository structure

```
rosetta-coda/
  contracts/       # Pydantic models and exported JSON Schema
  data/            # Metadata loaders, validation, provenance
  analysis/        # Normalization, statistical gates, held-out calibration
  detector/        # Optional WAV click/coda detection
  phonology/       # Timing extraction + deterministic feature engine
  interpretation/  # Analyst adapter + ranked, falsifiable hypotheses
  reporting/       # Citable report.json / report.md assembly
  api/             # Local read-only artifact API (FastAPI)
  demo/            # SPEC-004 gate demo (static)
  research/        # Research console over the sealed release (static)
  artifacts/       # gates/, demo/, release/ (content-addressed)
  specs/           # Accepted implementation contracts
  tests/           # Unit, integration, golden, and fixture tests
```

## Quick start

```bash
uv sync --all-extras
uv run pytest
```

Requires Python 3.11+ and [uv](https://docs.astral.sh/uv/).

### Full pipeline

```bash
export ROSETTA_API_KEY="..."   # DeepSeek-compatible key; omit for --no-model
uv run python -m scripts.run_pipeline            # all stages into artifacts/runs/
uv run python -m scripts.run_pipeline --no-model # deterministic stages only
```

Each invocation writes to a new directory under `artifacts/runs/`. Compare
the evidence hashes across runs. New hypotheses use only the fit whales.

### Sealed release and replay

`artifacts/release/` is the golden run, pinned by sha256 in
`artifacts/release/manifest.json`. Verify it end-to-end:

```bash
uv run python -m scripts.replay_release
```

See [REPRODUCE.md](REPRODUCE.md) for the replay boundary and the known
checksum differences on macOS arm64 and Linux x86-64.

### Local research API

```bash
uv run uvicorn api.app:app --port 8787
# GET /v1/runs, /v1/runs/{id}/codas, /v1/runs/{id}/artifacts/{name}, SSE events
```

The API is read-only over `artifacts/runs/`: local use only; the public
deployment serves static artifacts instead of a live endpoint.

### Site and deployment status

The [live site](https://rosetta-coda.vercel.app) still serves the previous
release. Automatic Vercel builds for `main` and the two review branches
are paused in `vercel.json`. The routes below describe this revision.

- `/`: fifth-click instrument with the SPEC-004 duration study below
- `/marea/`: Lady Oracle's seven rhythms in Spanish
- `/evidence`: citable paper over `artifacts/release/` (gate, contrasts, time-time plot, hypotheses, calibration, report)
- `/research`: redirects to `/evidence`
- `/demo`: redirects to `/`
- `/artifacts/`: immutable JSON artifacts, served with immutable caching

### Demo site (local preview)

Serve the repository root on loopback. The decoder opens local files in
the browser. The [evidence page](research/index.html) shows aggregate errors,
links to both CSVs and the historical duration study.

```bash
python3 -m http.server 8000 --bind 127.0.0.1
# then open http://127.0.0.1:8000/
```

Follow **Lady Oracle · ES** or open `/marea/` to hear seven annotated
three-click rhythms, compare their intervals and explore a family history
in Spanish. See [the offline edition](docs/decoder.md#build-and-test-the-offline-edition)
to use the same instrument without a server.

The hypothesis panel renders a real, schema-validated model output when
`artifacts/demo/hypothesis.json` exists and the demo manifest flags it;
otherwise it shows a clearly labelled **Preview** mock (never presented as a
model call). The player labels synthetic pulses and keeps the optional
story soundtrack separate from playback of the measured rhythms.

### Structured hypothesis demo (optional)

After the deterministic reproduction gate passes, generate one structured,
falsifiable hypothesis over that frozen evidence via any OpenAI-compatible
endpoint (default: DeepSeek; see [docs/model-provider-research.md](docs/model-provider-research.md)):

```bash
export ROSETTA_API_KEY="..."          # or OPENAI_API_KEY
export ROSETTA_BASE_URL="https://api.deepseek.com"   # optional; this is the default
export ROSETTA_MODEL="deepseek-chat"                 # optional
uv run python -m scripts.run_hypothesis_demo
# writes artifacts/demo/hypothesis.json; the manifest flag ships set
```

The model is never used for measurements and may not make translation or
semantic claims. Its output cites exact JSON evidence paths and includes
alternatives, falsifiers, uncertainty, and limitations.

## Principles

1. **No semantic claims.** Never emit claims of meaning or intent.
2. **Deterministic science first.** Extraction, statistics, and features are pure code. LLMs only propose hypotheses over frozen evidence.
3. **Evidence trace, not chain-of-thought.** Every hypothesis includes explicit evidence references, alternatives, uncertainty labels, and falsifiers.
4. **Gates before analysis.** No downstream stage runs until the preregistered reproduction gate passes.
5. **Immutable artifacts.** Every run produces content-addressed, versioned artifacts.

## Status

SPECs 000-013 are implemented. The historical model stage ran once against
frozen evidence and is hash-sealed in `artifacts/release/`. Its analyst saw
the reserved whale. See the [split audit](docs/acoustic-evaluation.md),
[roadmap](docs/roadmap.md) and
[architecture](docs/architecture.md).

## Community

- [Contributing](CONTRIBUTING.md): setup, spec workflow, PR conventions
- [Code of conduct](CODE_OF_CONDUCT.md)
- [Security policy](SECURITY.md): how to report vulnerabilities
- [Changelog](CHANGELOG.md)
- [Citing this work](CITATION.cff): GitHub renders a "Cite this repository" panel from this file
- License: [MIT](LICENSE)

---

## Rosetta Coda

Instrumento de hipótesis fonológicas para codas de cachalotes.

Rosetta Coda es un instrumento de investigación local-first para generar hipótesis fonológicas falseables sobre las vocalizaciones (codas) de cachalotes. **No** es un traductor: no existe una verdad semántica de referencia. Cada transformación es reproducible a partir de entradas inmutables, código versionado, configuración e identificadores de modelo.

### Por qué escuchamos

Queremos que se reconozcan la conciencia y la inteligencia de otros animales,
entre ellos los cetáceos y los elefantes, y su derecho a decidir sobre su
vida y su entorno. Dejar de tratarlos como objetos y respetar sus intereses
es algo que podemos hacer aunque no logremos entender sus señales.

Para comunicarnos con los cachalotes, primero queremos entender qué se
comunican entre ellos. Empezamos con una pregunta concreta. ¿Conocer el
ritmo de un cachalote ayuda a predecir cuándo otro iniciará una coda?
Compararemos esa predicción con la que se obtiene usando solo el ritmo
reciente del segundo. Reservaremos grabaciones independientes y repetiremos
la prueba desplazando una secuencia en el tiempo. Incluso si encontramos
coordinación, el significado seguirá abierto. Para estudiar una preferencia
también hace falta observar qué opciones tenía el animal y cuál eligió,
incluidas las ocasiones en que se retiró.

### Resumen

Los cachalotes producen patrones rítmicos de clics llamados *codas*. Rosetta Coda ofrece un pipeline reproducible para:

- **Ingerir** metadatos y audio opcional en registros canónicos validados
- **Cohortar** individuos por estado de resolución de identidad (resuelto / no resuelto)
- **Normalizar** líneas base temporales por individuo con z-scores
- **Gatear** contra resultados publicados preregistrados antes de análisis posteriores
- **Extraer** características fonológicas deterministas (ritmo, tempo, ornamento, rubato)
- **Generar** hipótesis falseables basadas en evidencia mediante llamadas estructuradas a LLMs
- **Ensamblar** informes citables con incertidumbre y limitaciones explícitas

Todas las etapas producen artefactos JSON/JSONL inmutables con manifiestos de hash de contenido para auditoría completa.

### Inicio rápido

```bash
uv sync --all-extras
uv run pytest
```

Requiere Python 3.11+ y [uv](https://docs.astral.sh/uv/).

### Demo de hipótesis estructurada (opcional)

Después de que pase la compuerta determinista de reproducción (endpoint
OpenAI-compatible; por defecto DeepSeek: ver
[docs/model-provider-research.md](docs/model-provider-research.md)):

```bash
export ROSETTA_API_KEY="..."
uv run python -m scripts.run_hypothesis_demo
```

El modelo no realiza mediciones ni puede hacer afirmaciones semánticas o de
traducción. Cada salida cita rutas JSON de evidencia e incluye alternativas,
falseadores, incertidumbre y limitaciones.

### Principios

1. **Sin afirmaciones semánticas.** Nunca emitir afirmaciones de significado o intención.
2. **Ciencia determinista primero.** Extracción, estadísticas y características son código puro. Los LLMs solo proponen hipótesis sobre evidencia congelada.
3. **Traza de evidencia, no cadena de pensamiento.** Cada hipótesis incluye referencias explícitas a evidencia, alternativas, etiquetas de incertidumbre y falseadores.
4. **Gates antes del análisis.** Ninguna etapa posterior se ejecuta hasta que la compuerta de reproducción preregistrada pase.
5. **Artefactos inmutables.** Cada ejecución produce artefactos versionados y direccionados por contenido.

### Estado

Las especificaciones 000 a 013 están implementadas. La corrida histórica
está sellada en `artifacts/release/` e incluía al individuo de reserva.
Las corridas nuevas separan los individuos desde el análisis. La
[versión pública](https://rosetta-coda.vercel.app) sigue en la entrega
anterior. Los despliegues automáticos de esta integración están en pausa.
Ver [roadmap](docs/roadmap.md) y [arquitectura](docs/architecture.md).
