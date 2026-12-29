"""Write derived timing estimates and individual errors after verifying both exports."""

import argparse
import csv
import json
from pathlib import Path

from scripts.verify_acoustic import verify_cross_validation, verify_predictions, verify_results

ERRORS = ("n", "baseline_mae_ms", "linear_mae_ms", "mlp_mae_ms")
ESTIMATES = ("coda_id", "whale_id", "linear_ms", "predicted_ms")


def export_tables(result: dict, cv: dict, output: Path) -> None:
    fixed = verify_results(result)
    verify_predictions(result)
    verify_cross_validation(cv, fixed)

    output.mkdir(exist_ok=True, parents=True)
    with (output / "fifth-click-errors.csv").open("w", newline="", encoding="utf-8") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(("evaluation", "whale_id", *ERRORS))
        for label, report in (("fixed", fixed), ("leave_one_out", cv)):
            for whale, scores in sorted(report["by_whale"].items()):
                writer.writerow((label, whale, *(scores[key] for key in ERRORS)))

    # Repeating the third gap would copy an observed interval into every prediction row.
    with (output / "fifth-click-predictions.csv").open("w", newline="", encoding="utf-8") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(ESTIMATES)
        for example in result["examples"]:
            writer.writerow([example[key] for key in ESTIMATES])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("results", type=Path)
    parser.add_argument("cross_validation", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    export_tables(
        json.loads(args.results.read_bytes()),
        json.loads(args.cross_validation.read_bytes()),
        args.output,
    )
