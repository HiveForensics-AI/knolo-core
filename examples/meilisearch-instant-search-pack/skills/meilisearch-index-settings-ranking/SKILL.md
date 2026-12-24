# Meilisearch Attribute Pruning & Ranking Rule Design

## Operational Rules
- Explicitly restrict `searchableAttributes` and `filterableAttributes` to fields users actually query; indexing every blob field balloons LMDB disk footprint and slows document updates.
- Place custom business `rankingRules` (such as `popularity:desc` or `release_date:desc`) after core relevance rules (`words`, `typo`, `proximity`, `attribute`) unless strict chronological sorting is intended.
- Batch document upserts in chunks of 5 MB to 50 MB rather than sending single-document HTTP requests so Meilisearch's auto-batching task queue indexes at peak throughput.
- Apply index setting changes before bulk-loading initial documents to avoid rebuilding the entire inverted index twice.

## Verification Checklist
- Confirm `GET /indexes/<uid>/settings` lists tight `searchableAttributes` and `filterableAttributes`.
- Inspect `GET /tasks?statuses=failed` to ensure zero silent indexing failures.\n