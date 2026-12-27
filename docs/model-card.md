# Moviathorium v0.2 · Model card

[Interactive example](https://dormyu.github.io/moviathorium/#lab) · [Training pipeline](../ml) · [All validation trials and test results](../web/src/benchmark.json)

## What the product predicts

The ranker returns up to ten unrated titles for a viewer. A score orders candidates within a profile. Its scale has no probability interpretation. The browser recalculates the list after rating edits. Watch marks and personal notes have no role in the score.

The system has two signals. A collaborative model learns which films tend to earn high ratings from the same viewers. A content model maps genres and subjects to 32 interpretable themes. This second signal also works for series, external search results and new films with no learned row.

## Training data and time boundaries

The source is [MovieLens 32M](https://grouplens.org/datasets/movielens/32m/). We use a fixed subset of **384 films** with the most ratings of at least four stars before 2020, breaking ties by MovieLens ID. The [crosswalk](../ml/imdb.json) joins MovieLens links to Wikidata through IMDb IDs. The film snapshot and feature extractor are versioned with the model.

| Phase | Observations available | Decision |
| --- | --- | --- |
| Initial fit | Before 2020-01-01 UTC | Fix the pool and learn item weights |
| Validation | 2020-01-01 through 2021-12-31 | Select parameters by macro NDCG@10 on 5,193 viewers |
| Refit | All observations before 2022-01-01 | Freeze the exact coefficients served to browsers |
| Test | 2022-01-01 through the October 2023 snapshot | Measure ranking on later four- and five-star ratings |

The refit uses 11,066,503 observed ratings from 192,671 viewers in the pool. Of these, 7,015,256 are positive interactions. MovieLens half stars are floored and clamped to at least one, preserving the four-star relevance threshold. Missing values use a separate zero sentinel.

We search three regularization values (100, 1,000, 10,000) and five theme multipliers (0, 0.005, 0.02, 0.08, 0.2). Pure EASE and the hybrid are tuned separately. The selected pure model uses 100. The hybrid uses 1,000 and 0.02. The full grid, trial order, bootstrap seed and artifact digest are in the [run report](../web/src/benchmark.json).

## Scoring

For an observed rating, the signed reaction is `z = (r - 3) / 2`. EASE uses `x = max(0, z)`. A missing rating has x = 0 and contributes nothing to the theme profile.

The fit solves [Steck's EASE objective](https://arxiv.org/abs/1905.03375) with graded positive feedback. The zero diagonal prevents a film from reconstructing its own signal.

```text
minimize  ||X - XB||²_F + λ ||B||²_F    subject to diag(B) = 0
P = (XᵀX + λI)⁻¹
Bᵢⱼ = −Pᵢⱼ / Pⱼⱼ    for i ≠ j
```

The training code accumulates the item Gram matrix in batches, solves a 384 × 384 linear system, then stores coefficients rounded to multiples of 0.0001. The browser downloads a 523,092-byte JSON artifact on demand and sums only rows for liked, covered films. The largest positive contribution supplies the named film in a recommendation explanation.

The theme extractor uses a weight of 1 for a matching subject or 0.8 for a genre alone. Each theme preference is the weighted mean signed reaction to rated items carrying that theme. Unknown preferences default to zero in the hybrid. The original theme baseline averages over known coordinates only.

```text
pₖ = Σᵢ wᵢₖ zᵢ / Σᵢ wᵢₖ            over rated items
cⱼ = Σₖ wⱼₖ pₖ / Σₖ wⱼₖ            over the candidate's themes
scoreⱼ = Σᵢ xᵢ Bᵢⱼ + 0.02 cⱼ
```

An empty denominator contributes zero. Already rated candidates and scores at or below zero are excluded. Ties at eight decimal places use English title order. The app can show fewer than ten results. If the weight file is unavailable, the diary falls back to the original theme baseline and offers a retry.

## Returning viewers

The primary evaluation includes **4,876 viewers** with at least one pre-cutoff rating and one later positive in the pool. The median history holds 95 ratings. The target set contains 38,139 likes. All remaining pool films compete for a place in the top ten. The evaluation uses no negative sampling.

| Model | NDCG@10 | Recall@10 | Catalog coverage | Viewers with a result |
| --- | ---: | ---: | ---: | ---: |
| Most liked before cutoff | 0.1365 | 13.31% | 58.59% | 100% |
| Original theme profile | 0.0498 | 5.94% | 96.88% | 99.04% |
| EASE | 0.2666 | 27.85% | 100% | 99.84% |
| **EASE + themes** | **0.2671** | **28.04%** | **100%** | **99.84%** |

Recall divides hits by the viewer's total number of future positives. Binary NDCG discounts a hit at rank r by `1 / log2(r + 1)` and normalizes by the ideal top ten. Both metrics are averaged per viewer, including zeroes for empty lists. Coverage is the share of the 384 candidates that appear in at least one list.

Resampling paired viewer differences 2,000 times gives a 95% percentile interval of **[+0.1239, +0.1375]** for the hybrid's NDCG gain over popularity. Against tuned EASE alone the difference is +0.00045 with interval **[−0.00082, +0.00176]**. The second interval includes zero. We retain themes for explanations and items outside the trained pool. Full-precision hybrid NDCG was 0.267093 versus 0.267070 for the shipped coefficients.

## Short histories and the quiz

Only 99 returning viewers had one to five earlier ratings. In that small group EASE reached 0.2370, the hybrid 0.2318 and popularity 0.2045. Longer histories dominate the overall estimate.

We also ran an exploratory masked-profile check after freezing the model. We selected 6,762 viewers with no pre-2022 rating in this pool, at least one observed quiz rating and at least one other positive. We revealed only their ratings for the nine quiz titles covered by the model. The median was three answers. Unrated quiz titles stayed eligible, as they do after skipping in the app.

| Model | NDCG@10 | Recall@10 | Viewers with a result |
| --- | ---: | ---: | ---: |
| Popularity | 0.3456 | 10.26% | 100% |
| Original themes | 0.0765 | 1.85% | 92.81% |
| EASE | 0.4002 | 12.23% | 92.86% |
| EASE + themes | 0.4024 | 12.35% | 92.86% |

The hybrid gained 0.0568 NDCG over popularity, with paired 95% interval [0.0510, 0.0627]. This experiment ignores rating order within the test window. It measures recovery of masked preferences. Its scores and the chronological scores describe different tasks.

## Limits and failure modes

- **Exposure bias.** An unobserved movie may never have been shown to the viewer. MovieLens activity and later ratings are proxies for a person's next choice.
- **Selection.** The test favors returning, active film raters. The catalog deliberately favors historically popular movies. Current Wikidata metadata can include edits made after the cutoffs.
- **Coverage.** The live library also contains films and series outside the 384-item benchmark. Their theme-only relevance, live Wikidata results and QR similarity have no accuracy estimate here.
- **Cold start.** Without positive evidence, ranking can return an empty list. A low rating influences themes but cannot subtract a learned movie row.
- **Scaling.** A dense item matrix costs quadratic storage and a dense solve is cubic in item count. The current design fits a curated shortlist. A much larger catalog would need candidate retrieval or sparse weights.
- **Privacy.** Per-viewer training rows stay out of the web bundle. A deliberate Wikidata search sends the search term and requests item metadata. Shared URLs contain a readable, lossy theme snapshot in the fragment. The similarity percentage is a geometric index, independent of the learned ranking score.

## Verification

The [ML tests](../ml/tests) compare the closed form with independent ridge regressions and cover split boundaries, masks and ranking metrics. A [browser-side parity test](../web/tests/model.test.mjs) validates the artifact digest, top ten and scores for a synthetic diary. The optional reproduction job rebuilds the artifacts from the pinned archive and fails on a diff.

See [source attribution and data terms](../ml/README.md#data-terms) for the MovieLens research license and citation.
