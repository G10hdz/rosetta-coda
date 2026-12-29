"""Create a local listening study. Keep the source rows out of the repository."""

import argparse
import csv
import hashlib
import io
import json
import os
from decimal import Decimal
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
DATA = ROOT / "external/sw-combinatoriality/data/sperm-whale-dialogues.csv"
DIGEST = "1856c8bf915cc5ae6f928aaa2036cbbc6ad8840bb6e4f6a96aaeb96953215da2"


def excerpt(rows, line, highlighted_pair):
    # The header is CSV line 1. The selections have no overlapping neighbours.
    selected = rows[line - 2 : line + 2]
    if len({row["REC"] for row in selected}) != 1:
        raise ValueError(f"Recording boundary at line {line}")
    if [row["Whale"] for row in selected] != ["1", "2", "1", "2"]:
        raise ValueError(f"Unexpected speaker labels at line {line}")
    origin = Decimal(selected[0]["TsTo"])
    calls = []
    for i, row in enumerate(selected):
        if int(row["nClicks"]) != 5 or any(Decimal(row[f"ICI{j}"]) for j in range(5, 29)):
            raise ValueError(f"Expected five clicks on line {line + i}")
        start = Decimal(row["TsTo"])
        times = [(start - origin) * 1000]
        for j in range(1, 5):
            interval = Decimal(row[f"ICI{j}"])
            if interval <= 0:
                raise ValueError(f"Invalid gap on line {line + i}")
            times.append(times[-1] + 1000 * interval)
        if times[-1] - times[0] != 1000 * Decimal(row["Duration"]):
            raise ValueError(f"Duration mismatch on line {line + i}")
        calls.append(
            {
                "who": "A" if row["Whale"] == "1" else "B",
                "line": line + i,
                "times": list(map(float, times)),
            }
        )
    if any(a["times"][0] >= b["times"][0] for a, b in zip(calls, calls[1:])):
        raise ValueError(f"Unordered calls at line {line}")
    return {
        "rec": selected[0]["REC"],
        "origin": str(origin),
        "calls": calls,
        "pair": highlighted_pair,
    }


def build(target: Path, source: Path = DATA) -> None:
    if target.resolve().is_relative_to(ROOT):
        raise ValueError("Choose a new file outside the repository")
    raw = source.read_bytes()
    if hashlib.sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Source differs from the inspected CSV")
    rows = list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"), newline="")))
    scenes = [excerpt(rows, 210, 1), excerpt(rows, 279, 2)]
    page = (HERE / "listening.es.html").read_text()
    audio = (ROOT / "demo/decoder/audio.mjs").read_text()
    page = page.replace("/*PLAYER*/", audio)
    page = page.replace("/*SCENES*/", json.dumps(scenes).replace("<", "\\u003c"))
    page = page.replace("<!--DIGEST-->", DIGEST)
    with os.fdopen(
        os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w", encoding="utf-8"
    ) as out:
        out.write(page)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--source", type=Path, default=DATA)
    args = parser.parse_args()
    build(args.output, args.source)
