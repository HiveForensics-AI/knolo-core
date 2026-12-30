---
name: split-merge-policy-and-s3-requests
description: Tune Quickwit indexing commit intervals and merge policies to balance search freshness against S3 GET costs.
---
# Split Sizing, Merge Policies & Object-Storage Request Economy

## Operational Guidance
- Tune commit_timeout_secs (30-60s) and merge_policy.max_merge_factor so immature small splits merge into 5-10M-document mature splits, cutting leaf-searcher S3 range-request fanout.
- Configure metastore on PostgreSQL for production multi-node clusters and monitor quickwit_indexer_published_splits_total alongside quickwit_janitor_deleted_splits_total to verify garbage collection keeps pace.
