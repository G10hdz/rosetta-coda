"""Build the offline Marea site alongside the three existing readings."""

import argparse
import base64
import json
import os
import re
from pathlib import Path

from scripts.build_story import ROOT, oracle_codas

STUDIO = ROOT / "marea"
LINKS = ("Relato-01/Lectura-A.html", "Escuchar-dos-cachalotes.html", "demo/index.html")


def data_uri(name: str, mime: str) -> str:
    return f"data:{mime};base64," + base64.b64encode((STUDIO / name).read_bytes()).decode("ascii")


def render() -> str:
    page = (STUDIO / "index.html").read_text(encoding="utf-8")
    records = re.search(r'<script id="codas" type="application/json">(.*?)</script>', page, re.S)
    if not records or json.loads(records[1]) != oracle_codas():
        raise ValueError("Marea must match the seven verified records in the field story")
    css = (STUDIO / "studio.css").read_text(encoding="utf-8")
    modules = [ROOT / "demo/decoder/audio.mjs", STUDIO / "sea.mjs", STUDIO / "ambience.mjs"]
    code = "\n".join(path.read_text(encoding="utf-8") for path in modules)
    app = re.sub(
        r"^import .+;$", "", (STUDIO / "studio.mjs").read_text(encoding="utf-8"), flags=re.M
    )
    start = page.index('<div class="references" id="sources">')
    page = (
        page[:start]
        + f'<a href="{LINKS[0]}#evidence">Consultar fuentes</a>\n'
        + page[page.index("</dialog>", start) :]
    )
    replacements = {
        "img-src 'self' data:; style-src 'self'; script-src 'self'; media-src 'self';": "img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; media-src data:;",
        '<link rel="stylesheet" href="/marea/studio.css">': f"<style>{css}</style>",
        '<script type="module" src="/marea/studio.mjs"></script>': f'<script type="module">\n{code}\n{app}</script>',
        "/marea/cachalotes.png": data_uri("cachalotes.png", "image/png"),
        "/marea/luz-de-fondo.mp3": data_uri("luz-de-fondo.mp3", "audio/mpeg"),
        "<!-- listening -->": f'<a href="{LINKS[1]}"><span>Escucha a dos cachalotes</span>'
        '<svg aria-hidden="true"><use href="#right"/></svg></a>',
        "<!-- long reading -->": f'<a href="{LINKS[0]}">Relato completo y fotografías</a>',
        'href="/#decoder"': f'href="{LINKS[2]}"',
    }
    for marker, body in replacements.items():
        if page.count(marker) != 1:
            raise ValueError(f"Missing or repeated asset slot {marker}")
        page = page.replace(marker, body)
    return page


def build(target: Path) -> None:
    if target.resolve().is_relative_to(ROOT):
        raise ValueError("Build the offline site outside the repository")
    for link in LINKS:
        if not (target.parent / link).is_file():
            raise FileNotFoundError(f"Missing reading next to the site: {link}")
    html = render()
    with os.fdopen(
        os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w", encoding="utf-8"
    ) as out:
        out.write(html)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    build(parser.parse_args().output)
