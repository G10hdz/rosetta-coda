"""Regression checks for an optional PyTorch training experiment."""

import math

import pytest

torch = pytest.importorskip("torch")
from scripts import train_coda as coda  # noqa: E402


@pytest.fixture(scope="module")
def data():
    torch.set_num_threads(1)
    return coda.load_records()


def test_groups_disjoint_and_duplicates_removed(data):
    groups = coda.partition(data)
    assert [len(rows) for rows in groups.values()] == [1311, 402, 451]
    animals = [{r["whale_id"] for r in rows} for rows in groups.values()]
    assert len(set.union(*animals)) == sum(map(len, animals)) == 29
    gaps = [tuple(r["icis_s"]) for rows in groups.values() for r in rows]
    assert len(set(gaps)) == len(gaps)


def test_unseen_target_changes_neither_fit_nor_prediction(data):
    result = coda.train(data, "cpu")
    first = result["examples"][0]
    changed = [
        dict(r, icis_s=r["icis_s"][:3] + [0.9]) if r["coda_id"] == first["coda_id"] else r
        for r in data
    ]
    again = coda.train(changed, "cpu")
    assert result["model"] == again["model"]
    assert result["calibration"] == again["calibration"]
    assert first["actual_ms"] != again["examples"][0]["actual_ms"]
    assert first["predicted_ms"] == again["examples"][0]["predicted_ms"]


def test_saved_model_matches_every_held_out_coda(data):
    result = coda.train(data, "cpu")
    model = result["model"]
    for row in result["examples"]:
        x = [(v - model["input_center_ms"]) / model["scale_ms"] for v in row["prefix_ms"]]
        for i, layer in enumerate(model["layers"]):
            x = [
                sum(a * b for a, b in zip(w, x, strict=True)) + bias
                for w, bias in zip(layer["weight"], layer["bias"], strict=True)
            ]
            if i < len(model["layers"]) - 1:
                x = [max(0, value) for value in x]
        prediction = max(0, row["prefix_ms"][-1] + model["scale_ms"] * x[0])
        assert math.isclose(prediction, row["predicted_ms"], abs_tol=0.001)


def test_each_fold_holds_out_exactly_one_whale(data, monkeypatch):
    seen = []
    original_fit = coda.fit
    original_predict = coda.predict

    def fit(rows, device):
        seen.append({r["whale_id"] for r in rows})
        return original_fit(rows, device)

    def predict(rows, *args):
        held = {r["whale_id"] for r in rows}
        assert len(seen[-1]) == 28 and len(held) == 1 and held.isdisjoint(seen[-1])
        return original_predict(rows, *args)

    monkeypatch.setattr(coda, "fit", fit)
    monkeypatch.setattr(coda, "predict", predict)
    result = coda.cross_validate(data, "cpu")
    assert len(seen) == len({frozenset(group) for group in seen}) == 29
    scores = result["by_whale"].values()
    assert sum(r["n"] for r in scores) == result["n"] == 2164
    for model, metrics in result["summary"].items():
        key = model + "_mae_ms"
        assert metrics["per_whale_mae_ms"] == pytest.approx(sum(s[key] for s in scores) / 29)
        assert metrics["per_coda_mae_ms"] == pytest.approx(
            sum(s[key] * s["n"] for s in scores) / 2164
        )
