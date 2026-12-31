---
name: declarative-retention-and-common-parent-safety
description: Configure btrbk snapshot_preserve_min and target_preserve so incremental send/receive never loses its common parent.
---
# Declarative btrbk Retention & Common-Parent Preservation

## Operational Guidance
- Set snapshot_preserve_min (e.g., 2d) alongside snapshot_preserve and target_preserve in /etc/btrbk/btrbk.conf so btrbk always retains the latest mutually synced read-only snapshot as the incremental parent for subsequent SSH sends.
- Preview schedule and pruning changes safely with btrbk -n --progress run (dry-run) and btrbk ls before modifying production retention rules.
