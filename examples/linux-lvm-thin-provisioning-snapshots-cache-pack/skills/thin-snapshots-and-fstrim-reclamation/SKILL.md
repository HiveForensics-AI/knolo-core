---
name: thin-snapshots-and-fstrim-reclamation
description: Use LVM2 thin snapshots cleanly for consistent backups without leaking allocated pool blocks.
---
# Thin Snapshots, Discard Passthrough & fstrim

## Operational Guidance
- Keep snapshot lifetimes short and remove backup snapshots immediately after copying data so Copy-on-Write churn does not fragment or fill the thin pool.
- Enable issue_discards = 1 and thin_pool_discards = passdown with scheduled fstrim so deleted guest files reclaim thin-pool blocks.
