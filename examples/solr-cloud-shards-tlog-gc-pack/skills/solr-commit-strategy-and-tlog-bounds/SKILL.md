---
name: solr-commit-strategy-and-tlog-bounds
description: Prevent massive SolrCloud transaction log replays and cache thrashing by decoupling hard openSearcher=false commits from soft commits.
---
# SolrCloud Hard vs Soft Commits & tlog Hygiene

## Indexing Stability
- Never issue per-document explicit `commit=true` calls from client indexers in `solr`; rely on server-side `autoCommit` (`maxTime: 15000`, `openSearcher: false`) to flush `tlog` segments durably without invalidating searcher caches.
- Control search visibility freshness independently via `autoSoftCommit` (`maxTime: 1000–5000`) sized to your actual SLA so filterCache and queryResultCache stay warm.
- Cap `maxDocs` on `autoCommit` so crash recovery never has to replay gigabytes of unclosed transaction logs.
