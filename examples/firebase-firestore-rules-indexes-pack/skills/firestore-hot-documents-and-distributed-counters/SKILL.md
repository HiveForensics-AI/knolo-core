---
name: firestore-hot-documents-and-distributed-counters
description: Eliminate ABORTED contention errors in Cloud Firestore by using distributed counter shards, auto-generated IDs, and bounded subcollections.
---
# Contention Mitigation & Document Modeling

## Write Scaling Rules
- Respect Firestore's ~1 sustained write/second guideline per individual document: never increment a single global counter doc on every page view—use **Distributed Counter Shards** (`shards/0..19` with `FieldValue.increment(1)` and aggregated reads).
- Use Firestore auto-generated random document IDs (not sequential integers or timestamps) and avoid indexing monotonically increasing fields unnecessarily to prevent hot tablet splits.
- Keep document sizes well below the `1 MiB` hard cap by moving unbounded arrays (comments, audit logs, line items) into subcollections.
