import base64
import csv
import json
import re
from decimal import Decimal

import pytest

from scripts.audit_birth import inventory
from scripts.build_story import ANNOTATIONS, ROOT, birth_codas, build, oracle_codas

FIGURES = ROOT / "artifacts/runs/story-lady-oracle"
DATA = ROOT / "external/sw-combinatoriality/data/DominicaCodas.csv"


def test_seven_resolved_codas_use_cumulative_click_times():
    calls = oracle_codas()
    assert [c["id"] for c in calls] == [f"dominica:{n}" for n in range(8393, 8400)]
    assert [c["row"] for c in calls] == list(range(8241, 8248))
    assert all(len(c["ms"]) == 3 and 0 == c["ms"][0] < c["ms"][1] < c["ms"][2] < 350 for c in calls)
    assert calls[0]["ms"] == [0, 196.472, 298.584]
    assert calls[-1]["ms"] == [0, 216.4649, 330.8464]


def test_story_rejects_unverified_figures_and_output_in_repo(tmp_path):
    target = tmp_path / "story.html"
    (tmp_path / "41598_2025_27438_Fig1_HTML.jpg").write_bytes(b"unverified")
    with pytest.raises(ValueError, match="Unexpected version"):
        build(target, tmp_path)
    assert not target.exists()
    with pytest.raises(ValueError, match="outside"):
        build(ROOT / "index.html", tmp_path)
    (tmp_path / ANNOTATIONS).write_bytes(b"unverified")
    with pytest.raises(ValueError, match="Unexpected version"):
        birth_codas(tmp_path)


@pytest.mark.skipif(not (FIGURES / ANNOTATIONS).is_file(), reason="Local birth workbook required")
def test_inventory_flags_matching_timings_without_discarding_labels():
    result = inventory(FIGURES)
    assert result["recordings"] == 17
    assert result["annotated_codas"] == 5731
    assert result["clicks_from_positive_intervals"] == 31364
    assert result["noncontiguous_or_negative_ici_rows"] == [899, 3124, 3547]
    assert result["five_click_rows"] == 4633
    assert result["distinct_five_click_timings"] == 4587
    groups = result["matching_recording_tfs_and_four_intervals"]
    assert len(groups) == result["repeated_timing_groups"] == 41
    assert sum(len(g["annotations"]) - 1 for g in groups) == 46
    assert groups[0]["annotations"] == [
        {"row": 158, "segment_whale": "3"},
        {"row": 159, "segment_whale": "4"},
    ]


@pytest.mark.skipif(
    not DATA.is_file()
    or not (FIGURES / ANNOTATIONS).is_file()
    or not (FIGURES / "41598_2025_27438_Fig5_HTML.jpg").is_file(),
    reason="Requires the local CSV, annotations and original photographs, see docs/decoder.md",
)
def test_local_readings_share_evidence_question_and_playback(tmp_path):
    target = tmp_path / "story.html"
    build(target, FIGURES)
    with pytest.raises(FileExistsError):
        build(target, FIGURES, by_number=True)
    named = target.read_text()
    build(tmp_path / "number.html", FIGURES, by_number=True)
    numbered = (tmp_path / "number.html").read_text()
    build(tmp_path / "notes.html", FIGURES, field_notes=True)
    notes = (tmp_path / "notes.html").read_text()
    evidence = '<details id="evidence">'
    intro, sources = named.split(evidence)
    assert intro.count("Lady Oracle") == 4
    assert numbered == intro.replace("Lady Oracle", "5712") + evidence + sources
    assert "<h1>Lady Oracle</h1>" in notes and "Registro del parto" in notes
    assert "Registro del parto" not in named
    assert notes.split('<section class="reflect"')[1] == named.split('<section class="reflect"')[1]
    for page in named, numbered, notes:
        assert "default-src 'none'" in page and "<form" not in page
        assert "@@" not in page and "class Player" in page and "Pulsos sintéticos" in page
        photos = re.findall('src="data:image/jpeg;base64,([^"]+)"', page)
        assert len(photos) == 2
        for number, photo in zip((1, 5), photos, strict=True):
            original = FIGURES / f"41598_2025_27438_Fig{number}_HTML.jpg"
            assert base64.b64decode(photo, validate=True) == original.read_bytes()
    calls = json.loads(named.split("const codas = ")[1].split(";")[0])
    group = json.loads(named.split("const group = ")[1].split(";")[0])
    assert list(map(len, group)) == [5, 4, 4, 4, 5, 5, 4, 4]
    assert [c[0] for c in group] == pytest.approx(
        [0, 582.6033, 1052.3613, 1470.7083, 3461.6353, 3836.4793, 4661.2323, 4699.5393]
    )
    assert group[0][-1] > group[1][0]
    assert group[4][0] - group[3][-1] == pytest.approx(1755.094)
    assert max(c[-1] for c in group) == pytest.approx(5395.1033)
    with DATA.open(encoding="utf-8-sig", newline="") as f:
        rows = [(n, r) for n, r in enumerate(csv.DictReader(f), 2) if r["IDN"] == "5712"]
    for (n, row), coda in zip(rows, calls, strict=True):
        assert (row["Unit"], row["Date"], row["nClicks"]) == ("A", "24-04-2016", "3")
        assert n == coda["row"] and coda["id"] == "dominica:" + row["codaNUM2018"]
        first, second = Decimal(row["ICI1"]), Decimal(row["ICI2"])
        assert coda["ms"] == [0, float(first * 1000), float((first + second) * 1000)]
