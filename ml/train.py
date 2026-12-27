"""Reproduce the deployed coefficients, evaluation report and serving reference."""

import argparse
import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np

from dataset import ROOT, WEB, popular_films, snapshot
from evaluation import (
    BOOTSTRAP_DRAWS,
    BOOTSTRAP_SEED,
    Cohort,
    K,
    paired_interval,
    periods,
    quiz_cohort,
    rounded,
    summarize,
)
from model import SCALE, ease, gram_matrix, positive_signal, quantize, theme_scores

LAMBDAS = (100, 1_000, 10_000)
THEME_WEIGHTS = (0.005, 0.02, 0.08, 0.2)


def load_catalog():
    imdb = json.loads((ROOT / "ml" / "imdb.json").read_text())
    exported = subprocess.check_output(["node", "web/scripts/export-features.ts"], cwd=ROOT)
    rows = json.loads(exported)["rows"]
    # Preserve the client's English title order for equal scores.
    features = {row["id"]: row["weights"] for row in rows if row["id"] in imdb}
    if features.keys() != imdb.keys():
        raise ValueError("Missing or unexpected catalog features")
    return list(features), np.array(list(features.values())), imdb


def load_ratings(path, ids, imdb):
    with snapshot(path) as (ratings, links):
        if popular_films(ratings, links) != list(imdb.values()):
            raise ValueError("The training catalog does not match the reviewed snapshot")
        lookup = dict(zip(links["imdbId"], links["movieId"], strict=True))
        return periods(ratings, [lookup[imdb[key]] for key in ids])


def tune(train, cohort):
    gram = gram_matrix(train)
    trials = []
    for penalty in LAMBDAS:
        weights = quantize(ease(gram, penalty))
        cf = cohort.likes @ weights.astype(float) / SCALE
        for mix in (0, *THEME_WEIGHTS):
            scores = cf + mix * cohort.content
            result = cohort.evaluate(scores)
            trials.append({"lambda": penalty, "themeWeight": mix, **summarize(result, len(gram))})

    # Select each model class separately. No test results enter model selection.
    def best(hybrid):
        candidates = [t for t in trials if bool(t["themeWeight"]) == hybrid]
        return max(candidates, key=lambda trial: trial["ndcg"])

    return trials, best(False), best(True)


def compare(cohort, popularity, collaborative, packed, mix):
    return {
        "popularity": cohort.evaluate(popularity),
        "themes": cohort.evaluate(cohort.baseline),
        "ease": cohort.evaluate(cohort.likes @ collaborative.astype(float) / SCALE),
        "hybrid": cohort.evaluate(
            cohort.likes @ packed.astype(float) / SCALE + mix * cohort.content
        ),
    }


def evaluate(history, cohort, cold, pure, hybrid):
    gram = gram_matrix(history)
    full = ease(gram, hybrid["lambda"])
    packed = quantize(full)
    collaborative = quantize(ease(gram, pure["lambda"]))
    popularity = (history >= 4).sum(axis=0)
    mix = hybrid["themeWeight"]
    results = compare(cohort, popularity, collaborative, packed, mix)
    cold_results = compare(cold, popularity, collaborative, packed, mix)
    float_result = cohort.evaluate(cohort.likes @ full + mix * cohort.content)
    n_items = history.shape[1]
    sizes = np.count_nonzero(cohort.history, axis=1)
    slices = {}
    for label, mask in {"1-5": sizes <= 5, "6+": sizes > 5}.items():
        slices[label] = {
            "users": int(mask.sum()),
            "models": {k: summarize(v, n_items, mask) for k, v in results.items()},
        }
    quiz = {
        **cold.describe(),
        "models": {name: summarize(value, n_items) for name, value in cold_results.items()},
        "hybridMinusPopularity": paired_interval(
            cold_results["hybrid"], cold_results["popularity"]
        ),
    }
    return (
        packed,
        quiz,
        {
            **cohort.describe(),
            "models": {name: summarize(value, n_items) for name, value in results.items()},
            "slices": slices,
            "hybridMinusPopularity": paired_interval(results["hybrid"], results["popularity"]),
            "hybridMinusEase": paired_interval(results["hybrid"], results["ease"]),
            "floatHybridNdcg": rounded(float_result["ndcg"].mean()),
        },
    )


def serving_reference(ids, features, weights, mix):
    # Hand-made inputs only. No MovieLens user examples are ever exported.
    example = {"Q18547944": 5, "Q171048": 2, "Q83495": 4, "Q47703": 3}
    history = np.array([[example.get(key, 0) for key in ids]])
    _, content = theme_scores(history, features)
    scores = (positive_signal(history) @ weights.astype(float) / SCALE + mix * content)[0]
    scores[history[0] > 0] = -np.inf
    order = np.argsort(-np.round(scores, 8), kind="stable")[:K]
    return {
        "input": example,
        "top": [{"id": ids[i], "score": round(float(scores[i]), 8)} for i in order],
    }


def save(path, data):
    path.write_text(json.dumps(data, indent=2, allow_nan=False) + "\n", encoding="utf-8")


def train_model(archive):
    ids, features, imdb = load_catalog()
    train, validation, test = load_ratings(archive, ids, imdb)
    valid = Cohort(train, validation, features)
    trials, pure, hybrid = tune(train, valid)
    print("Selected on validation", pure, hybrid, flush=True)
    # Refit once on all pre-test observations, then freeze these exact weights for serving.
    history = np.maximum(train, validation)
    held_out = Cohort(history, test, features)
    quiz_ids = json.loads((WEB / "catalog.json").read_text(encoding="utf-8"))["quiz"]
    quiz_mask = np.isin(ids, quiz_ids)
    cold = quiz_cohort(history, test, features, quiz_mask)
    weights, quiz, evaluation = evaluate(history, held_out, cold, pure, hybrid)
    model = {
        "format": 1,
        "scale": SCALE,
        "themeWeight": hybrid["themeWeight"],
        "lambda": hybrid["lambda"],
        "ids": ids,
        "weights": weights.tolist(),
    }
    payload = json.dumps(model, separators=(",", ":"), allow_nan=False).encode()
    report = {
        "dataset": "MovieLens 32M",
        "k": K,
        "items": len(ids),
        "fitRatings": int(np.count_nonzero(history)),
        "fitViewers": int((history > 0).any(axis=1).sum()),
        "fitLikes": int((history >= 4).sum()),
        "validation": {**valid.describe(), "trials": trials},
        "ease": {"lambda": pure["lambda"]},
        "hybrid": {"lambda": hybrid["lambda"], "themeWeight": hybrid["themeWeight"]},
        "bootstrap": {"seed": BOOTSTRAP_SEED, "draws": BOOTSTRAP_DRAWS},
        "test": evaluation,
        "quiz": {"includedFilms": int(quiz_mask.sum()), **quiz},
        "modelBytes": len(payload),
        "sha256": hashlib.sha256(payload).hexdigest(),
    }
    reference = serving_reference(ids, features, weights, hybrid["themeWeight"])
    (WEB / "model.json").write_bytes(payload)
    save(WEB / "benchmark.json", report)
    save(ROOT / "web" / "tests" / "reference.json", reference)
    print(json.dumps(evaluation, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    train_model(parser.parse_args().archive)
