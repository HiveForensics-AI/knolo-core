---
name: dev-database-diffing-and-checksum-integrity
description: Generate deterministic SQL migrations from Atlas HCL schemas using an isolated dev-database and enforce atlas.sum checksums.
---
# Deterministic atlas migrate diff & Checksum Integrity

## Operational Guidance
- Point --dev-url at a local ephemeral Docker database matching your exact production engine version (e.g., docker://postgres/16/dev) so atlas migrate diff generates accurate dialect-specific SQL.
- Always commit migrations/atlas.sum alongside SQL files and verify atlas migrate validate in CI so concurrent branches never merge conflicting migration histories.
