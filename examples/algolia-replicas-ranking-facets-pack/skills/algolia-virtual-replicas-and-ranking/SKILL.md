---
name: algolia-virtual-replicas-and-ranking
description: Cut Algolia record bills and sharpen relevance using Virtual Replicas for price/date sorting, narrow ordered searchableAttributes, and clean customRanking.
---
# Algolia Replicas & Ranking Discipline

## Relevance & Cost Rules
- Use **Virtual Replicas** (not full Standard Replicas, which duplicate record storage costs!) in `algolia` when offering "Sort by Price / Newest" that keeps relevance filtering while applying a custom sort, reserving Standard Replicas only for strict exhaustive sorting.
- Order `searchableAttributes` deliberately from highest signal to lowest (`title`, `brand`, `unordered(tags)`), excluding giant HTML descriptions or internal IDs so irrelevant word matches never pollute results.
- Keep `customRanking` focused on 2–3 clear business tie-breakers (e.g. `desc(in_stock)`, `desc(popularity_score)`) rather than dozens of conflicting metrics.
