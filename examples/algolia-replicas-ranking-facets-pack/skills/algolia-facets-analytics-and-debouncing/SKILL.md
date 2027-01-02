---
name: algolia-facets-analytics-and-debouncing
description: Control Algolia search operation costs and enable Dynamic Re-Ranking with filterOnly facets, debounced/query-cached inputs, and Insights click tracking.
---
# Operation Cost Control & Search Analytics

## Cost & Analytics
- Mark attributes used only for `filters` (like `tenant_id`, `is_published`, `deleted`) as `filterOnly(tenant_id)` in `attributesForFaceting` so Algolia does not compute wasted facet counts.
- Avoid firing redundant search queries on empty initial renders, bot crawlers, or un-debounced UI state changes; track `clickAnalytics: true` and send `clickedObjectIDsAfterSearch` / `convertedObjectIDsAfterSearch` via Insights to measure zero-result rates and CTR.
- Version index `settings`, `synonyms`, and `rules` in Git and deploy via Terraform or CI scripts.
