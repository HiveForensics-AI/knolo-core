---
name: prune-compact-and-verify-data-drills
description: Pair borg prune with borg compact and periodic borg check --verify-data plus restore drills.
---
# Prune/Compact Space Reclamation & Cryptographic Check Drills

## Operational Guidance
- Always follow borg prune (--keep-daily=7 --keep-weekly=4 --keep-monthly=6) with borg compact on Borg 1.2+ because prune only marks segments unused while compact physically reclaims disk space.
- Schedule monthly borg check --verify-data (or partial --max-duration slices) and automated borg extract smoke restores to detect silent bit-rot or corrupted repository indexes early.
