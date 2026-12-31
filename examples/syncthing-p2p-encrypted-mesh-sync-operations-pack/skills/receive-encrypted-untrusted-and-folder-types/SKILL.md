---
name: receive-encrypted-untrusted-and-folder-types
description: Use Syncthing Receive Encrypted folder mode on offsite relays and Send Only/Receive Only for strict source-of-truth replication.
---
# Untrusted Receive-Encrypted Peers & Folder Directionality

## Operational Guidance
- Assign a strong per-folder encryption password when syncing to an untrusted cloud VPS (Receive Encrypted mode) so the remote node replicates ciphertext blocks without ever holding decryption keys.
- Enforce Send Only on canonical build/config publishers and Receive Only on edge consumers so accidental edits on a target host never propagate backward across the mesh.
