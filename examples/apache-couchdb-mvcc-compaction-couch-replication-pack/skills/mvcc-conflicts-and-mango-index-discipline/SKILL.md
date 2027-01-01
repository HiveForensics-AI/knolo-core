---
name: mvcc-conflicts-and-mango-index-discipline
description: Detect and prune document revision conflicts early and eliminate full-database Mango scans.
---
# MVCC Conflict Resolution & Mango Index Performance

## Operational Guidance
- Include an explicit selector index for every production _find Mango query and verify via _explain that index.type is not special (_all_docs full scan).
- Keep _revs_limit bounded (e.g., 100-500) and run periodic conflict-resolution workers so offline-first mobile sync never accumulates thousands of winning/losing leaf revisions.
