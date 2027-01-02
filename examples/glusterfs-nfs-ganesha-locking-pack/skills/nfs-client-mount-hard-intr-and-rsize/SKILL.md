---
name: nfs-client-mount-hard-intr-and-rsize
description: Avoid silent file corruption on NFS clients by using hard mounts, tuning nconnect/rsize/wsize, and understanding close-to-open cache semantics.
---
# NFS Client Mount Reliability

## Mount Options
- Always mount writable production NFS shares with `hard` (never `soft`, which returns silent `EIO` errors and corrupts databases/configs on transient server restarts) paired with `timeo=600,retrans=2,nfsvers=4.1`.
- Use Linux `nconnect=4`–`8` on high-throughput 10GbE+ links to stripe RPC traffic across multiple TCP connections per mount.
- Never store SQLite databases or heavy append-only WAL files on NFS unless locking semantics and single-writer ownership are explicitly proven.
