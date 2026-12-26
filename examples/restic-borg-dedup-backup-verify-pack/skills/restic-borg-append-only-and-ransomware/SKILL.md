---
name: restic-borg-append-only-and-ransomware
description: Protect backups against ransomware deletion by restricting backup clients to append-only writes and running forget/prune from a separate privileged host.
---
# Ransomware-Resilient Append-Only Backups

## Immutability Architecture
- Configure production servers running `restic` (via `rest-server --append-only` or S3 Object Lock Governance/Compliance mode) or `borg` (`borg serve --append-only`) so compromised app hosts can **only add** new snapshots and cannot delete or prune historical backups.
- Store repository encryption passwords and Borg keyfiles in an independent password manager / offline escrow—losing the repo key makes encrypted backups permanently unrecoverable.
- Run `restic forget --prune` / `borg prune --compact` exclusively from a separate hardened backup-controller host with dedicated delete credentials.
