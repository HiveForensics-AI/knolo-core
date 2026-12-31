---
name: sync-rules-bucket-cardinality-and-jwt-claims
description: Keep PowerSync Sync Rules bucket counts bounded and derive tenant/user filters strictly from verified JWT claims.
---
# Bounded Sync Rules Buckets & Verified JWT Scoping

## Operational Guidance
- Drive PowerSync Sync Rules bucket parameters exclusively from signed server-issued JWT claims (token_parameters.user_id, org_id) and keep each user's active bucket count low (tens, not tens of thousands) so initial sync and bucket checkpoints stay sub-second.
- Validate Sync Rules YAML changes in staging with powersync-cli before deploying, because changing bucket definitions triggers client bucket resyncs.
