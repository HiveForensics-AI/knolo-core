---
name: kapp-diff-ordering-and-wait-rules
description: Deploy safely with Carvel kapp --diff-changes, explicit change-groups/change-rules, and health waits.
---
# Deterministic kapp Diff Previews & Change-Group Ordering

## Operational Guidance
- Inspect exact resource-level diffs with kapp deploy --diff-changes --diff-exit-status in CI before applying, relying on kapp built-in wait rules to verify CRDs, Deployments, and Jobs actually become Ready.
- Annotate pre-deploy migration Jobs and CRDs with kapp.k14s.io/change-group and kapp.k14s.io/change-rule (upsert after upserting ...) so database migrations finish cleanly before new application pods roll out.
