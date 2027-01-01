---
name: ipa-backup-and-disaster-recovery
description: Automate offline/online ipa-backup jobs and verify replica re-initialization procedures.
---
# ipa-backup Full/Data Snapshots & Clean Replica Recovery

## Operational Guidance
- Run scheduled ipa-backup --online plus periodic full backups copied encrypted off-host, verifying /var/lib/ipa/backup permissions remain 0600 root-only.
- Never restore an old VM snapshot of a single FreeIPA replica back into a live multi-master topology; instead run ipa-replica-manage del and install a fresh replica.
