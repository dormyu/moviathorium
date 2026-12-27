import polars as pl
import pytest

from dataset import VALIDATION_START, popular_films, snapshot


def test_catalog_selection_ignores_future_likes_and_preserves_leading_zeroes():
    ratings = pl.LazyFrame(
        {
            "movieId": [3, 5, 3, 1, 1, 1, 5],
            "rating": [4.0, 4.5, 3.5, 5.0, 4.5, 4.0, 5.0],
            "timestamp": [1, 2, 3, VALIDATION_START, VALIDATION_START + 1, VALIDATION_START, 4],
        }
    )
    links = pl.DataFrame({"movieId": [1, 3, 5], "imdbId": ["tt001", "tt003", "tt005"]})
    assert popular_films(ratings, links) == ["tt005", "tt003"]


def test_snapshot_rejects_an_unpinned_archive(tmp_path):
    archive = tmp_path / "input.zip"
    archive.write_bytes(b"unfinished download")
    with pytest.raises(ValueError, match="MovieLens 32M"), snapshot(archive):
        pass
