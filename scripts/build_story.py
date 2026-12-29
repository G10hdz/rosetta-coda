"""Render a local edition of the Unit A field story without uploading assets."""

import argparse
import base64
import hashlib
import json
import os
import re
from collections.abc import Iterator
from decimal import Decimal
from io import BytesIO
from itertools import accumulate
from pathlib import Path
from typing import NamedTuple
from xml.etree import ElementTree
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
CORPUS = ROOT / "artifacts/release/spec-002-load.json"
CORPUS_SHA = "63aee76d2e5ac013e74c437d26bb274b28f7459fb339f9c83e01f98417ad08f1"
ANNOTATIONS = "41598_2025_27438_MOESM1_ESM.xlsx"
ANNOTATIONS_SHA = "b186685bc3d0eee0c188c21e47a23f57044bf6b973e6759e2e2777db8ddf4625"
FIGURES = {
    1: "f2824a115d58d5c2dfe303e9e2cb0aee2b51256505a37ccd98ac0d4c6c886127",
    5: "0b8f44f624d7af8a5f29da41650549b529a9b17ac09b9ec4755a8f3c7ddb2df2",
}


def checked(path: Path, expected: str) -> bytes:
    content = path.read_bytes()
    if hashlib.sha256(content).hexdigest() != expected:
        raise ValueError(f"Unexpected version of {path.name}")
    return content


def oracle_codas() -> list[dict]:
    records = json.loads(checked(CORPUS, CORPUS_SHA), parse_float=Decimal)["records"]
    codas = []
    for r in records:
        if r["identity_status"] != "resolved" or r["whale_id"] != "5712":
            continue
        if (r["unit"], r["date"], r["click_count"]) != ("A", "2016-04-24", 3):
            raise ValueError("The story needs a new review of the source rows")
        first, second = r["icis_s"]
        if min(first, second) <= 0 or first + second != r["duration_s"]:
            raise ValueError(f"Inconsistent intervals on {r['coda_id']}")
        codas.append(
            {
                "id": r["coda_id"],
                "row": r["source_ref"]["row"],
                "ms": [0, float(first * 1000), float((first + second) * 1000)],
            }
        )
    if [c["row"] for c in codas] != list(range(8241, 8248)):
        raise ValueError("Unexpected coda selection")
    return codas


class Annotation(NamedTuple):
    row: int
    recording: str
    label: str
    onset: Decimal
    intervals: tuple[Decimal, ...]


def birth_rows(sources: Path, *, through: int | None = None) -> Iterator[Annotation]:
    """Read the pinned supplement, preserving row numbers and internal zeros."""
    raw = checked(sources / ANNOTATIONS, ANNOTATIONS_SHA)
    with ZipFile(BytesIO(raw)) as book, book.open("xl/worksheets/sheet1.xml") as sheet:
        strings = [
            "".join(s.itertext()) for s in ElementTree.fromstring(book.read("xl/sharedStrings.xml"))
        ]
        for _, row in ElementTree.iterparse(sheet):
            if not row.tag.endswith("}row"):
                continue
            number = int(row.attrib["r"])
            cells = {}
            for cell in row.findall("{*}c"):
                value = cell.findtext("{*}v")
                column = cell.attrib["r"].rstrip("0123456789")
                cells[column] = strings[int(value)] if cell.get("t") == "s" else value
            row.clear()
            if number == 2:
                fields = {name: column for column, name in cells.items()}
                intervals = [fields[f"ICI{n}"] for n in range(1, 40)]
            elif number > 2:
                yield Annotation(
                    number,
                    cells[fields["Recording"]],
                    cells[fields["SegmentWhale"]],
                    Decimal(cells[fields["TfS"]]),
                    tuple(Decimal(cells[col]) for col in intervals),
                )
            if number == through:
                break


def birth_codas(sources: Path) -> list[list[float]]:
    """Read only the initial eight calls in CETI23-277, on one shared clock."""
    rows = list(birth_rows(sources, through=10))
    start = rows[0].onset
    calls = []
    for row in rows:
        if row.recording != "CETI23-277":
            raise ValueError("Cannot mix recording clocks")
        offset = row.onset - start
        values = row.intervals
        gaps = tuple(v for v in values if v > 0)
        if offset < 0 or min(values) < 0 or gaps != values[: len(gaps)]:
            raise ValueError("Invalid onset or gap within a coda")
        calls.append([float(t * 1000) for t in accumulate(gaps, initial=offset)])
    if [len(c) for c in calls] != [5, 4, 4, 4, 5, 5, 4, 4]:
        raise ValueError("Unexpected birth recording excerpt")
    return calls


def render(sources: Path, *, by_number: bool = False, field_notes: bool = False) -> str:
    page = (HERE / "lady_oracle.es.html").read_text(encoding="utf-8")
    page = re.sub(
        r"@@PROSE@@(.*?)@@NOTES@@(.*?)@@END@@",
        r"\2" if field_notes else r"\1",
        page,
        flags=re.DOTALL,
    )
    page = page.replace("@@SUBJECT@@", "5712" if by_number else "Lady Oracle")
    for number, digest in FIGURES.items():
        raw = checked(sources / f"41598_2025_27438_Fig{number}_HTML.jpg", digest)
        page = page.replace(f"@@FIG{number}@@", base64.b64encode(raw).decode("ascii"))
    if "@@" in page:
        raise ValueError("Unresolved story template marker")
    player = (ROOT / "demo/decoder/audio.mjs").read_text(encoding="utf-8")
    data = json.dumps(oracle_codas()).replace("<", "\\u003c")
    return (
        page.replace("/*PLAYER*/", player)
        .replace("/*CODAS*/", data)
        .replace("/*GROUP*/", json.dumps(birth_codas(sources)))
    )


def build(
    target: Path, sources: Path, *, by_number: bool = False, field_notes: bool = False
) -> None:
    if target.resolve().is_relative_to(ROOT):
        raise ValueError("Keep the local story outside the repository")
    html = render(sources, by_number=by_number, field_notes=field_notes)
    with os.fdopen(
        os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w", encoding="utf-8"
    ) as out:
        out.write(html)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument(
        "--sources", type=Path, required=True, help="Local figures and audio annotation sheet"
    )
    parser.add_argument("--by-number", action="store_true")
    parser.add_argument("--field-notes", action="store_true")
    args = parser.parse_args()
    build(args.output, args.sources, by_number=args.by_number, field_notes=args.field_notes)
