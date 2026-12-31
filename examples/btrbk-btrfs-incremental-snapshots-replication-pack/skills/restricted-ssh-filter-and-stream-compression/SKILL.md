---
name: restricted-ssh-filter-and-stream-compression
description: Lock remote btrbk SSH keys with ssh_filter_btrbk.sh and enable zstd stream compression + rate limiting.
---
# Restricted ssh_filter_btrbk.sh & Compressed Stream Transfers

## Operational Guidance
- Restrict the backup SSH authorized_keys entry on the remote host to command='ssh_filter_btrbk.sh --target --restrict-path /mnt/backup/btrbk' (omitting --delete when append-only ransomware isolation is desired).
- Enable stream_compress zstd and stream_buffer 256m in btrbk.conf to accelerate WAN incremental transfers without stalling local Btrfs writes.
