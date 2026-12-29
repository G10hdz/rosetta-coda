import base64
import json
import re

import pytest

from scripts.build_story import ROOT, oracle_codas
from scripts.build_studio import LINKS, STUDIO, build, render


def test_web_and_local_editions_share_the_seven_verified_rhythms():
    web = (STUDIO / "index.html").read_text()
    assert 'href="/marea/"' in (ROOT / "index.html").read_text()
    assert 'href="/#decoder"' in web
    for page in (web, render()):
        timings = re.findall(
            r'<script id="codas" type="application/json">(.*?)</script>', page, re.S
        )
        assert len(timings) == 1
        assert json.loads(timings[0]) == oracle_codas()
        assert 'id="sea"' in page
        assert 'id="soundtrack" preload="none"' in page and "autoplay" not in page
        for name in ["surf", "music"]:
            assert f'id="{name}" aria-pressed="false"' in page


def test_studio_keeps_one_timing_source_and_all_media_offline():
    page = render()
    assert "@@" not in page
    assert "default-src 'none'" in page and "<style>" in page
    assert "class Player" in page
    assert "import " not in page
    assert page.count("const recordings = ") == 1
    assert "Pulsos sintéticos" in page
    assert set(re.findall(r'<article id="([^"]+)"', page)) == {"marea", "tinta", "cuerdas"}
    assert set(re.findall(r'<a href="([^"#]+)"', page)) == set(LINKS)
    images = re.findall(r'<img [^>]*src="data:image/png;base64,([^"]+)"', page)
    assert len(images) == 1
    assert base64.b64decode(images[0], validate=True) == (STUDIO / "cachalotes.png").read_bytes()
    music = re.findall(r'<audio [^>]*src="data:audio/mpeg;base64,([^"]+)"', page)
    assert len(music) == 1
    assert base64.b64decode(music[0], validate=True) == (STUDIO / "luz-de-fondo.mp3").read_bytes()
    assert not re.search(r'(?:src|href)="https?://', page)
    assert "/marea/" not in page


def test_studio_stops_on_changed_timing(tmp_path, monkeypatch):
    page = (STUDIO / "index.html").read_text()
    (tmp_path / "index.html").write_text(page.replace("196.472", "196.473"))
    monkeypatch.setattr("scripts.build_studio.STUDIO", tmp_path)
    with pytest.raises(ValueError, match="verified records"):
        render()


def test_studio_never_overwrites_files_or_builds_with_missing_links(tmp_path):
    with pytest.raises(ValueError, match="outside"):
        build(ROOT / "index.html")
    output = tmp_path / "studio.html"
    with pytest.raises(FileNotFoundError, match="Missing reading"):
        build(output)
    assert not output.exists()
    for path in LINKS:
        target = tmp_path / path
        target.parent.mkdir(exist_ok=True)
        target.touch()
    build(output)
    assert output.read_text() == render()
    with pytest.raises(FileExistsError):
        build(output)
