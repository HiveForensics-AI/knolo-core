---
name: typesense-aliases-and-raft-ha-quorum
description: Reindex Typesense schemas with zero downtime using Collection Aliases and ensure write availability with 3-node Raft HA clusters.
---
# Zero-Downtime Reindexing & Raft HA

## Availability Standards
- Never query physical collection names directly from apps—point clients at a **Collection Alias** (`products`), build the new schema into `products_v20261227`, verify doc counts, then atomically swap the alias (`PUT /aliases/products`) before dropping the old collection.
- Deploy 3 (or 5) nodes across distinct AZs in Raft HA mode (`--nodes` peering list), monitoring `/health` and `/metrics.json` (`typesense_memory_active_bytes`) for memory headroom.
- Automate consistent Raft snapshots via `POST /operations/snapshot?snapshot_path=...` and ship archives to S3/GCS.
