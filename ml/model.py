"""Fit EASE on positive feedback and mix it with signed, interpretable themes."""

import numpy as np

SCALE = 10_000


def positive_signal(ratings):
    # Zero encodes missing. Four and five stars contribute 0.5 and 1.
    return np.maximum(ratings.astype(np.float32) - 3, 0) / 2


def gram_matrix(history):
    # A full floating-point copy of the user matrix is unnecessary.
    gram = np.zeros((history.shape[1], history.shape[1]), dtype=np.float64)
    for start in range(0, len(history), 4096):
        x = positive_signal(history[start : start + 4096])
        gram += x.T @ x
    return gram


def ease(gram, regularization):
    """Solve min ||X - XB||² + lambda ||B||² subject to diag(B)=0."""
    if regularization <= 0:
        raise ValueError("Regularization must be positive")
    identity = np.eye(len(gram))
    precision = np.linalg.solve(gram + regularization * identity, identity)
    # Divide each target column by its own diagonal entry.
    weights = -precision / np.diag(precision)
    np.fill_diagonal(weights, 0)
    return weights


def quantize(weights):
    scaled = np.rint(weights * SCALE)
    if not np.isfinite(scaled).all() or np.max(np.abs(scaled)) > np.iinfo(np.int16).max:
        raise ValueError("Coefficients exceed the deployment format")
    return scaled.astype(np.int16)


def theme_scores(history, features):
    """Return both the original known-theme mean and the zero-prior variant."""
    observed = history > 0
    reactions = np.where(observed, (history.astype(float) - 3) / 2, 0)
    mass = observed @ features
    profile = np.divide(reactions @ features, mass, out=np.zeros_like(mass), where=mass > 0)
    numerator = profile @ features.T
    known = (mass > 0) @ features.T
    baseline = np.divide(numerator, known, out=np.zeros_like(numerator), where=known > 0)
    total = features.sum(axis=1)
    content = np.divide(numerator, total, out=np.zeros_like(numerator), where=total > 0)
    return baseline, content
