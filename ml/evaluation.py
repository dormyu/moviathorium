"""Chronological, full-candidate ranking with one equally weighted vote per viewer."""

import numpy as np
import polars as pl

from dataset import TEST_START, VALIDATION_START
from model import positive_signal, theme_scores

K = 10
BOOTSTRAP_SEED = 42
BOOTSTRAP_DRAWS = 2000


def periods(ratings, movie_ids):
    """Split by global UTC cutoffs. The pinned release has one rating per pair."""
    events = ratings.filter(pl.col("movieId").is_in(movie_ids)).collect()
    users = events["userId"].to_numpy()
    lookup = np.full(max(movie_ids) + 1, -1, dtype=np.int32)
    lookup[movie_ids] = np.arange(len(movie_ids))
    movies = lookup[events["movieId"].to_numpy()]
    # Match the diary's integer scale and preserve the original >= 4 boundary.
    stars = np.maximum(1, events["rating"].to_numpy().astype(np.uint8))
    dates = events["timestamp"].to_numpy()
    period = (dates >= VALIDATION_START).astype(np.uint8) + (dates >= TEST_START)
    values = np.zeros((3, int(users.max()) + 1, len(movie_ids)), dtype=np.uint8)
    values[period, users, movies] = stars
    if (
        np.count_nonzero(values) != len(events)
        or (np.sum(values > 0, axis=0, dtype=np.uint8) > 1).any()
    ):
        raise ValueError("Duplicate user/movie rating in the source snapshot")
    return values


def metrics(scores, history, truth):
    # Scores <= 0 produce empty recommendation slots, just as in the client.
    eligible = np.where((history == 0) & (scores > 0), scores, -np.inf)
    order = np.argsort(-eligible, axis=1, kind="stable")[:, :K]
    served = np.isfinite(np.take_along_axis(eligible, order, axis=1))
    hits = np.take_along_axis(truth, order, axis=1) & served
    target_count = truth.sum(axis=1)
    discount = 1 / np.log2(np.arange(2, 2 + order.shape[1]))
    ideal = np.cumsum(discount)[np.minimum(target_count, len(discount)) - 1]
    return {
        "ndcg": (hits @ discount) / ideal,
        "recall": hits.sum(axis=1) / target_count,
        "items": np.where(served, order, -1),
    }


def rounded(value):
    return round(float(value), 6)


def summarize(result, n_items, mask=slice(None)):
    items = result["items"][mask]
    return {
        "ndcg": rounded(result["ndcg"][mask].mean()),
        "recall": rounded(result["recall"][mask].mean()),
        "coverage": rounded(len(np.unique(items[items >= 0])) / n_items),
        "served": rounded((items[:, 0] >= 0).mean()),
    }


def paired_interval(a, b):
    """Percentile interval on paired per-viewer NDCG differences."""
    delta = a["ndcg"] - b["ndcg"]
    rng = np.random.default_rng(BOOTSTRAP_SEED)
    samples = np.empty(BOOTSTRAP_DRAWS)
    for i in range(0, BOOTSTRAP_DRAWS, 50):
        samples[i : i + 50] = rng.choice(delta, (50, len(delta))).mean(axis=1)
    return {
        "mean": rounded(delta.mean()),
        "low": rounded(np.quantile(samples, 0.025)),
        "high": rounded(np.quantile(samples, 0.975)),
    }


def quiz_cohort(history, test, features, quiz):
    """Simulate onboarding by revealing only quiz answers from new-to-pool viewers."""
    newcomers = test[~history.any(axis=1)]
    answers = np.where(quiz, newcomers, 0)
    held_out = np.where(quiz, 0, newcomers)
    return Cohort(answers, held_out, features)


class Cohort:
    def __init__(self, past, future, features):
        positives = future >= 4
        eligible = (past > 0).any(axis=1) & positives.any(axis=1)
        self.history = past[eligible]
        self.truth = positives[eligible]
        self.likes = positive_signal(self.history)
        self.baseline, self.content = theme_scores(self.history, features)

    def evaluate(self, scores):
        # Round before tie-breaking to keep floating-point noise out of the order.
        return metrics(np.round(scores, 8), self.history, self.truth)

    def describe(self):
        return {
            "users": len(self.history),
            "futureLikes": int(self.truth.sum()),
            "medianHistory": rounded(np.median(np.count_nonzero(self.history, axis=1))),
        }
