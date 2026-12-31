---
name: omd-backups-and-safe-site-version-upgrades
description: Take consistent omd backup snapshots and validate Checkmk version upgrades on cloned staging sites.
---
# OMD Site Backups & Cloned-Site Upgrade Verification

## Operational Guidance
- Schedule automated omd backup jobs off-host (encrypting archives and keeping RRD/config consistent) and verify restoration on a standby node.
- Before upgrading a major Checkmk release, clone the site (omd cp prod staging) and run omd update on the clone to catch deprecated custom MKPs or Python API changes with zero production risk.
