"""Predict the final inter-click gap in a known five-click coda, not its meaning."""

import hashlib
import json
import os
import urllib.request
from pathlib import Path

import torch
from torch import nn

SOURCE = "artifacts/release/spec-002-load.json"
REV = "158ea481d0066ca56f08c392bfb21fe3ce1a6ceb"
DIGEST = "63aee76d2e5ac013e74c437d26bb274b28f7459fb339f9c83e01f98417ad08f1"
TEST = {"5560", "5987", "6052", "5130", "5563", "5133"}
CAL = {"5727", "5981", "5562", "5719", "5125", "6069"}
SEED = 20261228
# Both occurrences of each exact duplicate in the pinned release. Keep exclusions
# fixed so changing a held-out gap cannot add/remove an example from training.
EXCLUDED = {"dominica:1112", "dominica:1125", "dominica:3381", "dominica:3386"}


def load_records():
    if Path(SOURCE).exists():
        raw = Path(SOURCE).read_bytes()
    else:
        url = f"https://raw.githubusercontent.com/G10hdz/rosetta-coda/{REV}/{SOURCE}"
        with urllib.request.urlopen(url, timeout=45) as stream:
            raw = stream.read()
    if hashlib.sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Unexpected data revision")
    return json.loads(raw)["records"]


def partition(records):
    eligible = [
        r
        for r in records
        if r["identity_status"] == "resolved" and r["whale_id"] and r["click_count"] == 5
    ]
    groups = {"train": [], "calibration": [], "test": []}
    for r in eligible:
        gaps = r["icis_s"]
        if len(gaps) != 4 or not all(0 < x < float("inf") for x in gaps):
            raise ValueError(r["coda_id"])
        if r["coda_id"] in EXCLUDED:
            continue
        whale = r["whale_id"]
        split = "test" if whale in TEST else "calibration" if whale in CAL else "train"
        groups[split].append(r)
    return groups


def arrays(rows, device):
    gaps = torch.tensor([r["icis_s"] for r in rows], device=device, dtype=torch.float32) * 1000
    return (gaps[:, :3] - 250) / 100, gaps[:, 3]


def fit(rows, device):
    x, y = arrays(rows, device)
    residual = (y - (250 + 100 * x[:, 2])) / 100
    linear = torch.linalg.lstsq(
        torch.cat([x, torch.ones_like(x[:, :1])], 1), residual, driver="gels"
    ).solution
    torch.manual_seed(SEED)
    net = nn.Sequential(nn.Linear(3, 32), nn.ReLU(), nn.Linear(32, 16), nn.ReLU(), nn.Linear(16, 1))
    net.to(device)
    opt = torch.optim.Adam(net.parameters(), lr=0.006)
    for _ in range(350):
        opt.zero_grad()
        loss = nn.functional.smooth_l1_loss(net(x).flatten(), residual, beta=0.1)
        loss.backward()
        opt.step()
    return linear, net.eval()


@torch.inference_mode()
def predict(rows, device, linear, net):
    x, y = arrays(rows, device)
    last = 250 + 100 * x[:, 2]
    preds = {
        "baseline": last,
        "linear": (last + 100 * (x @ linear[:3] + linear[3])).clamp_min(0),
        "mlp": (last + 100 * net(x).flatten()).clamp_min(0),
    }
    return {k: v.cpu().tolist() for k, v in preds.items()}, {
        k: (v - y).abs().cpu() for k, v in preds.items()
    }


