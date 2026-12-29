---
name: rollback-readiness
description: Confirm that old index and old encoder form a usable rollback route.
---

# Rollback readiness

A rollback index might still exist while being unable to answer new or
changed documents. Retaining its name or taking an old snapshot does not
prove that it reflects the current source. Keep the old index synchronized
until the rollback window closes. Require current watermark, inventory,
old encoder availability, and known atomic rollback routing.

## Reversible cutover gate

Validate the old index against its own immutable embedding contract and
the same authoritative document versions and mutation barrier as the target.
Keep the old encoder available. A standalone alias pointing to a current
index is insufficient if the query encoder still points at a new model.

Before deleting the old generation, demonstrate a route switch back under
controlled traffic; verify deletions, updates, query access-control behavior
and latency. Monitor drift during the rollback window and stop the rollout
if the old generation can no longer be brought current.

The sample readiness checker blocks on stale or missing rollback evidence.
It never deletes, writes, switches traffic, or declares a production system
safe; quality and availability require separate checks.

Further reading: [Qdrant embedding model migration](https://qdrant.tech/documentation/tutorials-operations/embedding-model-migration/).
