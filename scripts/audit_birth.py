"""Inventory five-click timing annotations from the single 2023 birth encounter."""

import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path

from scripts.build_story import ANNOTATIONS_SHA, birth_rows


def inventory(sources: Path) -> dict:
    recordings = Counter()
    five = Counter()
    matches = defaultdict(list)
    irregular = []
    clicks = 0
    for item in birth_rows(sources):
        recordings[item.recording] += 1
        positive = tuple(t for t in item.intervals if t > 0)
        clicks += 1 + len(positive)
        if min(item.intervals) < 0 or positive != item.intervals[: len(positive)]:
            irregular.append(item.row)
            continue
        if len(positive) == 4:
            five[item.recording] += 1
            key = item.recording, item.onset, positive
            matches[key].append({"row": item.row, "segment_whale": item.label})
    repeated = [
        {"recording": rec, "tfs": str(onset), "annotations": rows}
        for (rec, onset, _), rows in matches.items()
        if len(rows) > 1
    ]
    return {
        "source_sha256": ANNOTATIONS_SHA,
        "encounters": 1,
        "recordings": len(recordings),
        "annotated_codas": sum(recordings.values()),
        "clicks_from_positive_intervals": clicks,
        "noncontiguous_or_negative_ici_rows": irregular,
        "five_click_rows": sum(five.values()),
        "distinct_five_click_timings": len(matches),
        "repeated_timing_groups": len(repeated),
        "by_recording": {
            rec: {"codas": count, "five_click_rows": five[rec]} for rec, count in recordings.items()
        },
        "matching_recording_tfs_and_four_intervals": repeated,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources", type=Path)
    print(json.dumps(inventory(parser.parse_args().sources), indent=2))
