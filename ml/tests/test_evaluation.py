import numpy as np
import polars as pl
import pytest

from dataset import TEST_START, VALIDATION_START
from evaluation import Cohort, metrics, paired_interval, periods, quiz_cohort, summarize


def test_cutoffs_are_exclusive_and_unseen_users_do_not_enter_the_cohort():
    events = pl.LazyFrame(
        {
            "userId": [1, 1, 1, 2, 3, 3],
            "movieId": [7, 8, 9, 8, 7, 8],
            "rating": [0.5, 4.5, 5.0, 4.0, 4.0, 3.5],
            "timestamp": [
                VALIDATION_START - 1,
                VALIDATION_START,
                TEST_START,
                VALIDATION_START,
                3,
                VALIDATION_START,
            ],
        }
    )
    train, validation, test = periods(events, [7, 8, 9])
    assert train[1].tolist() == [1, 0, 0]
    assert validation[1].tolist() == [0, 4, 0]
    assert test[1].tolist() == [0, 0, 5]
    assert len(Cohort(train, validation, np.eye(3)).history) == 1
    with pytest.raises(ValueError, match="Duplicate"):
        periods(pl.concat([events, events]), [7, 8, 9])


def test_rank_metrics_exclude_history_and_count_missing_slots_as_misses():
    truth = np.array([[False, True, True, False], [True, False, False, False]])
    history = np.array([[4, 0, 0, 0], [0, 5, 0, 0]])
    result = metrics(np.array([[50, 2, 0, 3], [0, 0, 0, 0]]), history, truth)
    assert result["items"].tolist() == [[3, 1, -1, -1], [-1, -1, -1, -1]]
    np.testing.assert_allclose(result["recall"], [0.5, 0])
    assert result["ndcg"][0] == pytest.approx(1 / (1 + np.log2(3)))
    assert summarize(result, 4)["coverage"] == 0.5
    assert paired_interval(result, result) == {"mean": 0.0, "low": 0.0, "high": 0.0}


def test_quiz_hides_non_quiz_ratings_and_excludes_training_viewers():
    history = np.array([[5, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]])
    future = np.array([[0, 4, 5], [5, 2, 4], [4, 5, 3], [0, 0, 4]])
    cold = quiz_cohort(history, future, np.eye(3), np.array([True, True, False]))
    assert cold.history.tolist() == [[5, 2, 0]]
    assert cold.truth.tolist() == [[False, False, True]]
