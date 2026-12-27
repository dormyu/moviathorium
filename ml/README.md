# Reproducing the recommendation model

The experiment uses the [MovieLens 32M release](https://grouplens.org/datasets/movielens/32m/) and a checked-in snapshot of [Wikidata statements](https://www.wikidata.org/wiki/Wikidata:Licensing). It requires Python 3.12, uv, Node 24 and about 1 GB of temporary disk space. Node runs the same TypeScript feature extractor as the browser.

From this directory, with the original archive downloaded from GroupLens, run

```sh
uv sync --locked
uv run --no-sync python -m pytest -q
uv run --no-sync python train.py /path/to/ml-32m.zip
git diff --exit-code -- ../web/src/model.json ../web/src/benchmark.json ../web/tests/reference.json
```

The command verifies the archive digest, reconstructs the candidate universe, selects hyperparameters on validation data and refits before the test cutoff. It writes the scored weights, aggregate metrics and an artificial example for testing Python and TypeScript against each other. The full ratings table lives in a temporary directory.

The optional `catalog.py` command takes the same archive and queries the live Wikidata service to refresh the film metadata and IMDb crosswalk. A refresh changes the experiment. Review its diff and retrain before using new metadata.

## Data terms

MovieLens-derived artifacts in this research demo are distributed under the [MovieLens 32M usage conditions](https://files.grouplens.org/datasets/movielens/ml-32m-README.html#usage-license). The terms require attribution, prohibit implying endorsement, and require prior permission for commercial or revenue-bearing use. The original ratings and user IDs are excluded from the repository and web build.

F. Maxwell Harper and Joseph A. Konstan (2015). [The MovieLens Datasets: History and Context](https://doi.org/10.1145/2827872). ACM Transactions on Interactive Intelligent Systems 5(4), Article 19.

Harald Steck (2019). [Embarrassingly Shallow Autoencoders for Sparse Data](https://arxiv.org/abs/1905.03375). The World Wide Web Conference.
