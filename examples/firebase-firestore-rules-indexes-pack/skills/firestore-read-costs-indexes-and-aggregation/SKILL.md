---
name: firestore-read-costs-indexes-and-aggregation
description: Slash Firebase Firestore billing spikes using count()/sum() aggregations, startAfter cursors, single-field index exemptions, and versioned firestore.indexes.json.
---
# Read Cost Control & Index Governance

## Cost & Query Hygiene
- Use native server-side aggregation queries (`getCountFromServer`, `sum`, `average`) instead of downloading 10,000 documents just to display a badge count (charged 1 read per 1,000 index entries).
- Always paginate with `startAfter(lastDoc)` + `limit(N)` (never large `offset(N)`, which bills for every skipped document) and detach `onSnapshot` listeners cleanly on component unmount.
- Version `firestore.indexes.json` in Git and add single-field index exemptions for large unqueried text/map fields to cut write amplification and storage cost.
