import numpy as np
import pytest

from model import SCALE, ease, gram_matrix, positive_signal, quantize, theme_scores


def test_closed_form_matches_independent_leave_one_column_out_ridge():
    history = np.array([[5, 5, 0], [1, 4, 5], [5, 0, 0], [4, 4, 5]], dtype=np.uint8)
    x = positive_signal(history)
    weights = ease(gram_matrix(history), 0.7)
    for target in range(3):
        other = np.arange(3) != target
        regressors = x[:, other]
        ridge = np.linalg.solve(
            regressors.T @ regressors + 0.7 * np.eye(2), regressors.T @ x[:, target]
        )
        np.testing.assert_allclose(weights[other, target], ridge)
    assert not np.diag(weights).any()
    np.testing.assert_allclose(quantize(weights) / SCALE, weights, atol=0.5 / SCALE)
    with pytest.raises(ValueError):
        ease(gram_matrix(history), 0)


def test_unobserved_and_neutral_themes_have_distinct_denominators():
    features = np.array([[1.0, 1, 0], [1.0, 0, 0], [1.0, 1, 1], [0.0, 0, 0]])
    history = np.array([[5, 3, 0, 0], [1, 0, 0, 0], [0, 0, 0, 0]])
    known, content = theme_scores(history, features)
    np.testing.assert_allclose(known[:, 2], [0.75, -1, 0])
    np.testing.assert_allclose(content[:, 2], [0.5, -2 / 3, 0])
    assert not content[:, 3].any()


def test_feedback_is_monotone_and_nonpositive_stars_do_not_create_likes():
    np.testing.assert_array_equal(positive_signal(np.arange(6)), [0, 0, 0, 0, 0.5, 1])
    with pytest.raises(ValueError):
        quantize(np.array([10.0]))
