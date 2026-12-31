---
name: expand-contract-versioned-views-and-search-path
description: Run old and new app replicas concurrently during deployments using pgroll versioned PostgreSQL schemas.
---
# Dual-Version Schema Views & search_path Rollout Discipline

## Operational Guidance
- Initialize pgroll (pgroll init) and configure each application release to connect with its pinned PostgreSQL search_path schema version so v1 and v2 pods run safely side by side during rolling deployments.
- Never run pgroll complete until 100% of old-version application pods and background workers have drained and verified healthy on the new schema version.
