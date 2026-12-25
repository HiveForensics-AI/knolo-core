---
name: mongodb-esr-indexes-unbounded-arrays
description: Applying Equality-Sort-Range index ordering, eliminating COLLSCAN queries, and bounding embedded arrays.
---

# MongoDB ESR Compound Indexes & Avoiding Unbounded Document Arrays

## Index & Schema Rules
- Build compound indexes in strict **Equality -> Sort -> Range (ESR)** order and verify with `explain("executionStats")` that `totalKeysExamined / nReturned` stays near 1 and `SORT` stages do not spill to disk.
- Never push unbounded event logs into an embedded array on a single document (hits the 16 MB BSON cap, amplifies WiredTiger write I/O, and explodes multikey indexes); use the bucket pattern or a separate indexed collection.
