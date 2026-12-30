---
name: proxmox-backup-server-verify-and-prune
description: Pair Proxmox VE dirty-bitmap incremental backups with Proxmox Backup Server verify, prune, and GC jobs.
---
# PBS Incremental Backups, Cryptographic Verify & Restore Drills

## Operational Guidance
- Enable QEMU Guest Agent and Proxmox Backup Server (PBS) dirty-bitmap incremental snapshots with client-side encryption keys escrowed offline, dramatically shrinking nightly backup windows and network load.
- Schedule automated PBS verify, prune, and garbage-collection jobs (plus off-site PBS sync remotes) so bit-rot or missing chunks are detected automatically rather than during an incident restore.
