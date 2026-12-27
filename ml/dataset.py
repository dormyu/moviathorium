"""Read the pinned MovieLens snapshot without storing user histories in the repository."""

import hashlib
import shutil
import tempfile
import zipfile
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path

import polars as pl

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web" / "src"
ARCHIVE_SHA256 = "e4a68655d7386b8f95f2f2424b2ff975dfdd15ffd59e0d864a14dca43e99d6ee"
VALIDATION_START = int(datetime(2020, 1, 1, tzinfo=UTC).timestamp())
TEST_START = int(datetime(2022, 1, 1, tzinfo=UTC).timestamp())
CATALOG_SIZE = 384


@contextmanager
def snapshot(archive: Path):
    with archive.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != ARCHIVE_SHA256:
            raise ValueError("Expected the official MovieLens 32M archive (May 2024).")
    with tempfile.TemporaryDirectory() as tmp, zipfile.ZipFile(archive) as zipped:
        path = Path(tmp) / "ratings.csv"
        with zipped.open("ml-32m/ratings.csv") as data, path.open("wb") as target:
            shutil.copyfileobj(data, target, 4 * 1024 * 1024)
        with zipped.open("ml-32m/links.csv") as data:
            links = pl.read_csv(data, schema_overrides={"imdbId": pl.String, "movieId": pl.Int32})
        ratings = pl.scan_csv(
            path,
            schema={
                "userId": pl.Int32,
                "movieId": pl.Int32,
                "rating": pl.Float32,
                "timestamp": pl.Int32,
            },
        )
        yield ratings, links.with_columns(imdbId=pl.lit("tt") + pl.col("imdbId"))


def popular_films(ratings: pl.LazyFrame, links: pl.DataFrame) -> list[str]:
    # Freeze the candidate pool before either evaluation window.
    counts = (
        ratings.filter((pl.col("timestamp") < VALIDATION_START) & (pl.col("rating") >= 4))
        .group_by("movieId")
        .len()
        .sort(["len", "movieId"], descending=[True, False])
        .limit(CATALOG_SIZE)
        .collect()
    )
    return counts.join(links, on="movieId", maintain_order="left")["imdbId"].to_list()
