import csv
import json
from decimal import Decimal
from itertools import accumulate

import pytest

from scripts.build_listening import DATA, ROOT, build


def test_listening_does_not_export_unverified_data(tmp_path):
    target = tmp_path / "listening.html"
    with pytest.raises(ValueError, match="inspected CSV"):
        build(target, ROOT / "external/sw-combinatoriality/data/DominicaCodas.csv")
    assert not target.exists()
    with pytest.raises(ValueError, match="outside"):
        build(ROOT / "index.html")


@pytest.mark.skipif(not DATA.is_file(), reason="Local dialogue CSV required, see docs/decoder.md")
def test_listening_replays_reported_intervals_without_overwriting(tmp_path):
    target = tmp_path / "listening.html"
    build(target)
    html = target.read_text()
    with pytest.raises(FileExistsError):
        build(target)
    assert target.read_text() == html
    assert "default-src 'none'" in html
    assert "class Player" in html and "/*PLAYER*/" not in html
    scenes, _ = json.JSONDecoder().raw_decode(html.split("const scenes = ", 1)[1])
    with DATA.open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    assert len(scenes) == 2
    for scene, line, gap in zip(scenes, (210, 279), (121, -239), strict=True):
        calls = scene["calls"]
        assert [c["line"] for c in calls] == list(range(line, line + 4))
        for c in calls:
            row = rows[c["line"] - 2]
            assert row["REC"] == scene["rec"]
            assert row["Whale"] == {"A": "1", "B": "2"}[c["who"]]
            gaps = (Decimal(row[f"ICI{i}"]) for i in range(1, 5))
            offsets = accumulate(gaps, initial=Decimal(row["TsTo"]) - Decimal(scene["origin"]))
            assert c["times"] == [float(t * 1000) for t in offsets]
        a, b = calls[scene["pair"] : scene["pair"] + 2]
        assert round(b["times"][0] - a["times"][-1]) == gap
