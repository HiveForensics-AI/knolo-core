---
name: scheduled-scrubs-and-incremental-send-recv
description: Detect silent bitrot early and maintain offsite immutable replicas.
---
# Monthly ZFS Scrubs & Encrypted Incremental zfs send/recv

## Operational Guidance
- Schedule monthly zpool scrub checks via systemd timers with ZED alerts on any checksum/read/write error and keep pool free space above 20% to avoid severe fragmentation.
- Use zfs send -w -I (raw encrypted incremental streams) with sanoid/syncoid to replicate snapshots offsite without exposing decryption keys to backup hosts.
