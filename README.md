# Moviathorium · A recommender that runs in your browser

[Try the model lab](https://dormyu.github.io/moviathorium/#lab) · [Open the film diary](https://dormyu.github.io/moviathorium/) · [Model card](docs/model-card.md) · [Reproduce the experiment](ml/)

Moviathorium learns movie-to-movie weights offline in Python and ranks films locally in TypeScript. It combines **EASE collaborative filtering** with a 32-theme content profile. A static GitHub Pages deployment serves the same weights that were evaluated offline.

In the interactive demo, change *The Martian* from five stars to one. The top pick changes from *Interstellar* to *Fight Club*. Select a recommendation to see the contributions from other films and from themes.

## What changed the ranking?

On a chronological holdout of **4,876 returning viewers**, the hybrid achieved **0.2671 NDCG@10** and **28.04% Recall@10**. Each model ranked the same 384-film pool after removing rated titles. There was no negative sampling.

| Model | NDCG@10 | Recall@10 |
| --- | ---: | ---: |
| Popularity | 0.1365 | 13.31% |
| Original theme heuristic | 0.0498 | 5.94% |
| EASE | 0.2666 | 27.85% |
| **EASE + themes** | **0.2671** | **28.04%** |

Most of the gain came from collaborative filtering. The paired 95% bootstrap interval for the hybrid's NDCG difference from popularity was [+0.1239, +0.1375]. Its difference from EASE alone was inconclusive. The theme signal also supports films and series outside the learned matrix.

In a separate quiz simulation, **6,762 new-to-pool viewers** supplied a median of three observed quiz ratings. Hybrid NDCG@10 was 0.4024 versus 0.3456 for popularity. The [evaluation protocol](docs/model-card.md) explains the distinct cohorts, time boundaries and selection effects.

[![Moviathorium model lab with sample ratings, the live top five and a comparison of four models](docs/model-lab.png)](https://dormyu.github.io/moviathorium/#lab)

## From ratings to the browser

| Component | Implementation |
| --- | --- |
| [Data](ml/dataset.py) | Polars filters a verified MovieLens 32M snapshot. The pool is fixed before validation. IMDb IDs connect films to Wikidata. |
| [Training](ml/train.py) | NumPy accumulates an item Gram matrix, solves a regularized linear model and tunes 15 configurations. The final fit covers 11,066,503 ratings. |
| [Serving](web/src/ranker.ts) | A 523 KB weight file loads on demand. The browser combines liked-film rows with signed theme preferences and explains individual results. |
| [Verification](.github/workflows/ci.yml) | Python unit tests, a Python-to-TypeScript ranking fixture, Chromium and mobile WebKit gate deployment. An optional full refit checks the artifacts for drift. |

## The diary

Start with a ten-film quiz, browse 411 built-in titles or restore a JSON backup. External search queries Wikidata directly. The diary uses IndexedDB. Only one-to-five-star ratings affect recommendations. Notes and watch status are independent.

Friends can compare a 66-byte taste snapshot by QR code or link. Anyone with the link can read the theme coordinates and counts. Individual titles and notes stay on the device.

## Data and research

This non-commercial project uses [MovieLens 32M](https://grouplens.org/datasets/movielens/32m/) under its [research terms](https://files.grouplens.org/datasets/movielens/ml-32m-README.html) and [Wikidata structured data](https://www.wikidata.org/wiki/Wikidata:Licensing) under CC0.

Harper and Konstan (2015), [The MovieLens Datasets: History and Context](https://doi.org/10.1145/2827872). Steck (2019), [Embarrassingly Shallow Autoencoders for Sparse Data](https://arxiv.org/abs/1905.03375).