def train(records, device):
    groups = partition(records)
    train_rows, cal, test = (groups[k] for k in ("train", "calibration", "test"))
    linear, net = fit(train_rows, device)
    _, cal_errors = predict(cal, device, linear, net)
    q90 = torch.quantile(cal_errors["mlp"], 0.9, interpolation="higher").item()
    predictions, errors = predict(test, device, linear, net)
    individuals = sorted({r["whale_id"] for r in test})
    by_whale = {}
    for whale in individuals:
        mask = [r["whale_id"] == whale for r in test]
        by_whale[whale] = {
            "n": sum(mask),
            **{k + "_mae_ms": v[mask].mean().item() for k, v in errors.items()},
        }
    examples = [
        {
            "coda_id": r["coda_id"],
            "whale_id": r["whale_id"],
            "prefix_ms": [t * 1000 for t in r["icis_s"][:3]],
            "actual_ms": r["icis_s"][3] * 1000,
            "predicted_ms": predictions["mlp"][i],
            "linear_ms": predictions["linear"][i],
            "baseline_ms": predictions["baseline"][i],
        }
        for i, r in enumerate(test)
    ]
    return {
        "task": "Predict the fourth gap given three gaps, conditional on five clicks",
        "source_sha256": DIGEST,
        "source_commit": REV,
        "seed": SEED,
        "device": torch.cuda.get_device_name(0) if device == "cuda" else "cpu",
        "torch_version": str(torch.__version__),
        "splits": {
            k: {"n": len(rows), "whale_ids": sorted({r["whale_id"] for r in rows})}
            for k, rows in groups.items()
        },
        "n": len(test),
        "whales": len(individuals),
        **{k + "_mae_ms": v.mean().item() for k, v in errors.items()},
        "calibration": {"abs_error_p90_ms": q90, "n": len(cal)},
        "test_fraction_within_p90": (errors["mlp"] <= q90).float().mean().item(),
        "by_whale": by_whale,
        "examples": examples,
        "linear_residual_coefficients": linear.tolist(),
        "model": {
            "input_center_ms": 250,
            "scale_ms": 100,
            "layers": [
                {"weight": m.weight.detach().tolist(), "bias": m.bias.detach().tolist()}
                for m in net
                if isinstance(m, nn.Linear)
            ],
        },
    }


def cross_validate(records, device):
    """Exploratory leave-one-whale-out refits. Never replace the held-out model."""
    rows = [row for group in partition(records).values() for row in group]
    by_whale = {}
    for whale in sorted({r["whale_id"] for r in rows}):
        training = [r for r in rows if r["whale_id"] != whale]
        held = [r for r in rows if r["whale_id"] == whale]
        _, errors = predict(held, device, *fit(training, device))
        by_whale[whale] = {
            "n": len(held),
            **{k + "_mae_ms": v.mean().item() for k, v in errors.items()},
        }
    summary = {}
    for model in ("baseline", "linear", "mlp"):
        key = model + "_mae_ms"
        scores = by_whale.values()
        summary[model] = {
            "per_coda_mae_ms": sum(s["n"] * s[key] for s in scores) / len(rows),
            "per_whale_mae_ms": sum(s[key] for s in scores) / len(by_whale),
            "wins_vs_baseline": sum(s[key] < s["baseline_mae_ms"] for s in scores),
        }
    return {
        "task": "Exploratory leave-one-whale-out evaluation of the same fixed recipe",
        "source_sha256": DIGEST,
        "seed": SEED,
        "device": torch.cuda.get_device_name(0) if device == "cuda" else "cpu",
        "torch_version": str(torch.__version__),
        "n": len(rows),
        "whales": len(by_whale),
        "summary": summary,
        "by_whale": by_whale,
    }


if __name__ == "__main__":
    os.environ.setdefault("CUBLAS_WORKSPACE_CONFIG", ":4096:8")
    torch.use_deterministic_algorithms(True)
    torch.set_num_threads(1)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    if os.environ.get("REQUIRE_GPU") == "1" and device != "cuda":
        raise SystemExit("GPU required but unavailable")
    records = load_records()
    result = train(records, device)
    path = Path("artifacts/model/coda-results.json")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(result, allow_nan=False, indent=2) + "\n")
    print({k: v for k, v in result.items() if k not in ("examples", "model", "by_whale")})
    cv = cross_validate(records, device)
    path.with_name("coda-cross-validation.json").write_text(
        json.dumps(cv, allow_nan=False, indent=2) + "\n"
    )
    print(cv["summary"])
